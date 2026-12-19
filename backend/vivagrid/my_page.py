"""Private pages for students and examiners, reschedule requests, email, and calendars."""

import uuid
from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter, Response
from icalendar import Calendar, Event
from pydantic import BaseModel, Field
from sqlalchemy import case, delete, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, aliased

from vivagrid import access, mailer, roster
from vivagrid.availability import AvailabilityIn
from vivagrid.database import Db
from vivagrid.errors import AppError, Input
from vivagrid.tables import (
    Availability,
    Booking,
    BookingExaminer,
    Examiner,
    Notice,
    Request,
    Room,
    Round,
    Slot,
    Student,
    Timetable,
)

router = APIRouter(prefix="/api")


class MySlot(BaseModel):
    id: int
    start_at: datetime
    end_at: datetime
    open: bool


class MyBooking(BaseModel):
    slot_id: int
    start_at: datetime
    end_at: datetime
    room_name: str
    student_name: str
    examiner_names: list[str]


class MyNotice(BaseModel):
    id: int
    kind: str
    body: str
    created_at: datetime
    read_at: datetime | None


class MyRequest(BaseModel):
    slot_id: int
    reason: str
    status: str
    created_at: datetime


class MyPage(BaseModel):
    kind: access.Kind
    name: str
    round_name: str
    writable: bool
    submitted_at: datetime | None
    calendar_url: str
    slots: list[MySlot]
    bookings: list[MyBooking]
    notices: list[MyNotice]
    requests: list[MyRequest]


class RequestIn(Input):
    slot_id: int
    reason: str = Field(min_length=1, max_length=500)


class RoundRequest(BaseModel):
    id: int
    kind: Literal["student", "examiner"]
    person_name: str
    student_name: str
    slot_id: int
    start_at: datetime
    reason: str
    status: str
    created_at: datetime


class InvitationsOut(BaseModel):
    created: int


class SendIn(Input):
    retry_failed: bool = False


class FailedEmailOut(BaseModel):
    name: str
    error: str


class EmailStatusOut(BaseModel):
    waiting: int
    sent: int
    failed: list[FailedEmailOut]
    no_email: list[str]


def _person_column(kind: access.Kind):
    return Availability.student_id if kind == "student" else Availability.examiner_id


def _load_person_and_round(db: Session, person: access.Person) -> tuple[Student | Examiner, Round]:
    row = (
        db.get_one(Student, person.id)
        if person.kind == "student"
        else db.get_one(Examiner, person.id)
    )
    round = db.get_one(Round, person.round_id)
    return row, round


def _live_bookings_for(
    db: Session, round: Round, person: access.Person | None = None
) -> list[tuple[Booking, Slot, Room, Student]]:
    if round.live_timetable_id is None:
        return []
    stmt = (
        select(Booking, Slot, Room, Student)
        .join(Slot, Booking.slot_id == Slot.id)
        .join(Room, Booking.room_id == Room.id)
        .join(Student, Booking.student_id == Student.id)
        .where(Booking.timetable_id == round.live_timetable_id)
        .order_by(Slot.start_at.asc(), Student.id.asc())
    )
    if person is not None:
        if person.kind == "student":
            stmt = stmt.where(Booking.student_id == person.id)
        else:
            stmt = stmt.where(
                select(BookingExaminer.booking_id)
                .where(
                    BookingExaminer.booking_id == Booking.id,
                    BookingExaminer.examiner_id == person.id,
                )
                .exists()
            )
    return [(b, s, r, st) for b, s, r, st in db.execute(stmt)]


def _examiner_names_map(db: Session, booking_ids: list[int]) -> dict[int, list[str]]:
    if not booking_ids:
        return {}
    rows = db.execute(
        select(BookingExaminer.booking_id, Examiner.name)
        .join(Examiner, BookingExaminer.examiner_id == Examiner.id)
        .where(BookingExaminer.booking_id.in_(booking_ids))
        .order_by(BookingExaminer.booking_id, BookingExaminer.seat)
    )
    result: dict[int, list[str]] = {}
    for booking_id, name in rows:
        result.setdefault(booking_id, []).append(name)
    return result


