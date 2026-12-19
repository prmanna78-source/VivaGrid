import uuid
from datetime import date, datetime, time
from typing import Any

from sqlalchemy import (
    ARRAY,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    MetaData,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    metadata = MetaData(
        naming_convention={
            "ix": "ix_%(table_name)s_%(column_0_N_name)s",
            "uq": "uq_%(table_name)s_%(column_0_N_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
            "fk": "fk_%(table_name)s_%(column_0_N_name)s",
            "pk": "pk_%(table_name)s",
        }
    )
    type_annotation_map = {
        str: Text,
        datetime: DateTime(timezone=True),
        dict[str, Any]: JSONB,
        list[dict[str, Any]]: JSONB,
        list[str]: ARRAY(Text),
    }


def _round_key() -> Mapped[uuid.UUID]:
    return mapped_column(ForeignKey("rounds.id", ondelete="CASCADE"))


def _same_round(column: str, table: str) -> ForeignKeyConstraint:
    """A link that can't point into another round."""
    return ForeignKeyConstraint(
        ["round_id", column], [f"{table}.round_id", f"{table}.id"], ondelete="CASCADE"
    )


ONE_PERSON = "num_nonnulls(student_id, examiner_id) = 1"


class Round(Base):
    __tablename__ = "rounds"
    __table_args__ = (
        CheckConstraint("last_day >= first_day", "days_in_order"),
        CheckConstraint("day_end > day_start", "hours_in_order"),
        CheckConstraint("viva_minutes BETWEEN 5 AND 240", "viva_minutes"),
        CheckConstraint("gap_minutes BETWEEN 0 AND 120", "gap_minutes"),
        CheckConstraint("daily_limit BETWEEN 0 AND 20", "daily_limit"),
        CheckConstraint("notice_minutes BETWEEN 0 AND 10080", "notice_minutes"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    name: Mapped[str]
    first_day: Mapped[date]
    last_day: Mapped[date]
    day_start: Mapped[time]  # IST, like day_end and breaks
    day_end: Mapped[time]
    breaks: Mapped[list[dict[str, Any]]] = mapped_column(default=list)  # {"start", "end"}, HH:MM
    viva_minutes: Mapped[int] = mapped_column(default=30)
    gap_minutes: Mapped[int] = mapped_column(default=0)
    daily_limit: Mapped[int] = mapped_column(default=4)
    require_subject: Mapped[bool] = mapped_column(default=True)
    notice_minutes: Mapped[int] = mapped_column(default=360)
    availability_open: Mapped[bool] = mapped_column(default=True)
    live_timetable_id: Mapped[int | None] = mapped_column(
        ForeignKey("timetables.id", ondelete="SET NULL", use_alter=True)
    )
    expires_at: Mapped[datetime | None]  # set on demo rounds only
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())

    @property
    def is_demo(self) -> bool:
        return self.expires_at is not None


class Slot(Base):
    __tablename__ = "slots"
    __table_args__ = (
        UniqueConstraint("round_id", "start_at"),
        UniqueConstraint("round_id", "id"),
        CheckConstraint("end_at > start_at", "in_order"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    round_id: Mapped[uuid.UUID] = _round_key()
    start_at: Mapped[datetime]
    end_at: Mapped[datetime]


class Examiner(Base):
    __tablename__ = "examiners"
    __table_args__ = (
        UniqueConstraint("round_id", "code"),
        UniqueConstraint("round_id", "id"),
        CheckConstraint("cardinality(subjects) > 0", "has_subject"),
        CheckConstraint("daily_limit BETWEEN 0 AND 20", "daily_limit"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    round_id: Mapped[uuid.UUID] = _round_key()
    code: Mapped[str]
    name: Mapped[str]
    subjects: Mapped[list[str]]
    daily_limit: Mapped[int | None]  # None means the round's default
    email: Mapped[str | None]
    phone: Mapped[str | None]
    submitted_at: Mapped[datetime | None]
    link_version: Mapped[int] = mapped_column(default=1)
    active: Mapped[bool] = mapped_column(default=True)


class Student(Base):
    __tablename__ = "students"
    __table_args__ = (
        UniqueConstraint("round_id", "code"),
        UniqueConstraint("round_id", "id"),
        _same_round("guide_id", "examiners"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    round_id: Mapped[uuid.UUID] = _round_key()
    code: Mapped[str]
    name: Mapped[str]
    subject: Mapped[str]
    guide_id: Mapped[int]
    email: Mapped[str | None]
    phone: Mapped[str | None]
    submitted_at: Mapped[datetime | None]
    link_version: Mapped[int] = mapped_column(default=1)
    active: Mapped[bool] = mapped_column(default=True)


class Room(Base):
    __tablename__ = "rooms"
    __table_args__ = (UniqueConstraint("round_id", "code"), UniqueConstraint("round_id", "id"))

    id: Mapped[int] = mapped_column(primary_key=True)
    round_id: Mapped[uuid.UUID] = _round_key()
    code: Mapped[str]
    name: Mapped[str]
    active: Mapped[bool] = mapped_column(default=True)


class Availability(Base):
    """One row per open slot of one student, examiner or room."""

    __tablename__ = "availability"
    __table_args__ = (
        CheckConstraint("num_nonnulls(student_id, examiner_id, room_id) = 1", "one_owner"),
        UniqueConstraint("student_id", "slot_id"),
        UniqueConstraint("examiner_id", "slot_id"),
        UniqueConstraint("room_id", "slot_id"),
        _same_round("slot_id", "slots"),
        _same_round("student_id", "students"),
        _same_round("examiner_id", "examiners"),
        _same_round("room_id", "rooms"),
        Index(None, "round_id"),
        Index(None, "slot_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    round_id: Mapped[uuid.UUID]
    slot_id: Mapped[int]
    student_id: Mapped[int | None]
    examiner_id: Mapped[int | None]
    room_id: Mapped[int | None]


class Timetable(Base):
    __tablename__ = "timetables"
    __table_args__ = (
        UniqueConstraint("round_id", "number"),
        UniqueConstraint("round_id", "id"),
        CheckConstraint("status IN ('draft', 'published')", "status"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    round_id: Mapped[uuid.UUID] = _round_key()
    number: Mapped[int]
    status: Mapped[str] = mapped_column(default="draft")
    goal: Mapped[str | None]
    # What a repair is measured against, and what publishing expects to still be live.
    copied_from_id: Mapped[int | None] = mapped_column(
        ForeignKey("timetables.id", ondelete="SET NULL")
    )
    live_when_made_id: Mapped[int | None] = mapped_column(
        ForeignKey("timetables.id", ondelete="SET NULL")
    )
    metrics: Mapped[dict[str, Any]] = mapped_column(default=dict)
    changes: Mapped[list[dict[str, Any]]] = mapped_column(
        default=list
    )  # a what-if, saved on publish
    released_pins: Mapped[list[dict[str, Any]]] = mapped_column(default=list)
    edit_number: Mapped[int] = mapped_column(default=0)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    published_at: Mapped[datetime | None]

    bookings: Mapped[list["Booking"]] = relationship(passive_deletes=True)
    unscheduled: Mapped[list["Unscheduled"]] = relationship(passive_deletes=True)


class Booking(Base):
    __tablename__ = "bookings"
    __table_args__ = (
        UniqueConstraint("timetable_id", "student_id"),
        UniqueConstraint("timetable_id", "slot_id", "room_id"),
        UniqueConstraint("id", "round_id", "timetable_id", "slot_id"),
        _same_round("timetable_id", "timetables"),
        _same_round("student_id", "students"),
        _same_round("slot_id", "slots"),
        _same_round("room_id", "rooms"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    round_id: Mapped[uuid.UUID]
    timetable_id: Mapped[int]
    student_id: Mapped[int]
    slot_id: Mapped[int]
    room_id: Mapped[int]
    pinned: Mapped[bool] = mapped_column(default=False)

    examiners: Mapped[list["BookingExaminer"]] = relationship(
        order_by="BookingExaminer.seat", passive_deletes=True, lazy="selectin"
    )


class BookingExaminer(Base):
    """Its own table so Postgres itself can refuse an examiner in two vivas at once. The copied
    slot can't drift from the booking's, because the whole key is one foreign key."""

    __tablename__ = "booking_examiners"
    __table_args__ = (
        ForeignKeyConstraint(
            ["booking_id", "round_id", "timetable_id", "slot_id"],
            ["bookings.id", "bookings.round_id", "bookings.timetable_id", "bookings.slot_id"],
            ondelete="CASCADE",
            onupdate="CASCADE",
        ),
        _same_round("examiner_id", "examiners"),
        UniqueConstraint("timetable_id", "slot_id", "examiner_id"),
        CheckConstraint("seat IN (1, 2)", "seat"),
    )

    booking_id: Mapped[int] = mapped_column(primary_key=True)
    seat: Mapped[int] = mapped_column(primary_key=True)
    round_id: Mapped[uuid.UUID]
    timetable_id: Mapped[int]
    slot_id: Mapped[int]
    examiner_id: Mapped[int]


class Unscheduled(Base):
    __tablename__ = "unscheduled"
    __table_args__ = (
        UniqueConstraint("timetable_id", "student_id"),
        _same_round("timetable_id", "timetables"),
        _same_round("student_id", "students"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    round_id: Mapped[uuid.UUID]
    timetable_id: Mapped[int]
    student_id: Mapped[int]
    code: Mapped[str]
    message: Mapped[str]
    facts: Mapped[dict[str, Any]] = mapped_column(default=dict)


class Notice(Base):
    """One message to one person. Unsent rows are the email queue."""

    __tablename__ = "notices"
    __table_args__ = (
        CheckConstraint(ONE_PERSON, "one_person"),
        CheckConstraint("(kind = 'invitation') = (timetable_id IS NULL)", "kind"),
        UniqueConstraint("timetable_id", "student_id"),
        UniqueConstraint("timetable_id", "examiner_id"),
        _same_round("timetable_id", "timetables"),
        _same_round("student_id", "students"),
        _same_round("examiner_id", "examiners"),
        Index(
            "uq_notices_student_invitation",
            "student_id",
            unique=True,
            postgresql_where=text("kind = 'invitation'"),
        ),
        Index(
            "uq_notices_examiner_invitation",
            "examiner_id",
            unique=True,
            postgresql_where=text("kind = 'invitation'"),
        ),
        Index(
            "ix_notices_unsent",
            "round_id",
            postgresql_where=text("emailed_at IS NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    round_id: Mapped[uuid.UUID] = _round_key()
    kind: Mapped[str]  # invitation, published
    timetable_id: Mapped[int | None]
    student_id: Mapped[int | None]
    examiner_id: Mapped[int | None]
    body: Mapped[str]  # plain text; private links are added when it is sent, never stored
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    read_at: Mapped[datetime | None]
    emailed_at: Mapped[datetime | None]
    email_error: Mapped[str | None]


class Request(Base):
    """A person saying they can't make the viva they are booked in."""

    __tablename__ = "requests"
    __table_args__ = (
        CheckConstraint(ONE_PERSON, "one_person"),
        CheckConstraint("status IN ('open', 'closed', 'declined')", "status"),
        _same_round("student_id", "students"),
        _same_round("examiner_id", "examiners"),
        _same_round("slot_id", "slots"),
        Index(
            "uq_requests_open_student",
            "student_id",
            "slot_id",
            unique=True,
            postgresql_where=text("status = 'open'"),
        ),
        Index(
            "uq_requests_open_examiner",
            "examiner_id",
            "slot_id",
            unique=True,
            postgresql_where=text("status = 'open'"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    round_id: Mapped[uuid.UUID] = _round_key()
    booking_id: Mapped[int] = mapped_column(ForeignKey("bookings.id", ondelete="CASCADE"))
    student_id: Mapped[int | None]  # who asked: a student or an examiner
    examiner_id: Mapped[int | None]
    slot_id: Mapped[int]
    reason: Mapped[str]
    status: Mapped[str] = mapped_column(default="open")
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    closed_at: Mapped[datetime | None]


class RateLimit(Base):
    __tablename__ = "rate_limits"

    key: Mapped[str] = mapped_column(primary_key=True)  # action and a hash, never a plain IP
    window_start: Mapped[datetime] = mapped_column(primary_key=True)
    count: Mapped[int]
