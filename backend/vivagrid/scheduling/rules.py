from collections import Counter, defaultdict
from collections.abc import Iterable, Iterator
from itertools import combinations

from vivagrid.scheduling.types import (
    Booking,
    BookingChange,
    Conflict,
    Examiner,
    Metrics,
    Problem,
    Student,
)


def check(problem: Problem, bookings: Iterable[Booking]) -> list[Conflict]:
    """Every rule the bookings break today. Vivas that have started are history, so they only
    count towards other bookings and are never reported themselves."""
    bookings = list(bookings)
    upcoming = [booking for booking in bookings if not problem.started(booking)]
    return [
        *_shared_conflicts(problem, bookings, upcoming),
        *(conflict for booking in upcoming for conflict in _own_conflicts(problem, booking)),
    ]


def _shared_conflicts(
    problem: Problem, bookings: list[Booking], upcoming: list[Booking]
) -> Iterator[Conflict]:
    per_student = Counter(booking.student_id for booking in bookings)
    per_room = Counter((booking.slot_id, booking.room_id) for booking in bookings)
    # A set, so a viva that lists one examiner twice is not also reported as a busy examiner.
    seats = [(booking, eid) for booking in bookings for eid in set(booking.examiner_ids)]
    per_examiner = Counter((booking.slot_id, eid) for booking, eid in seats)
    per_day = Counter((problem.slot[booking.slot_id].day, eid) for booking, eid in seats)

    for student_id in {booking.student_id for booking in upcoming}:
        if per_student[student_id] > 1:
            yield Conflict(
                "STUDENT_TWICE",
                student_id,
                f"{_student_name(problem, student_id)} has more than one viva.",
            )
    for booking in upcoming:
        slot = problem.slot[booking.slot_id]
        if per_room[slot.id, booking.room_id] > 1:
            room = problem.room.get(booking.room_id)
            yield Conflict(
                "ROOM_BUSY",
                booking.student_id,
                f"{room.name if room else 'This room'} has two vivas on {slot.label}.",
                {"slot_id": slot.id, "room_id": booking.room_id},
            )
        for examiner_id in sorted(set(booking.examiner_ids)):
            examiner = problem.examiner.get(examiner_id)
            name = examiner.name if examiner else "An examiner"
            if per_examiner[slot.id, examiner_id] > 1:
                yield Conflict(
                    "EXAMINER_BUSY",
                    booking.student_id,
                    f"{name} is in two vivas on {slot.label}.",
                    {"slot_id": slot.id, "examiner_id": examiner_id},
                )
            count = per_day[slot.day, examiner_id]
            if examiner and count > examiner.daily_limit:
                yield Conflict(
                    "DAILY_LIMIT",
                    booking.student_id,
                    f"{name} has {count} vivas on {slot.day:%A}, over the limit of "
                    f"{examiner.daily_limit}.",
                    {
                        "slot_id": slot.id,
                        "examiner_id": examiner_id,
                        "day": slot.day.isoformat(),
                        "limit": examiner.daily_limit,
                    },
                )


def _own_conflicts(problem: Problem, booking: Booking) -> Iterator[Conflict]:
    """Rules that need nothing but the booking itself."""
    slot = problem.slot[booking.slot_id]
    student = problem.student.get(booking.student_id)
    room = problem.room.get(booking.room_id)
    examiners = [problem.examiner.get(eid) for eid in dict.fromkeys(booking.examiner_ids)]
    student_name = _student_name(problem, booking.student_id)

    def conflict(code: str, message: str, **facts: int) -> Conflict:
        return Conflict(code, booking.student_id, message, {"slot_id": slot.id, **facts})

    if len(examiners) < 2:
        yield conflict(
            "SAME_EXAMINER_TWICE", f"{student_name}'s viva lists the same examiner twice."
        )
    if student is None:
        yield conflict("NOT_ACTIVE", "This student has withdrawn.")
    elif slot.id not in student.open_slots:
        yield conflict("STUDENT_UNAVAILABLE", f"{student.name} is not free on {slot.label}.")
    if room is None:
        yield conflict("NOT_ACTIVE", "This room is no longer in use.", room_id=booking.room_id)
    elif slot.id not in room.open_slots:
        yield conflict(
            "ROOM_UNAVAILABLE", f"{room.name} is closed on {slot.label}.", room_id=room.id
        )
    for examiner_id, examiner in zip(dict.fromkeys(booking.examiner_ids), examiners, strict=True):
        if examiner is None:
            yield conflict(
                "NOT_ACTIVE", "This examiner is no longer active.", examiner_id=examiner_id
            )
            continue
        if slot.id not in examiner.open_slots:
            yield conflict(
                "EXAMINER_UNAVAILABLE",
                f"{examiner.name} is not free on {slot.label}.",
                examiner_id=examiner_id,
            )
        if student and student.guide_id == examiner_id:
            yield conflict(
                "OWN_GUIDE",
                f"{examiner.name} is {student.name}'s guide and can't examine them.",
                examiner_id=examiner_id,
            )
    known = [examiner for examiner in examiners if examiner]
    if (
        problem.require_subject
        and student
        and len(known) == len(examiners)
        and not any(examiner.covers(student.subject) for examiner in known)
    ):
        yield conflict("NO_SUBJECT_MATCH", f"Neither examiner covers {student.subject}.")