def _build_my_page(
    db: Session, person: access.Person, row: Student | Examiner, round: Round
) -> MyPage:
    open_ids = set(
        db.scalars(
            select(Availability.slot_id).where(
                Availability.round_id == round.id,
                _person_column(person.kind) == person.id,
            )
        )
    )
    slots = [
        MySlot(id=s.id, start_at=s.start_at, end_at=s.end_at, open=s.id in open_ids)
        for s in db.scalars(
            select(Slot).where(Slot.round_id == round.id).order_by(Slot.start_at.asc())
        )
    ]

    booking_rows = _live_bookings_for(db, round, person)
    examiner_names = _examiner_names_map(db, [b.id for b, _, _, _ in booking_rows])
    bookings = [
        MyBooking(
            slot_id=slot.id,
            start_at=slot.start_at,
            end_at=slot.end_at,
            room_name=room.name,
            student_name=student.name,
            examiner_names=examiner_names.get(booking.id, []),
        )
        for booking, slot, room, student in booking_rows
    ]

    notice_col = Notice.student_id if person.kind == "student" else Notice.examiner_id
    notices = [
        MyNotice(
            id=n.id,
            kind=n.kind,
            body=n.body,
            created_at=n.created_at,
            read_at=n.read_at,
        )
        for n in db.scalars(
            select(Notice)
            .where(notice_col == person.id)
            .order_by(Notice.created_at.desc(), Notice.id.desc())
        )
    ]

    req_col = Request.student_id if person.kind == "student" else Request.examiner_id
    requests = [
        MyRequest(
            slot_id=r.slot_id,
            reason=r.reason,
            status=r.status,
            created_at=r.created_at,
        )
        for r in db.scalars(
            select(Request)
            .where(req_col == person.id)
            .order_by(Request.created_at.desc(), Request.id.desc())
        )
    ]

    return MyPage(
        kind=person.kind,
        name=row.name,
        round_name=round.name,
        writable=person.writable,
        submitted_at=row.submitted_at,
        calendar_url=access.calendar_url(person),
        slots=slots,
        bookings=bookings,
        notices=notices,
        requests=requests,
    )


@router.get("/my")
def get_my_page(person: access.CurrentPerson, db: Db) -> MyPage:
    row, round = _load_person_and_round(db, person)
    return _build_my_page(db, person, row, round)


@router.put("/my/availability")
def update_my_availability(body: AvailabilityIn, person: access.CurrentPerson, db: Db) -> MyPage:
    if not person.writable:
        raise AppError(403, "AVAILABILITY_CLOSED", "Availability is closed for this round.")
    row, round = _load_person_and_round(db, person)
    roster.set_open_slots(db, row, body.slot_ids)
    db.flush()
    return _build_my_page(db, person, row, round)


@router.post("/my/notices/read", status_code=204)
def mark_notices_read(person: access.CurrentPerson, db: Db) -> None:
    notice_col = Notice.student_id if person.kind == "student" else Notice.examiner_id
    db.execute(
        update(Notice)
        .where(notice_col == person.id, Notice.read_at.is_(None))
        .values(read_at=datetime.now(UTC))
    )


@router.post("/my/requests")
def create_request(body: RequestIn, person: access.CurrentPerson, db: Db) -> MyRequest:
    row, round = _load_person_and_round(db, person)
    if not row.active:
        raise AppError(403, "NOT_ACTIVE", "You are not active in this round.")
    db.refresh(row, with_for_update=True)  # a double click waits here, then finds the first request

    booking: Booking | None = None
    if round.live_timetable_id is not None:
        stmt = select(Booking).where(
            Booking.timetable_id == round.live_timetable_id,
            Booking.slot_id == body.slot_id,
        )
        if person.kind == "student":
            stmt = stmt.where(Booking.student_id == person.id)
        else:
            stmt = stmt.where(
                select(BookingExaminer.booking_id)
                .where(
                    BookingExaminer.booking_id == Booking.id,
                    BookingExaminer.examiner_id == person.id,
                )
                .exists()
            )
        booking = db.scalars(stmt).first()

    if booking is None:
        raise AppError(422, "NOT_YOUR_VIVA", "You don't have a viva in that slot.")

    slot = db.get_one(Slot, body.slot_id)
    if slot.start_at <= datetime.now(UTC):
        raise AppError(422, "VIVA_STARTED", "This viva has already started.")

    req_col = Request.student_id if person.kind == "student" else Request.examiner_id
    existing = db.scalars(
        select(Request).where(
            req_col == person.id,
            Request.slot_id == body.slot_id,
            Request.status == "open",
        )
    ).first()
    if existing is not None:
        return MyRequest(
            slot_id=existing.slot_id,
            reason=existing.reason,
            status=existing.status,
            created_at=existing.created_at,
        )

    db.execute(
        delete(Availability).where(
            Availability.slot_id == body.slot_id,
            _person_column(person.kind) == person.id,
        )
    )
    req = Request(
        round_id=round.id,
        booking_id=booking.id,
        student_id=person.id if person.kind == "student" else None,
        examiner_id=person.id if person.kind == "examiner" else None,
        slot_id=body.slot_id,
        reason=body.reason,
        status="open",
    )
    db.add(req)
    db.flush()
    return MyRequest(
        slot_id=req.slot_id,
        reason=req.reason,
        status=req.status,
        created_at=req.created_at,
    )


