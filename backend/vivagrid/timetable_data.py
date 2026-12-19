"""What a timetable is made of: unsaved changes, the round as a Problem, bookings in and out of
the database, and the answers the endpoints give."""

import uuid
from collections import defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import asdict, replace
from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field, TypeAdapter, model_validator
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from vivagrid import scheduling as sch
from vivagrid import tables
from vivagrid.errors import AppError, Input
from vivagrid.scheduling.reasons import explain

# Changes that are not saved yet (a what-if)


class Unavailable(Input):
    type: Literal["unavailable"]
    kind: Literal["student", "examiner", "room"]
    id: int
    slot_ids: list[int] | Literal["all"]


class Withdrawn(Input):
    type: Literal["withdrawn"]
    student_id: int


Change = Annotated[Unavailable | Withdrawn, Field(discriminator="type")]
_CHANGES = TypeAdapter(list[Change])


def changes_of(timetable: tables.Timetable) -> list[Unavailable | Withdrawn]:
    return _CHANGES.validate_python(timetable.changes)


def check_ids(db: Session, round: tables.Round, changes: Sequence[Change]) -> None:
    owners = {
        "student": tables.Student,
        "examiner": tables.Examiner,
        "room": tables.Room,
        "slot": tables.Slot,
    }
    ids = {
        kind: set(db.scalars(select(model.id).where(model.round_id == round.id)))
        for kind, model in owners.items()
    }
    for index, change in enumerate(changes):
        if isinstance(change, Withdrawn):
            known = change.student_id in ids["student"]
        else:
            known = change.id in ids[change.kind] and (
                isinstance(change.slot_ids, str) or set(change.slot_ids) <= ids["slot"]
            )
        if not known:
            raise AppError(
                422,
                "UNKNOWN_ID",
                "A change names someone or something that isn't in this round.",
                {f"changes.{index}": "Not part of this round."},
            )


# Reading the round and its timetables


def read_bookings(db: Session, timetable_id: int) -> list[sch.Booking]:
    booking, slot, seat = tables.Booking, tables.Slot, tables.BookingExaminer
    rows = db.execute(
        select(booking.id, booking.student_id, booking.slot_id, booking.room_id, booking.pinned)
        .join(slot, slot.id == booking.slot_id)
        .where(booking.timetable_id == timetable_id)
        .order_by(slot.start_at, booking.room_id, booking.student_id)
    ).all()
    seats: dict[int, list[int]] = defaultdict(list)
    for row in db.execute(
        select(seat.booking_id, seat.examiner_id)
        .where(seat.timetable_id == timetable_id)
        .order_by(seat.booking_id, seat.seat)
    ):
        seats[row.booking_id].append(row.examiner_id)
    return [
        sch.Booking(r.student_id, r.slot_id, r.room_id, (seats[r.id][0], seats[r.id][1]), r.pinned)
        for r in rows
    ]


def load_problem(
    db: Session,
    round: tables.Round,
    unsaved: Sequence[Change] = (),
    *,
    with_fixed: bool = False,
) -> sch.Problem:
    """Today's saved data, with unsaved changes laid over it. `with_fixed` adds the live
    timetable's frozen and pinned bookings, which a fresh run must keep."""
    slots = db.scalars(
        select(tables.Slot).where(tables.Slot.round_id == round.id).order_by(tables.Slot.start_at)
    ).all()
    open_slots: dict[tuple[str, int], set[int]] = defaultdict(set)
    availability = tables.Availability
    for row in db.execute(
        select(
            availability.slot_id,
            availability.student_id,
            availability.examiner_id,
            availability.room_id,
        ).where(availability.round_id == round.id)
    ):
        for kind, owner in (
            ("student", row.student_id),
            ("examiner", row.examiner_id),
            ("room", row.room_id),
        ):
            if owner is not None:
                open_slots[kind, owner].add(row.slot_id)
    withdrawn: set[int] = set()
    for change in unsaved:
        if isinstance(change, Withdrawn):
            withdrawn.add(change.student_id)
        elif isinstance(change.slot_ids, str):
            open_slots[change.kind, change.id] = set()
        else:
            open_slots[change.kind, change.id] -= set(change.slot_ids)

    def active[Row: tables.Student | tables.Examiner | tables.Room](model: type[Row]) -> list[Row]:
        return list(
            db.scalars(
                select(model)
                .where(model.round_id == round.id, model.active.is_(True))
                .order_by(model.id)
            )
        )

    problem = sch.Problem(
        slots=tuple(sch.Slot(s.id, s.start_at, s.end_at, sch.ist_day(s.start_at)) for s in slots),
        students=tuple(
            sch.Student(
                s.id,
                s.name,
                s.subject,
                s.guide_id,
                frozenset(open_slots["student", s.id]),
                s.submitted_at is not None,
            )
            for s in active(tables.Student)
            if s.id not in withdrawn
        ),
        examiners=tuple(
            sch.Examiner(
                e.id,
                e.name,
                frozenset(e.subjects),
                round.daily_limit if e.daily_limit is None else e.daily_limit,
                frozenset(open_slots["examiner", e.id]),
                e.submitted_at is not None,
            )
            for e in active(tables.Examiner)
        ),
        rooms=tuple(
            sch.Room(r.id, r.name, frozenset(open_slots["room", r.id])) for r in active(tables.Room)
        ),
        now=datetime.now(UTC),
        notice=timedelta(minutes=round.notice_minutes),
        require_subject=round.require_subject,
    )
    if not (with_fixed and round.live_timetable_id):
        return problem
    live = read_bookings(db, round.live_timetable_id)
    return replace(problem, fixed=tuple(b for b in live if b.pinned or problem.frozen(b)))


