"""Generate backend/vivagrid/demo_data.json using the real scheduler."""

import json
import random
from datetime import UTC, date, datetime, time, timedelta
from pathlib import Path

from vivagrid.rounds import SlotSettings, build_slots
from vivagrid.scheduling import (
    Examiner,
    Goal,
    Problem,
    Room,
    Slot,
    Student,
    arrange,
    check,
    ist_day,
)

SEED = 20261219
OUT = Path(__file__).resolve().parent.parent / "vivagrid" / "demo_data.json"

SUBJECTS = [
    "Databases",
    "Machine Learning",
    "Computer Networks",
    "Operating Systems",
    "Web Systems",
    "Information Security",
]

ROOMS = [
    {"code": "R01", "name": "Seminar Hall"},
    {"code": "R02", "name": "Lab 2"},
    {"code": "R03", "name": "Lab 5"},
    {"code": "R04", "name": "Room 301"},
]

EXAMINER_NAMES = [
    "Meera Nair",
    "Rajesh Kulkarni",
    "Ananya Chatterjee",
    "Vikramaditya Rao",
    "Harpreet Kaur",
    "Suresh Iyer",
    "Farhan Siddiqui",
    "Deepika Deshmukh",
    "Nabin Borah",
    "Kavita Menon",
    "Prakash Joshi",
    "Lakshmi Subramanian",
]

STUDENT_NAMES = [
    "Aarav Sharma",
    "Diya Nair",
    "Rohan Kulkarni",
    "Ishita Banerjee",
    "Karthik Reddy",
    "Simran Gill",
    "Aditya Iyer",
    "Zoya Khan",
    "Tanvi Deshpande",
    "Arjun Sengupta",
    "Neha Verma",
    "Siddharth Menon",
    "Anjali Joshi",
    "Varun Krishnan",
    "Pooja Patil",
    "Manish Tiwari",
    "Shruti Hegde",
    "Nikhil Agarwal",
    "Ritu Das",
    "Pranav Bhatt",
    "Meghna Pillai",
    "Saurabh Mishra",
    "Kiran Gowda",
    "Aisha Ansari",
    "Devendra Chauhan",
    "Bhavna Solanki",
    "Yashwant More",
    "Pallavi Mukherjee",
    "Gaurav Rathore",
    "Sneha Nambiar",
    "Harshvardhan Gupta",
    "Aditi Parekh",
    "Kunal Kapoor",
    "Nandini Venkataraman",
    "Tushar Jadhav",
    "Shreya Ghosh",
    "Raghavendra Shenoy",
    "Divya Rajagopal",
    "Akash Pandey",
    "Sonal Bhardwaj",
]


def _email_from_name(name: str) -> str:
    parts = [part.lower() for part in name.split()]
    return f"{parts[0]}.{parts[-1]}@example.com"


def _next_monday(today: date) -> date:
    days_ahead = (7 - today.weekday()) % 7
    if days_ahead == 0:
        days_ahead = 7
    return today + timedelta(days=days_ahead)


