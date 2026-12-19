from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from conftest import make_round
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from vivagrid import tables


@dataclass
class World:
    round: tables.Round
    slots: list[int]
    examiners: list[int]  # E1 (everyone's guide) first
    rooms: list[int]
    students: list[int]

    @property
    def url(self) -> str:
        return f"/api/rounds/{self.round.id}"


def world(db: Session) -> World:
    round = make_round(db)

    def ids(model: type[tables.Slot | tables.Examiner | tables.Room | tables.Student], order):
        return list(db.scalars(select(model.id).where(model.round_id == round.id).order_by(order)))

    return World(
        round,
        ids(tables.Slot, tables.Slot.start_at),
        ids(tables.Examiner, tables.Examiner.code),
        ids(tables.Room, tables.Room.code),
        ids(tables.Student, tables.Student.code),
    )


def place(w: World, student: int, slot: int, room: int, examiners: tuple[int, int]) -> dict:
    return {
        "student_id": w.students[student],
        "slot_id": w.slots[slot],
        "room_id": w.rooms[room],
        "examiner_ids": [w.examiners[i] for i in examiners],
    }


def start_live(w: World, api: TestClient) -> int:
    """Student n is on slot n in the first lab, with examiners 2 and 3. Returns its number."""
    made = api.post(f"{w.url}/timetables/generate", json={"goal": "fairest"})
    assert made.status_code == 200, made.text
    number = made.json()["number"]
    edited = api.put(
        f"{w.url}/timetables/{number}/bookings",
        json={
            "edit_number": 0,
            "bookings": [place(w, n, n, 0, (1, 2)) for n in range(3)],
            "remove": [],
        },
    )
    assert edited.status_code == 200, edited.text
    assert api.post(f"{w.url}/timetables/{number}/publish").status_code == 200
    return number


def notices_of(db: Session, number_id: int) -> list[tables.Notice]:
    db.rollback()
    return list(db.scalars(select(tables.Notice).where(tables.Notice.timetable_id == number_id)))


def timetable_id(db: Session, w: World, number: int) -> int:
    db.rollback()
    return db.scalars(
        select(tables.Timetable.id).where(
            tables.Timetable.round_id == w.round.id, tables.Timetable.number == number
        )
    ).one()


def test_first_publish_notifies_everyone_booked(db: Session, coordinator: TestClient) -> None:
    w = world(db)
    number = start_live(w, coordinator)
    found = notices_of(db, timetable_id(db, w, number))
    assert {n.student_id for n in found if n.student_id} == set(w.students)
    assert {n.examiner_id for n in found if n.examiner_id} == {w.examiners[1], w.examiners[2]}
    first = next(n for n in found if n.student_id == w.students[0])
    assert first.body.startswith("Your viva is on ")
    assert "Lab 1 with Examiner 2 and Examiner 3." in first.body
    assert coordinator.get(f"{w.url}/timetables").json()[0]["is_live"]


def test_examiner_swap_notifies_only_those_involved(db: Session, coordinator: TestClient) -> None:
    w = world(db)
    live = start_live(w, coordinator)
    draft = coordinator.post(
        f"{w.url}/timetables/repair", json={"base": live, "changes": []}
    ).json()
    assert draft["moves"] == []
    swapped = coordinator.put(
        f"{w.url}/timetables/{draft['number']}/bookings",
        json={"edit_number": 0, "bookings": [place(w, 0, 0, 0, (1, 3))], "remove": []},
    )
    assert swapped.status_code == 200, swapped.text
    assert [m["kinds"] for m in swapped.json()["moves"]] == [["examiner"]]
    assert coordinator.post(f"{w.url}/timetables/{draft['number']}/publish").status_code == 200

    found = notices_of(db, timetable_id(db, w, draft["number"]))
    assert {n.student_id for n in found if n.student_id} == {w.students[0]}
    assert {n.examiner_id for n in found if n.examiner_id} == set(w.examiners[1:4])


