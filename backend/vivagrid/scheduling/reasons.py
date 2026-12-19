"""Why a student has no viva. The solver does not explain itself, so each unscheduled student is
checked against the final bookings. The first matching reason wins."""

from collections import Counter
from collections.abc import Callable, Iterable

from vivagrid.scheduling.types import Booking, Examiner, Problem, Slot, Student, Unscheduled

Reply = Callable[..., Unscheduled]


def explain(
    problem: Problem, bookings: Iterable[Booking], student_ids: Iterable[int]
) -> tuple[Unscheduled, ...]:
    bookings = list(bookings)
    return tuple(_reason(problem, bookings, problem.student[sid]) for sid in student_ids)


def _reason(problem: Problem, bookings: list[Booking], student: Student) -> Unscheduled:
    name = student.name

    def reply(code: str, message: str, **facts: object) -> Unscheduled:
        return Unscheduled(student.id, code, message, facts)

    if not student.submitted:
        return reply("NOT_SUBMITTED", f"{name} hasn't entered any availability.")

    others = [e for e in problem.examiners if e.daily_limit > 0 and e.id != student.guide_id]
    if problem.require_subject and not any(e.covers(student.subject) for e in others):
        guide = problem.examiner.get(student.guide_id)
        tail = f", other than {name}'s guide" if guide and guide.covers(student.subject) else ""
        return reply(
            "NO_SUBJECT_EXAMINER",
            f"No examiner covers {student.subject}{tail}.",
            subject=student.subject,
        )
    if len(others) < 2:
        which = "Only one examiner is" if others else "No examiner is"
        return reply("TOO_FEW_EXAMINERS", f"{which} allowed to take this viva.")

    edge = problem.now + problem.notice
    usable = [s for s in problem.slots if s.start > edge and s.id in student.open_slots]
    free_at = {s.id: [e for e in others if s.id in e.open_slots] for s in usable}
    common = [s for s in usable if has_pair(problem, student, free_at[s.id])]
    if not common:
        return _no_common_slot(problem, student, usable, free_at, reply)

    roomy = [s for s in common if any(s.id in room.open_slots for room in problem.rooms)]
    if not roomy:
        more = len(common) - 1
        extra = f" and {more} other time{'s' if more > 1 else ''}" if more else ""
        return reply(
            "NO_ROOM",
            f"Examiners are free on {common[0].label}{extra}, but no room is open then.",
            slot_ids=[s.id for s in common],
        )
    return _blocked(problem, bookings, student, roomy, free_at, reply)


def has_pair(problem: Problem, student: Student, free: list[Examiner]) -> bool:
    """Could two of these examiners take the viva? One must cover the subject if that rule is on."""
    if len(free) < 2:
        return False
    return not problem.require_subject or any(e.covers(student.subject) for e in free)


def _no_common_slot(
    problem: Problem,
    student: Student,
    usable: list[Slot],
    free_at: dict[int, list[Examiner]],
    reply: Reply,
) -> Unscheduled:
    if not usable:
        return reply("NO_COMMON_SLOT", f"{student.name} has no free slot that can still be used.")

    def closeness(slot: Slot) -> tuple[int, int]:
        free = free_at[slot.id]
        covers = any(e.covers(student.subject) for e in free) if problem.require_subject else True
        return min(len(free), 2) + covers, -usable.index(slot)

    best = max(usable, key=closeness)
    free = free_at[best.id]
    message = f"Two suitable examiners are never free when {student.name} is."
    if free:
        names = ", ".join(e.name for e in free)
        if len(free) == 1:
            message += f" Closest: {best.label}, where only {names} is free."
        else:
            message += (
                f" Closest: {best.label}, where {names} are free but none covers {student.subject}."
            )
    return reply("NO_COMMON_SLOT", message, closest_slot_id=best.id if free else None)


def _blocked(
    problem: Problem,
    bookings: list[Booking],
    student: Student,
    slots: list[Slot],
    free_at: dict[int, list[Examiner]],
    reply: Reply,
) -> Unscheduled:
    """Every slot that works on paper is held by something; say what, slot by slot."""
    in_room = {(b.slot_id, b.room_id) for b in bookings}
    busy = {(b.slot_id, eid) for b in bookings for eid in b.examiner_ids}
    per_day = Counter(
        (problem.slot[b.slot_id].day, eid) for b in bookings for eid in set(b.examiner_ids)
    )
    report = []
    limit_only: list[tuple[Slot, list[Examiner]]] = []
    for slot in slots:
        free = free_at[slot.id]
        taken = [e for e in free if (slot.id, e.id) in busy]
        capped = [
            e
            for e in free
            if (slot.id, e.id) not in busy and per_day[slot.day, e.id] >= e.daily_limit
        ]
        room_free = any(
            slot.id in room.open_slots and (slot.id, room.id) not in in_room
            for room in problem.rooms
        )
        blockers = []
        if not room_free:
            blockers.append("every open room is in use")
        blockers += [f"{e.name} is in another viva" for e in taken]
        blockers += [f"{e.name} has reached the daily limit" for e in capped]
        report.append({"slot_id": slot.id, "label": slot.label, "blocked_by": blockers})
        ok = [e for e in free if e not in taken and e not in capped]
        without_limits = [e for e in free if e not in taken]
        if (
            room_free
            and capped
            and not has_pair(problem, student, ok)
            and has_pair(problem, student, without_limits)
        ):
            limit_only.append((slot, capped))

    if limit_only:
        slot, capped = limit_only[0]
        names = " and ".join(e.name for e in capped)
        verb = "has" if len(capped) == 1 else "have"
        limits = {e.daily_limit for e in capped}
        limit = f"the limit of {limits.pop()}" if len(limits) == 1 else "their daily limit"
        return reply(
            "DAILY_LIMIT",
            f"Suitable examiners are free on {slot.day:%A}, but {names} {verb} reached {limit}.",
            slots=report,
        )
    return reply(
        "SLOTS_TAKEN",
        f"Every slot that works for {student.name} is held by other vivas.",
        slots=report,
    )
