from dataclasses import replace
from datetime import UTC, datetime, timedelta

import pytest

from vivagrid.scheduling import (
    Booking,
    Examiner,
    Problem,
    Room,
    Slot,
    Student,
    check,
    compare,
    ist_day,
    options,
)

MONDAY = datetime(2027, 1, 4, 4, 30, tzinfo=UTC)  # 10:00 IST
ALL = frozenset({1, 2, 3, 4})


def slot(id: int, start: datetime) -> Slot:
    return Slot(id, start, start + timedelta(minutes=30), ist_day(start))


def make_problem(**changes) -> Problem:
    problem = Problem(
        slots=(
            slot(1, MONDAY),
            slot(2, MONDAY + timedelta(minutes=30)),
            slot(3, MONDAY + timedelta(days=1)),
            slot(4, MONDAY + timedelta(days=1, minutes=30)),
        ),
        students=(
            Student(1, "Asha", "Robotics", guide_id=4, open_slots=ALL),
            Student(2, "Bilal", "Databases", guide_id=4, open_slots=ALL),
        ),
        examiners=(
            Examiner(1, "Dr. Rao", frozenset({"robotics"}), 4, ALL),
            Examiner(2, "Dr. Iyer", frozenset({"Databases"}), 4, ALL),
            Examiner(3, "Dr. Sen", frozenset({"Databases"}), 4, ALL),
            Examiner(4, "Dr. Das", frozenset({"Robotics"}), 4, ALL),
        ),
        rooms=(Room(1, "Lab 1", ALL), Room(2, "Lab 2", ALL)),
        now=MONDAY - timedelta(days=3),
        notice=timedelta(hours=6),
    )
    return replace(problem, **changes)


def edit(items, id, **changes):
    return tuple(replace(item, **changes) if item.id == id else item for item in items)


ASHA = Booking(1, 1, 1, (1, 2))
BILAL = Booking(2, 2, 1, (2, 3))
BASE = make_problem()

BROKEN = {
    "STUDENT_TWICE": (BASE, [ASHA, replace(ASHA, slot_id=2)]),
    "SAME_EXAMINER_TWICE": (BASE, [replace(ASHA, examiner_ids=(1, 1))]),
    "ROOM_BUSY": (
        make_problem(
            examiners=(*BASE.examiners, Examiner(5, "Dr. Roy", frozenset({"Databases"}), 4, ALL))
        ),
        [ASHA, replace(BILAL, slot_id=1, examiner_ids=(3, 5))],
    ),
    "EXAMINER_BUSY": (BASE, [ASHA, replace(BILAL, slot_id=1, room_id=2)]),
    "OWN_GUIDE": (BASE, [replace(ASHA, examiner_ids=(4, 2))]),
    "STUDENT_UNAVAILABLE": (
        make_problem(students=edit(BASE.students, 1, open_slots=frozenset({2}))),
        [ASHA],
    ),
    "EXAMINER_UNAVAILABLE": (
        make_problem(examiners=edit(BASE.examiners, 2, open_slots=frozenset())),
        [ASHA],
    ),
    "ROOM_UNAVAILABLE": (
        make_problem(rooms=edit(BASE.rooms, 1, open_slots=frozenset({2}))),
        [ASHA],
    ),
    "DAILY_LIMIT": (make_problem(examiners=edit(BASE.examiners, 2, daily_limit=1)), [ASHA, BILAL]),
    "NO_SUBJECT_MATCH": (BASE, [replace(ASHA, examiner_ids=(2, 3))]),
    "NOT_ACTIVE": (make_problem(rooms=BASE.rooms[1:]), [ASHA]),
}


@pytest.mark.parametrize("code", BROKEN)
def test_a_broken_rule_is_reported_alone(code):
    problem, bookings = BROKEN[code]
    assert {conflict.code for conflict in check(problem, bookings)} == {code}


@pytest.mark.parametrize("code", BROKEN)
def test_a_started_viva_is_history(code):
    problem, bookings = BROKEN[code]
    later = replace(problem, now=MONDAY + timedelta(hours=2))
    assert check(later, bookings) == []


def test_a_valid_timetable_has_no_conflicts():
    # Covers the passing side of every rule, with "Robotics" matching "robotics".
    assert check(BASE, [ASHA, BILAL]) == []


@pytest.mark.parametrize("missing", ["students", "examiners"])
def test_withdrawn_people_are_not_active(missing):
    problem = make_problem(**{missing: getattr(BASE, missing)[1:]})
    assert {conflict.code for conflict in check(problem, [ASHA])} == {"NOT_ACTIVE"}


def test_started_vivas_still_count_towards_the_day():
    problem = make_problem(
        examiners=edit(BASE.examiners, 2, daily_limit=1), now=MONDAY + timedelta(minutes=5)
    )
    conflicts = check(problem, [ASHA, BILAL])
    assert [(c.code, c.student_id) for c in conflicts] == [("DAILY_LIMIT", 2)]


def test_subjects_ignore_case_and_spaces():
    examiners = edit(BASE.examiners, 1, subjects=frozenset({"  machine   LEARNING "}))
    students = edit(BASE.students, 1, subject="Machine Learning")
    assert check(make_problem(students=students, examiners=examiners), [ASHA]) == []


def test_the_subject_rule_can_be_switched_off():
    problem = make_problem(require_subject=False)
    assert check(problem, [replace(ASHA, examiner_ids=(2, 3))]) == []


def test_making_a_booked_examiner_the_guide_is_a_conflict():
    problem = make_problem(students=edit(BASE.students, 1, guide_id=2))
    assert [conflict.code for conflict in check(problem, [ASHA])] == ["OWN_GUIDE"]


def test_the_daily_limit_counts_the_ist_day():
    early = datetime(2027, 1, 3, 23, 30, tzinfo=UTC)  # Monday 05:00 IST, still Sunday in UTC
    problem = make_problem(
        slots=(slot(1, early), slot(2, MONDAY)),
        examiners=edit(BASE.examiners, 2, daily_limit=1),
    )
    assert {conflict.code for conflict in check(problem, [ASHA, BILAL])} == {"DAILY_LIMIT"}


def test_comparing_a_timetable_with_itself_finds_nothing():
    assert compare([ASHA, BILAL], [BILAL, replace(ASHA, examiner_ids=(2, 1), pinned=True)]) == []


def test_compare_names_what_changed():
    moved = replace(ASHA, slot_id=3, room_id=2, examiner_ids=(1, 3))
    kinds = {c.student_id: c.kinds for c in compare([ASHA, BILAL], [moved])}
    assert kinds == {1: {"time", "room", "examiner"}, 2: {"removed"}}
    assert [c.kinds for c in compare([], [ASHA])] == [{"new"}]


def test_every_option_is_valid_and_keeps_the_examiners_where_it_can():
    spare = Examiner(5, "Dr. Roy", frozenset({"Databases"}), 4, ALL)
    problem = make_problem(examiners=(*BASE.examiners, spare))
    found = options(problem, [ASHA, BILAL], 1)
    assert {place.slot_id for place in found} == ALL
    for place in found:
        assert check(problem, [place, BILAL]) == []
    # Dr. Iyer is with Bilal in slot 2, so only that slot needs somebody else.
    changed = {place.slot_id for place in found if set(place.examiner_ids) != {1, 2}}
    assert changed == {2}


def test_options_skip_the_past_and_withdrawn_students():
    tomorrow = make_problem(now=MONDAY + timedelta(hours=2))
    assert {place.slot_id for place in options(tomorrow, [], 1)} == {3, 4}
    assert options(BASE, [], 99) == []
