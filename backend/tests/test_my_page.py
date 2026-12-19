import json
import smtplib
from datetime import UTC, datetime, timedelta

import pytest
from conftest import make_round
from icalendar import Calendar
from sqlalchemy import select
from sqlalchemy.orm import Session

from vivagrid import access, mailer, settings, tables


def _publish_one_booking(
    db: Session,
    round: tables.Round,
    *,
    number: int = 1,
    slot_index: int = 0,
    student_index: int = 0,
    examiner_indices: tuple[int, int] = (1, 2),
) -> tuple[tables.Timetable, tables.Booking]:
    slots = list(
        db.scalars(
            select(tables.Slot)
            .where(tables.Slot.round_id == round.id)
            .order_by(tables.Slot.start_at.asc())
        )
    )
    students = list(
        db.scalars(
            select(tables.Student)
            .where(tables.Student.round_id == round.id)
            .order_by(tables.Student.id.asc())
        )
    )
    examiners = list(
        db.scalars(
            select(tables.Examiner)
            .where(tables.Examiner.round_id == round.id)
            .order_by(tables.Examiner.id.asc())
        )
    )
    room = db.scalars(
        select(tables.Room).where(tables.Room.round_id == round.id).order_by(tables.Room.id.asc())
    ).first()
    assert room is not None

    tt = tables.Timetable(
        round_id=round.id,
        number=number,
        status="published",
        published_at=datetime.now(UTC),
    )
    db.add(tt)
    db.flush()

    booking = tables.Booking(
        round_id=round.id,
        timetable_id=tt.id,
        student_id=students[student_index].id,
        slot_id=slots[slot_index].id,
        room_id=room.id,
    )
    db.add(booking)
    db.flush()

    for seat, idx in enumerate(examiner_indices, start=1):
        db.add(
            tables.BookingExaminer(
                booking_id=booking.id,
                seat=seat,
                round_id=round.id,
                timetable_id=tt.id,
                slot_id=slots[slot_index].id,
                examiner_id=examiners[idx].id,
            )
        )

    round.live_timetable_id = tt.id
    db.commit()
    return tt, booking


def _headers_for(row: tables.Student | tables.Examiner, round: tables.Round) -> dict[str, str]:
    token = access.page_token(access.Person.of(row, round))
    return {"Authorization": f"Link {token}"}


def test_my_page_privacy_and_notices_order(db: Session, client) -> None:
    round = make_round(db)
    _, booking = _publish_one_booking(db, round)
    students = list(
        db.scalars(
            select(tables.Student)
            .where(tables.Student.round_id == round.id)
            .order_by(tables.Student.id.asc())
        )
    )
    s1, s2 = students[0], students[1]
    assert s1.email is not None
    assert s1.phone is not None
    assert s2.email is not None

    t0 = datetime.now(UTC) - timedelta(minutes=10)
    db.add_all(
        [
            tables.Notice(
                round_id=round.id,
                kind="invitation",
                student_id=s1.id,
                body="older notice",
                created_at=t0,
            ),
            tables.Notice(
                round_id=round.id,
                kind="published",
                timetable_id=booking.timetable_id,
                student_id=s1.id,
                body="newer notice",
                created_at=t0 + timedelta(minutes=5),
            ),
        ]
    )
    db.commit()

    assert client.get("/api/my").status_code == 401

    res = client.get("/api/my", headers=_headers_for(s1, round))
    assert res.status_code == 200
    data = res.json()
    assert data["kind"] == "student"
    assert data["name"] == s1.name
    assert data["round_name"] == round.name
    assert data["writable"] is True
    assert len(data["slots"]) == 8
    assert all(slot["open"] for slot in data["slots"])
    assert len(data["bookings"]) == 1
    assert data["bookings"][0]["student_name"] == s1.name
    assert [n["body"] for n in data["notices"]] == ["newer notice", "older notice"]

    dumped = json.dumps(data)
    assert s1.email not in dumped
    assert s1.phone not in dumped
    assert s2.email not in dumped
    assert "e2@example.com" not in dumped

    assert client.post("/api/my/notices/read", headers=_headers_for(s1, round)).status_code == 204
    after = client.get("/api/my", headers=_headers_for(s1, round)).json()
    assert all(n["read_at"] is not None for n in after["notices"])


