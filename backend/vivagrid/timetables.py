"""Timetables: generate, repair, edit, undo, publish."""

import logging
from collections.abc import Iterable, Sequence
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from vivagrid import access, notices, tables
from vivagrid import scheduling as sch
from vivagrid.database import Db
from vivagrid.errors import AppError, Input
from vivagrid.timetable_data import (
    BookingOut,
    Change,
    CompareOut,
    ConflictOut,
    EditIn,
    MetricsOut,
    TimetableOut,
    TimetableSummary,
    apply_changes,
    booking_out,
    changes_of,
    check_edit,
    check_ids,
    conflicts_out,
    detail,
    load_problem,
    metrics_json,
    moves_out,
    read_bookings,
    reasons_for,
    summary,
    write_bookings,
    write_unscheduled,
)

router = APIRouter(prefix="/api")
log = logging.getLogger("vivagrid")


def live_conflicts(db: Session, round: tables.Round) -> list[sch.Conflict]:
    if round.live_timetable_id is None:
        return []
    return sch.check(load_problem(db, round), read_bookings(db, round.live_timetable_id))


def _get(db: Session, round: tables.Round, number: int, *, lock: bool = False) -> tables.Timetable:
    query = select(tables.Timetable).where(
        tables.Timetable.round_id == round.id, tables.Timetable.number == number
    )
    if lock:
        query = query.with_for_update().execution_options(populate_existing=True)
    found = db.scalars(query).one_or_none()
    if found is not None:
        return found
    if 0 < number <= round.timetable_count:
        raise AppError(
            409,
            "DRAFT_GONE",
            "This draft was discarded, or another timetable was published. Reload the page.",
        )
    raise AppError(404, "TIMETABLE_NOT_FOUND", f"Timetable {number} doesn't exist.")


def _require_draft(timetable: tables.Timetable) -> None:
    if timetable.status != "draft":
        raise AppError(409, "NOT_A_DRAFT", "A published timetable can't be changed.")


def _lock_round(db: Session, round: tables.Round) -> None:
    db.refresh(round, with_for_update=True)


def _store(
    db: Session,
    round: tables.Round,
    *,
    bookings: Sequence[sch.Booking],
    unscheduled: Iterable[sch.Unscheduled],
    metrics: sch.Metrics,
    goal: str | None,
    copied_from_id: int | None,
    live_id: int | None,
    changes: Sequence[Change],
    released: Iterable[int] = (),
) -> tables.Timetable:
    """Saves a new draft. The caller holds the lock on the round."""
    round.timetable_count += 1
    row = tables.Timetable(
        round_id=round.id,
        number=round.timetable_count,
        status="draft",
        goal=goal,
        copied_from_id=copied_from_id,
        live_when_made_id=live_id,
        metrics=metrics_json(metrics),
        changes=[change.model_dump(mode="json") for change in changes],
        released_pins=[{"student_id": sid} for sid in released],
    )
    db.add(row)
    db.flush()
    write_bookings(db, round.id, row.id, bookings)
    write_unscheduled(db, round.id, row.id, unscheduled)
    return row


# Generating and repairing


def _refuse_unsound(problem: sch.Problem, bookings: Sequence[sch.Booking]) -> None:
    """The solver may leave conflicts only on vivas that are frozen."""
    frozen = {b.student_id for b in bookings if problem.frozen(b)}
    bad = [c for c in sch.check(problem, bookings) if c.student_id not in frozen]
    if not bad:
        return
    log.error("solver fault conflicts=%s", [(c.code, c.student_id) for c in bad])
    raise AppError(
        500,
        "SOLVER_FAULT",
        "The solver gave a timetable that breaks a rule, so nothing was saved. "
        "Try again; if it keeps happening, tell the developer.",
    )


def _solve(
    db: Session,
    round: tables.Round,
    *,
    goal: sch.Goal | None,
    base_number: int | None = None,
    changes: Sequence[Change] = (),
    move_nobody_else: bool = False,
) -> tables.Timetable:
    access.limit("solve", str(round.id), 10, 60)
    base = None if base_number is None else _get(db, round, base_number)
    if base is not None and base.status == "draft":
        changes = [*changes_of(base), *changes]
    check_ids(db, round, changes)
    problem = load_problem(db, round, changes, with_fixed=base is None)
    base_bookings = None if base is None else read_bookings(db, base.id)
    live_id = round.live_timetable_id
    if goal is None:
        goal = sch.Goal(base.goal) if base and base.goal else sch.Goal.FAIREST
    db.commit()  # nothing stays open while the solver runs

    result = sch.arrange(problem, goal, base_bookings, move_nobody_else)
    _refuse_unsound(problem, result.bookings)
    _lock_round(db, round)
    if base_number is not None:
        _get(db, round, base_number)  # it may have been discarded while the solver ran
    return _store(
        db,
        round,
        bookings=result.bookings,
        unscheduled=result.unscheduled,
        metrics=result.metrics,
        goal=goal.value,
        copied_from_id=base.id if base else None,
        live_id=live_id,
        changes=changes,
        released=result.released_pins,
    )