def _fetch_round_requests(
    db: Session, round_id: uuid.UUID, request_id: int | None = None
) -> list[RoundRequest]:
    booked_student = aliased(Student)
    req_student = aliased(Student)
    req_examiner = aliased(Examiner)
    stmt = (
        select(
            Request.id,
            Request.student_id,
            func.coalesce(req_student.name, req_examiner.name),
            booked_student.name,
            Request.slot_id,
            Slot.start_at,
            Request.reason,
            Request.status,
            Request.created_at,
        )
        .join(Slot, Request.slot_id == Slot.id)
        .join(Booking, Request.booking_id == Booking.id)
        .join(booked_student, Booking.student_id == booked_student.id)
        .outerjoin(req_student, Request.student_id == req_student.id)
        .outerjoin(req_examiner, Request.examiner_id == req_examiner.id)
        .where(Request.round_id == round_id)
        .order_by(
            case((Request.status == "open", 0), else_=1),
            Request.created_at.desc(),
            Request.id.desc(),
        )
    )
    if request_id is not None:
        stmt = stmt.where(Request.id == request_id)
    return [
        RoundRequest(
            id=rid,
            kind="student" if student_id is not None else "examiner",
            person_name=person_name,
            student_name=student_name,
            slot_id=slot_id,
            start_at=start_at,
            reason=reason,
            status=status,
            created_at=created_at,
        )
        for (
            rid,
            student_id,
            person_name,
            student_name,
            slot_id,
            start_at,
            reason,
            status,
            created_at,
        ) in db.execute(stmt)
    ]


@router.get("/rounds/{round_id}/requests")
def list_requests(round: access.CurrentRound, db: Db) -> list[RoundRequest]:
    return _fetch_round_requests(db, round.id)


@router.post("/rounds/{round_id}/requests/{request_id}/decline")
def decline_request(request_id: int, round: access.CurrentRound, db: Db) -> RoundRequest:
    req = db.scalars(
        select(Request).where(Request.id == request_id, Request.round_id == round.id)
    ).first()
    if req is None:
        raise AppError(404, "REQUEST_NOT_FOUND", "This request doesn't exist.")
    if req.status != "open":
        raise AppError(409, "REQUEST_CLOSED", "This request is already closed.")

    req.status = "declined"
    req.closed_at = datetime.now(UTC)
    db.execute(
        insert(Availability)
        .values(
            round_id=round.id,
            slot_id=req.slot_id,
            student_id=req.student_id,
            examiner_id=req.examiner_id,
        )
        .on_conflict_do_nothing()
    )
    db.flush()
    return _fetch_round_requests(db, round.id, request_id=req.id)[0]


@router.post("/rounds/{round_id}/invitations")
def create_invitations(round: access.CurrentRound, db: Db) -> InvitationsOut:
    return InvitationsOut(created=mailer.create_invitations(db, round))


@router.post("/rounds/{round_id}/emails/send")
def send_emails(body: SendIn, round: access.CurrentRound) -> mailer.SendResult:
    return mailer.send_batch(round, retry_failed=body.retry_failed, limit=20)


@router.get("/rounds/{round_id}/emails")
def get_email_status(round: access.CurrentRound, db: Db) -> EmailStatusOut:
    return EmailStatusOut.model_validate(mailer.email_status(db, round))


def _build_calendar(db: Session, round: Round, person: access.Person | None = None) -> bytes:
    cal = Calendar()
    cal.add("prodid", "-//VivaGrid//VivaGrid//EN")
    cal.add("version", "2.0")
    cal.add("x-wr-calname", round.name)

    if round.live_timetable_id is not None:
        timetable = db.get_one(Timetable, round.live_timetable_id)
        dtstamp = (timetable.published_at or timetable.created_at).astimezone(UTC)
        bookings = _live_bookings_for(db, round, person)
        examiner_names = _examiner_names_map(db, [b.id for b, _, _, _ in bookings])

        for booking, slot, room, student in bookings:
            event = Event()
            event.add("uid", f"viva-{round.id}-{student.id}@vivagrid")
            event.add("sequence", timetable.number)
            event.add("dtstamp", dtstamp)
            event.add("dtstart", slot.start_at.astimezone(UTC))
            event.add("dtend", slot.end_at.astimezone(UTC))
            event.add("summary", f"Viva: {student.name}")
            event.add("location", room.name)
            names = ", ".join(examiner_names.get(booking.id, []))
            event.add("description", f"Examiners: {names}")
            cal.add_component(event)

    return cal.to_ical()


@router.get("/calendar/{token}.ics")
def person_calendar(token: str, db: Db) -> Response:
    person = access.person_from_calendar(db, token)
    round = db.get_one(Round, person.round_id)
    return Response(
        content=_build_calendar(db, round, person),
        media_type="text/calendar; charset=utf-8",
    )


@router.get("/rounds/{round_id}/calendar.ics")
def round_calendar(round: access.CurrentRound, db: Db) -> Response:
    return Response(
        content=_build_calendar(db, round),
        media_type="text/calendar; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="vivagrid-{round.id}.ics"'},
    )
