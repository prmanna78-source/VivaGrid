from datetime import UTC, date, datetime, timedelta
from urllib.parse import parse_qs, urlparse

from conftest import make_round
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from vivagrid import rounds, tables
from vivagrid.scheduling import ist_day


def _future_day(offset: int = 7) -> date:
    return ist_day(datetime.now(UTC)) + timedelta(days=offset)


def _round_payload(**overrides: object) -> dict[str, object]:
    first = _future_day(7)
    data: dict[str, object] = {
        "name": "Spring vivas",
        "first_day": first.isoformat(),
        "last_day": first.isoformat(),
        "day_start": "10:00",
        "day_end": "13:00",
        "breaks": [{"start": "11:00", "end": "11:30"}],
    }
    data.update(overrides)
    return data


def test_build_slots_with_break_and_validation(coordinator: TestClient) -> None:
    response = coordinator.post("/api/rounds", json=_round_payload())
    assert response.status_code == 201
    created = response.json()
    assert created["is_demo"] is False
    assert created["live_timetable_id"] is None

    detail = coordinator.get(f"/api/rounds/{created['id']}")
    assert detail.status_code == 200
    slots = detail.json()["slots"]
    # 10:00-10:30, 10:30-11:00, [break 11:00-11:30], 11:30-12:00, 12:00-12:30, 12:30-13:00
    assert len(slots) == 5
    starts_ist = [
        datetime.fromisoformat(s["start_at"]).astimezone(rounds.IST).strftime("%H:%M")
        for s in slots
    ]
    assert starts_ist == ["10:00", "10:30", "11:30", "12:00", "12:30"]

    bad_hours = coordinator.post(
        "/api/rounds", json=_round_payload(day_start="13:00", day_end="10:00")
    )
    assert bad_hours.status_code == 422
    assert bad_hours.json()["code"] == "INVALID_ROUND"
    assert "day_end" in bad_hours.json()["fields"]

    past = _future_day(-1)
    bad_past = coordinator.post(
        "/api/rounds", json=_round_payload(first_day=past.isoformat(), last_day=past.isoformat())
    )
    assert bad_past.status_code == 422
    assert bad_past.json()["code"] == "INVALID_ROUND"
    assert "first_day" in bad_past.json()["fields"]

    bad_break = coordinator.post(
        "/api/rounds", json=_round_payload(breaks=[{"start": "09:30", "end": "10:30"}])
    )
    assert bad_break.status_code == 422
    assert bad_break.json()["code"] == "INVALID_ROUND"

    zero_slots = coordinator.post(
        "/api/rounds", json=_round_payload(day_start="10:00", day_end="10:15", breaks=[])
    )
    assert zero_slots.status_code == 422
    assert zero_slots.json()["code"] == "INVALID_ROUND"

    too_many = coordinator.post(
        "/api/rounds",
        json=_round_payload(
            last_day=_future_day(30).isoformat(),
            day_start="09:00",
            day_end="17:00",
            breaks=[],
        ),
    )
    assert too_many.status_code == 422
    assert too_many.json()["code"] == "INVALID_ROUND"


