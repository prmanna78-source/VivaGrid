from collections.abc import Callable
from datetime import UTC, datetime, time, timedelta

from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from vivagrid import tables
from vivagrid.demo import DEMO_NAME, MAX_DEMOS
from vivagrid.scheduling import ist_day
from vivagrid.timetables import live_conflicts


def test_demo_creates_valid_published_round_and_reuses_cookie(
    new_client: Callable[[], TestClient], db: Session
) -> None:
    client = new_client()
    first = client.post("/api/demo")
    assert first.status_code == 200
    round_id = first.json()["round_id"]

    # Calling again with the same cookie returns the exact same round.
    second = client.post("/api/demo")
    assert second.status_code == 200
    assert second.json()["round_id"] == round_id

    round = db.query(tables.Round).filter_by(id=round_id).one()
    assert round.name == DEMO_NAME
    assert round.is_demo is True
    assert round.first_day.weekday() == 0  # Monday
    assert round.first_day > ist_day(datetime.now(UTC))
    assert round.last_day == round.first_day + timedelta(days=4)
    assert round.live_timetable_id is not None

    slots = db.scalars(
        select(tables.Slot).where(tables.Slot.round_id == round.id).order_by(tables.Slot.start_at)
    ).all()
    assert len(slots) == 50

    examiners = db.scalars(
        select(tables.Examiner).where(tables.Examiner.round_id == round.id)
    ).all()
    students = db.scalars(select(tables.Student).where(tables.Student.round_id == round.id)).all()
    rooms = db.scalars(select(tables.Room).where(tables.Room.round_id == round.id)).all()
    assert len(examiners) == 12
    assert len(students) == 40
    assert len(rooms) == 4
    assert all(p.phone is None for p in (*examiners, *students))
    assert all((p.email or "").endswith("@example.com") for p in (*examiners, *students))

    timetable = db.get(tables.Timetable, round.live_timetable_id)
    assert timetable is not None
    assert timetable.number == 1
    assert timetable.status == "published"

    db_bookings = db.scalars(
        select(tables.Booking).where(tables.Booking.timetable_id == timetable.id)
    ).all()
    unscheduled = db.scalars(
        select(tables.Unscheduled).where(tables.Unscheduled.timetable_id == timetable.id)
    ).all()
    assert len(db_bookings) == 38
    assert len(unscheduled) == 2
    assert {u.code for u in unscheduled} == {"NOT_SUBMITTED", "NO_COMMON_SLOT"}

    assert live_conflicts(db, round) == []


def test_two_demos_are_isolated_and_expired_returns_404(
    new_client: Callable[[], TestClient], db: Session
) -> None:
    one = new_client()
    two = new_client()
    id_one = one.post("/api/demo").json()["round_id"]
    id_two = two.post("/api/demo").json()["round_id"]
    assert id_one != id_two

    assert one.get(f"/api/rounds/{id_one}").status_code == 200
    assert one.get(f"/api/rounds/{id_two}").status_code == 404
    assert two.get(f"/api/rounds/{id_one}").status_code == 404

    round_one = db.query(tables.Round).filter_by(id=id_one).one()
    round_one.expires_at = datetime.now(UTC) - timedelta(minutes=1)
    db.commit()
    assert one.get(f"/api/rounds/{id_one}").status_code == 404


def test_fifty_first_demo_removes_oldest(new_client: Callable[[], TestClient], db: Session) -> None:
    now = datetime.now(UTC)
    oldest = None
    for idx in range(MAX_DEMOS):
        r = tables.Round(
            name=f"Seed demo {idx}",
            first_day=ist_day(now) + timedelta(days=7),
            last_day=ist_day(now) + timedelta(days=11),
            day_start=time(10, 0),
            day_end=time(16, 0),
            expires_at=now + timedelta(hours=24),
            created_at=now - timedelta(minutes=MAX_DEMOS - idx),
        )
        db.add(r)
        if idx == 0:
            oldest = r
    db.commit()
    assert oldest is not None
    oldest_id = oldest.id

    client = new_client()
    resp = client.post("/api/demo")
    assert resp.status_code == 200

    db.expire_all()
    total = db.scalar(
        select(func.count(tables.Round.id)).where(tables.Round.expires_at.is_not(None))
    )
    assert total == MAX_DEMOS
    assert db.get(tables.Round, oldest_id) is None
