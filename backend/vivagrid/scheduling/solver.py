"""Generates and repairs timetables with OR-Tools CP-SAT, one stage after another."""

import os
from collections import Counter, defaultdict
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import date
from time import perf_counter
from typing import Any

from vivagrid.scheduling.reasons import explain, has_pair
from vivagrid.scheduling.rules import check, measure, options
from vivagrid.scheduling.types import Booking, Goal, Problem, Student, Timetable

SEED = 7
FIRST_STAGE_S = 5.0
Chosen = dict[int, tuple[int, tuple[int, int]]]  # student id -> slot id, examiner ids
Stage = tuple[bool, Any]  # maximise?, expression


@dataclass
class _Split:
    kept: list[Booking]  # stay exactly as they are; their room, examiners and days are used up
    movable: dict[int, Booking]  # base bookings the solver may change
    released: list[int]  # pinned bookings that had a conflict
    repairing: bool = False
    clean: set[int] = field(default_factory=set)  # movable students with no conflict
    untouched: bool = False  # nothing to repair


def arrange(
    problem: Problem,
    goal: Goal,
    base: Iterable[Booking] | None = None,
    move_nobody_else: bool = False,
    budget_s: float = 10.0,
) -> Timetable:
    began = perf_counter()
    base_list = None if base is None else list(base)
    split = _split(problem, base_list, move_nobody_else)
    if base_list is not None and split.untouched:
        metrics = measure(problem, base_list, base_list, proven_best=True)
        return Timetable(tuple(base_list), (), metrics)

    kept_ids = {booking.student_id for booking in split.kept}
    free = [s for s in problem.students if s.id not in kept_ids and s.submitted]
    free_ids = {s.id for s in free}
    start = [split.movable[sid] for sid in split.clean if sid in free_ids]
    hint = _greedy(problem, [*split.kept, *start], free)
    chosen, proven = _solve(problem, goal, free, split, hint, budget_s)

    bookings = [*split.kept, *_assign_rooms(problem, chosen, split)]
    for student in free:
        if student.id in chosen:
            continue
        found = options(problem, bookings, student.id)
        if found := [b for b in found if not problem.frozen(b)]:
            bookings.append(found[0])
    booked = {booking.student_id for booking in bookings}
    missing = [s.id for s in problem.students if s.id not in booked]
    bookings.sort(key=lambda b: (problem.slot[b.slot_id].start, b.room_id, b.student_id))
    solve_ms = round((perf_counter() - began) * 1000)
    metrics = measure(problem, bookings, base_list, proven_best=proven, solve_ms=solve_ms)
    return Timetable(
        tuple(bookings), explain(problem, bookings, missing), metrics, tuple(split.released)
    )


def _split(problem: Problem, base: list[Booking] | None, hold_clean: bool) -> _Split:
    """Sort the base into what stays, what may move, and what is dropped."""
    pool = [*problem.fixed, *(base or [])]
    frozen: dict[tuple[int, int], Booking] = {}
    for booking in pool:
        if problem.frozen(booking):
            frozen.setdefault((booking.student_id, booking.slot_id), booking)
    frozen_ids = {sid for sid, _ in frozen}
    soft: dict[int, Booking] = {}  # pinned, or fixed for a fresh run
    for booking in [*problem.fixed, *(b for b in pool if b.pinned)]:
        if booking.student_id not in frozen_ids and not problem.frozen(booking):
            soft.setdefault(booking.student_id, booking)

    bad = {c.student_id for c in check(problem, [*frozen.values(), *soft.values()])}
    kept = [*frozen.values(), *(b for sid, b in soft.items() if sid not in bad)]
    released = [sid for sid in soft if sid in bad and sid in problem.student]
    if base is None:
        return _Split(kept, {}, released)

    kept_ids = {b.student_id for b in kept}
    movable: dict[int, Booking] = {}
    for booking in base:
        if booking.student_id not in kept_ids and booking.student_id in problem.student:
            movable.setdefault(booking.student_id, booking)
    conflicted = {c.student_id for c in check(problem, base)}
    counts = Counter(b.student_id for b in base)
    untouched = (
        conflicted <= frozen_ids
        and max(counts.values(), default=0) <= 1
        and all(s.id in counts for s in problem.students)
    )
    clean = {sid for sid in movable if sid not in conflicted}
    if hold_clean:
        kept += [movable.pop(sid) for sid in clean]
        clean = set()
    return _Split(kept, movable, released, True, clean, untouched)


