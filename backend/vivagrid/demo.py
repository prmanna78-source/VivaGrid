"""One-click demo round with a pre-solved, published timetable."""

import json
import uuid
from datetime import UTC, date, datetime, time, timedelta
from functools import cache
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel
from sqlalchemy import delete, insert, select, text

from vivagrid import access, rounds, tables
from vivagrid.database import Db
from vivagrid.scheduling import Booking, check, ist_day, measure
from vivagrid.scheduling.reasons import explain
from vivagrid.timetable_data import load_problem, metrics_json, write_bookings, write_unscheduled

router = APIRouter(prefix="/api")

DEMO_DATA_PATH = Path(__file__).with_name("demo_data.json")
MAX_DEMOS = 50
DEMO_LOCK_ID = 4207
DEMO_TTL = timedelta(hours=24)
DEMO_NAME = "Demo: winter project vivas"


class DemoOut(BaseModel):
    round_id: uuid.UUID


@cache
def _load_demo_data() -> dict[str, Any]:
    return json.loads(DEMO_DATA_PATH.read_text(encoding="utf-8"))


def _next_monday(today: date) -> date:
    days_ahead = (7 - today.weekday()) % 7
    if days_ahead == 0:
        days_ahead = 7
    return today + timedelta(days=days_ahead)


def _create_demo_round(db: Db, now: datetime) -> tables.Round:
    data = _load_demo_data()
    first_day = _next_monday(ist_day(now))
    last_day = first_day + timedelta(days=4)

    round_row = tables.Round(
        name=DEMO_NAME,
        first_day=first_day,
        last_day=last_day,
        day_start=time(10, 0),
        day_end=time(16, 0),
        breaks=[{"start": "13:00", "end": "14:00"}],
        viva_minutes=30,
        gap_minutes=0,
        daily_limit=4,
        require_subject=True,
        notice_minutes=360,
        availability_open=True,
        expires_at=now + DEMO_TTL,
    )
    db.add(round_row)
    db.flush()

    slot_times = rounds.build_slots(rounds.SlotSettings.from_round(round_row))
    slot_rows = list(
        db.scalars(
            insert(tables.Slot)
            .returning(tables.Slot)
            .values(
                [
                    {"round_id": round_row.id, "start_at": start, "end_at": end}
                    for start, end in slot_times
                ]
            )
        ).all()
    )
    slot_rows.sort(key=lambda s: s.start_at)
    slot_ids = [s.id for s in slot_rows]

    examiner_rows = list(
        db.scalars(
            insert(tables.Examiner)
            .returning(tables.Examiner)
            .values(
                [
                    {
                        "round_id": round_row.id,
                        "code": item["code"],
                        "name": item["name"],
                        "subjects": item["subjects"],
                        "daily_limit": item["daily_limit"],
                        "email": item["email"],
                        "phone": None,
                        "submitted_at": now,
                        "active": True,
                    }
                    for item in data["examiners"]
                ]
            )
        ).all()
    )
    examiner_by_code = {row.code: row for row in examiner_rows}

    room_rows = list(
        db.scalars(
            insert(tables.Room)
            .returning(tables.Room)
            .values(
                [
                    {
                        "round_id": round_row.id,
                        "code": item["code"],
                        "name": item["name"],
                        "active": True,
                    }
                    for item in data["rooms"]
                ]
            )
        ).all()
    )
    room_by_code = {row.code: row for row in room_rows}

    student_rows = list(
        db.scalars(
            insert(tables.Student)
            .returning(tables.Student)
            .values(
                [
                    {
                        "round_id": round_row.id,
                        "code": item["code"],
                        "name": item["name"],
                        "subject": item["subject"],
                        "guide_id": examiner_by_code[item["guide_code"]].id,
                        "email": item["email"],
                        "phone": None,
                        "submitted_at": now if item["submitted"] else None,
                        "active": True,
                    }
                    for item in data["students"]
                ]
            )
        ).all()
    )
    student_by_code = {row.code: row for row in student_rows}

    db.execute(
        insert(tables.Availability),
        [
            {"round_id": round_row.id, "slot_id": slot_ids[index], column: owners[item["code"]].id}
            for kind, column, owners in (
                ("students", "student_id", student_by_code),
                ("examiners", "examiner_id", examiner_by_code),
                ("rooms", "room_id", room_by_code),
            )
            for item in data[kind]
            for index in item["open_slots"]
        ],
    )

    problem = load_problem(db, round_row)
    bookings = [
        Booking(
            student_id=student_by_code[item["student_code"]].id,
            slot_id=slot_ids[item["slot_index"]],
            room_id=room_by_code[item["room_code"]].id,
            examiner_ids=(
                examiner_by_code[item["examiner_codes"][0]].id,
                examiner_by_code[item["examiner_codes"][1]].id,
            ),
        )
        for item in data["bookings"]
    ]
    conflicts = check(problem, bookings)
    if conflicts:
        raise RuntimeError(f"Demo timetable has conflicts: {[c.code for c in conflicts]}")

    metrics = measure(problem, bookings, proven_best=data["proven_best"], solve_ms=data["solve_ms"])
    timetable = tables.Timetable(
        round_id=round_row.id,
        number=1,
        status="published",
        goal="fairest",
        metrics=metrics_json(metrics),
        published_at=now,
    )
    db.add(timetable)
    db.flush()
    write_bookings(db, round_row.id, timetable.id, bookings)
    booked = {booking.student_id for booking in bookings}
    unscheduled = explain(problem, bookings, [s.id for s in problem.students if s.id not in booked])
    write_unscheduled(db, round_row.id, timetable.id, unscheduled)

    round_row.timetable_count = 1
    round_row.live_timetable_id = timetable.id
    db.flush()
    return round_row


@router.post("/demo")
def start_demo(
    request: Request,
    response: Response,
    visitor: access.AnyVisitor,
    db: Db,
) -> DemoOut:
    now = datetime.now(UTC)
    if visitor.demo_round_id is not None:
        existing = db.get(tables.Round, visitor.demo_round_id)
        if existing is not None and existing.expires_at is not None and existing.expires_at > now:
            return DemoOut(round_id=existing.id)

    access.limit("demo", access.client_ip(request), 10, 3600)
    db.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": DEMO_LOCK_ID})
    db.execute(
        delete(tables.Round).where(
            tables.Round.expires_at.is_not(None),
            tables.Round.expires_at <= now,
        )
    )
    existing_demos = db.scalars(
        select(tables.Round.id)
        .where(tables.Round.expires_at.is_not(None))
        .order_by(tables.Round.created_at.asc(), tables.Round.id.asc())
    ).all()
    if len(existing_demos) >= MAX_DEMOS:
        to_delete = existing_demos[: len(existing_demos) - MAX_DEMOS + 1]
        db.execute(delete(tables.Round).where(tables.Round.id.in_(to_delete)))

    round_row = _create_demo_round(db, now)
    access.start_demo_session(response, round_row)
    return DemoOut(round_id=round_row.id)