def test_what_if_changes_nothing_until_published(db: Session, coordinator: TestClient) -> None:
    w = world(db)
    live = start_live(w, coordinator)

    def examiner_slots() -> int:
        db.rollback()
        return (
            db.scalar(select(func.count()).where(tables.Availability.examiner_id == w.examiners[1]))
            or 0
        )

    before = examiner_slots()
    change = {"type": "unavailable", "kind": "examiner", "id": w.examiners[1], "slot_ids": "all"}
    draft = coordinator.post(f"{w.url}/timetables/repair", json={"base": live, "changes": [change]})
    assert draft.status_code == 200, draft.text
    body = draft.json()
    assert body["changes"] == [change]
    assert body["conflicts"] == []
    assert body["moves"]
    assert examiner_slots() == before

    shown = coordinator.get(f"{w.url}/timetables/{body['number']}").json()
    assert shown["conflicts"] == []  # the draft's own changes are laid over when it is shown
    assert coordinator.post(f"{w.url}/timetables/{body['number']}/publish").status_code == 200
    assert examiner_slots() == 0
    assert coordinator.get(f"{w.url}/conflicts").json() == []


def test_unknown_ids_in_changes_are_refused(db: Session, coordinator: TestClient) -> None:
    w = world(db)
    live = start_live(w, coordinator)
    other = world(db)
    change = {"type": "withdrawn", "student_id": other.students[0]}
    refused = coordinator.post(
        f"{w.url}/timetables/repair", json={"base": live, "changes": [change]}
    )
    assert refused.status_code == 422
    assert refused.json()["code"] == "UNKNOWN_ID"


def test_second_publish_from_the_same_live_timetable_is_refused(
    db: Session, coordinator: TestClient
) -> None:
    w = world(db)
    live = start_live(w, coordinator)
    first = coordinator.post(f"{w.url}/timetables/repair", json={"base": live}).json()
    second = coordinator.post(f"{w.url}/timetables/repair", json={"base": live}).json()
    # A draft that finished solving after another one went live still names the old live one.
    db.rollback()
    old_live = db.scalars(
        select(tables.Timetable).where(
            tables.Timetable.round_id == w.round.id, tables.Timetable.number == live
        )
    ).one()
    assert coordinator.post(f"{w.url}/timetables/{first['number']}/publish").status_code == 200
    gone = coordinator.post(f"{w.url}/timetables/{second['number']}/publish")
    assert (gone.status_code, gone.json()["code"]) == (409, "DRAFT_GONE")
    again = coordinator.post(f"{w.url}/timetables/repair", json={"base": first["number"]}).json()
    assert again["number"] == second["number"] + 1  # a deleted draft's number is not reused
    late = tables.Timetable(
        round_id=w.round.id,
        number=99,
        status="draft",
        live_when_made_id=old_live.id,
        metrics=first["metrics"],
    )
    db.add(late)
    db.commit()
    refused = coordinator.post(f"{w.url}/timetables/99/publish")
    assert refused.status_code == 409
    assert refused.json()["code"] == "LIVE_CHANGED"


def test_publishing_twice_adds_no_notices(db: Session, coordinator: TestClient) -> None:
    w = world(db)
    live = start_live(w, coordinator)
    row = timetable_id(db, w, live)
    count = len(notices_of(db, row))
    again = coordinator.post(f"{w.url}/timetables/{live}/publish")
    assert again.status_code == 200
    assert again.json()["status"] == "published"
    assert len(notices_of(db, row)) == count
    removed = coordinator.delete(f"{w.url}/timetables/{live}")
    assert (removed.status_code, removed.json()["code"]) == (409, "NOT_A_DRAFT")


def test_swap_works_and_a_busy_examiner_changes_nothing(
    db: Session, coordinator: TestClient
) -> None:
    w = world(db)
    live = start_live(w, coordinator)
    draft = coordinator.post(f"{w.url}/timetables/repair", json={"base": live}).json()["number"]
    path = f"{w.url}/timetables/{draft}/bookings"

    swap = coordinator.put(
        path,
        json={
            "edit_number": 0,
            "bookings": [place(w, 0, 1, 0, (1, 2)), place(w, 1, 0, 0, (1, 2))],
            "remove": [],
        },
    )
    assert swap.status_code == 200, swap.text
    body = swap.json()
    assert body["edit_number"] == 1
    where = {b["student_id"]: (b["slot_id"], b["pinned"]) for b in body["bookings"]}
    assert where[w.students[0]] == (w.slots[1], True)
    assert where[w.students[1]] == (w.slots[0], True)
    assert body["conflicts"] == []

    busy = coordinator.put(
        path,
        json={"edit_number": 1, "bookings": [place(w, 0, 2, 1, (1, 3))], "remove": []},
    )
    assert busy.status_code == 422
    assert busy.json()["code"] == "NEW_CONFLICT"
    assert busy.json()["fields"]["conflicts"][0]["code"] == "EXAMINER_BUSY"
    unchanged = coordinator.get(f"{w.url}/timetables/{draft}").json()
    assert unchanged["edit_number"] == 1
    assert unchanged["bookings"] == body["bookings"]

    stale = coordinator.put(path, json={"edit_number": 0, "bookings": [], "remove": []})
    assert (stale.status_code, stale.json()["code"]) == (409, "STALE_EDIT")
    twice = coordinator.put(
        path,
        json={"edit_number": 1, "bookings": [place(w, 0, 3, 0, (1, 2))], "remove": [w.students[0]]},
    )
    assert twice.status_code == 422