@dataclass
class _Use:
    """What the kept bookings already use up."""

    rooms: set[tuple[int, int]] = field(default_factory=set)
    busy: defaultdict[int, set[int]] = field(default_factory=lambda: defaultdict(set))
    days: Counter[tuple[int, date]] = field(default_factory=Counter)
    load: Counter[int] = field(default_factory=Counter)

    @classmethod
    def of(cls, problem: Problem, kept: list[Booking]) -> "_Use":
        use = cls()
        for booking in kept:
            day = problem.slot[booking.slot_id].day
            use.rooms.add((booking.slot_id, booking.room_id))
            for eid in set(booking.examiner_ids):
                use.busy[booking.slot_id].add(eid)
                use.days[eid, day] += 1
                use.load[eid] += 1
        return use

    def open_rooms(self, problem: Problem, slot_id: int) -> list[int]:
        return [
            room.id
            for room in problem.rooms
            if slot_id in room.open_slots and (slot_id, room.id) not in self.rooms
        ]


def _greedy(problem: Problem, start: list[Booking], students: list[Student]) -> list[Booking]:
    """A quick valid timetable for the solver to start from: fewest possible slots first."""
    current = list(start)

    def choices(student: Student) -> list[Booking]:
        return [b for b in options(problem, current, student.id) if not problem.frozen(b)]

    booked = {b.student_id for b in current}
    for student in sorted(
        (s for s in students if s.id not in booked), key=lambda s: len(choices(s))
    ):
        if found := choices(student):
            current.append(found[0])
    return current


def _solve(
    problem: Problem,
    goal: Goal,
    free: list[Student],
    split: _Split,
    hint: list[Booking],
    budget_s: float,
) -> tuple[Chosen, bool]:
    free_ids = {s.id for s in free}
    chosen: Chosen = {
        b.student_id: (b.slot_id, b.examiner_ids) for b in hint if b.student_id in free_ids
    }
    model = _Model(problem, free, _Use.of(problem, split.kept))
    if not model.y:
        return chosen, True
    stages = model.stages(goal, split)
    deadline = perf_counter() + budget_s
    cp = model.cp
    solver = cp.CpSolver()
    solver.parameters.random_seed = SEED
    solver.parameters.num_workers = min(8, os.cpu_count() or 1)
    proven = True
    for i, (maximize, expr) in enumerate(stages):
        left = deadline - perf_counter()
        if left <= 0.05:
            return chosen, False
        solver.parameters.max_time_in_seconds = (
            min(FIRST_STAGE_S, left / 2) if i == 0 else left / (len(stages) - i)
        )
        model.hint(chosen)
        model.cm.clear_objective()
        (model.cm.maximize if maximize else model.cm.minimize)(expr)
        status = solver.solve(model.cm)
        if status not in (cp.OPTIMAL, cp.FEASIBLE):
            return chosen, False
        proven = proven and status == cp.OPTIMAL
        chosen = model.read(solver)
        value = round(solver.value(expr))
        model.cm.add(expr >= value if maximize else expr <= value)
    return chosen, proven


