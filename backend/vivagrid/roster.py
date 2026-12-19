"""Students, examiners, rooms, and shared roster helpers."""

import re
from collections.abc import Iterable
from datetime import UTC, datetime
from typing import Annotated, ClassVar, Literal

from fastapi import APIRouter
from pydantic import AfterValidator, BaseModel, BeforeValidator, ConfigDict, Field
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from vivagrid import access, tables
from vivagrid.database import Db
from vivagrid.errors import AppError, Input, Patch
from vivagrid.rounds import MAX_EXAMINERS, MAX_ROOMS, MAX_STUDENTS
from vivagrid.scheduling.types import subject_key

router = APIRouter(prefix="/api")

RosterKind = Literal["students", "examiners", "rooms"]
OwnerRow = tables.Student | tables.Examiner | tables.Room

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_PHONE_RE = re.compile(r"^\+[0-9]{8,15}$")
_PHONE_STRIP_RE = re.compile(r"[\s\-()]")

_LIMITS: dict[RosterKind, tuple[type[OwnerRow], int, str]] = {
    "students": (tables.Student, MAX_STUDENTS, "student"),
    "examiners": (tables.Examiner, MAX_EXAMINERS, "examiner"),
    "rooms": (tables.Room, MAX_ROOMS, "room"),
}


def _clean_email(value: object) -> object:
    if value is None:
        return None
    if isinstance(value, str):
        text = value.strip()
        if text == "":
            return None
        if len(text) > 254 or not _EMAIL_RE.match(text):
            raise ValueError("Enter a valid email address.")
        return text
    return value


def _clean_phone(value: object) -> object:
    if value is None:
        return None
    if isinstance(value, str):
        text = _PHONE_STRIP_RE.sub("", value)
        if text == "":
            return None
        if len(text) == 10 and text.isdecimal():
            text = f"+91{text}"
        if not _PHONE_RE.match(text):
            raise ValueError("Enter a phone number with + and 8–15 digits.")
        return text
    return value


def _clean_subjects(values: list[str]) -> list[str]:
    if not (1 <= len(values) <= 20):
        raise ValueError("Give between 1 and 20 subjects.")
    seen: set[str] = set()
    cleaned: list[str] = []
    for raw in values:
        item = raw.strip()
        if not (1 <= len(item) <= 80):
            raise ValueError("Each subject must be 1–80 characters.")
        key = subject_key(item)
        if key not in seen:
            seen.add(key)
            cleaned.append(item)
    return cleaned


Email = Annotated[str | None, BeforeValidator(_clean_email)]
Phone = Annotated[str | None, BeforeValidator(_clean_phone)]
Code = Annotated[str, Field(min_length=1, max_length=40)]
Name = Annotated[str, Field(min_length=1, max_length=120)]
Subject = Annotated[str, Field(min_length=1, max_length=80)]
DailyLimit = Annotated[int, Field(ge=0, le=20)]
Subjects = Annotated[list[str], AfterValidator(_clean_subjects)]


class StudentIn(Input):
    code: Code
    name: Name
    subject: Subject
    guide_id: int
    email: Email = None
    phone: Phone = None


class StudentPatch(Patch):
    nullable: ClassVar[frozenset[str]] = frozenset({"email", "phone"})

    code: Code | None = None
    name: Name | None = None
    subject: Subject | None = None
    guide_id: int | None = None
    email: Email = None
    phone: Phone = None
    active: bool | None = None


class ExaminerIn(Input):
    code: Code
    name: Name
    subjects: Subjects
    daily_limit: DailyLimit | None = None
    email: Email = None
    phone: Phone = None


class ExaminerPatch(Patch):
    nullable: ClassVar[frozenset[str]] = frozenset({"email", "phone", "daily_limit"})

    code: Code | None = None
    name: Name | None = None
    subjects: Subjects | None = None
    daily_limit: DailyLimit | None = None
    email: Email = None
    phone: Phone = None
    active: bool | None = None


class RoomIn(Input):
    code: Code
    name: Name


class RoomPatch(Patch):
    code: Code | None = None
    name: Name | None = None
    active: bool | None = None


class StudentOut(BaseModel):
    id: int
    code: str
    name: str
    subject: str
    guide_id: int
    email: str | None
    phone: str | None
    submitted_at: datetime | None
    active: bool
    subject_covered: bool


class ExaminerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    code: str
    name: str
    subjects: list[str]
    daily_limit: int | None
    email: str | None
    phone: str | None
    submitted_at: datetime | None
    active: bool


class RoomOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    code: str
    name: str
    active: bool


def check_space(db: Session, round: tables.Round, kind: RosterKind, adding: int) -> None:
    model, limit, label = _LIMITS[kind]
    active_count = (
        db.scalar(
            select(func.count(model.id)).where(model.round_id == round.id, model.active.is_(True))
        )
        or 0
    )
    if active_count + adding > limit:
        raise AppError(
            409,
            "ROUND_FULL",
            f"This round allows at most {limit} active {label}s.",
        )