def test_undo_after_a_withdrawal_shows_not_active_and_repair_clears_it(
    db: Session, coordinator: TestClient
) -> None:
    w = world(db)
    live = start_live(w, coordinator)
    db.rollback()
    student = db.get(tables.Student, w.students[0])
    assert student
    student.active = False
    db.commit()

    undone = coordinator.post(f"{w.url}/timetables/{live}/undo-to")
    assert undone.status_code == 200, undone.text
    draft = undone.json()
    assert draft["copied_from"] == live
    assert [(c["code"], c["student_id"]) for c in draft["conflicts"]] == [
        ("NOT_ACTIVE", w.students[0])
    ]
    fixed = coordinator.post(
        f"{w.url}/timetables/repair", json={"base": draft["number"], "changes": []}
    ).json()
    assert fixed["conflicts"] == []
    assert w.students[0] not in [b["student_id"] for b in fixed["bookings"]]
    not_published = coordinator.post(f"{w.url}/timetables/{fixed['number']}/undo-to")
    assert (not_published.status_code, not_published.json()["code"]) == (409, "NOT_PUBLISHED")
    assert coordinator.post(f"{w.url}/timetables/{fixed['number']}/publish").status_code == 200


def test_removing_a_viva_gives_its_reason(db: Session, coordinator: TestClient) -> None:
    w = world(db)
    live = start_live(w, coordinator)
    draft = coordinator.post(f"{w.url}/timetables/repair", json={"base": live}).json()["number"]
    removed = coordinator.put(
        f"{w.url}/timetables/{draft}/bookings",
        json={"edit_number": 0, "bookings": [], "remove": [w.students[2]]},
    )
    assert removed.status_code == 200, removed.text
    assert removed.json()["unscheduled"] == [
        {
            "student_id": w.students[2],
            "code": "REMOVED_BY_HAND",
            "message": "The coordinator took Student 3's viva off the timetable.",
            "facts": {},
        }
    ]
    options = coordinator.get(f"{w.url}/timetables/{draft}/options/{w.students[2]}")
    assert options.status_code == 200
    assert options.json()
    assert coordinator.get(f"{w.url}/timetables/{live}/options/{w.students[2]}").status_code == 409

    compared = coordinator.get(f"{w.url}/timetables/compare", params={"a": live, "b": draft})
    assert [c["student_id"] for c in compared.json()["changes"]] == [w.students[2]]


def test_a_started_viva_cannot_be_edited_or_published_over(
    db: Session, coordinator: TestClient
) -> None:
    w = world(db)
    live = start_live(w, coordinator)
    # Move the first slot into the past, so the first viva has started.
    db.rollback()
    slot = db.get(tables.Slot, w.slots[0])
    assert slot
    slot.start_at = datetime.now(UTC) - timedelta(hours=1)
    slot.end_at = slot.start_at + timedelta(minutes=30)
    db.commit()

    draft = coordinator.post(f"{w.url}/timetables/repair", json={"base": live}).json()["number"]
    refused = coordinator.put(
        f"{w.url}/timetables/{draft}/bookings",
        json={"edit_number": 0, "bookings": [], "remove": [w.students[0]]},
    )
    assert (refused.status_code, refused.json()["code"]) == (422, "VIVA_STARTED")
    into_past = coordinator.put(
        f"{w.url}/timetables/{draft}/bookings",
        json={"edit_number": 0, "bookings": [place(w, 2, 0, 1, (1, 2))], "remove": []},
    )
    assert (into_past.status_code, into_past.json()["code"]) == (422, "VIVA_STARTED")