def test_patch_round_confirm_drafts_and_published(coordinator: TestClient, db: Session) -> None:
    round = make_round(db)
    slots = db.scalars(
        select(tables.Slot).where(tables.Slot.round_id == round.id).order_by(tables.Slot.start_at)
    ).all()
    assert len(slots) == 8

    draft = tables.Timetable(round_id=round.id, number=1, status="draft")
    db.add(draft)
    db.commit()

    # Shortening last_day removes day 2's 4 slots; 4 examiners + 3 students = 28 entries lost.
    r = coordinator.patch(
        f"/api/rounds/{round.id}",
        json={"last_day": round.first_day.isoformat()},
    )
    assert r.status_code == 409
    assert r.json()["code"] == "WOULD_LOSE_AVAILABILITY"
    assert r.json()["fields"]["count"] == 28

    # Confirm deletes removed slots and draft timetables, keeps unchanged slots.
    r = coordinator.patch(
        f"/api/rounds/{round.id}?confirm=true",
        json={"last_day": round.first_day.isoformat()},
    )
    assert r.status_code == 200
    remaining_ids = [s["id"] for s in r.json()["slots"]]
    assert remaining_ids == [s.id for s in slots[:4]]
    assert db.scalar(select(tables.Timetable).where(tables.Timetable.id == draft.id)) is None

    # Mark round published and verify only extending dates is allowed.
    published = tables.Timetable(round_id=round.id, number=2, status="published")
    db.add(published)
    db.flush()
    round.live_timetable_id = published.id
    db.commit()

    blocked = coordinator.patch(
        f"/api/rounds/{round.id}",
        json={"day_end": "13:00"},
    )
    assert blocked.status_code == 409
    assert blocked.json()["code"] == "ROUND_PUBLISHED"

    shorter = coordinator.patch(
        f"/api/rounds/{round.id}",
        json={"first_day": (round.first_day + timedelta(days=1)).isoformat()},
    )
    assert shorter.status_code == 409
    assert shorter.json()["code"] == "ROUND_PUBLISHED"

    extended = coordinator.patch(
        f"/api/rounds/{round.id}",
        json={"last_day": (round.first_day + timedelta(days=1)).isoformat()},
    )
    assert extended.status_code == 200
    assert len(extended.json()["slots"]) == 8

    # New slots are open for every room and nobody else.
    new_slot_id = extended.json()["slots"][-1]["id"]
    avail = db.scalars(
        select(tables.Availability).where(tables.Availability.slot_id == new_slot_id)
    ).all()
    assert len(avail) == 2
    assert all(row.room_id is not None for row in avail)


def test_roster_crud_codes_guides_and_validation(coordinator: TestClient, db: Session) -> None:
    r1 = make_round(db)
    r2 = make_round(db)

    # Create examiner with normalized phone and deduplicated subjects.
    ex = coordinator.post(
        f"/api/rounds/{r1.id}/examiners",
        json={
            "code": "E10",
            "name": "Dr. Rao",
            "subjects": [" Machine  Learning ", "machine learning", "Networks"],
            "email": "rao@example.com",
            "phone": "98765 43210",
        },
    )
    assert ex.status_code == 201
    ex_data = ex.json()
    assert ex_data["phone"] == "+919876543210"
    assert ex_data["subjects"] == ["Machine  Learning", "Networks"]
    assert ex_data["submitted_at"] is None
    assert ex_data["active"] is True

    # Duplicate code in same round is 409 CODE_TAKEN; same code in another round succeeds.
    dup = coordinator.post(
        f"/api/rounds/{r1.id}/examiners",
        json={"code": "E10", "name": "Other", "subjects": ["AI"], "email": "", "phone": ""},
    )
    assert dup.status_code == 409
    assert dup.json()["code"] == "CODE_TAKEN"

    other = coordinator.post(
        f"/api/rounds/{r2.id}/examiners",
        json={"code": "E10", "name": "Other", "subjects": ["AI"], "email": "", "phone": ""},
    )
    assert other.status_code == 201
    assert other.json()["email"] is None
    assert other.json()["phone"] is None

    # Invalid guide (from another round) is 422 UNKNOWN_GUIDE.
    bad_guide = coordinator.post(
        f"/api/rounds/{r1.id}/students",
        json={
            "code": "S10",
            "name": "Asha",
            "subject": "Networks",
            "guide_id": other.json()["id"],
        },
    )
    assert bad_guide.status_code == 422
    assert bad_guide.json()["code"] == "UNKNOWN_GUIDE"

    # Create student with uncovered subject.
    st = coordinator.post(
        f"/api/rounds/{r1.id}/students",
        json={
            "code": "S10",
            "name": "Asha",
            "subject": "Quantum Computing",
            "guide_id": ex_data["id"],
        },
    )
    assert st.status_code == 201
    assert st.json()["subject_covered"] is False

    # Deleting or deactivating guide with active students -> 409 GUIDE_HAS_STUDENTS.
    del_guide = coordinator.delete(f"/api/rounds/{r1.id}/examiners/{ex_data['id']}")
    assert del_guide.status_code == 409
    assert del_guide.json()["code"] == "GUIDE_HAS_STUDENTS"
    assert "Asha" in del_guide.json()["message"]

    patch_guide = coordinator.patch(
        f"/api/rounds/{r1.id}/examiners/{ex_data['id']}", json={"active": False}
    )
    assert patch_guide.status_code == 409
    assert patch_guide.json()["code"] == "GUIDE_HAS_STUDENTS"

    # Deactivate student, deactivate guide, then restoring student -> 409 GUIDE_INACTIVE.
    assert coordinator.delete(f"/api/rounds/{r1.id}/students/{st.json()['id']}").status_code == 204
    assert coordinator.delete(f"/api/rounds/{r1.id}/examiners/{ex_data['id']}").status_code == 204

    restore_st = coordinator.patch(
        f"/api/rounds/{r1.id}/students/{st.json()['id']}", json={"active": True}
    )
    assert restore_st.status_code == 409
    assert restore_st.json()["code"] == "GUIDE_INACTIVE"

    # Lists include inactive people.
    listed = coordinator.get(f"/api/rounds/{r1.id}/students").json()
    assert any(s["id"] == st.json()["id"] and s["active"] is False for s in listed)

    # New room starts open for all slots of the round.
    room = coordinator.post(f"/api/rounds/{r1.id}/rooms", json={"code": "R9", "name": "Hall 9"})
    assert room.status_code == 201
    room_avail = coordinator.get(
        f"/api/rounds/{r1.id}/rooms/{room.json()['id']}/availability"
    ).json()
    assert room_avail["submitted_at"] is None
    assert len(room_avail["slot_ids"]) == 8


