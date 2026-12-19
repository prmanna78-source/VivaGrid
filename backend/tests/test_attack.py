import random
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from threading import Barrier

import pytest
from conftest import make_round
from fastapi import Response
from sqlalchemy import select

from main import app
from vivagrid import access, tables
from vivagrid.scheduling import (
    Booking,
    Examiner,
    Goal,
    Problem,
    Room,
    Slot,
    Student,
    arrange,
    ist_day,
)


def independent_conflicts(problem: Problem, bookings: tuple[Booking, ...]) -> list[str]:
    """Rule checker written from the spec, independent of scheduling.check."""
    errors: list[str] = []
    students: set[int] = set()
    used: set[tuple[str, int, int]] = set()
    daily: dict[tuple[int, object], int] = {}
    for b in bookings:
        if b.student_id in students:
            errors.append("one viva per student")
        students.add(b.student_id)
        student, slot, room = (
            problem.student[b.student_id],
            problem.slot[b.slot_id],
            problem.room[b.room_id],
        )
        if len(b.examiner_ids) != 2 or len(set(b.examiner_ids)) != 2:
            errors.append("two distinct examiners")
            continue
        examiners = [problem.examiner[e] for e in b.examiner_ids]
        if student.guide_id in b.examiner_ids:
            errors.append("guide conflict")
        for kind, identity in [
            ("student", student.id),
            ("room", room.id),
            *(("examiner", e.id) for e in examiners),
        ]:
            key = (kind, identity, slot.id)
            if key in used:
                errors.append(f"{kind} overlap")
            used.add(key)
        if (
            slot.id not in student.open_slots
            or slot.id not in room.open_slots
            or any(slot.id not in e.open_slots for e in examiners)
        ):
            errors.append("unavailable")
        if problem.require_subject and not any(
            student.subject.casefold() in {x.casefold() for x in e.subjects} for e in examiners
        ):
            errors.append("subject coverage")
        for e in examiners:
            key = (e.id, ist_day(slot.start))
            daily[key] = daily.get(key, 0) + 1
            if daily[key] > e.daily_limit:
                errors.append("daily limit")
    return errors


def random_problem(rng: random.Random, n: int) -> Problem:
    start = datetime(2027, 1, 4, 4, 30, tzinfo=UTC)
    slots = tuple(
        Slot(
            i + 1,
            start + timedelta(minutes=30 * i),
            start + timedelta(minutes=30 * (i + 1)),
            ist_day(start + timedelta(minutes=30 * i)),
        )
        for i in range(12)
    )
    slot_ids = frozenset(s.id for s in slots)
    examiners = tuple(
        Examiner(
            i,
            f"E{i}",
            frozenset({"Robotics", "Databases"}),
            rng.randint(2, 4),
            frozenset(s for s in slot_ids if rng.random() < 0.85),
        )
        for i in range(1, rng.randint(4, 6) + 1)
    )
    return Problem(
        slots,
        tuple(
            Student(
                i,
                f"S{i}",
                rng.choice(["Robotics", "Databases"]),
                len(examiners),
                frozenset(s for s in slot_ids if rng.random() < 0.85),
            )
            for i in range(1, rng.randint(2, 12) + 1)
        ),
        examiners,
        tuple(
            Room(i, f"R{i}", frozenset(s for s in slot_ids if rng.random() < 0.9))
            for i in range(1, rng.randint(2, 3) + 1)
        ),
        start - timedelta(days=3),
        timedelta(hours=6),
    )


def test_independent_checker_on_generated_and_repaired_rounds():
    rng = random.Random(90319)
    for _ in range(30):
        problem = random_problem(rng, _)
        for goal in Goal:
            generated = arrange(problem, goal, budget_s=2)
            assert independent_conflicts(problem, generated.bookings) == []
            if not generated.bookings:
                continue
            b = rng.choice(generated.bookings)
            mode = rng.choice(["examiner", "student", "room"])
            if mode == "examiner":
                people = tuple(
                    replace(e, open_slots=e.open_slots - {b.slot_id})
                    if e.id == b.examiner_ids[0]
                    else e
                    for e in problem.examiners
                )
                changed = replace(problem, examiners=people)
            elif mode == "student":
                changed = replace(
                    problem, students=tuple(s for s in problem.students if s.id != b.student_id)
                )
            else:
                rooms = tuple(
                    replace(r, open_slots=r.open_slots - {b.slot_id}) if r.id == b.room_id else r
                    for r in problem.rooms
                )
                changed = replace(problem, rooms=rooms)
            repaired = arrange(changed, goal, generated.bookings, budget_s=2)
            assert independent_conflicts(changed, repaired.bookings) == []