# Answers


class MetricsOut(BaseModel):
    scheduled: int
    unscheduled: int
    load: dict[int, int]
    load_spread: int
    examiner_days: int
    last_day: date | None
    moved: int
    proven_best: bool
    solve_ms: int


class TimetableSummary(BaseModel):
    number: int
    status: str
    is_live: bool
    goal: str | None
    created_at: datetime
    published_at: datetime | None
    metrics: MetricsOut


class BookingOut(BaseModel):
    student_id: int
    slot_id: int
    room_id: int
    examiner_ids: list[int]
    pinned: bool
    frozen: bool


class UnscheduledOut(BaseModel):
    student_id: int
    code: str
    message: str
    facts: dict[str, Any]


class ConflictOut(BaseModel):
    code: str
    student_id: int
    message: str
    facts: dict[str, Any]


class MoveOut(BaseModel):
    student_id: int
    kinds: list[str]
    before: BookingOut | None
    after: BookingOut | None


class PinOut(BaseModel):
    student_id: int
    name: str


class TimetableOut(TimetableSummary):
    edit_number: int
    copied_from: int | None
    changes: list[Change]
    released_pins: list[PinOut]
    bookings: list[BookingOut]
    unscheduled: list[UnscheduledOut]
    conflicts: list[ConflictOut]
    moves: list[MoveOut]


class CompareOut(BaseModel):
    a: int
    b: int
    a_metrics: MetricsOut
    b_metrics: MetricsOut
    changes: list[MoveOut]


def summary(round: tables.Round, row: tables.Timetable) -> dict[str, Any]:
    return {
        "number": row.number,
        "status": row.status,
        "is_live": round.live_timetable_id == row.id,
        "goal": row.goal,
        "created_at": row.created_at,
        "published_at": row.published_at,
        "metrics": MetricsOut.model_validate(row.metrics),
    }


def booking_out(problem: sch.Problem, booking: sch.Booking | None) -> BookingOut | None:
    if booking is None:
        return None
    return BookingOut(
        student_id=booking.student_id,
        slot_id=booking.slot_id,
        room_id=booking.room_id,
        examiner_ids=list(booking.examiner_ids),
        pinned=booking.pinned,
        frozen=problem.frozen(booking),
    )


def moves_out(problem: sch.Problem, changes: Iterable[sch.BookingChange]) -> list[MoveOut]:
    return [
        MoveOut(
            student_id=change.student_id,
            kinds=sorted(change.kinds),
            before=booking_out(problem, change.before),
            after=booking_out(problem, change.after),
        )
        for change in changes
    ]


def conflicts_out(conflicts: Iterable[sch.Conflict]) -> list[ConflictOut]:
    return [ConflictOut(**asdict(conflict)) for conflict in conflicts]


def detail(db: Session, round: tables.Round, row: tables.Timetable) -> TimetableOut:
    draft = row.status == "draft"
    problem = load_problem(db, round, changes_of(row) if draft else ())
    bookings = read_bookings(db, row.id)
    moves: list[MoveOut] = []
    copied_from = None
    if row.copied_from_id is not None:
        copied_from = db.scalar(
            select(tables.Timetable.number).where(tables.Timetable.id == row.copied_from_id)
        )
        moves = moves_out(problem, sch.compare(read_bookings(db, row.copied_from_id), bookings))
    pinned_ids = [pin["student_id"] for pin in row.released_pins]
    names = {
        student.id: student.name
        for student in db.execute(
            select(tables.Student.id, tables.Student.name).where(tables.Student.id.in_(pinned_ids))
        )
    }
    unscheduled = db.scalars(
        select(tables.Unscheduled)
        .where(tables.Unscheduled.timetable_id == row.id)
        .order_by(tables.Unscheduled.student_id)
    )
    return TimetableOut(
        **summary(round, row),
        edit_number=row.edit_number,
        copied_from=copied_from,
        changes=changes_of(row),
        released_pins=[PinOut(student_id=sid, name=names.get(sid, "")) for sid in pinned_ids],
        bookings=[b for b in (booking_out(problem, x) for x in bookings) if b],
        unscheduled=[
            UnscheduledOut(student_id=u.student_id, code=u.code, message=u.message, facts=u.facts)
            for u in unscheduled
        ],
        conflicts=conflicts_out(sch.check(problem, bookings)),
        moves=moves,
    )