def covered_subjects(db: Session, round: tables.Round) -> set[str]:
    rows = db.scalars(
        select(tables.Examiner.subjects).where(
            tables.Examiner.round_id == round.id,
            tables.Examiner.active.is_(True),
        )
    ).all()
    return {subject_key(subject) for subjects in rows for subject in subjects}


def owner_column(owner: OwnerRow) -> str:
    if isinstance(owner, tables.Student):
        return "student_id"
    if isinstance(owner, tables.Examiner):
        return "examiner_id"
    return "room_id"


def set_open_slots(db: Session, owner: OwnerRow, slot_ids: Iterable[int]) -> None:
    unique_ids = sorted(set(slot_ids))
    if unique_ids:
        valid = set(
            db.scalars(
                select(tables.Slot.id).where(
                    tables.Slot.round_id == owner.round_id,
                    tables.Slot.id.in_(unique_ids),
                )
            ).all()
        )
        if len(valid) != len(unique_ids):
            raise AppError(
                422,
                "UNKNOWN_SLOT",
                "One or more slots don't belong to this round.",
                {"slot_ids": "Contains a slot from another round or one that doesn't exist."},
            )
    db.refresh(owner, with_for_update=True)  # two saves at once wait for each other
    column_name = owner_column(owner)
    column = getattr(tables.Availability, column_name)
    db.execute(delete(tables.Availability).where(column == owner.id))
    if unique_ids:
        db.add_all(
            tables.Availability(round_id=owner.round_id, slot_id=slot_id, **{column_name: owner.id})
            for slot_id in unique_ids
        )
    if isinstance(owner, (tables.Student, tables.Examiner)):
        owner.submitted_at = datetime.now(UTC)
    db.flush()


def _flush_unique_code(db: Session, table_name: str, code: str) -> None:
    constraint = f"uq_{table_name}_round_id_code"
    try:
        db.flush()
    except IntegrityError as error:
        diag = getattr(error.orig, "diag", None)
        if diag is not None and diag.constraint_name == constraint:
            raise AppError(
                409,
                "CODE_TAKEN",
                f"Code '{code}' is already used in this round.",
                {"code": "Already used in this round."},
            ) from None
        raise


def get_item(db: Session, round: tables.Round, kind: RosterKind, item_id: int) -> OwnerRow:
    model, _, label = _LIMITS[kind]
    row = db.scalar(select(model).where(model.id == item_id, model.round_id == round.id))
    if row is None:
        raise AppError(404, "NOT_FOUND", f"{label.capitalize()} not found.")
    return row


def _check_guide_active(db: Session, round: tables.Round, guide_id: int) -> tables.Examiner:
    guide = db.scalar(
        select(tables.Examiner).where(
            tables.Examiner.id == guide_id,
            tables.Examiner.round_id == round.id,
            tables.Examiner.active.is_(True),
        )
    )
    if guide is None:
        raise AppError(
            422,
            "UNKNOWN_GUIDE",
            "Pick an active examiner from this round as the guide.",
            {"guide_id": "Not an active examiner in this round."},
        )
    return guide


def _ensure_no_active_students(db: Session, examiner: tables.Examiner) -> None:
    names = db.scalars(
        select(tables.Student.name)
        .where(
            tables.Student.round_id == examiner.round_id,
            tables.Student.guide_id == examiner.id,
            tables.Student.active.is_(True),
        )
        .order_by(tables.Student.name)
    ).all()
    if names:
        joined = ", ".join(names)
        raise AppError(
            409,
            "GUIDE_HAS_STUDENTS",
            f"Reassign these active students before removing their guide: {joined}.",
            {"students": list(names)},
        )


def _student_out(row: tables.Student, covered: set[str]) -> StudentOut:
    return StudentOut(
        id=row.id,
        code=row.code,
        name=row.name,
        subject=row.subject,
        guide_id=row.guide_id,
        email=row.email,
        phone=row.phone,
        submitted_at=row.submitted_at,
        active=row.active,
        subject_covered=subject_key(row.subject) in covered,
    )


# Students


@router.get("/rounds/{round_id}/students")
def list_students(round: access.CurrentRound, db: Db) -> list[StudentOut]:
    rows = db.scalars(
        select(tables.Student)
        .where(tables.Student.round_id == round.id)
        .order_by(tables.Student.code)
    ).all()
    covered = covered_subjects(db, round)
    return [_student_out(row, covered) for row in rows]


@router.post("/rounds/{round_id}/students", status_code=201)
def create_student(body: StudentIn, round: access.CurrentRound, db: Db) -> StudentOut:
    check_space(db, round, "students", 1)
    _check_guide_active(db, round, body.guide_id)
    row = tables.Student(
        round_id=round.id,
        code=body.code,
        name=body.name,
        subject=body.subject,
        guide_id=body.guide_id,
        email=body.email,
        phone=body.phone,
    )
    db.add(row)
    _flush_unique_code(db, "students", body.code)
    return _student_out(row, covered_subjects(db, round))


