"""Round settings and slot generation."""

import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from typing import Annotated

from fastapi import APIRouter, Query
from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, field_validator
from sqlalchemy import delete, func, select

from vivagrid import access, tables
from vivagrid.database import Db
from vivagrid.errors import AppError, Input, Patch
from vivagrid.scheduling.types import IST, ist_day

MAX_STUDENTS = 150
MAX_EXAMINERS = 40
MAX_ROOMS = 10
MAX_SLOTS = 100
MAX_YEARS_AHEAD = 2

SLOT_FIELDS = (
    "first_day",
    "last_day",
    "day_start",
    "day_end",
    "breaks",
    "viva_minutes",
    "gap_minutes",
)

router = APIRouter(prefix="/api")


def _parse_hhmm(value: str) -> time:
    parts = value.split(":")
    if len(parts) != 2 or not (parts[0].isdecimal() and parts[1].isdecimal()):
        raise ValueError("Use HH:MM.")
    hour, minute = int(parts[0]), int(parts[1])
    if not (0 <= hour <= 23 and 0 <= minute <= 59):
        raise ValueError("Use HH:MM.")
    return time(hour, minute)


def _check_hhmm_time(value: object) -> object:
    if isinstance(value, str):
        return _parse_hhmm(value)
    if isinstance(value, time):
        if value.tzinfo is not None or value.second != 0 or value.microsecond != 0:
            raise ValueError("Use HH:MM.")
        return value
    return value


HHMM = Annotated[time, BeforeValidator(_check_hhmm_time)]


class BreakWindow(Input):
    start: str
    end: str

    @field_validator("start", "end")
    @classmethod
    def _valid_hhmm(cls, value: str) -> str:
        _parse_hhmm(value)
        return value


@dataclass(frozen=True)
class SlotSettings:
    first_day: date
    last_day: date
    day_start: time
    day_end: time
    breaks: tuple[tuple[str, str], ...]
    viva_minutes: int
    gap_minutes: int

    @classmethod
    def from_round(cls, round: tables.Round) -> "SlotSettings":
        return cls(
            first_day=round.first_day,
            last_day=round.last_day,
            day_start=round.day_start,
            day_end=round.day_end,
            breaks=tuple((b["start"], b["end"]) for b in round.breaks),
            viva_minutes=round.viva_minutes,
            gap_minutes=round.gap_minutes,
        )


def _invalid_round(field: str, message: str) -> AppError:
    return AppError(422, "INVALID_ROUND", message, {field: message})


def _validate_settings(
    settings: SlotSettings, *, check_first_day: bool
) -> list[tuple[datetime, datetime]]:
    today = ist_day(datetime.now(UTC))
    if check_first_day and settings.first_day < today:
        raise _invalid_round("first_day", "First day can't be in the past.")
    if check_first_day and settings.first_day > today + timedelta(days=365 * MAX_YEARS_AHEAD):
        raise _invalid_round(
            "first_day", f"First day can't be more than {MAX_YEARS_AHEAD} years ahead."
        )
    if settings.last_day < settings.first_day:
        raise _invalid_round("last_day", "Last day must be on or after the first day.")
    day_count = (settings.last_day - settings.first_day).days + 1
    if day_count > MAX_SLOTS:
        raise _invalid_round("last_day", f"A round can span at most {MAX_SLOTS} days.")
    if settings.day_end <= settings.day_start:
        raise _invalid_round("day_end", "Day end must be after day start.")
    for start_str, end_str in settings.breaks:
        start = _parse_hhmm(start_str)
        end = _parse_hhmm(end_str)
        if end <= start:
            raise _invalid_round("breaks", "Each break must end after it starts.")
        if start < settings.day_start or end > settings.day_end:
            raise _invalid_round("breaks", "Breaks must sit inside the day's hours.")

    slots = build_slots(settings)
    if len(slots) > MAX_SLOTS:
        raise _invalid_round(
            "last_day", f"A round can have at most {MAX_SLOTS} slots (got {len(slots)})."
        )
    days_with_slots = {ist_day(start) for start, _ in slots}
    if len(days_with_slots) < day_count:
        raise _invalid_round("day_end", "Every day must have at least one slot.")
    return slots


