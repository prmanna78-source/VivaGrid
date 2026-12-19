"""Times the solver at the sizes a round might have: uv run python scripts/benchmark.py"""

import random
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from vivagrid.scheduling import (  # noqa: E402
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

SIZES = (30, 60, 100, 150)
SUBJECTS = ("Robotics", "Databases", "Networks", "Security", "Vision", "Compilers")
FIRST = datetime(2027, 1, 4, 4, 30, tzinfo=UTC)  # 10:00 IST


def build(students: int, rng: random.Random) -> Problem:
    """Ten slots a day. Students are free in half the slots, examiners in 60%, rooms always."""
    slot_count = min(100, max(20, students))
    examiners = min(40, students // 4 + 4)
    rooms = min(10, max(2, students // 15))
    starts = [FIRST + timedelta(days=i // 10, minutes=30 * (i % 10)) for i in range(slot_count)]
    slots = tuple(
        Slot(i + 1, start, start + timedelta(minutes=30), ist_day(start))
        for i, start in enumerate(starts)
    )
    ids = [slot.id for slot in slots]

    def free(share: float) -> frozenset[int]:
        return frozenset(i for i in ids if rng.random() < share)

    return Problem(
        slots=slots,
        students=tuple(
            Student(s, f"Student {s}", rng.choice(SUBJECTS), rng.randint(1, examiners), free(0.5))
            for s in range(1, students + 1)
        ),
        examiners=tuple(
            Examiner(e, f"Dr. {e}", frozenset(rng.sample(SUBJECTS, 2)), 4, free(0.6))
            for e in range(1, examiners + 1)
        ),
        rooms=tuple(Room(r, f"Room {r}", frozenset(ids)) for r in range(1, rooms + 1)),
        now=FIRST - timedelta(days=3),
        notice=timedelta(hours=6),
    )


def main() -> None:
    print("| students | examiners | rooms | slots | time (s) | scheduled | proven best | valid |")
    print("|---|---|---|---|---|---|---|---|")
    for size in SIZES:
        problem = build(size, random.Random(size))
        result = arrange(problem, Goal.FAIREST, budget_s=10.0)
        metrics = result.metrics
        print(
            f"| {size} | {len(problem.examiners)} | {len(problem.rooms)} | {len(problem.slots)} "
            f"| {metrics.solve_ms / 1000:.1f} | {metrics.scheduled}/{size} "
            f"| {'yes' if metrics.proven_best else 'no'} "
            f"| {'yes' if not check(problem, result.bookings) else 'NO'} |",
            flush=True,
        )


if __name__ == "__main__":
    main()