def test_availability_open_all_and_links(coordinator: TestClient, db: Session) -> None:
    r1 = make_round(db)
    r2 = make_round(db)
    r1.availability_open = False
    db.commit()

    guide = db.scalar(
        select(tables.Examiner).where(
            tables.Examiner.round_id == r1.id, tables.Examiner.code == "E1"
        )
    )
    assert guide is not None
    r2_slot = db.scalar(select(tables.Slot).where(tables.Slot.round_id == r2.id))
    assert r2_slot is not None
    r1_slots = db.scalars(select(tables.Slot).where(tables.Slot.round_id == r1.id)).all()

    # Create a new student (not submitted) with a phone number.
    st = coordinator.post(
        f"/api/rounds/{r1.id}/students",
        json={
            "code": "S99",
            "name": "Meera",
            "subject": "databases",
            "guide_id": guide.id,
            "phone": "+91 98765-43210",
        },
    ).json()
    assert st["subject_covered"] is True

    # Putting a slot from another round fails with 422 UNKNOWN_SLOT.
    bad_put = coordinator.put(
        f"/api/rounds/{r1.id}/students/{st['id']}/availability",
        json={"slot_ids": [r2_slot.id]},
    )
    assert bad_put.status_code == 422
    assert bad_put.json()["code"] == "UNKNOWN_SLOT"

    # open-all only opens people who have not submitted (just Meera).
    opened = coordinator.post(f"/api/rounds/{r1.id}/availability/open-all")
    assert opened.status_code == 200
    assert opened.json() == {"opened": 1}

    st_avail = coordinator.get(f"/api/rounds/{r1.id}/students/{st['id']}/availability").json()
    assert st_avail["submitted_at"] is not None
    assert len(st_avail["slot_ids"]) == len(r1_slots)

    # Coordinator can still edit availability even when availability_open is False.
    edited = coordinator.put(
        f"/api/rounds/{r1.id}/students/{st['id']}/availability",
        json={"slot_ids": [r1_slots[0].id]},
    )
    assert edited.status_code == 200
    assert edited.json()["slot_ids"] == [r1_slots[0].id]

    # Links include whatsapp_url when phone is present.
    links = coordinator.get(f"/api/rounds/{r1.id}/links").json()
    meera_link = next(
        item for item in links if item["kind"] == "student" and item["id"] == st["id"]
    )
    assert meera_link["has_phone"] is True
    assert meera_link["has_email"] is False
    parsed = urlparse(meera_link["whatsapp_url"])
    assert parsed.netloc == "wa.me"
    assert parsed.path == "/919876543210"
    assert meera_link["url"] in parse_qs(parsed.query)["text"][0]

    # Revoking increments link_version and deletes any invitation notice.
    db.add(
        tables.Notice(
            round_id=r1.id,
            kind="invitation",
            student_id=st["id"],
            body="old invite",
        )
    )
    db.commit()

    revoked = coordinator.post(f"/api/rounds/{r1.id}/students/{st['id']}/link/revoke")
    assert revoked.status_code == 200
    assert revoked.json()["url"] != meera_link["url"]
    notice = db.scalar(
        select(tables.Notice).where(
            tables.Notice.round_id == r1.id,
            tables.Notice.kind == "invitation",
            tables.Notice.student_id == st["id"],
        )
    )
    assert notice is None