def test_examiner_clears_availability_after_publish_and_closed_round(db: Session, client) -> None:
    round = make_round(db)
    _, booking = _publish_one_booking(db, round)
    examiner = db.scalars(
        select(tables.Examiner).where(
            tables.Examiner.round_id == round.id, tables.Examiner.code == "E2"
        )
    ).one()

    res = client.put(
        "/api/my/availability",
        headers=_headers_for(examiner, round),
        json={"slot_ids": []},
    )
    assert res.status_code == 200
    body = res.json()
    assert all(not slot["open"] for slot in body["slots"])
    assert len(body["bookings"]) == 1
    assert body["bookings"][0]["slot_id"] == booking.slot_id

    round.availability_open = False
    db.commit()
    closed = client.put(
        "/api/my/availability",
        headers=_headers_for(examiner, round),
        json={"slot_ids": [booking.slot_id]},
    )
    assert closed.status_code == 403
    assert closed.json()["code"] == "AVAILABILITY_CLOSED"


def test_requests_lifecycle_and_decline(db: Session, client, coordinator) -> None:
    round = make_round(db)
    round.availability_open = False
    db.commit()
    _, booking = _publish_one_booking(db, round, slot_index=0, student_index=0)
    students = list(
        db.scalars(
            select(tables.Student)
            .where(tables.Student.round_id == round.id)
            .order_by(tables.Student.id.asc())
        )
    )
    s1, s2 = students[0], students[1]
    original_submitted_at = s1.submitted_at
    slots = list(
        db.scalars(
            select(tables.Slot)
            .where(tables.Slot.round_id == round.id)
            .order_by(tables.Slot.start_at.asc())
        )
    )

    bad = client.post(
        "/api/my/requests",
        headers=_headers_for(s2, round),
        json={"slot_id": slots[0].id, "reason": "Not my viva"},
    )
    assert bad.status_code == 422
    assert bad.json()["code"] == "NOT_YOUR_VIVA"

    ok = client.post(
        "/api/my/requests",
        headers=_headers_for(s1, round),
        json={"slot_id": booking.slot_id, "reason": "Doctor appointment"},
    )
    assert ok.status_code == 200
    assert ok.json()["status"] == "open"

    dup = client.post(
        "/api/my/requests",
        headers=_headers_for(s1, round),
        json={"slot_id": booking.slot_id, "reason": "Different text"},
    )
    assert dup.status_code == 200
    assert dup.json()["reason"] == "Doctor appointment"

    db.expire_all()
    s1_after = db.get_one(tables.Student, s1.id)
    assert s1_after.submitted_at == original_submitted_at
    open_slots = set(
        db.scalars(
            select(tables.Availability.slot_id).where(tables.Availability.student_id == s1.id)
        )
    )
    assert booking.slot_id not in open_slots
    assert len(open_slots) == 7

    listed = coordinator.get(f"/api/rounds/{round.id}/requests")
    assert listed.status_code == 200
    reqs = listed.json()
    assert len(reqs) == 1
    assert reqs[0]["person_name"] == s1.name
    assert reqs[0]["student_name"] == s1.name
    req_id = reqs[0]["id"]

    declined = coordinator.post(f"/api/rounds/{round.id}/requests/{req_id}/decline")
    assert declined.status_code == 200
    assert declined.json()["status"] == "declined"

    again = coordinator.post(f"/api/rounds/{round.id}/requests/{req_id}/decline")
    assert again.status_code == 409
    assert again.json()["code"] == "REQUEST_CLOSED"

    restored = set(
        db.scalars(
            select(tables.Availability.slot_id).where(tables.Availability.student_id == s1.id)
        )
    )
    assert booking.slot_id in restored

    slots[0].start_at = datetime.now(UTC) - timedelta(minutes=1)
    db.commit()
    started = client.post(
        "/api/my/requests",
        headers=_headers_for(s1, round),
        json={"slot_id": slots[0].id, "reason": "Too late"},
    )
    assert started.status_code == 422
    assert started.json()["code"] == "VIVA_STARTED"


