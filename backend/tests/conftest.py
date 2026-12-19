import os
import uuid
from collections.abc import Callable, Iterator
from datetime import UTC, datetime, time, timedelta
from pathlib import Path

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

BACKEND = Path(__file__).parent.parent
PASSWORD = "correct horse"

# Each test run gets its own database, so runs can go side by side.
SERVER = os.environ.get("TEST_DATABASE_URL", "postgresql://localhost:5432/vivagrid_test")
NAME = f"vivagrid_test_{uuid.uuid4().hex[:8]}"
URL = f"{SERVER.rsplit('/', 1)[0]}/{NAME}"

os.environ.update(
    DATABASE_URL=URL,
    DATABASE_URL_UNPOOLED=URL,
    SECRET_KEY="test-secret",
    # PASSWORD, hashed at the lowest cost so tests stay quick.
    COORDINATOR_PASSWORD_HASH="$argon2id$v=19$m=8,t=1,p=1$sq6/jIK3J7DDbTsSlTnSPQ$MUHfIwPGfmY5s4dRlsWGHRVaqY9gYHHV2ylpEHBcqUw",
    PUBLIC_URL="https://vivagrid.test",
)
os.environ.pop("GMAIL_USER", None)
os.environ.pop("GMAIL_APP_PASSWORD", None)

from main import app  # noqa: E402 - needs the settings above
from vivagrid import tables  # noqa: E402
from vivagrid.database import engine  # noqa: E402
from vivagrid.scheduling import ist_day  # noqa: E402


@pytest.fixture(scope="session")
def _database() -> Iterator[None]:
    with psycopg.connect(SERVER, autocommit=True) as server:
        server.execute(f'CREATE DATABASE "{NAME}"')  # type: ignore[arg-type]
        command.upgrade(Config(BACKEND / "alembic.ini"), "head")
        yield
        server.execute(f'DROP DATABASE "{NAME}" WITH (FORCE)')  # type: ignore[arg-type]


@pytest.fixture(autouse=True)
def _empty_tables(request: pytest.FixtureRequest) -> None:
    if "_database" in request.fixturenames:
        with engine().begin() as connection:
            connection.execute(text("TRUNCATE rounds, rate_limits CASCADE"))


@pytest.fixture
def db(_database: None) -> Iterator[Session]:
    """A session for arranging and checking data. Commit before calling the API."""
    with Session(engine(), expire_on_commit=False) as session:
        yield session


@pytest.fixture
def new_client(_database: None) -> Callable[[], TestClient]:
    return lambda: TestClient(app, base_url="https://vivagrid.test")


@pytest.fixture
def client(new_client: Callable[[], TestClient]) -> TestClient:
    """A visitor who has not logged in."""
    return new_client()


@pytest.fixture
def coordinator(new_client: Callable[[], TestClient]) -> TestClient:
    client = new_client()
    assert client.post("/api/login", json={"password": PASSWORD}).status_code == 204
    return client


def make_round(db: Session, *, demo: bool = False) -> tables.Round:
    """A committed round a week from now: 2 days of 4 slots, 4 examiners, 3 students and 2 rooms,
    everyone free all the time. Examiner E1 guides every student."""
    first = ist_day(datetime.now(UTC)) + timedelta(days=7)
    round = tables.Round(
        name="Winter vivas",
        first_day=first,
        last_day=first + timedelta(days=1),
        day_start=time(10),
        day_end=time(12),
        expires_at=datetime.now(UTC) + timedelta(hours=24) if demo else None,
    )
    db.add(round)
    db.flush()
    start = datetime.combine(first, time(4, 30), UTC)  # 10:00 IST
    slots = [
        tables.Slot(round_id=round.id, start_at=at, end_at=at + timedelta(minutes=30))
        for day in range(2)
        for at in (start + timedelta(days=day, minutes=30 * n) for n in range(4))
    ]
    now = datetime.now(UTC)
    examiners = [
        tables.Examiner(
            round_id=round.id,
            code=f"E{n}",
            name=f"Examiner {n}",
            subjects=["Databases"],
            email=f"e{n}@example.com",
            submitted_at=now,
        )
        for n in range(1, 5)
    ]
    rooms = [tables.Room(round_id=round.id, code=f"R{n}", name=f"Lab {n}") for n in (1, 2)]
    db.add_all([*slots, *examiners, *rooms])
    db.flush()
    students = [
        tables.Student(
            round_id=round.id,
            code=f"S{n}",
            name=f"Student {n}",
            subject="Databases",
            guide_id=examiners[0].id,
            email=f"s{n}@example.com",
            phone=f"+9198765432{n:02}",
            submitted_at=now,
        )
        for n in range(1, 4)
    ]
    db.add_all(students)
    db.flush()
    for slot in slots:
        for column, people in (
            ("student_id", students),
            ("examiner_id", examiners),
            ("room_id", rooms),
        ):
            db.add_all(
                tables.Availability(round_id=round.id, slot_id=slot.id, **{column: person.id})
                for person in people
            )
    db.commit()
    return round
