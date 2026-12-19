"""Availability and private links endpoints."""

from datetime import datetime
from typing import Literal
from urllib.parse import quote

from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import delete, select

from vivagrid import access, roster, tables
from vivagrid.database import Db
from vivagrid.errors import Input

router = APIRouter(prefix="/api")

LinkKind = Literal["students", "examiners"]


class AvailabilityIn(Input):
    slot_ids: list[int]


class AvailabilityOut(BaseModel):
    submitted_at: datetime | None
    slot_ids: list[int]


class OpenAllOut(BaseModel):
    opened: int


class LinkOut(BaseModel):
    kind: access.Kind
    id: int
    code: str
    name: str
    url: str
    whatsapp_url: str | None
    has_email: bool
    has_phone: bool


def _link_out(row: tables.Student | tables.Examiner, round: tables.Round) -> LinkOut:
    person = access.Person.of(row, round)
    url = access.page_url(person)
    whatsapp_url: str | None = None
    if row.phone:
        digits = row.phone.lstrip("+")
        text = f"Hi {row.name}, here is your private page for {round.name}: {url}"
        whatsapp_url = f"https://wa.me/{digits}?text={quote(text, safe='')}"
    return LinkOut(
        kind=person.kind,
        id=row.id,
        code=row.code,
        name=row.name,
        url=url,
        whatsapp_url=whatsapp_url,
        has_email=bool(row.email),
        has_phone=bool(row.phone),
    )


def _availability_out(db: Db, owner: roster.OwnerRow) -> AvailabilityOut:
    column = getattr(tables.Availability, roster.owner_column(owner))
    slot_ids = db.scalars(
        select(tables.Availability.slot_id)
        .join(tables.Slot, tables.Slot.id == tables.Availability.slot_id)
        .where(column == owner.id)
        .order_by(tables.Slot.start_at)
    ).all()
    submitted_at = (
        owner.submitted_at if isinstance(owner, (tables.Student, tables.Examiner)) else None
    )
    return AvailabilityOut(submitted_at=submitted_at, slot_ids=list(slot_ids))


@router.get("/rounds/{round_id}/{kind}/{item_id}/availability")
def get_availability(
    kind: roster.RosterKind, item_id: int, round: access.CurrentRound, db: Db
) -> AvailabilityOut:
    owner = roster.get_item(db, round, kind, item_id)
    return _availability_out(db, owner)


@router.put("/rounds/{round_id}/{kind}/{item_id}/availability")
def put_availability(
    kind: roster.RosterKind,
    item_id: int,
    body: AvailabilityIn,
    round: access.CurrentRound,
    db: Db,
) -> AvailabilityOut:
    owner = roster.get_item(db, round, kind, item_id)
    roster.set_open_slots(db, owner, body.slot_ids)
    return _availability_out(db, owner)


@router.post("/rounds/{round_id}/availability/open-all")
def open_all_availability(round: access.CurrentRound, db: Db) -> OpenAllOut:
    slot_ids = db.scalars(select(tables.Slot.id).where(tables.Slot.round_id == round.id)).all()
    opened = 0
    for model in (tables.Student, tables.Examiner):
        people = db.scalars(
            select(model).where(
                model.round_id == round.id,
                model.active.is_(True),
                model.submitted_at.is_(None),
            )
        ).all()
        for person in people:
            roster.set_open_slots(db, person, slot_ids)
            opened += 1
    return OpenAllOut(opened=opened)


@router.get("/rounds/{round_id}/links")
def list_links(round: access.CurrentRound, db: Db) -> list[LinkOut]:
    students = db.scalars(
        select(tables.Student)
        .where(tables.Student.round_id == round.id, tables.Student.active.is_(True))
        .order_by(tables.Student.code)
    ).all()
    examiners = db.scalars(
        select(tables.Examiner)
        .where(tables.Examiner.round_id == round.id, tables.Examiner.active.is_(True))
        .order_by(tables.Examiner.code)
    ).all()
    return [_link_out(row, round) for row in (*students, *examiners)]


@router.post("/rounds/{round_id}/{kind}/{item_id}/link/revoke")
def revoke_link(kind: LinkKind, item_id: int, round: access.CurrentRound, db: Db) -> LinkOut:
    row = roster.get_item(db, round, kind, item_id)
    assert isinstance(row, (tables.Student, tables.Examiner))
    row.link_version += 1
    notice_col = (
        tables.Notice.student_id if isinstance(row, tables.Student) else tables.Notice.examiner_id
    )
    db.execute(
        delete(tables.Notice).where(
            tables.Notice.round_id == round.id,
            tables.Notice.kind == "invitation",
            notice_col == row.id,
        )
    )
    db.flush()
    return _link_out(row, round)