def test_email_guards_demo_and_missing_settings(
    db: Session, coordinator, new_client, monkeypatch: pytest.MonkeyPatch
) -> None:
    from fastapi import Response

    demo = make_round(db, demo=True)
    regular = make_round(db, demo=False)

    resp = Response()
    access.start_demo_session(resp, demo)
    demo_client = new_client()
    for header in resp.headers.getlist("set-cookie"):
        name, _, rest = header.partition("=")
        demo_client.cookies.set(name, rest.partition(";")[0])

    monkeypatch.setattr(
        "smtplib.SMTP_SSL",
        lambda *a, **kw: pytest.fail("SMTP must not be opened"),
    )

    inv_demo = demo_client.post(f"/api/rounds/{demo.id}/invitations")
    assert inv_demo.status_code == 403
    assert inv_demo.json()["code"] == "DEMO_NO_EMAIL"

    send_demo = demo_client.post(f"/api/rounds/{demo.id}/emails/send", json={})
    assert send_demo.status_code == 403
    assert send_demo.json()["code"] == "DEMO_NO_EMAIL"

    settings.get.cache_clear()
    try:
        assert (
            coordinator.post(f"/api/rounds/{regular.id}/invitations").json()["code"]
            == "EMAIL_NOT_SET_UP"
        )
        assert (
            coordinator.post(f"/api/rounds/{regular.id}/emails/send", json={}).json()["code"]
            == "EMAIL_NOT_SET_UP"
        )
    finally:
        settings.get.cache_clear()