class GenerateIn(Input):
    goal: sch.Goal = sch.Goal.FAIREST


class RepairIn(Input):
    base: int
    changes: list[Change] = []
    move_nobody_else: bool = False


@router.get("/rounds/{round_id}/timetables")
def list_timetables(round: access.CurrentRound, db: Db) -> list[TimetableSummary]:
    rows = db.scalars(
        select(tables.Timetable)
        .where(tables.Timetable.round_id == round.id)
        .order_by(tables.Timetable.number.desc())
    )
    return [TimetableSummary(**summary(round, row)) for row in rows]


@router.get("/rounds/{round_id}/timetables/compare")
def compare_timetables(a: int, b: int, round: access.CurrentRound, db: Db) -> CompareOut:
    first, second = _get(db, round, a), _get(db, round, b)
    changes = sch.compare(read_bookings(db, first.id), read_bookings(db, second.id))
    return CompareOut(
        a=a,
        b=b,
        a_metrics=MetricsOut.model_validate(first.metrics),
        b_metrics=MetricsOut.model_validate(second.metrics),
        changes=moves_out(load_problem(db, round), changes),
    )


@router.get("/rounds/{round_id}/timetables/{number}")
def get_timetable(number: int, round: access.CurrentRound, db: Db) -> TimetableOut:
    return detail(db, round, _get(db, round, number))


@router.post("/rounds/{round_id}/timetables/generate")
def generate(body: GenerateIn, round: access.CurrentRound, db: Db) -> TimetableOut:
    return detail(db, round, _solve(db, round, goal=body.goal))


@router.post("/rounds/{round_id}/timetables/repair")
def repair(body: RepairIn, round: access.CurrentRound, db: Db) -> TimetableOut:
    row = _solve(
        db,
        round,
        goal=None,
        base_number=body.base,
        changes=body.changes,
        move_nobody_else=body.move_nobody_else,
    )
    return detail(db, round, row)


@router.get("/rounds/{round_id}/conflicts")
def get_live_conflicts(round: access.CurrentRound, db: Db) -> list[ConflictOut]:
    return conflicts_out(live_conflicts(db, round))


# Undo


@router.post("/rounds/{round_id}/timetables/{number}/undo-to")
def undo_to(number: int, round: access.CurrentRound, db: Db) -> TimetableOut:
    target = _get(db, round, number)
    if target.status != "published":
        raise AppError(409, "NOT_PUBLISHED", "Only a published timetable can be restored.")
    _lock_round(db, round)
    problem = load_problem(db, round)
    live = read_bookings(db, round.live_timetable_id) if round.live_timetable_id else []
    history = [b for b in live if problem.started(b)]  # what already happened never changes
    held = {b.student_id for b in history}
    old = read_bookings(db, target.id)
    bookings = [
        *history,
        *(b for b in old if not problem.started(b) and b.student_id not in held),
    ]
    row = _store(
        db,
        round,
        bookings=bookings,
        unscheduled=reasons_for(problem, bookings, {}, set()),
        metrics=sch.measure(problem, bookings, old),
        goal=target.goal,
        copied_from_id=target.id,
        live_id=round.live_timetable_id,
        changes=[],
    )
    return detail(db, round, row)


# Editing


def _key(conflict: sch.Conflict) -> tuple[Any, ...]:
    """What makes two conflicts the same one before and after an edit."""
    facts, code = conflict.facts, conflict.code
    return (
        code,
        conflict.student_id,
        facts.get("examiner_id"),
        facts.get("room_id"),
        facts.get("slot_id") if code.endswith(("_UNAVAILABLE", "_BUSY")) else None,
        facts.get("day") if code == "DAILY_LIMIT" else None,
    )


def _refuse_started(
    problem: sch.Problem,
    current: Iterable[sch.Booking],
    places: Iterable[sch.Booking],
    touched: set[int],
) -> None:
    started = [b for b in current if b.student_id in touched and problem.started(b)]
    if started or any(problem.started(place) for place in places):
        raise AppError(
            422, "VIVA_STARTED", "A viva that has started can't be moved, added or removed."
        )


