from conftest import make_round
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from vivagrid import tables


def _upload(
    client: TestClient,
    round_id: object,
    kind: str,
    content: bytes | str,
    *,
    dry_run: bool = False,
):
    data = content.encode("utf-8") if isinstance(content, str) else content
    return client.post(
        f"/api/rounds/{round_id}/imports/{kind}",
        params={"dry_run": str(dry_run).lower()},
        files={"file": (f"{kind}.csv", data, "text/csv")},
    )


def test_template_requires_coordinator_and_returns_csv(
    client: TestClient, coordinator: TestClient
) -> None:
    assert client.get("/api/imports/students/template").status_code == 401
    for kind in ("examiners", "students", "rooms", "availability"):
        resp = coordinator.get(f"/api/imports/{kind}/template")
        assert resp.status_code == 200
        assert "text/csv" in resp.headers["content-type"]
        lines = resp.text.strip().splitlines()
        assert len(lines) == 2


def test_student_errors_line_numbers_and_atomic_save(coordinator: TestClient, db: Session) -> None:
    round = make_round(db)
    csv_text = (
        "code,name,subject,guide_code,email,phone\n"
        "S10,Valid One,Databases,E1,s10@example.com,+919876543210\n"
        "S11,Bad Guide,Databases,MISSING,s11@example.com,\n"
        "S10,Duplicate Code,Databases,E1,dup@example.com,\n"
        "S12,,Databases,E1,noname@example.com,\n"
    )
    resp = _upload(coordinator, round.id, "students", csv_text)
    assert resp.status_code == 200
    body = resp.json()
    assert body["saved"] is False
    by_line = {(e["line"], e["column"]): e["message"] for e in body["errors"]}
    assert (3, "guide_code") in by_line
    assert (4, "code") in by_line
    assert (5, "name") in by_line
    assert len(body["errors"]) == 3

    count = db.scalar(
        select(func.count(tables.Student.id)).where(tables.Student.round_id == round.id)
    )
    assert count == 3  # only the original S1..S3


def test_bom_crlf_semicolon_and_idempotent_reimport(coordinator: TestClient, db: Session) -> None:
    round = make_round(db)
    csv_text = (
        "\ufeff  Code ; Name ; Subjects ; Email ; Phone \r\n"
        "E10;Dr. Ångström;Databases|Machine Learning;angstrom@example.com;+919876543210\r\n"
        "\r\n"
        "E11;Dr. Kavya Rao;Computer Networks;;\r\n"
    )
    first = _upload(coordinator, round.id, "examiners", csv_text)
    assert first.status_code == 200
    assert first.json()["saved"] is True
    assert first.json()["created"] == 2
    assert first.json()["updated"] == 0
    assert first.json()["errors"] == []

    second = _upload(coordinator, round.id, "examiners", csv_text)
    assert second.status_code == 200
    assert second.json()["saved"] is True
    assert second.json()["created"] == 0
    assert second.json()["updated"] == 2


def test_missing_and_empty_optional_columns_and_reactivate(
    coordinator: TestClient, db: Session
) -> None:
    round = make_round(db)
    student = db.scalar(
        select(tables.Student).where(
            tables.Student.round_id == round.id, tables.Student.code == "S1"
        )
    )
    assert student is not None
    student.active = False
    student.email = "keep@example.com"
    student.phone = "+919876543210"
    db.commit()

    # phone omitted -> keep old phone; email empty -> clear email
    resp = _upload(
        coordinator,
        round.id,
        "students",
        "code,name,subject,guide_code,email\nS1,Student 1 Renamed,Databases,E1,\n",
    )
    assert resp.status_code == 200
    assert resp.json()["saved"] is True
    assert resp.json()["updated"] == 1

    db.expire_all()
    refreshed = db.get(tables.Student, student.id)
    assert refreshed is not None
    assert refreshed.active is True
    assert refreshed.name == "Student 1 Renamed"
    assert refreshed.email is None
    assert refreshed.phone == "+919876543210"


def test_non_utf8_and_size_and_row_limits(coordinator: TestClient, db: Session) -> None:
    round = make_round(db)
    bad = _upload(coordinator, round.id, "rooms", b"code,name\nR9,\xff\xfe\n")
    assert bad.status_code == 422
    assert bad.json()["code"] == "NOT_UTF8"
    assert "CSV UTF-8" in bad.json()["message"]

    huge = b"code,name\n" + b"a" * (1024 * 1024)
    too_big = _upload(coordinator, round.id, "rooms", huge)
    assert too_big.status_code == 413
    assert too_big.json()["code"] == "FILE_TOO_LARGE"

    many_rows = "code,name\n" + "\n".join(f"R{i},Room {i}" for i in range(1001))
    too_many = _upload(coordinator, round.id, "rooms", many_rows)
    assert too_many.status_code == 422
    assert too_many.json()["code"] == "TOO_MANY_ROWS"


def test_scientific_notation_phone_and_uncovered_subject_and_unknown_column(
    coordinator: TestClient, db: Session
) -> None:
    round = make_round(db)
    csv_text = (
        "code,name,subject,guide_code,phone,extra_col\n"
        "S20,Phone Test,Quantum Optics,E1,9.19E+11,ignored\n"
    )
    resp = _upload(coordinator, round.id, "students", csv_text)
    assert resp.status_code == 200
    body = resp.json()
    assert body["saved"] is False
    assert any(
        e["line"] == 2
        and e["column"] == "phone"
        and "Excel shortened this phone number" in e["message"]
        for e in body["errors"]
    )
    assert any(w["line"] == 1 and w["column"] == "extra_col" for w in body["warnings"])
    assert any(w["line"] == 2 and w["column"] == "subject" for w in body["warnings"])