def build_slots(settings: SlotSettings) -> list[tuple[datetime, datetime]]:
    """Build non-overlapping UTC slot ranges from IST round settings."""
    viva = timedelta(minutes=settings.viva_minutes)
    step = timedelta(minutes=settings.viva_minutes + settings.gap_minutes)
    breaks = [(_parse_hhmm(start), _parse_hhmm(end)) for start, end in settings.breaks]

    result: list[tuple[datetime, datetime]] = []
    day = settings.first_day
    while day <= settings.last_day:
        cursor = datetime.combine(day, settings.day_start, IST)
        day_end = datetime.combine(day, settings.day_end, IST)
        day_breaks = [
            (datetime.combine(day, b_start, IST), datetime.combine(day, b_end, IST))
            for b_start, b_end in breaks
        ]
        while cursor + viva <= day_end:
            slot_end = cursor + viva
            overlapping = [
                b_end for b_start, b_end in day_breaks if cursor < b_end and slot_end > b_start
            ]
            if overlapping:
                cursor = max(overlapping)
                continue
            result.append((cursor.astimezone(UTC), slot_end.astimezone(UTC)))
            cursor += step
        day += timedelta(days=1)
    return result


class RoundIn(Input):
    name: Annotated[str, Field(min_length=1, max_length=120)]
    first_day: date
    last_day: date
    day_start: HHMM
    day_end: HHMM
    breaks: list[BreakWindow] = Field(default_factory=list)
    viva_minutes: Annotated[int, Field(ge=5, le=240)] = 30
    gap_minutes: Annotated[int, Field(ge=0, le=120)] = 0
    daily_limit: Annotated[int, Field(ge=0, le=20)] = 4
    require_subject: bool = True
    notice_minutes: Annotated[int, Field(ge=0, le=10080)] = 360
    availability_open: bool = True


class RoundPatch(Patch):
    name: Annotated[str, Field(min_length=1, max_length=120)] | None = None
    first_day: date | None = None
    last_day: date | None = None
    day_start: HHMM | None = None
    day_end: HHMM | None = None
    breaks: list[BreakWindow] | None = None
    viva_minutes: Annotated[int, Field(ge=5, le=240)] | None = None
    gap_minutes: Annotated[int, Field(ge=0, le=120)] | None = None
    daily_limit: Annotated[int, Field(ge=0, le=20)] | None = None
    require_subject: bool | None = None
    notice_minutes: Annotated[int, Field(ge=0, le=10080)] | None = None
    availability_open: bool | None = None


class SlotOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    start_at: datetime
    end_at: datetime


class RoundOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    first_day: date
    last_day: date
    day_start: time
    day_end: time
    breaks: list[dict[str, str]]
    viva_minutes: int
    gap_minutes: int
    daily_limit: int
    require_subject: bool
    notice_minutes: int
    availability_open: bool
    is_demo: bool
    expires_at: datetime | None
    live_timetable_id: int | None


class RoundDetail(RoundOut):
    slots: list[SlotOut]


def _round_slots(db: Db, round_id: uuid.UUID) -> list[SlotOut]:
    rows = db.scalars(
        select(tables.Slot).where(tables.Slot.round_id == round_id).order_by(tables.Slot.start_at)
    ).all()
    return [SlotOut.model_validate(row) for row in rows]


@router.get("/rounds")
def list_rounds(visitor: access.Coordinator, db: Db) -> list[RoundOut]:
    return [RoundOut.model_validate(row) for row in access.visible_rounds(db, visitor)]


@router.post("/rounds", status_code=201)
def create_round(body: RoundIn, _owner: access.Owner, db: Db) -> RoundOut:
    breaks = [{"start": b.start, "end": b.end} for b in body.breaks]
    settings = SlotSettings(
        first_day=body.first_day,
        last_day=body.last_day,
        day_start=body.day_start,
        day_end=body.day_end,
        breaks=tuple((b["start"], b["end"]) for b in breaks),
        viva_minutes=body.viva_minutes,
        gap_minutes=body.gap_minutes,
    )
    slot_times = _validate_settings(settings, check_first_day=True)

    round_row = tables.Round(
        name=body.name,
        first_day=body.first_day,
        last_day=body.last_day,
        day_start=body.day_start,
        day_end=body.day_end,
        breaks=breaks,
        viva_minutes=body.viva_minutes,
        gap_minutes=body.gap_minutes,
        daily_limit=body.daily_limit,
        require_subject=body.require_subject,
        notice_minutes=body.notice_minutes,
        availability_open=body.availability_open,
    )
    db.add(round_row)
    db.flush()
    db.add_all(
        tables.Slot(round_id=round_row.id, start_at=start, end_at=end) for start, end in slot_times
    )
    db.flush()
    return RoundOut.model_validate(round_row)