@router.put("/rounds/{round_id}/timetables/{number}/bookings")
def edit_bookings(number: int, body: EditIn, round: access.CurrentRound, db: Db) -> TimetableOut:
    row = _get(db, round, number, lock=True)
    _require_draft(row)
    if body.edit_number != row.edit_number:
        raise AppError(
            409, "STALE_EDIT", "This draft changed since you opened it. Reload it and try again."
        )
    problem = load_problem(db, round, changes_of(row))
    check_edit(db, round, problem, body)
    current = read_bookings(db, row.id)
    places = [
        sch.Booking(p.student_id, p.slot_id, p.room_id, p.examiner_ids, True) for p in body.bookings
    ]
    touched = {place.student_id for place in places} | set(body.remove)
    _refuse_started(problem, current, places, touched)

    after = [b for b in current if b.student_id not in touched] + places
    known = {_key(c) for c in sch.check(problem, current)}
    added = [c for c in sch.check(problem, after) if _key(c) not in known]
    if added:
        raise AppError(
            422,
            "NEW_CONFLICT",
            "That edit adds a conflict, so nothing was changed.",
            {"conflicts": [c.model_dump(mode="json") for c in conflicts_out(added)]},
        )

    previous = {
        u.student_id: u.code
        for u in db.execute(
            select(tables.Unscheduled.student_id, tables.Unscheduled.code).where(
                tables.Unscheduled.timetable_id == row.id
            )
        )
    }
    taken_off = {b.student_id for b in current} & set(body.remove)
    # Delete first and flush, so a swap never meets the database's one-per-slot rules.
    db.execute(
        delete(tables.Booking).where(
            tables.Booking.timetable_id == row.id, tables.Booking.student_id.in_(touched)
        ),
        execution_options={"synchronize_session": False},
    )
    db.execute(
        delete(tables.Unscheduled).where(tables.Unscheduled.timetable_id == row.id),
        execution_options={"synchronize_session": False},
    )
    db.flush()
    write_bookings(db, round.id, row.id, places)
    write_unscheduled(db, round.id, row.id, reasons_for(problem, after, previous, taken_off))
    base = read_bookings(db, row.copied_from_id) if row.copied_from_id else None
    row.metrics = metrics_json(sch.measure(problem, after, base))
    row.edit_number += 1
    db.flush()
    return detail(db, round, row)


@router.get("/rounds/{round_id}/timetables/{number}/options/{student_id}")
def get_options(
    number: int, student_id: int, round: access.CurrentRound, db: Db
) -> list[BookingOut]:
    row = _get(db, round, number)
    _require_draft(row)
    problem = load_problem(db, round, changes_of(row))
    places = sch.options(problem, read_bookings(db, row.id), student_id)
    return [out for out in (booking_out(problem, place) for place in places) if out]


# Publishing


def _started_conflicts(
    problem: sch.Problem, changes: Iterable[sch.BookingChange]
) -> list[sch.Conflict]:
    found = []
    for change in changes:
        for booking in (change.before, change.after):
            if booking is None or not problem.started(booking):
                continue
            student = problem.student.get(change.student_id)
            who = f"{student.name}'s" if student else "A student's"
            found.append(
                sch.Conflict(
                    "VIVA_STARTED",
                    change.student_id,
                    f"{who} viva on {problem.slot[booking.slot_id].label} has started, "
                    "so it can't change.",
                    {"slot_id": booking.slot_id},
                )
            )
            break
    return found


def _close_requests(
    db: Session, round: tables.Round, bookings: Iterable[sch.Booking], now: datetime
) -> None:
    placed = list(bookings)
    students = {(b.student_id, b.slot_id) for b in placed}
    examiners = {(eid, b.slot_id) for b in placed for eid in b.examiner_ids}
    open_requests = db.scalars(
        select(tables.Request).where(
            tables.Request.round_id == round.id, tables.Request.status == "open"
        )
    )
    for request in open_requests:
        who = (
            (request.student_id, request.slot_id) in students
            if request.student_id is not None
            else (request.examiner_id, request.slot_id) in examiners
        )
        if not who:
            request.status = "closed"
            request.closed_at = now


@router.post("/rounds/{round_id}/timetables/{number}/publish")
def publish(number: int, round: access.CurrentRound, db: Db) -> TimetableOut:
    _lock_round(db, round)
    row = _get(db, round, number, lock=True)
    if row.status == "published":
        return detail(db, round, row)
    if row.live_when_made_id != round.live_timetable_id:
        raise AppError(
            409,
            "LIVE_CHANGED",
            "Another timetable went live after this draft was made. Repair from the live one.",
        )
    apply_changes(db, round, changes_of(row))
    problem = load_problem(db, round)
    bookings = read_bookings(db, row.id)
    live = read_bookings(db, round.live_timetable_id) if round.live_timetable_id else []
    moves = sch.compare(live, bookings)
    conflicts = [*sch.check(problem, bookings), *_started_conflicts(problem, moves)]
    if conflicts:
        raise AppError(
            422,
            "HAS_CONFLICTS",
            "This timetable has conflicts, so it can't be published. Fix them first.",
            {"conflicts": [c.model_dump(mode="json") for c in conflicts_out(conflicts)]},
        )
    now = datetime.now(UTC)
    row.status = "published"
    row.published_at = now
    round.live_timetable_id = row.id
    notices.write_published_notices(db, round.id, row.id, moves)
    _close_requests(db, round, bookings, now)
    db.execute(
        delete(tables.Timetable).where(
            tables.Timetable.round_id == round.id,
            tables.Timetable.status == "draft",
            tables.Timetable.id != row.id,
        ),
        execution_options={"synchronize_session": False},
    )
    db.flush()
    return detail(db, round, row)


@router.delete("/rounds/{round_id}/timetables/{number}", status_code=204)
def delete_draft(number: int, round: access.CurrentRound, db: Db) -> None:
    row = _get(db, round, number, lock=True)
    _require_draft(row)
    db.execute(
        delete(tables.Timetable).where(tables.Timetable.id == row.id),
        execution_options={"synchronize_session": False},
    )
