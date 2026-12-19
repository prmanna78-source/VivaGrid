"""Who may do what. No other file reads cookies or tokens."""

import hashlib
import hmac
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from functools import cache
from typing import Annotated, Literal
from urllib.parse import urlsplit

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import APIRouter, Cookie, Depends, Header, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from vivagrid import settings
from vivagrid.database import Db, engine
from vivagrid.errors import AppError, Input
from vivagrid.tables import Examiner, RateLimit, Round, Student

COORDINATOR_COOKIE = "vivagrid_coordinator"
DEMO_COOKIE = "vivagrid_demo"
COORDINATOR_HOURS = timedelta(hours=12)

router = APIRouter(prefix="/api")


def _sign(*parts: object) -> str:
    message = "|".join(str(part) for part in parts).encode()
    return hmac.new(settings.get().secret_key.encode(), message, hashlib.sha256).hexdigest()


def _matches(signature: str, *parts: object) -> bool:
    return hmac.compare_digest(signature.encode(), _sign(*parts).encode())


# Coordinator and demo cookies


@dataclass(frozen=True)
class Visitor:
    is_coordinator: bool
    demo_round_id: uuid.UUID | None


def _set_cookie(
    response: Response, name: str, value: str, expires: datetime, secret: str = ""
) -> None:
    until = int(expires.timestamp())
    response.set_cookie(
        name,
        f"{value}.{until}.{_sign(name, value, until, secret)}",
        expires=expires,
        httponly=True,
        secure=True,
        samesite="lax",
    )


def _read_cookie(name: str, cookie: str | None, secret: str = "") -> str | None:
    if not cookie or cookie.count(".") != 2:
        return None
    value, until, signature = cookie.split(".")
    if not _matches(signature, name, value, until, secret):
        return None
    return value if int(until) > datetime.now(UTC).timestamp() else None


def _visitor(
    vivagrid_coordinator: Annotated[str | None, Cookie(include_in_schema=False)] = None,
    vivagrid_demo: Annotated[str | None, Cookie(include_in_schema=False)] = None,
) -> Visitor:
    # Signing with the password hash logs everyone out when the password changes.
    password_hash = settings.get().coordinator_password_hash
    demo = _read_cookie(DEMO_COOKIE, vivagrid_demo)
    return Visitor(
        is_coordinator=_read_cookie(COORDINATOR_COOKIE, vivagrid_coordinator, password_hash)
        is not None,
        demo_round_id=uuid.UUID(demo) if demo else None,
    )


AnyVisitor = Annotated[Visitor, Depends(_visitor)]


def _require_visitor(visitor: AnyVisitor) -> Visitor:
    if not visitor.is_coordinator and not visitor.demo_round_id:
        raise AppError(401, "NOT_LOGGED_IN", "Log in or start a demo first.")
    return visitor


Coordinator = Annotated[Visitor, Depends(_require_visitor)]
"""The coordinator, or a demo visitor acting as one inside their own demo."""


def _require_owner(visitor: Coordinator) -> Visitor:
    if not visitor.is_coordinator:
        raise AppError(403, "DEMO_LIMIT", "A demo has one round. Log in to create others.")
    return visitor


Owner = Annotated[Visitor, Depends(_require_owner)]
"""Only the real coordinator."""


def start_demo_session(response: Response, round: Round) -> None:
    assert round.expires_at
    _set_cookie(response, DEMO_COOKIE, str(round.id), round.expires_at)


def _may_see(visitor: Visitor, round: Round) -> bool:
    if round.expires_at is None:
        return visitor.is_coordinator
    return visitor.demo_round_id == round.id and round.expires_at > datetime.now(UTC)


def visible_rounds(db: Session, visitor: Visitor) -> list[Round]:
    rounds = db.scalars(select(Round).order_by(Round.created_at.desc()))
    return [round for round in rounds if _may_see(visitor, round)]


def round_for(round_id: uuid.UUID, visitor: Coordinator, db: Db) -> Round:
    round = db.get(Round, round_id)
    if round is None or not _may_see(visitor, round):
        raise AppError(404, "ROUND_NOT_FOUND", "This round doesn't exist or has expired.")
    return round


CurrentRound = Annotated[Round, Depends(round_for)]
"""The round in the path's {round_id}, if this visitor may use it."""


# Private links

Kind = Literal["student", "examiner"]


@dataclass(frozen=True)
class Person:
    kind: Kind
    id: int
    round_id: uuid.UUID
    link_version: int
    writable: bool

    @staticmethod
    def of(row: Student | Examiner, round: Round) -> "Person":
        return Person(
            kind="student" if isinstance(row, Student) else "examiner",
            id=row.id,
            round_id=row.round_id,
            link_version=row.link_version,
            writable=row.active and round.availability_open,
        )