@router.get("/rounds/{round_id}")
def get_round(round: access.CurrentRound, db: Db) -> RoundDetail:
    data = RoundOut.model_validate(round).model_dump()
    return RoundDetail(**data, slots=_round_slots(db, round.id))


@router.patch("/rounds/{round_id}")
def update_round(
    round: access.CurrentRound,
    body: RoundPatch,
    db: Db,
    confirm: bool = Query(default=False),
) -> RoundDetail:
    updates = body.model_dump(exclude_unset=True)
    if "breaks" in updates:
        updates["breaks"] = [{"start": b["start"], "end": b["end"]} for b in updates["breaks"]]

    slot_changed = any(
        field in updates and updates[field] != getattr(round, field) for field in SLOT_FIELDS
    )

    if slot_changed:
        new_first = updates.get("first_day", round.first_day)
        new_last = updates.get("last_day", round.last_day)
        if round.live_timetable_id is not None:
            only_extended = (
                new_first <= round.first_day
                and new_last >= round.last_day
                and all(
                    field not in updates or updates[field] == getattr(round, field)
                    for field in ("day_start", "day_end", "breaks", "viva_minutes", "gap_minutes")
                )
            )
            if not only_extended:
                raise AppError(
                    409,
                    "ROUND_PUBLISHED",
                    "After publishing, you can only add extra days to the round.",
                )

        merged_breaks = updates.get("breaks", round.breaks)
        merged = SlotSettings(
            first_day=new_first,
            last_day=new_last,
            day_start=updates.get("day_start", round.day_start),
            day_end=updates.get("day_end", round.day_end),
            breaks=tuple((b["start"], b["end"]) for b in merged_breaks),
            viva_minutes=updates.get("viva_minutes", round.viva_minutes),
            gap_minutes=updates.get("gap_minutes", round.gap_minutes),
        )
        new_slots = _validate_settings(merged, check_first_day=new_first != round.first_day)
        new_set = set(new_slots)

        existing_rows = db.scalars(
            select(tables.Slot).where(tables.Slot.round_id == round.id)
        ).all()
        existing = {(row.start_at, row.end_at): row for row in existing_rows}

        to_delete = [row for key, row in existing.items() if key not in new_set]
        to_add = [key for key in new_slots if key not in existing]

        if to_delete:
            delete_ids = [row.id for row in to_delete]
            lost = (
                db.scalar(
                    select(func.count(tables.Availability.id)).where(
                        tables.Availability.round_id == round.id,
                        tables.Availability.slot_id.in_(delete_ids),
                        tables.Availability.student_id.is_not(None)
                        | tables.Availability.examiner_id.is_not(None),
                    )
                )
                or 0
            )
            if lost > 0 and not confirm:
                raise AppError(
                    409,
                    "WOULD_LOSE_AVAILABILITY",
                    f"This change would delete {lost} saved availability entries.",
                    {"count": lost},
                )
            db.execute(
                delete(tables.Timetable).where(
                    tables.Timetable.round_id == round.id,
                    tables.Timetable.status == "draft",
                )
            )
            db.execute(delete(tables.Slot).where(tables.Slot.id.in_(delete_ids)))

        if to_add:
            added_rows = [
                tables.Slot(round_id=round.id, start_at=start, end_at=end) for start, end in to_add
            ]
            db.add_all(added_rows)
            db.flush()
            room_ids = db.scalars(
                select(tables.Room.id).where(tables.Room.round_id == round.id)
            ).all()
            if room_ids:
                db.add_all(
                    tables.Availability(round_id=round.id, slot_id=slot.id, room_id=room_id)
                    for slot in added_rows
                    for room_id in room_ids
                )

    for field, value in updates.items():
        setattr(round, field, value)
    db.flush()

    data = RoundOut.model_validate(round).model_dump()
    return RoundDetail(**data, slots=_round_slots(db, round.id))