@router.patch("/rounds/{round_id}/students/{item_id}")
def update_student(
    item_id: int, body: StudentPatch, round: access.CurrentRound, db: Db
) -> StudentOut:
    row = get_item(db, round, "students", item_id)
    assert isinstance(row, tables.Student)
    updates = body.model_dump(exclude_unset=True)
    new_active = updates.get("active", row.active)

    if "guide_id" in updates:
        _check_guide_active(db, round, updates["guide_id"])

    if new_active and not row.active:
        check_space(db, round, "students", 1)
        guide_id = updates.get("guide_id", row.guide_id)
        guide = get_item(db, round, "examiners", guide_id)
        assert isinstance(guide, tables.Examiner)
        if not guide.active:
            raise AppError(
                409,
                "GUIDE_INACTIVE",
                "Restore this student's guide or pick an active guide first.",
            )

    for field, value in updates.items():
        setattr(row, field, value)
    _flush_unique_code(db, "students", row.code)
    return _student_out(row, covered_subjects(db, round))


@router.delete("/rounds/{round_id}/students/{item_id}", status_code=204)
def delete_student(item_id: int, round: access.CurrentRound, db: Db) -> None:
    row = get_item(db, round, "students", item_id)
    row.active = False
    db.flush()


# Examiners


@router.get("/rounds/{round_id}/examiners")
def list_examiners(round: access.CurrentRound, db: Db) -> list[ExaminerOut]:
    rows = db.scalars(
        select(tables.Examiner)
        .where(tables.Examiner.round_id == round.id)
        .order_by(tables.Examiner.code)
    ).all()
    return [ExaminerOut.model_validate(row) for row in rows]


@router.post("/rounds/{round_id}/examiners", status_code=201)
def create_examiner(body: ExaminerIn, round: access.CurrentRound, db: Db) -> ExaminerOut:
    check_space(db, round, "examiners", 1)
    row = tables.Examiner(
        round_id=round.id,
        code=body.code,
        name=body.name,
        subjects=body.subjects,
        daily_limit=body.daily_limit,
        email=body.email,
        phone=body.phone,
    )
    db.add(row)
    _flush_unique_code(db, "examiners", body.code)
    return ExaminerOut.model_validate(row)


@router.patch("/rounds/{round_id}/examiners/{item_id}")
def update_examiner(
    item_id: int, body: ExaminerPatch, round: access.CurrentRound, db: Db
) -> ExaminerOut:
    row = get_item(db, round, "examiners", item_id)
    assert isinstance(row, tables.Examiner)
    updates = body.model_dump(exclude_unset=True)
    new_active = updates.get("active", row.active)

    if not new_active and row.active:
        _ensure_no_active_students(db, row)
    elif new_active and not row.active:
        check_space(db, round, "examiners", 1)

    for field, value in updates.items():
        setattr(row, field, value)
    _flush_unique_code(db, "examiners", row.code)
    return ExaminerOut.model_validate(row)


@router.delete("/rounds/{round_id}/examiners/{item_id}", status_code=204)
def delete_examiner(item_id: int, round: access.CurrentRound, db: Db) -> None:
    row = get_item(db, round, "examiners", item_id)
    assert isinstance(row, tables.Examiner)
    _ensure_no_active_students(db, row)
    row.active = False
    db.flush()


# Rooms


@router.get("/rounds/{round_id}/rooms")
def list_rooms(round: access.CurrentRound, db: Db) -> list[RoomOut]:
    rows = db.scalars(
        select(tables.Room).where(tables.Room.round_id == round.id).order_by(tables.Room.code)
    ).all()
    return [RoomOut.model_validate(row) for row in rows]


@router.post("/rounds/{round_id}/rooms", status_code=201)
def create_room(body: RoomIn, round: access.CurrentRound, db: Db) -> RoomOut:
    check_space(db, round, "rooms", 1)
    row = tables.Room(round_id=round.id, code=body.code, name=body.name)
    db.add(row)
    _flush_unique_code(db, "rooms", body.code)
    slot_ids = db.scalars(select(tables.Slot.id).where(tables.Slot.round_id == round.id)).all()
    if slot_ids:
        db.add_all(
            tables.Availability(round_id=round.id, slot_id=slot_id, room_id=row.id)
            for slot_id in slot_ids
        )
        db.flush()
    return RoomOut.model_validate(row)


@router.patch("/rounds/{round_id}/rooms/{item_id}")
def update_room(item_id: int, body: RoomPatch, round: access.CurrentRound, db: Db) -> RoomOut:
    row = get_item(db, round, "rooms", item_id)
    updates = body.model_dump(exclude_unset=True)
    if updates.get("active") and not row.active:
        check_space(db, round, "rooms", 1)
    for field, value in updates.items():
        setattr(row, field, value)
    _flush_unique_code(db, "rooms", row.code)
    return RoomOut.model_validate(row)


@router.delete("/rounds/{round_id}/rooms/{item_id}", status_code=204)
def delete_room(item_id: int, round: access.CurrentRound, db: Db) -> None:
    row = get_item(db, round, "rooms", item_id)
    row.active = False
    db.flush()