def _token(purpose: str, person: Person) -> str:
    signature = _sign(purpose, person.kind, person.id, person.link_version)
    return f"{person.kind}-{person.id}-{signature}"


def page_token(person: Person) -> str:
    return _token("page", person)


def calendar_token(person: Person) -> str:
    return _token("calendar", person)


def page_url(person: Person) -> str:
    # After the #, so browsers never send the token in a page request.
    return f"{settings.get().public_url}/p#{page_token(person)}"


def calendar_url(person: Person) -> str:
    return f"{settings.get().public_url}/api/calendar/{calendar_token(person)}.ics"


def _person(db: Session, purpose: str, token: str) -> Person:
    refused = AppError(401, "LINK_INVALID", "This link is wrong or no longer works.")
    parts = token.split("-")
    if len(parts) != 3 or parts[0] not in ("student", "examiner") or not parts[1].isdecimal():
        raise refused
    kind, id, signature = parts
    row = db.get(Student if kind == "student" else Examiner, min(int(id), 2**31 - 1))
    if row is None:
        raise refused
    round = db.get_one(Round, row.round_id)
    person = Person.of(row, round)
    if not _matches(signature, purpose, kind, row.id, row.link_version):
        raise refused
    if round.expires_at and round.expires_at <= datetime.now(UTC):
        raise AppError(404, "ROUND_NOT_FOUND", "This demo has expired.")
    return person


def person_from_calendar(db: Session, token: str) -> Person:
    return _person(db, "calendar", token)


def _current_person(
    db: Db, authorization: Annotated[str, Header(include_in_schema=False)] = ""
) -> Person:
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "link":
        raise AppError(401, "LINK_MISSING", "Open this page from your private link.")
    return _person(db, "page", token)


CurrentPerson = Annotated[Person, Depends(_current_person)]
"""The student or examiner whose private link was sent as `Authorization: Link <token>`."""


# Protection that applies everywhere


def client_ip(request: Request) -> str:
    # Vercel sets x-real-ip itself, so a visitor can't fake it.
    return request.headers.get("x-real-ip") or (request.client.host if request.client else "")


def limit(action: str, who: str, count: int, seconds: int) -> None:
    """Refuses more than `count` calls per window. It commits on its own, so a refused request
    still counts."""
    now = datetime.now(UTC)
    window = datetime.fromtimestamp(now.timestamp() // seconds * seconds, UTC)
    key = f"{action}:{_sign('rate', who)[:32]}"
    with Session(engine()) as db, db.begin():
        db.execute(delete(RateLimit).where(RateLimit.window_start < now - timedelta(days=1)))
        used = db.scalar(
            insert(RateLimit)
            .values(key=key, window_start=window, count=1)
            .on_conflict_do_update(
                index_elements=[RateLimit.key, RateLimit.window_start],
                set_={"count": RateLimit.count + 1},
            )
            .returning(RateLimit.count)
        )
    if used and used > count:
        raise AppError(429, "TOO_MANY_TRIES", "Too many tries. Wait a little and try again.")


def same_origin(request: Request) -> None:
    origin = request.headers.get("origin")
    if request.method in ("GET", "HEAD", "OPTIONS") or origin is None:
        return
    allowed = {urlsplit(settings.get().public_url).netloc, request.headers.get("host")}
    if urlsplit(origin).netloc not in allowed:
        raise AppError(403, "FOREIGN_ORIGIN", "This request came from another site.")


# Endpoints


class Login(Input):
    password: str = Field(min_length=1, max_length=200)


class Me(BaseModel):
    is_coordinator: bool
    demo_round_id: uuid.UUID | None
    email_ready: bool


@cache
def _hasher() -> PasswordHasher:
    return PasswordHasher()


@router.post("/login", status_code=204)
def login(body: Login, request: Request, response: Response) -> None:
    limit("login", client_ip(request), 5, 15 * 60)
    password_hash = settings.get().coordinator_password_hash
    try:
        _hasher().verify(password_hash, body.password)
    except VerificationError:
        raise AppError(401, "WRONG_PASSWORD", "That password isn't right.") from None
    _set_cookie(
        response,
        COORDINATOR_COOKIE,
        "coordinator",
        datetime.now(UTC) + COORDINATOR_HOURS,
        password_hash,
    )


@router.post("/logout", status_code=204)
def logout(response: Response) -> None:
    for name in (COORDINATOR_COOKIE, DEMO_COOKIE):
        response.delete_cookie(name, httponly=True, secure=True, samesite="lax")


@router.get("/me")
def me(visitor: AnyVisitor, db: Db) -> Me:
    demo = db.get(Round, visitor.demo_round_id) if visitor.demo_round_id else None
    return Me(
        is_coordinator=visitor.is_coordinator,
        demo_round_id=demo.id if demo and _may_see(visitor, demo) else None,
        email_ready=settings.get().gmail_app_password is not None,
    )
