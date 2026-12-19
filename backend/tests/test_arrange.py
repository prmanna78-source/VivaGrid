import random
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from itertools import combinations

import pytest

from vivagrid.scheduling import (
    Booking,
    Examiner,
    Goal,
    Problem,
    Room,
    Slot,
    Student,
    arrange,
    check,
    compare,
    ist_day,
)
from vivagrid.scheduling import solver as solver_module

MONDAY = datetime(2027, 1, 4, 4, 30, tzinfo=UTC)  # 10:00 IST
SUBJECTS = ("Robotics", "Databases", "Networks")


def make_slots(count: int, per_day: int = 4) -> tuple[Slot, ...]:
    def start(i: int) -> datetime:
        return MONDAY + timedelta(days=i // per_day, minutes=30 * (i % per_day))

    return tuple(
        Slot(i + 1, start(i), start(i) + timedelta(minutes=30), ist_day(start(i)))
        for i in range(count)
    )


def random_round(
    rng: random.Random, students: int, examiners: int, rooms: int, slots: int, density: float
) -> Problem:
    ids = frozenset(range(1, slots + 1))

    def some() -> frozenset[int]:
        return frozenset(i for i in ids if rng.random() < density)

    people = tuple(
        Examiner(
            e,
            f"Dr. {e}",
            frozenset(rng.sample(SUBJECTS, rng.choice([1, 2]))),
            rng.choice([1, 2, 3]),
            some(),
        )
        for e in range(1, examiners + 1)
    )
    return Problem(
        slots=make_slots(slots),
        students=tuple(
            Student(s, f"S{s}", rng.choice(SUBJECTS), rng.randint(1, examiners), some())
            for s in range(1, students + 1)
        ),
        examiners=people,
        rooms=tuple(Room(r, f"Room {r}", some() | {1}) for r in range(1, rooms + 1)),
        now=MONDAY - timedelta(days=3),
        notice=timedelta(hours=6),
        require_subject=rng.random() < 0.7,
    )


def solve(problem: Problem, goal: Goal = Goal.FAIREST, **kwargs):
    return arrange(problem, goal, budget_s=3, **kwargs)


def shape(booking: Booking) -> tuple:
    return booking.slot_id, booking.room_id, frozenset(booking.examiner_ids)


def brute_force(problem: Problem, student_ids: list[int], base: dict[int, Booking] | None = None):
    """The best (booked, -moved) over every valid timetable of these students."""
    slots = [s for s in problem.slots if s.start > problem.now + problem.notice]
    pairs = list(combinations(sorted(problem.examiner), 2))
    options = {
        sid: [
            booking
            for slot in slots
            for room in problem.rooms
            for pair in pairs
            if not check(problem, [booking := Booking(sid, slot.id, room.id, pair)])
        ]
        for sid in student_ids
    }
    best = (-1, 0)

    def walk(i: int, chosen: list[Booking]) -> None:
        nonlocal best
        if len(chosen) + len(student_ids) - i < best[0]:
            return
        if i == len(student_ids):
            moved = sum(shape(b) != shape(base[b.student_id]) for b in chosen) if base else 0
            best = max(best, (len(chosen), -moved))
            return
        walk(i + 1, chosen)
        for booking in options[student_ids[i]]:
            chosen.append(booking)
            if not check(problem, chosen):
                walk(i + 1, chosen)
            chosen.pop()

    walk(0, [])
    return best


def test_random_rounds_obey_every_rule():
    rng = random.Random(1)
    for _ in range(40):
        problem = random_round(
            rng, rng.randint(1, 8), rng.randint(2, 5), rng.randint(1, 2), 8, rng.choice([0.5, 0.8])
        )
        for goal in Goal:
            timetable = solve(problem, goal)
            assert check(problem, timetable.bookings) == []
            assert timetable.metrics.scheduled + timetable.metrics.unscheduled == len(
                problem.students
            )


def test_generating_schedules_as_many_as_possible():
    rng = random.Random(2)
    for _ in range(15):
        problem = random_round(rng, rng.randint(3, 4), 4, rng.randint(1, 2), 4, 0.7)
        best, _ = brute_force(problem, [s.id for s in problem.students])
        assert solve(problem).metrics.scheduled == best


def perturb(rng: random.Random, problem: Problem, bookings: tuple[Booking, ...]) -> Problem:
    booking = rng.choice(bookings)
    kind = rng.choice(["room", "examiner", "student", "limit"])
    if kind == "room":
        rooms = tuple(
            replace(r, open_slots=r.open_slots - {booking.slot_id})
            if r.id == booking.room_id
            else r
            for r in problem.rooms
        )
        return replace(problem, rooms=rooms)
    if kind == "examiner":
        gone = rng.choice(booking.examiner_ids)
        people = tuple(
            replace(e, open_slots=e.open_slots - {booking.slot_id}) if e.id == gone else e
            for e in problem.examiners
        )
        return replace(problem, examiners=people)
    if kind == "student":
        students = tuple(
            replace(s, open_slots=s.open_slots - {booking.slot_id})
            if s.id == booking.student_id
            else s
            for s in problem.students
        )
        return replace(problem, students=students)
    tight = booking.examiner_ids[0]
    people = tuple(replace(e, daily_limit=1) if e.id == tight else e for e in problem.examiners)
    return replace(problem, examiners=people)


def test_repair_moves_the_fewest_bookings():
    rng = random.Random(3)
    checked = 0
    while checked < 15:
        problem = random_round(rng, rng.randint(3, 4), 4, rng.randint(1, 2), 4, 0.8)
        base = solve(problem).bookings
        if not base:
            continue
        broken = perturb(rng, problem, base)
        by_student = {b.student_id: b for b in base}
        best_booked, best_moved = brute_force(broken, list(by_student), by_student)
        result = solve(broken, base=base)
        kept = [b for b in result.bookings if b.student_id in by_student]
        assert check(broken, result.bookings) == []
        assert (len(kept), -result.metrics.moved) == (best_booked, best_moved)
        checked += 1


def fixed_round() -> Problem:
    all_slots = frozenset(range(1, 9))
    return Problem(
        slots=make_slots(8),
        students=tuple(
            Student(s, f"S{s}", "Robotics", guide_id=5, open_slots=all_slots) for s in (1, 2, 3)
        ),
        examiners=tuple(
            Examiner(e, f"Dr. {e}", frozenset({"Robotics"}), 4, all_slots) for e in (1, 2, 3, 4, 5)
        ),
        rooms=(Room(1, "Lab 1", all_slots), Room(2, "Lab 2", all_slots)),
        now=MONDAY - timedelta(days=3),
        notice=timedelta(hours=6),
    )


def test_repair_with_nothing_wrong_returns_the_base_without_solving(monkeypatch):
    problem = fixed_round()
    base = solve(problem).bookings
    monkeypatch.setattr(solver_module, "_solve", lambda *a, **k: pytest.fail("solver ran"))
    result = arrange(problem, Goal.FAIREST, base=base)
    assert result.bookings == base
    assert result.metrics.moved == 0


def test_pinned_and_frozen_bookings_stay():
    problem = fixed_round()
    # Slots 1 to 4 start within the notice period, so vivas there are frozen.
    soon = replace(problem, now=problem.slots[0].start - timedelta(hours=1))
    first = Booking(3, 1, 1, (1, 2))
    clashing = Booking(2, 1, 1, (3, 4))  # the same room and slot as `first`
    pinned = Booking(1, 5, 2, (1, 2), pinned=True)
    result = arrange(soon, Goal.FAIREST, base=[first, clashing, pinned], budget_s=3)
    assert {first, clashing, pinned} == set(result.bookings)
    assert {c.code for c in check(soon, result.bookings)} == {"ROOM_BUSY"}


def test_pinned_with_a_conflict_is_released_and_listed():
    problem = fixed_round()
    base = solve(problem).bookings
    pinned = replace(base[0], pinned=True)
    people = tuple(
        replace(e, open_slots=e.open_slots - {pinned.slot_id})
        if e.id == pinned.examiner_ids[0]
        else e
        for e in problem.examiners
    )
    broken = replace(problem, examiners=people)
    kept = arrange(problem, Goal.FAIREST, base=[pinned, *base[1:]], budget_s=3)
    assert pinned in kept.bookings
    assert kept.released_pins == ()
    result = arrange(broken, Goal.FAIREST, base=[pinned, *base[1:]], budget_s=3)
    assert result.released_pins == (pinned.student_id,)
    assert check(broken, result.bookings) == []


def test_withdrawn_students_and_started_vivas():
    problem = fixed_round()
    base = list(solve(problem).bookings)
    gone = replace(problem, students=problem.students[1:])
    result = arrange(gone, Goal.FAIREST, base=base, budget_s=3)
    assert 1 not in {b.student_id for b in result.bookings}
    assert result.unscheduled == ()
    assert result.metrics.moved == 0

    later = max(base, key=lambda b: problem.slot[b.slot_id].start)
    started = replace(problem, now=problem.slot[later.slot_id].start + timedelta(minutes=5))
    kept = arrange(started, Goal.FAIREST, base=[later], budget_s=3)
    assert later in kept.bookings
    assert [b.student_id for b in kept.bookings].count(later.student_id) == 1
    withdrawn = replace(
        started, students=tuple(s for s in started.students if s.id != later.student_id)
    )
    assert later in arrange(withdrawn, Goal.FAIREST, base=[later], budget_s=3).bookings


def test_move_nobody_else_and_room_closing():
    problem = fixed_round()
    base = solve(problem).bookings
    target = base[0]
    people = tuple(
        replace(e, open_slots=e.open_slots - {target.slot_id})
        if e.id == target.examiner_ids[0]
        else e
        for e in problem.examiners
    )
    broken = replace(problem, examiners=people)
    result = solve(broken, base=base, move_nobody_else=True)
    changed = {c.student_id for c in compare(base, result.bookings)}
    assert changed <= {c.student_id for c in check(broken, base)}
    assert target.student_id in changed

    rooms = tuple(
        replace(r, open_slots=r.open_slots - {target.slot_id}) if r.id == target.room_id else r
        for r in problem.rooms
    )
    closed = solve(replace(problem, rooms=rooms), base=base)
    (change,) = compare(base, closed.bookings)
    assert change.kinds == {"room"}
    assert closed.metrics.moved == 1


def test_fairness_spreads_vivas_evenly():
    slots = frozenset(range(1, 9))
    problem = Problem(
        slots=make_slots(8),
        students=tuple(Student(s, f"S{s}", "Any", 5, slots) for s in range(1, 9)),
        examiners=(
            *(Examiner(e, f"Dr. {e}", frozenset({"Any"}), 4, slots) for e in range(1, 5)),
            Examiner(5, "Dr. Guide", frozenset(), 4, frozenset()),
        ),
        rooms=(Room(1, "Lab 1", slots), Room(2, "Lab 2", slots)),
        now=MONDAY - timedelta(days=3),
        notice=timedelta(hours=6),
    )
    timetable = solve(problem)
    assert timetable.metrics.scheduled == 8
    assert [timetable.metrics.load[e] for e in (1, 2, 3, 4)] == [4, 4, 4, 4]


def lone(problem: Problem, count: int = 1):
    result = solve(problem)
    assert len(result.unscheduled) == count
    return result.unscheduled[0]


def tiny(**changes) -> Problem:
    slots = frozenset({1, 2, 3, 4})
    base = Problem(
        slots=make_slots(4),
        students=(Student(1, "Asha", "Robotics", 4, slots),),
        examiners=(
            Examiner(1, "Dr. Rao", frozenset({"Robotics"}), 4, slots),
            Examiner(2, "Dr. Iyer", frozenset({"Databases"}), 4, slots),
            Examiner(3, "Dr. Sen", frozenset({"Robotics"}), 4, slots),
            Examiner(4, "Dr. Das", frozenset({"Robotics"}), 4, slots),
        ),
        rooms=(Room(1, "Lab 1", slots),),
        now=MONDAY - timedelta(days=3),
        notice=timedelta(hours=6),
    )
    return replace(base, **changes)


def swap(items, id, **changes):
    return tuple(replace(item, **changes) if item.id == id else item for item in items)


def test_reason_not_submitted():
    problem = tiny(students=(Student(1, "Asha", "Robotics", 4, frozenset(), submitted=False),))
    reason = lone(problem)
    assert (reason.code, reason.message) == (
        "NOT_SUBMITTED",
        "Asha hasn't entered any availability.",
    )


def test_reason_no_subject_examiner():
    people = tuple(
        replace(e, subjects=frozenset({"Databases"})) if e.id < 4 else e for e in tiny().examiners
    )
    reason = lone(tiny(examiners=people))
    assert reason.code == "NO_SUBJECT_EXAMINER"
    assert reason.message == "No examiner covers Robotics, other than Asha's guide."


def test_reason_too_few_examiners():
    problem = tiny(examiners=tiny().examiners[2:], require_subject=False)
    reason = lone(problem)
    assert reason.code == "TOO_FEW_EXAMINERS"
    assert reason.message == "Only one examiner is allowed to take this viva."


def test_reason_no_common_slot():
    people = swap(tiny().examiners, 1, open_slots=frozenset({1, 2}))
    people = swap(people, 2, open_slots=frozenset({3, 4}))
    people = swap(people, 3, open_slots=frozenset())
    reason = lone(tiny(examiners=people))
    assert reason.code == "NO_COMMON_SLOT"
    assert reason.message == (
        "Two suitable examiners are never free when Asha is. "
        "Closest: Mon 4 Jan, 10:00, where only Dr. Rao is free."
    )


def test_reason_no_room():
    problem = tiny(
        students=(Student(1, "Asha", "Robotics", 4, frozenset({1})),),
        rooms=(Room(1, "Lab 1", frozenset({2})),),
    )
    reason = lone(problem)
    assert reason.code == "NO_ROOM"
    assert reason.message == "Examiners are free on Mon 4 Jan, 10:00, but no room is open then."


def two_students(**changes) -> Problem:
    both = (
        Student(1, "Asha", "Robotics", 4, frozenset({1, 2})),
        Student(2, "Bilal", "Robotics", 4, frozenset({1, 2})),
    )
    return tiny(**{"students": both, **changes})


def test_reason_daily_limit():
    people = tuple(
        replace(e, daily_limit=1, open_slots=frozenset({1, 2}))
        if e.id in (1, 2)
        else replace(e, open_slots=frozenset())
        for e in tiny().examiners
    )
    reason = lone(two_students(examiners=people))
    assert reason.code == "DAILY_LIMIT"
    assert reason.message == (
        "Suitable examiners are free on Monday, "
        "but Dr. Rao and Dr. Iyer have reached the limit of 1."
    )


def test_reason_slots_taken():
    one_slot = tuple(replace(s, open_slots=frozenset({1})) for s in two_students().students)
    reason = lone(two_students(students=one_slot))
    assert reason.code == "SLOTS_TAKEN"
    assert (
        reason.message
        == "Every slot that works for "
        + ("Asha" if reason.student_id == 1 else "Bilal")
        + " is held by other vivas."
    )
    assert reason.facts["slots"][0]["blocked_by"]
