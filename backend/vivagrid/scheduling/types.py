from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from enum import StrEnum
from functools import cached_property
from typing import Any
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")


def ist_day(moment: datetime) -> date:
    return moment.astimezone(IST).date()


def subject_key(subject: str) -> str:
    return " ".join(subject.split()).casefold()


class Goal(StrEnum):
    FAIREST = "fairest"
    FEWEST_DAYS = "fewest_days"
    EARLIEST = "earliest"


@dataclass(frozen=True)
class Slot:
    id: int
    start: datetime
    end: datetime
    day: date  # in IST, see ist_day

    @property
    def label(self) -> str:
        local = self.start.astimezone(IST)
        return f"{local:%a} {local.day} {local:%b}, {local:%H:%M}"


@dataclass(frozen=True)
class Student:
    id: int
    name: str
    subject: str
    guide_id: int
    open_slots: frozenset[int]
    submitted: bool = True


@dataclass(frozen=True)
class Examiner:
    id: int
    name: str
    subjects: frozenset[str]
    daily_limit: int
    open_slots: frozenset[int]
    submitted: bool = True

    @cached_property
    def subject_keys(self) -> frozenset[str]:
        return frozenset(subject_key(subject) for subject in self.subjects)

    def covers(self, subject: str) -> bool:
        return subject_key(subject) in self.subject_keys


@dataclass(frozen=True)
class Room:
    id: int
    name: str
    open_slots: frozenset[int]


@dataclass(frozen=True)
class Booking:
    student_id: int
    slot_id: int
    room_id: int
    examiner_ids: tuple[int, int]
    pinned: bool = False


@dataclass(frozen=True)
class Problem:
    """A snapshot of one round. Only active people and rooms are in it."""

    slots: tuple[Slot, ...]
    students: tuple[Student, ...]
    examiners: tuple[Examiner, ...]
    rooms: tuple[Room, ...]
    now: datetime
    notice: timedelta
    require_subject: bool = True
    fixed: tuple[Booking, ...] = ()  # bookings a fresh run must keep

    @cached_property
    def slot(self) -> dict[int, Slot]:
        return {slot.id: slot for slot in self.slots}

    @cached_property
    def student(self) -> dict[int, Student]:
        return {student.id: student for student in self.students}

    @cached_property
    def examiner(self) -> dict[int, Examiner]:
        return {examiner.id: examiner for examiner in self.examiners}

    @cached_property
    def room(self) -> dict[int, Room]:
        return {room.id: room for room in self.rooms}

    def started(self, booking: Booking) -> bool:
        return self.slot[booking.slot_id].start <= self.now

    def frozen(self, booking: Booking) -> bool:
        return self.slot[booking.slot_id].start <= self.now + self.notice


@dataclass(frozen=True)
class Conflict:
    code: str
    student_id: int
    message: str
    facts: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class Unscheduled:
    student_id: int
    code: str
    message: str
    facts: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class Metrics:
    scheduled: int
    unscheduled: int
    load: dict[int, int]  # vivas per examiner id, zero included
    load_spread: int
    examiner_days: int
    last_day: date | None
    moved: int
    proven_best: bool
    solve_ms: int


@dataclass(frozen=True)
class Timetable:
    bookings: tuple[Booking, ...]
    unscheduled: tuple[Unscheduled, ...]
    metrics: Metrics
    released_pins: tuple[int, ...] = ()  # student ids whose pinned booking had a conflict


@dataclass(frozen=True)
class BookingChange:
    student_id: int
    before: Booking | None
    after: Booking | None
    kinds: frozenset[str]  # new, removed, time, room, examiner