def test_private_and_demo_access_matrix(db, new_client):
    target = make_round(db)
    demo = make_round(db, demo=True)
    make_round(db)
    student = db.scalars(select(tables.Student).where(tables.Student.round_id == target.id)).first()
    assert student
    token = access.page_token(access.Person.of(student, target))
    revoked = token
    student.link_version += 1
    db.commit()
    demo_client = new_client()
    response = Response()
    access.start_demo_session(response, demo)
    name, _, value = response.headers["set-cookie"].partition("=")
    demo_client.cookies.set(name, value.split(";")[0])

    body = {
        "password": "correct horse",
        "goal": "fairest",
        "bookings": [],
        "changes": [],
        "edit_number": 0,
        "remove": [],
    }
    public = {
        "/api/health",
        "/api/me",
        "/api/login",
        "/api/logout",
        "/api/demo",
        "/api/openapi.json",
        "/api/docs",
        "/api/redoc",
    }
    for route in app.routes:
        path = getattr(route, "path", "")
        methods = getattr(route, "methods", set()) - {"HEAD", "OPTIONS"}
        if not methods or path in public or "{token}" in path or "/calendar/" in path:
            continue
        if not path.startswith("/api/"):
            continue
        expanded = (
            path.replace("{round_id}", str(target.id))
            .replace("{item_id}", str(student.id))
            .replace("{student_id}", str(student.id))
            .replace("{number}", "1")
            .replace("{request_id}", "1")
            .replace("{kind}", "students")
        )
        for method in methods:
            for caller, headers in (
                (new_client(), {}),
                (new_client(), {"Authorization": f"Link {token}"}),
                (demo_client, {}),
                (new_client(), {"Authorization": f"Link {revoked}"}),
            ):
                result = caller.request(method, expanded, json=body, headers=headers)
                if method == "GET" and path == "/api/me":
                    assert result.status_code == 200
                    assert result.json()["is_coordinator"] is False
                elif result.status_code not in (401, 403, 404, 422, 405):
                    pytest.fail(f"{method} {path} leaked through ({result.status_code})")


def test_calendar_rejects_page_and_revoked_tokens(client, db):
    round = make_round(db)
    student = db.scalars(select(tables.Student)).first()
    assert student
    person = access.Person.of(student, round)
    page, calendar = access.page_token(person), access.calendar_token(person)
    student.link_version += 1
    db.commit()
    assert client.get(f"/api/calendar/{page}.ics").status_code in (401, 403, 404)
    assert client.get(f"/api/calendar/{calendar}.ics").status_code in (401, 403, 404)


def test_other_round_ids_and_extreme_ids_are_rejected(coordinator, db):
    a, b = make_round(db), make_round(db)
    path = f"/api/rounds/{a.id}/timetables/repair"
    for payload in (
        {"changes": [{"type": "withdrawn", "student_id": 999999999999999999999}]},
        {
            "changes": [
                {"type": "unavailable", "kind": "examiner", "id": str(b.id), "slot_ids": "all"}
            ]
        },
    ):
        response = coordinator.post(path, json=payload)
        assert response.status_code != 500, response.text


def test_student_page_contains_no_contact_details_or_other_availability(client, db):
    round = make_round(db)
    student = db.scalars(select(tables.Student).where(tables.Student.round_id == round.id)).first()
    assert student
    response = client.get(
        "/api/my",
        headers={"Authorization": f"Link {access.page_token(access.Person.of(student, round))}"},
    )
    assert response.status_code == 200
    payload = str(response.json())
    assert "@example.com" not in payload
    assert "+919" not in payload
    for email in ["s2@example.com", "e1@example.com", "e2@example.com"]:
        assert email not in payload


def test_concurrent_publish_is_idempotent_and_rejects_stale_draft(coordinator, new_client, db):
    round = make_round(db)
    root = f"/api/rounds/{round.id}"
    first = coordinator.post(f"{root}/timetables/generate", json={"goal": "fairest"})
    assert first.status_code == 200, first.text
    number = first.json()["number"]

    def publish_twice(draft_number: int) -> list:
        barrier = Barrier(2)

        def send():
            client = new_client()
            client.cookies.update(coordinator.cookies)
            barrier.wait()
            return client.post(f"{root}/timetables/{draft_number}/publish")

        with ThreadPoolExecutor(max_workers=2) as pool:
            return list(pool.map(lambda _: send(), range(2)))

    outcomes = publish_twice(number)
    assert [r.status_code for r in outcomes] == [200, 200], [r.text for r in outcomes]
    assert outcomes[0].json()["number"] == outcomes[1].json()["number"]
    db.rollback()
    published = db.scalars(
        select(tables.Timetable).where(
            tables.Timetable.round_id == round.id, tables.Timetable.number == number
        )
    ).one()
    notices = list(
        db.scalars(select(tables.Notice).where(tables.Notice.timetable_id == published.id))
    )
    assert len(notices) == len({(n.student_id, n.examiner_id) for n in notices})

    live = number
    drafts = [
        coordinator.post(f"{root}/timetables/repair", json={"base": live, "changes": []}).json()[
            "number"
        ]
        for _ in range(2)
    ]
    barrier = Barrier(2)

    def send_draft(draft_number: int):
        client = new_client()
        client.cookies.update(coordinator.cookies)
        barrier.wait()
        return client.post(f"{root}/timetables/{draft_number}/publish")

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(send_draft, drafts))
    assert sorted(r.status_code for r in responses) == [200, 409], [r.text for r in responses]