def test_set_open_slots_rejects_foreign_slot(db: Session) -> None:
    import pytest

    from vivagrid import errors, roster

    r1 = make_round(db)
    r2 = make_round(db)
    student = db.scalar(select(tables.Student).where(tables.Student.round_id == r1.id))
    foreign_slot = db.scalar(select(tables.Slot).where(tables.Slot.round_id == r2.id))
    assert student is not None
    assert foreign_slot is not None

    with pytest.raises(errors.AppError) as caught:
        roster.set_open_slots(db, student, [foreign_slot.id])
    assert caught.value.status == 422
    assert caught.value.code == "UNKNOWN_SLOT"


def test_patch_rejects_explicit_null_and_round_limits(coordinator: TestClient, db: Session) -> None:
    r = make_round(db)
    student = db.scalar(select(tables.Student).where(tables.Student.round_id == r.id))
    examiner = db.scalar(select(tables.Examiner).where(tables.Examiner.round_id == r.id))
    room = db.scalar(select(tables.Room).where(tables.Room.round_id == r.id))
    assert student is not None
    assert examiner is not None
    assert room is not None

    assert coordinator.patch(f"/api/rounds/{r.id}", json={"viva_minutes": None}).status_code == 422
    assert (
        coordinator.patch(
            f"/api/rounds/{r.id}/students/{student.id}", json={"name": None}
        ).status_code
        == 422
    )
    assert (
        coordinator.patch(
            f"/api/rounds/{r.id}/examiners/{examiner.id}", json={"active": None}
        ).status_code
        == 422
    )
    assert (
        coordinator.patch(f"/api/rounds/{r.id}/rooms/{room.id}", json={"code": None}).status_code
        == 422
    )
    # Nullable fields may be explicitly cleared.
    cleared = coordinator.patch(
        f"/api/rounds/{r.id}/students/{student.id}", json={"email": None, "phone": None}
    )
    assert cleared.status_code == 200
    assert cleared.json()["email"] is None
    assert cleared.json()["phone"] is None

    # Day start/end with seconds or timezone refused.
    bad_time = coordinator.post("/api/rounds", json=_round_payload(day_start="10:00:30Z"))
    assert bad_time.status_code == 422
    assert "day_start" in bad_time.json()["fields"]

    # first_day > 2 years ahead and span > MAX_SLOTS days refused before build_slots.
    far_future = _future_day(365 * 3)
    too_far = coordinator.post(
        "/api/rounds",
        json=_round_payload(first_day=far_future.isoformat(), last_day=far_future.isoformat()),
    )
    assert too_far.status_code == 422
    assert too_far.json()["code"] == "INVALID_ROUND"
    assert "first_day" in too_far.json()["fields"]

    wide_span = coordinator.post(
        "/api/rounds",
        json=_round_payload(
            first_day=_future_day(7).isoformat(),
            last_day=_future_day(7 + rounds.MAX_SLOTS + 1).isoformat(),
        ),
    )
    assert wide_span.status_code == 422
    assert wide_span.json()["code"] == "INVALID_ROUND"
    assert "last_day" in wide_span.json()["fields"]