def test_uncovered_subject_is_warning_not_error(coordinator: TestClient, db: Session) -> None:
    round = make_round(db)
    resp = _upload(
        coordinator,
        round.id,
        "students",
        "code,name,subject,guide_code\nS21,Uncovered Student,Astrophysics,E1\n",
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["saved"] is True
    assert body["created"] == 1
    assert body["errors"] == []
    assert len(body["warnings"]) == 1
    assert body["warnings"][0]["line"] == 2
    assert body["warnings"][0]["column"] == "subject"


def test_multiline_quoted_cell_preserves_real_line_numbers(
    coordinator: TestClient, db: Session
) -> None:
    round = make_round(db)
    csv_text = (
        'code,name,subject,guide_code\nS30,"Line one\nLine two",Databases,E1\nS31,,Databases,E1\n'
    )
    resp = _upload(coordinator, round.id, "students", csv_text)
    assert resp.status_code == 200
    body = resp.json()
    assert body["saved"] is False
    assert len(body["errors"]) == 1
    assert body["errors"][0]["line"] == 4
    assert body["errors"][0]["column"] == "name"


def test_dry_run_and_new_room_gets_all_slots(coordinator: TestClient, db: Session) -> None:
    round = make_round(db)
    dry = _upload(coordinator, round.id, "rooms", "code,name\nR10,Auditorium\n", dry_run=True)
    assert dry.status_code == 200
    assert dry.json()["saved"] is False
    assert dry.json()["created"] == 1
    assert (
        db.scalar(
            select(tables.Room).where(tables.Room.round_id == round.id, tables.Room.code == "R10")
        )
        is None
    )

    real = _upload(coordinator, round.id, "rooms", "code,name\nR10,Auditorium\n")
    assert real.status_code == 200
    assert real.json()["saved"] is True
    room = db.scalar(
        select(tables.Room).where(tables.Room.round_id == round.id, tables.Room.code == "R10")
    )
    assert room is not None
    total_slots = db.scalar(
        select(func.count(tables.Slot.id)).where(tables.Slot.round_id == round.id)
    )
    room_slots = db.scalar(
        select(func.count(tables.Availability.id)).where(tables.Availability.room_id == room.id)
    )
    assert room_slots == total_slots


def test_availability_import_adds_without_closing_and_sets_submitted_at(
    coordinator: TestClient, db: Session
) -> None:
    round = make_round(db)
    student = db.scalar(
        select(tables.Student).where(
            tables.Student.round_id == round.id, tables.Student.code == "S1"
        )
    )
    assert student is not None
    # Clear S1's availability and submitted_at first, leaving only the last slot open.
    db.query(tables.Availability).filter(tables.Availability.student_id == student.id).delete()
    student.submitted_at = None
    last_slot = db.scalar(
        select(tables.Slot)
        .where(tables.Slot.round_id == round.id)
        .order_by(tables.Slot.start_at.desc())
        .limit(1)
    )
    assert last_slot is not None
    db.add(tables.Availability(round_id=round.id, slot_id=last_slot.id, student_id=student.id))
    db.commit()

    day = round.first_day.isoformat()
    csv_text = (
        "kind,code,date,start,end\n"
        f"student,S1,{day},10:00,11:00\n"
        f"students,S1,{day},10:30,11:30\n"
        f"examiner,E1,{day},08:00,09:00\n"
    )
    resp = _upload(coordinator, round.id, "availability", csv_text)
    assert resp.status_code == 200
    body = resp.json()
    assert body["saved"] is True
    assert body["created"] == 3  # 10:00, 10:30, 11:00 (deduped)
    assert body["updated"] == 0
    assert body["errors"] == []
    assert any(w["line"] == 4 for w in body["warnings"])  # 08:00-09:00 has no slots

    db.expire_all()
    open_ids = set(
        db.scalars(
            select(tables.Availability.slot_id).where(tables.Availability.student_id == student.id)
        ).all()
    )
    assert last_slot.id in open_ids  # never closed existing slot
    assert len(open_ids) == 4
    refreshed = db.get(tables.Student, student.id)
    assert refreshed is not None
    assert refreshed.submitted_at is not None


def test_availability_errors_show_expected_format(coordinator: TestClient, db: Session) -> None:
    round = make_round(db)
    day = round.first_day.isoformat()
    csv_text = (
        "kind,code,date,start,end\n"
        f"badkind,S1,{day},10:00,11:00\n"
        f"student,NOPE,{day},10:00,11:00\n"
        "student,S1,19/12/2026,10:00,11:00\n"
        f"student,S1,{day},25:99,11:00\n"
    )
    resp = _upload(coordinator, round.id, "availability", csv_text)
    assert resp.status_code == 200
    body = resp.json()
    assert body["saved"] is False
    cols = {(e["line"], e["column"]) for e in body["errors"]}
    assert (2, "kind") in cols
    assert (3, "code") in cols
    assert (4, "date") in cols
    assert (5, "start") in cols
    assert any("YYYY-MM-DD" in e["message"] for e in body["errors"])
    assert any("HH:MM" in e["message"] for e in body["errors"])


def test_csv_error_and_nul_return_row_error(coordinator: TestClient, db: Session) -> None:
    round = make_round(db)
    for bad_content, expected_line in (
        (b"code,name\nR9,Good\nR10,Bad\x00Name\n", 3),
        (b"code,name\nR9," + b"x" * 131073 + b"\n", 2),
    ):
        resp = _upload(coordinator, round.id, "rooms", bad_content)
        assert resp.status_code == 200
        body = resp.json()
        assert body["saved"] is False
        assert any(
            e["line"] == expected_line and e["message"] == "This line can't be read as CSV."
            for e in body["errors"]
        )