def test_email_batch_one_bad_address_and_retry(
    db: Session, coordinator, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("GMAIL_USER", "sender@example.com")
    monkeypatch.setenv("GMAIL_APP_PASSWORD", "app-pass")
    settings.get.cache_clear()

    try:
        round = make_round(db)
        round.name = "Winter\nVivas"
        s2 = db.scalars(
            select(tables.Student).where(
                tables.Student.round_id == round.id, tables.Student.code == "S2"
            )
        ).one()
        s2.email = None
        s3 = db.scalars(
            select(tables.Student).where(
                tables.Student.round_id == round.id, tables.Student.code == "S3"
            )
        ).one()
        s3.active = False
        db.commit()

        inv = coordinator.post(f"/api/rounds/{round.id}/invitations")
        assert inv.status_code == 200
        assert inv.json() == {"created": 5}  # 1 active student with email + 4 examiners
        assert coordinator.post(f"/api/rounds/{round.id}/invitations").json() == {"created": 0}

        sent_messages: list[tuple[str, str, str]] = []
        fail_for = {"e2@example.com"}

        class FakeSMTP:
            def __init__(self, host: str, port: int, timeout: int = 10) -> None:
                self.host = host

            def login(self, user: str, password: str) -> None:
                pass

            def send_message(self, msg) -> None:
                to = msg["To"]
                if to in fail_for:
                    raise smtplib.SMTPRecipientsRefused({to: (550, b"5.1.1 User unknown")})
                sent_messages.append((to, msg["Subject"], msg.get_content()))

            def quit(self) -> None:
                pass

        monkeypatch.setattr("smtplib.SMTP_SSL", FakeSMTP)

        res = coordinator.post(f"/api/rounds/{round.id}/emails/send", json={"retry_failed": False})
        assert res.status_code == 200
        assert res.json() == {"sent": 4, "failed": 1, "left": 0, "stopped": None}
        assert all("\n" not in subj for _, subj, _ in sent_messages)
        assert all("Your private page:" in body for _, _, body in sent_messages)

        status = coordinator.get(f"/api/rounds/{round.id}/emails").json()
        assert status["waiting"] == 0
        assert status["sent"] == 4
        assert len(status["failed"]) == 1
        assert status["failed"][0]["name"] == "Examiner 2"
        assert "e2@example.com" not in status["failed"][0]["error"]
        assert "550" in status["failed"][0]["error"]
        assert status["no_email"] == ["Student 2"]

        monkeypatch.setattr(
            "smtplib.SMTP_SSL",
            lambda *a, **kw: pytest.fail("Should not connect when nothing is waiting"),
        )
        res2 = coordinator.post(f"/api/rounds/{round.id}/emails/send", json={"retry_failed": False})
        assert res2.json() == {"sent": 0, "failed": 0, "left": 0, "stopped": None}

        fail_for.clear()
        monkeypatch.setattr("smtplib.SMTP_SSL", FakeSMTP)
        res3 = coordinator.post(f"/api/rounds/{round.id}/emails/send", json={"retry_failed": True})
        assert res3.json() == {"sent": 1, "failed": 0, "left": 0, "stopped": None}
    finally:
        settings.get.cache_clear()


def test_email_daily_limit_and_connect_failure(
    db: Session, coordinator, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("GMAIL_USER", "sender@example.com")
    monkeypatch.setenv("GMAIL_APP_PASSWORD", "app-pass")
    settings.get.cache_clear()

    try:
        round = make_round(db)
        coordinator.post(f"/api/rounds/{round.id}/invitations")

        class BadConnectSMTP:
            def __init__(self, *a, **kw) -> None:
                raise OSError("Network unreachable")

        monkeypatch.setattr("smtplib.SMTP_SSL", BadConnectSMTP)
        fail = coordinator.post(f"/api/rounds/{round.id}/emails/send", json={})
        assert fail.status_code == 502
        assert fail.json()["code"] == "EMAIL_FAILED"

        class LimitSMTP:
            def __init__(self, *a, **kw) -> None:
                self.count = 0

            def login(self, user: str, password: str) -> None:
                pass

            def send_message(self, msg) -> None:
                self.count += 1
                if self.count == 2:
                    raise smtplib.SMTPDataError(550, b"5.4.5 Daily user sending limit exceeded")

            def quit(self) -> None:
                pass

        monkeypatch.setattr("smtplib.SMTP_SSL", LimitSMTP)
        res = mailer.send_batch(round)
        assert res.sent == 1
        assert res.failed == 0
        assert res.left == 6
        assert res.stopped is not None
    finally:
        settings.get.cache_clear()


def test_calendars_and_unicode_escaping(db: Session, client, coordinator) -> None:
    round = make_round(db)
    round.name = "Spring, 2026"
    s1 = db.scalars(
        select(tables.Student).where(
            tables.Student.round_id == round.id, tables.Student.code == "S1"
        )
    ).one()
    s1.name = "आरव, शर्मा\nII"
    db.commit()

    cal_token = access.calendar_token(access.Person.of(s1, round))
    empty_res = client.get(f"/api/calendar/{cal_token}.ics")
    assert empty_res.status_code == 200
    assert "text/calendar" in empty_res.headers["content-type"]
    empty_cal = Calendar.from_ical(empty_res.content)
    assert [c for c in empty_cal.walk("VEVENT")] == []
    assert str(empty_cal["X-WR-CALNAME"]) == "Spring, 2026"

    _publish_one_booking(db, round, number=1, slot_index=0, student_index=0)
    res1 = client.get(f"/api/calendar/{cal_token}.ics")
    cal1 = Calendar.from_ical(res1.content)
    events1 = list(cal1.walk("VEVENT"))
    assert len(events1) == 1
    ev1 = events1[0]
    assert str(ev1["UID"]) == f"viva-{round.id}-{s1.id}@vivagrid"
    assert ev1.decoded("SEQUENCE") == 1
    assert str(ev1["SUMMARY"]) == "Viva: आरव, शर्मा\nII"
    assert str(ev1["LOCATION"]) == "Lab 1"
    assert str(ev1["DESCRIPTION"]) == "Examiners: Examiner 2, Examiner 3"
    dtstart = ev1.decoded("DTSTART")
    assert isinstance(dtstart, datetime)
    assert dtstart.utcoffset() == timedelta(0)

    _publish_one_booking(db, round, number=2, slot_index=1, student_index=0)
    res2 = client.get(f"/api/calendar/{cal_token}.ics")
    events2 = list(Calendar.from_ical(res2.content).walk("VEVENT"))
    assert str(events2[0]["UID"]) == f"viva-{round.id}-{s1.id}@vivagrid"
    assert events2[0].decoded("SEQUENCE") == 2

    coord_cal = coordinator.get(f"/api/rounds/{round.id}/calendar.ics")
    assert coord_cal.status_code == 200
    assert "attachment" in coord_cal.headers["content-disposition"]
    assert len(list(Calendar.from_ical(coord_cal.content).walk("VEVENT"))) == 1