class _Model:
    """The CP-SAT model: y[s,t] = student s is examined in slot t, z[s,e,t] = examiner e does it."""

    def __init__(self, problem: Problem, free: list[Student], use: _Use) -> None:
        from ortools.sat.python import cp_model

        self.cp = cp_model
        self.cm = cp_model.CpModel()
        self.problem, self.use = problem, use
        edge = problem.now + problem.notice
        self.slots = [s for s in problem.slots if s.start > edge]
        self.y: dict[tuple[int, int], Any] = {}
        self.on: dict[tuple[int, int], list[tuple[int, Any]]] = {}
        self.by_student: dict[int, list[Any]] = defaultdict(list)
        self.by_slot: dict[int, list[Any]] = defaultdict(list)
        self.by_day: dict[tuple[int, date], list[Any]] = defaultdict(list)
        self.by_examiner: dict[int, list[Any]] = defaultdict(list)
        self._build(free)

    def _build(self, free: list[Student]) -> None:
        problem, use, cm = self.problem, self.use, self.cm
        cap = {s.id: len(use.open_rooms(problem, s.id)) for s in self.slots}
        pool = {
            s.id: [
                e
                for e in problem.examiners
                if s.id in e.open_slots
                and e.id not in use.busy[s.id]
                and use.days[e.id, s.day] < e.daily_limit
            ]
            for s in self.slots
        }
        by_seat: dict[tuple[int, int], list[Any]] = defaultdict(list)
        for student in free:
            for slot in self.slots:
                if slot.id not in student.open_slots or cap[slot.id] == 0:
                    continue
                seats = [e for e in pool[slot.id] if e.id != student.guide_id]
                if not has_pair(problem, student, seats):
                    continue
                yv = self.y[student.id, slot.id] = cm.new_bool_var("")
                members = [(e, cm.new_bool_var("")) for e in seats]
                self.on[student.id, slot.id] = [(e.id, zv) for e, zv in members]
                cm.add(sum(zv for _, zv in members) == 2 * yv)
                if problem.require_subject:
                    cm.add(sum(zv for e, zv in members if e.covers(student.subject)) >= yv)
                self.by_student[student.id].append(yv)
                self.by_slot[slot.id].append(yv)
                for e, zv in members:
                    by_seat[e.id, slot.id].append(zv)
                    self.by_day[e.id, slot.day].append(zv)
                    self.by_examiner[e.id].append(zv)

        for ys in self.by_student.values():
            cm.add(sum(ys) <= 1)
        for slot_id, ys in self.by_slot.items():
            if len(ys) > cap[slot_id]:
                cm.add(sum(ys) <= cap[slot_id])
        for zs in by_seat.values():
            if len(zs) > 1:
                cm.add(sum(zs) <= 1)
        for (eid, day), zs in self.by_day.items():
            left = problem.examiner[eid].daily_limit - use.days[eid, day]
            if len(zs) > left:
                cm.add(sum(zs) <= left)

    def hint(self, chosen: Chosen) -> None:
        self.cm.clear_hints()
        for (sid, tid), yv in self.y.items():
            slot_id, pair = chosen.get(sid, (None, ()))
            here = slot_id == tid
            self.cm.add_hint(yv, int(here))
            for eid, zv in self.on[sid, tid]:
                self.cm.add_hint(zv, int(here and eid in pair))

    def read(self, solver: Any) -> Chosen:
        chosen: Chosen = {}
        for (sid, tid), yv in self.y.items():
            if solver.boolean_value(yv):
                first, second = (eid for eid, zv in self.on[sid, tid] if solver.boolean_value(zv))
                chosen[sid] = (tid, (first, second))
        return chosen

    def stages(self, goal: Goal, split: _Split) -> list[Stage]:
        stages: list[Stage] = []
        if split.repairing:
            stages += self._repair(split)
        else:
            stages.append((True, sum(self.y.values())))
            if goal is Goal.FEWEST_DAYS:
                stages.append((False, self._days_worked()))
            elif goal is Goal.EARLIEST:
                stages += self._earliest()
        stages.append((False, self._unfairness()))
        return stages

    def _unfairness(self) -> Any:
        """An examiner's k-th viva costs 2k - 1, so an examiner with n vivas costs n squared."""
        squares = []
        for eid, zs in self.by_examiner.items():
            top = len(zs) + self.use.load[eid]
            load = self.cm.new_int_var(0, top, "")
            self.cm.add(load == sum(zs) + self.use.load[eid])
            square = self.cm.new_int_var(0, top * top, "")
            self.cm.add_multiplication_equality(square, [load, load])
            squares.append(square)
        return sum(squares)

    def _days_worked(self) -> Any:
        worked = []
        for (eid, day), zs in self.by_day.items():
            if self.use.days[eid, day]:
                continue
            flag = self.cm.new_bool_var("")
            self.cm.add(sum(zs) <= self.problem.examiner[eid].daily_limit * flag)
            worked.append(flag)
        return sum(worked)

    def _earliest(self) -> list[Stage]:
        last = self.cm.new_int_var(0, len(self.slots), "")
        for rank, slot in enumerate(self.slots, start=1):
            ys = self.by_slot.get(slot.id)
            if not ys:
                continue
            used = self.cm.new_bool_var("")
            self.cm.add(sum(ys) <= len(ys) * used)
            self.cm.add(last >= rank * used)
        rank_of = {slot.id: rank for rank, slot in enumerate(self.slots, start=1)}
        total = sum(rank_of[tid] * yv for (_, tid), yv in self.y.items())
        return [(False, last), (False, total)]

    def _repair(self, split: _Split) -> list[Stage]:
        """Keep the most base students booked, then the most vivas unchanged, then prefer the
        cheaper kind of change, then place new students without undoing any of that."""
        cm, y, z_of = self.cm, self.y, self.on
        base = [sid for sid in sorted(split.movable) if sid in self.by_student]
        weight = len(base) + 1
        same: list[Any] = []
        cost: list[Any] = []
        claimed: set[tuple[int, int]] = set()
        for sid in sorted(split.movable):
            old = split.movable[sid]
            claim = (
                old.slot_id,
                old.room_id,
            ) not in claimed and old.room_id in self.use.open_rooms(self.problem, old.slot_id)
            claimed.add((old.slot_id, old.room_id))
            if sid not in self.by_student:
                continue
            keep = y.get((sid, old.slot_id))
            both = None
            pair = sorted(set(old.examiner_ids))
            if keep is not None and len(pair) == 2:
                zs = [zv for eid, zv in z_of[sid, old.slot_id] if eid in pair]
                if len(zs) == 2:
                    both = cm.new_bool_var("")
                    cm.add(both <= zs[0])
                    cm.add(both <= zs[1])
                    cm.add(both >= zs[0] + zs[1] - 1)
            if both is not None and claim:
                same.append(both)
            kept_slot = 0 if keep is None else keep
            cost.append(
                weight * (sum(self.by_student[sid]) - kept_slot)
                + (kept_slot - (0 if both is None else both))
            )
        stages: list[Stage] = []
        if base:
            # One lexicographic stage, so the solver starts from the greedy answer and stays
            # near it: booked first, then unchanged vivas, then the cheaper kind of change.
            per_cost = len(base) * weight + 1
            per_same = len(base) * per_cost + 1
            booked = sum(sum(self.by_student[sid]) for sid in base)
            stages.append((True, per_same * booked + per_cost * sum(same) - sum(cost)))
        new = [sid for sid in self.by_student if sid not in split.movable]
        if new:
            stages.append((True, sum(sum(self.by_student[sid]) for sid in new)))
        return stages


def _assign_rooms(problem: Problem, chosen: Chosen, split: _Split) -> list[Booking]:
    """Slot by slot: a viva keeps its old room if that is open, the rest fill what is left."""
    use = _Use.of(problem, split.kept)
    in_slot: dict[int, list[int]] = defaultdict(list)
    for sid in sorted(chosen):
        in_slot[chosen[sid][0]].append(sid)
    placed = []
    for slot_id, sids in in_slot.items():
        rooms = use.open_rooms(problem, slot_id)
        taken: dict[int, int] = {}
        for sid in sids:
            old = split.movable.get(sid)
            keeps = old and old.slot_id == slot_id and old.room_id in rooms
            if old and keeps and old.room_id not in taken.values():
                taken[sid] = old.room_id
        spare = [room for room in rooms if room not in taken.values()]
        for sid in sids:
            room = taken[sid] if sid in taken else spare.pop(0)
            placed.append(Booking(sid, slot_id, room, chosen[sid][1]))
    return placed