def main() -> None:
    all_names = EXAMINER_NAMES + STUDENT_NAMES
    if len(set(all_names)) != 52:
        raise RuntimeError(f"Expected 52 unique names, got {len(set(all_names))}.")

    rng = random.Random(SEED)
    first_day = _next_monday(ist_day(datetime.now(UTC)))
    settings = SlotSettings(
        first_day=first_day,
        last_day=first_day + timedelta(days=4),
        day_start=time(10, 0),
        day_end=time(16, 0),
        breaks=(("13:00", "14:00"),),
        viva_minutes=30,
        gap_minutes=0,
    )
    raw_slots = build_slots(settings)
    if len(raw_slots) != 50:
        raise RuntimeError(f"Expected 50 slots, got {len(raw_slots)}.")

    slots = tuple(
        Slot(id=idx, start=start, end=end, day=ist_day(start))
        for idx, (start, end) in enumerate(raw_slots)
    )

    examiner_rows: list[dict[str, object]] = []
    examiners: list[Examiner] = []
    for idx, name in enumerate(EXAMINER_NAMES):
        code = f"EX{idx + 1:02d}"
        primary = SUBJECTS[idx % len(SUBJECTS)]
        secondary = SUBJECTS[(idx + 1 + (idx // len(SUBJECTS))) % len(SUBJECTS)]
        extra = SUBJECTS[(idx + 3) % len(SUBJECTS)] if idx % 3 == 0 else None
        subjects = [primary, secondary] + (
            [extra] if extra and extra not in (primary, secondary) else []
        )
        # Keep slot 49 (Friday 15:30) closed for everyone so one student has NO_COMMON_SLOT.
        open_indices = sorted(slot_idx for slot_idx in range(49) if rng.random() < 0.72)
        # Ensure generous coverage on day 0-4 mornings/afternoons.
        if len(open_indices) < 28:
            extra_slots = rng.sample(
                [s for s in range(49) if s not in open_indices], 28 - len(open_indices)
            )
            open_indices = sorted(open_indices + extra_slots)
        daily_limit = 4 if idx % 4 != 0 else 5
        examiner_rows.append(
            {
                "code": code,
                "name": f"Dr. {name}",
                "subjects": subjects,
                "daily_limit": daily_limit,
                "email": _email_from_name(name),
                "open_slots": open_indices,
            }
        )
        examiners.append(
            Examiner(
                id=idx + 1,
                name=f"Dr. {name}",
                subjects=frozenset(subjects),
                daily_limit=daily_limit,
                open_slots=frozenset(open_indices),
                submitted=True,
            )
        )

    # Guarantee no examiner is open in slot 49 (so student 40 has NO_COMMON_SLOT).
    # Already guaranteed since range(49) excludes 49.

    room_rows: list[dict[str, object]] = []
    rooms: list[Room] = []
    for idx, room in enumerate(ROOMS):
        # All rooms open for all 50 slots.
        open_indices = list(range(50))
        room_rows.append(
            {
                "code": room["code"],
                "name": room["name"],
                "open_slots": open_indices,
            }
        )
        rooms.append(
            Room(
                id=idx + 1,
                name=room["name"],
                open_slots=frozenset(open_indices),
            )
        )

    student_rows: list[dict[str, object]] = []
    students: list[Student] = []
    not_submitted_idx = 38  # 23CS039
    no_common_slot_idx = 39  # 23CS040

    for idx, name in enumerate(STUDENT_NAMES):
        code = f"23CS{idx + 1:03d}"
        subject = SUBJECTS[idx % len(SUBJECTS)]
        guide_idx = idx % len(EXAMINER_NAMES)
        guide_code = f"EX{guide_idx + 1:02d}"

        if idx == not_submitted_idx:
            open_indices: list[int] = []
            submitted = False
        elif idx == no_common_slot_idx:
            # Only open in slot 49, where no examiner is available.
            open_indices = [49]
            submitted = True
        else:
            # Pick 3-4 days, most slots open so every other student schedules cleanly.
            days = sorted(rng.sample(range(5), 4))
            candidates = [d * 10 + p for d in days for p in range(10) if d * 10 + p != 49]
            count = rng.randint(18, 28)
            open_indices = sorted(rng.sample(candidates, min(count, len(candidates))))
            submitted = True

        student_rows.append(
            {
                "code": code,
                "name": name,
                "subject": subject,
                "guide_code": guide_code,
                "email": _email_from_name(name),
                "submitted": submitted,
                "open_slots": open_indices,
            }
        )
        students.append(
            Student(
                id=idx + 1,
                name=name,
                subject=subject,
                guide_id=guide_idx + 1,
                open_slots=frozenset(open_indices),
                submitted=submitted,
            )
        )

    problem = Problem(
        slots=slots,
        students=tuple(students),
        examiners=tuple(examiners),
        rooms=tuple(rooms),
        now=datetime.combine(first_day - timedelta(days=2), time(9, 0), UTC),
        notice=timedelta(hours=6),
        require_subject=True,
    )

    result = arrange(problem, Goal.FAIREST, budget_s=10.0)
    conflicts = check(problem, result.bookings)
    if conflicts:
        raise RuntimeError(f"Generated demo timetable has conflicts: {conflicts}")

    if len(result.unscheduled) != 2:
        raise RuntimeError(
            f"Expected exactly 2 unscheduled students, got {len(result.unscheduled)}: "
            f"{[(u.student_id, u.code) for u in result.unscheduled]}"
        )
    reason_codes = sorted(u.code for u in result.unscheduled)
    if set(reason_codes) != {"NOT_SUBMITTED", "NO_COMMON_SLOT"}:
        raise RuntimeError(f"Expected NOT_SUBMITTED and NO_COMMON_SLOT, got {reason_codes}")

    examiner_code_by_id = {idx + 1: f"EX{idx + 1:02d}" for idx in range(len(EXAMINER_NAMES))}
    room_code_by_id = {idx + 1: room["code"] for idx, room in enumerate(ROOMS)}
    student_code_by_id = {idx + 1: f"23CS{idx + 1:03d}" for idx in range(len(STUDENT_NAMES))}

    bookings_data = [
        {
            "student_code": student_code_by_id[b.student_id],
            "slot_index": b.slot_id,
            "room_code": room_code_by_id[b.room_id],
            "examiner_codes": [examiner_code_by_id[eid] for eid in b.examiner_ids],
        }
        for b in sorted(result.bookings, key=lambda b: (b.slot_id, b.room_id, b.student_id))
    ]

    data = {
        "examiners": examiner_rows,
        "rooms": room_rows,
        "students": student_rows,
        "bookings": bookings_data,
        "proven_best": result.metrics.proven_best,
        "solve_ms": result.metrics.solve_ms,
    }
    OUT.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(
        f"Wrote {OUT}: {len(bookings_data)} scheduled, "
        f"{len(result.unscheduled)} unscheduled ({reason_codes}), "
        f"proven_best={result.metrics.proven_best}, solve_ms={result.metrics.solve_ms}"
    )


if __name__ == "__main__":
    main()
