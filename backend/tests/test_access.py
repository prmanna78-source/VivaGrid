from datetime import UTC, datetime, timedelta
from typing import Annotated

import pytest
from conftest import PASSWORD, make_round
from fastapi import Depends
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from main import app
from vivagrid import access
from vivagrid.database import Db
from vivagrid.tables import (
    Booking,
    BookingExaminer,
    Examiner,
    Room,
    Round,
    Slot,
    Student,
    Timetable,
)


# Two small endpoints that use the dependencies the way every real one does.
@app.get("/api/test/rounds/{round_id}", include_in_schema=False)
def _round(round: access.CurrentRound) -> str:
    return round.name


@app.get("/api/test/person", include_in_schema=False)
def _person(person: access.CurrentPerson) -> int:
    return person.id


def _calendar(token: str, db: Db) -> access.Person:
    return access.person_from_calendar(db, token)


@app.get("/api/test/calendar/{token}", include_in_schema=False)
def _calendar_owner(person: Annotated[access.Person, Depends(_calendar)]) -> int:
    return person.id


@pytest.fixture
def draft(db):
    """A draft with Student 1 booked, and a function that adds a second booking to it."""
    round = make_round(db)
    slots, students, rooms, examiners = (
        db.scalars(select(table).where(table.round_id == round.id).order_by(table.id)).all()
        for table in (Slot, Student, Room, Examiner)
    )
    timetable = Timetable(round_id=round.id, number=1)
    db.add(timetable)
    db.flush()

    def book(student=0, slot=0, room=0, pair=(1, 2)):
        booking = Booking(
            round_id=round.id,
            timetable_id=timetable.id,
            student_id=students[student].id,
            slot_id=slots[slot].id,
            room_id=rooms[room].id,
        )
        db.add(booking)
        db.flush()
        for seat, examiner in enumerate(pair, 1):
            db.add(
                BookingExaminer(
                    booking_id=booking.id,
                    seat=seat,
                    round_id=round.id,
                    timetable_id=timetable.id,
                    slot_id=booking.slot_id,
                    examiner_id=examiners[examiner].id,
                )
            )
        db.flush()

    book()
    return book


@pytest.mark.parametrize(
    "clash",
    [
        {"student": 1, "room": 0, "pair": (0, 3)},
        {"student": 1, "room": 1, "pair": (2, 3)},
        {"student": 0, "slot": 1, "pair": (0, 3)},
    ],
    ids=["room", "examiner", "student"],
)
def test_postgres_refuses_a_double_booking(draft, clash):
    with pytest.raises(IntegrityError):
        draft(**clash)


def test_postgres_accepts_two_vivas_that_share_nothing(draft):
    draft(student=1, room=1, pair=(0, 3))


def test_nobody_sees_a_round_without_logging_in(client, db):
    assert client.get(f"/api/test/rounds/{make_round(db).id}").status_code == 401


def test_the_coordinator_sees_real_rounds_but_not_demos(coordinator, db):
    real, demo = make_round(db), make_round(db, demo=True)
    assert coordinator.get(f"/api/test/rounds/{real.id}").status_code == 200
    assert coordinator.get(f"/api/test/rounds/{demo.id}").status_code == 404


def test_a_demo_reaches_only_its_own_round_until_it_expires(client, db):
    demo, other, real = make_round(db, demo=True), make_round(db, demo=True), make_round(db)
    _give_demo_cookie(client, demo)
    codes = [client.get(f"/api/test/rounds/{r.id}").status_code for r in (demo, other, real)]
    assert codes == [200, 404, 404]

    demo.expires_at = datetime.now(UTC) - timedelta(seconds=1)
    db.commit()
    assert client.get(f"/api/test/rounds/{demo.id}").status_code == 404


def test_a_private_link_works_until_it_is_revoked(client, db):
    round = make_round(db)
    student = db.scalars(select(Student)).first()
    person = access.Person.of(student, round)
    token = access.page_token(person)

    def visit(value):
        headers = {"Authorization": f"Link {value}"}
        return client.get("/api/test/person", headers=headers).status_code

    assert visit(token) == 200
    assert visit(token[:-1] + ("0" if token[-1] != "0" else "1")) == 401
    assert visit(token.replace(f"-{student.id}-", f"-{student.id + 1}-")) == 401
    assert visit(access.calendar_token(person)) == 401
    assert client.get(f"/api/test/calendar/{access.calendar_token(person)}").status_code == 200
    assert client.get(f"/api/test/calendar/{token}").status_code == 401

    student.link_version += 1
    db.commit()
    assert visit(token) == 401


def test_changes_from_another_site_are_refused(client):
    def log_in(origin):
        return client.post(
            "/api/login", json={"password": PASSWORD}, headers={"Origin": origin}
        ).status_code

    assert log_in("https://evil.example") == 403
    assert log_in("https://vivagrid.test") == 204


def test_the_sixth_wrong_login_has_to_wait(client):
    codes = [client.post("/api/login", json={"password": "no"}).status_code for _ in range(6)]
    assert codes == [401] * 5 + [429]


def test_logging_out_ends_the_session(coordinator):
    assert coordinator.get("/api/me").json()["is_coordinator"] is True
    coordinator.post("/api/logout")
    assert coordinator.get("/api/me").json()["is_coordinator"] is False


def test_unknown_fields_are_refused(client):
    answer = client.post("/api/login", json={"password": "no", "admin": True})
    assert answer.status_code == 422
    assert "admin" in answer.json()["fields"]


def _give_demo_cookie(client, round: Round) -> None:
    from fastapi import Response

    response = Response()
    access.start_demo_session(response, round)
    name, _, rest = response.headers["set-cookie"].partition("=")
    client.cookies.set(name, rest.split(";")[0])