def write_bookings(
    db: Session, round_id: uuid.UUID, timetable_id: int, bookings: Iterable[sch.Booking]
) -> None:
    placed = list(bookings)
    rows = [
        tables.Booking(
            round_id=round_id,
            timetable_id=timetable_id,
            student_id=b.student_id,
            slot_id=b.slot_id,
            room_id=b.room_id,
            pinned=b.pinned,
        )
        for b in placed
    ]
    db.add_all(rows)
    db.flush()
    db.add_all(
        tables.BookingExaminer(
            booking_id=row.id,
            seat=seat,
            round_id=round_id,
            timetable_id=timetable_id,
            slot_id=b.slot_id,
            examiner_id=examiner_id,
        )
        for row, b in zip(rows, placed, strict=True)
        for seat, examiner_id in enumerate(b.examiner_ids, 1)
    )
    db.flush()


def write_unscheduled(
    db: Session, round_id: uuid.UUID, timetable_id: int, items: Iterable[sch.Unscheduled]
) -> None:
    db.add_all(
        tables.Unscheduled(
            round_id=round_id,
            timetable_id=timetable_id,
            student_id=item.student_id,
            code=item.code,
            message=item.message,
            facts=item.facts,
        )
        for item in items
    )
    db.flush()


def reasons_for(
    problem: sch.Problem,
    bookings: list[sch.Booking],
    previous: dict[int, str],
    removed: set[int],
) -> list[sch.Unscheduled]:
    """Why each active, unbooked student has no viva. Reasons assume no place is free, so after
    a manual edit each student is first checked for a place."""
    booked = {booking.student_id for booking in bookings}
    found: list[sch.Unscheduled] = []
    open_ids: list[int] = []
    for student in problem.students:
        if student.id in booked:
            continue
        if student.id in removed or previous.get(student.id) == "REMOVED_BY_HAND":
            found.append(
                sch.Unscheduled(
                    student.id,
                    "REMOVED_BY_HAND",
                    f"The coordinator took {student.name}'s viva off the timetable.",
                )
            )
        elif places := sch.options(problem, bookings, student.id):
            slot = problem.slot[places[0].slot_id]
            found.append(
                sch.Unscheduled(
                    student.id,
                    "FREE_NOW",
                    f"{student.name} can be placed now, for example on {slot.label}.",
                    {"slot_id": slot.id},
                )
            )
        else:
            open_ids.append(student.id)
    return sorted([*found, *explain(problem, bookings, open_ids)], key=lambda u: u.student_id)


def metrics_json(metrics: sch.Metrics) -> dict[str, Any]:
    return MetricsOut(**asdict(metrics)).model_dump(mode="json")


# Editing and publishing


class PlaceIn(Input):
    student_id: int
    slot_id: int
    room_id: int
    examiner_ids: tuple[int, int]

    @model_validator(mode="after")
    def _two_examiners(self) -> "PlaceIn":
        if self.examiner_ids[0] == self.examiner_ids[1]:
            raise ValueError("Pick two different examiners.")
        return self


class EditIn(Input):
    edit_number: int
    bookings: list[PlaceIn] = []
    remove: list[int] = []


def check_edit(db: Session, round: tables.Round, problem: sch.Problem, body: EditIn) -> None:
    students = [place.student_id for place in body.bookings]
    if len(set(students)) != len(students) or set(students) & set(body.remove):
        raise AppError(
            422,
            "INVALID",
            "Each student can be in the edit only once.",
            {"bookings": "A student is listed twice, or both moved and removed."},
        )
    unknown = []
    for model, wanted in (
        (tables.Student, {*students, *body.remove}),
        (tables.Room, {place.room_id for place in body.bookings}),
        (
            tables.Examiner,
            {eid for place in body.bookings for eid in place.examiner_ids},
        ),
    ):
        known = set(
            db.scalars(select(model.id).where(model.round_id == round.id, model.id.in_(wanted)))
        )
        unknown += [f"{model.__tablename__}: {wanted - known}"] if wanted - known else []
    if unknown or any(place.slot_id not in problem.slot for place in body.bookings):
        raise AppError(
            422,
            "UNKNOWN_ID",
            "The edit names something that isn't in this round.",
            {"bookings": "Unknown id."},
        )


def apply_changes(db: Session, round: tables.Round, changes: Iterable[Change]) -> None:
    for change in changes:
        if isinstance(change, Withdrawn):
            db.execute(
                update(tables.Student)
                .where(tables.Student.round_id == round.id, tables.Student.id == change.student_id)
                .values(active=False)
            )
            continue
        column = getattr(tables.Availability, f"{change.kind}_id")
        query = delete(tables.Availability).where(
            tables.Availability.round_id == round.id, column == change.id
        )
        if not isinstance(change.slot_ids, str):
            query = query.where(tables.Availability.slot_id.in_(change.slot_ids))
        db.execute(query)
    db.flush()