def options(problem: Problem, bookings: Iterable[Booking], student_id: int) -> list[Booking]:
    """Every slot and room where this student could go without moving anyone else. Each comes with
    one pair of examiners: the current ones where possible, otherwise those with the least work."""
    student = problem.student.get(student_id)
    if student is None:
        return []
    bookings = list(bookings)
    current = next((b for b in bookings if b.student_id == student_id), None)
    others = [booking for booking in bookings if booking.student_id != student_id]
    busy_rooms = {(booking.slot_id, booking.room_id) for booking in others}
    busy_examiners = {(booking.slot_id, eid) for booking in others for eid in booking.examiner_ids}
    per_day = Counter(
        (problem.slot[booking.slot_id].day, eid)
        for booking in others
        for eid in booking.examiner_ids
    )
    load = Counter(eid for booking in others for eid in booking.examiner_ids)
    keep = set(current.examiner_ids) if current else set()

    found = []
    for slot in problem.slots:
        if slot.start <= problem.now or slot.id not in student.open_slots:
            continue
        rooms = [
            room
            for room in problem.rooms
            if slot.id in room.open_slots and (slot.id, room.id) not in busy_rooms
        ]
        free = [
            examiner
            for examiner in problem.examiners
            if slot.id in examiner.open_slots
            and examiner.id != student.guide_id
            and (slot.id, examiner.id) not in busy_examiners
            and per_day[slot.day, examiner.id] < examiner.daily_limit
        ]
        free.sort(key=lambda examiner: (examiner.id not in keep, load[examiner.id], examiner.id))
        pair = _first_pair(problem, student, free) if rooms else None
        if pair:
            found += [Booking(student_id, slot.id, room.id, pair) for room in rooms]
    return found


def _first_pair(problem: Problem, student: Student, free: list[Examiner]) -> tuple[int, int] | None:
    for first, second in combinations(free, 2):
        if (
            not problem.require_subject
            or first.covers(student.subject)
            or second.covers(student.subject)
        ):
            return first.id, second.id
    return None


def compare(before: Iterable[Booking], after: Iterable[Booking]) -> list[BookingChange]:
    old = {booking.student_id: booking for booking in before}
    new = {booking.student_id: booking for booking in after}
    changes = []
    for student_id in sorted(old.keys() | new.keys()):
        was, now = old.get(student_id), new.get(student_id)
        kinds = _kinds(was, now)
        if kinds:
            changes.append(BookingChange(student_id, was, now, kinds))
    return changes


def _kinds(was: Booking | None, now: Booking | None) -> frozenset[str]:
    if was is None or now is None:
        return frozenset({"new" if was is None else "removed"})
    differs = {
        "time": was.slot_id != now.slot_id,
        "room": was.room_id != now.room_id,
        "examiner": set(was.examiner_ids) != set(now.examiner_ids),
    }
    return frozenset(kind for kind, changed in differs.items() if changed)


def measure(
    problem: Problem,
    bookings: Iterable[Booking],
    base: Iterable[Booking] | None = None,
    *,
    proven_best: bool = False,
    solve_ms: int = 0,
) -> Metrics:
    bookings = list(bookings)
    days: dict[int, set] = defaultdict(set)
    load = {examiner.id: 0 for examiner in problem.examiners if examiner.daily_limit > 0}
    for booking in bookings:
        for examiner_id in booking.examiner_ids:
            load[examiner_id] = load.get(examiner_id, 0) + 1
            days[examiner_id].add(problem.slot[booking.slot_id].day)
    booked = {booking.student_id for booking in bookings}
    moves = [] if base is None else compare(base, bookings)
    return Metrics(
        scheduled=len(booked),
        unscheduled=sum(student.id not in booked for student in problem.students),
        load=load,
        load_spread=max(load.values(), default=0) - min(load.values(), default=0),
        examiner_days=sum(len(worked) for worked in days.values()),
        last_day=max((problem.slot[b.slot_id].day for b in bookings), default=None),
        moved=sum(bool(change.kinds & {"time", "room", "examiner"}) for change in moves),
        proven_best=proven_best,
        solve_ms=solve_ms,
    )


def _student_name(problem: Problem, student_id: int) -> str:
    student = problem.student.get(student_id)
    return student.name if student else "A withdrawn student"
