# VivaGrid

VivaGrid schedules college project vivas around student, examiner, and room availability, and repairs the timetable when plans change. Try the live app at https://vivagrid.vercel.app.

![Published timetable on the live demo](docs/images/timetable.png)

## Try it

Each visitor gets their own copy of a demo round with fictional people that is deleted after 24 hours, so nothing you do affects anyone else.

1. Open https://vivagrid.vercel.app and click "Try the demo". You land on a published timetable for a five-day round with 40 students, 12 examiners, and 4 rooms.
2. Switch across the day tabs (Monday to Friday), click any booking to inspect the rules checked for it, and read the `Unscheduled` panel on the right (click "Facts" to see why a student could not be placed).
3. Click "Repair", pick an examiner and a day when they have vivas (for example, Dr. Harpreet Kaur on Tuesday), and click "Preview repair". The solver finds a valid timetable while moving as few existing bookings as possible and highlights the moved ones.

![Previewing a repair after marking an examiner unavailable](docs/images/repair.png)

4. Click "Publish" in the preview bar and confirm in the dialog. Open "Notices" in the top bar to see the notices written for the students and examiners whose vivas changed (email sending is turned off in demos).
5. Go back to "Timetable", open the "Choose generation goal" menu next to "Generate", and generate a draft for another goal such as "Fewest examiner days" or "Finish earliest". Open "Compare" to see the trade-offs and booking differences side by side.

![Comparing two timetables with different goals](docs/images/compare.png)

6. Open "People and rooms", switch to the "Private links" tab, and open a student's link (if you pick someone whose viva moved, their page shows the updated booking, "Add to calendar", "I can't make this", the new notice, and their availability grid).

<img src="docs/images/private-page.png" alt="Student private page on a phone screen" width="280">

## How scheduling works

A round holds its students, examiners, rooms, availability, and time slots. Each booking places one student's viva in one slot and one room with two different examiners. The student's guide cannot examine them, the student, both examiners, and the room must be free in that slot, examiner daily limits apply, and at least one examiner must cover the student's subject when that rule is on.

The OR-Tools CP-SAT solver in [solver.py](backend/vivagrid/scheduling/solver.py) runs in stages within a 10-second default time budget. On a fresh generation run, it first places as many students as possible, then optimises the selected goal:

- Fairest (`fairest`) penalises higher examiner workloads quadratically (`n^2` for `n` vivas) so load spreads evenly across examiners.
- Fewest examiner days (`fewest_days`) reduces the total number of days examiners have to come in, then breaks ties by fairness.
- Finish earliest (`earliest`) moves the final viva earlier, reduces the sum of slot positions, and then breaks ties by fairness.

When repairing an existing timetable, the solver holds onto frozen bookings (inside the round's notice window) and valid pinned bookings. It then keeps as many previously booked students as possible, prefers leaving bookings unchanged or making cheaper changes (changing examiners or room before moving the slot), places new students without undoing those choices, and finally balances workload.

A separate pass in [reasons.py](backend/vivagrid/scheduling/reasons.py) checks each unscheduled student against the final bookings and returns the first matching reason code (`NOT_SUBMITTED`, `NO_SUBJECT_EXAMINER`, `TOO_FEW_EXAMINERS`, `NO_COMMON_SLOT`, `NO_ROOM`, `DAILY_LIMIT`, or `SLOTS_TAKEN`), a plain explanation, and supporting facts. Manual edits can also record `REMOVED_BY_HAND` or `FREE_NOW`.

## How double bookings are prevented

Two layers stop double bookings from ever being saved:

1. Rule checking in [rules.py](backend/vivagrid/scheduling/rules.py): `check()` inspects every timetable for `STUDENT_TWICE`, `ROOM_BUSY`, `EXAMINER_BUSY`, `DAILY_LIMIT`, `SAME_EXAMINER_TWICE`, `NOT_ACTIVE`, `STUDENT_UNAVAILABLE`, `ROOM_UNAVAILABLE`, `EXAMINER_UNAVAILABLE`, `OWN_GUIDE`, and `NO_SUBJECT_MATCH`. The backend refuses to save a solver result if any non-frozen booking breaks a rule, refuses manual edits that introduce a new conflict, and refuses to publish a timetable with conflicts.
2. PostgreSQL unique constraints in [tables.py](backend/vivagrid/tables.py): `bookings` has `UniqueConstraint("timetable_id", "student_id")` and `UniqueConstraint("timetable_id", "slot_id", "room_id")`, so a student cannot have two bookings and a room cannot hold two vivas in the same slot. `booking_examiners` references `bookings` on `(booking_id, round_id, timetable_id, slot_id)` so the slot cannot drift, and enforces `UniqueConstraint("timetable_id", "slot_id", "examiner_id")` so an examiner cannot sit in two vivas in one slot.

## Architecture

```mermaid
flowchart LR
  Browser["Browser"] -->|"pages"| Next["Next.js (web/)"]
  Browser -->|"/api/*"| FastAPI["FastAPI (backend/)"]
  FastAPI --> Solver["OR-Tools CP-SAT"]
  FastAPI --> Postgres["PostgreSQL"]
  FastAPI -->|"Gmail SMTP (non-demo)"| Email["Email"]
```

Where things live:

- `backend/main.py` wires the FastAPI app and mounts the `/api` routers.
- `backend/vivagrid/` holds the database tables (`tables.py`), auth and private links (`access.py`), round setup (`rounds.py`), roster and availability (`roster.py`, `availability.py`, `csv_import.py`), timetable endpoints (`timetables.py`, `timetable_data.py`), notices and email (`notices.py`, `mailer.py`), and demo round creation (`demo.py`).
- `backend/vivagrid/scheduling/` holds the CP-SAT solver (`solver.py`), rule checker (`rules.py`), unscheduled reason pass (`reasons.py`), and scheduling types (`types.py`).
- `backend/migrations/` holds Alembic database migrations.
- `backend/tests/` and `backend/scripts/` hold the pytest suite and the solver benchmark script.
- `web/src/app/` holds the Next.js App Router pages, including coordinator round pages and `/p` private pages.
- `web/src/features/` holds the UI modules by feature (timetable, people, load, compare, history, notices, private, rounds, auth).
- `web/src/lib/api/` holds the API client, SWR hooks, and generated OpenAPI types (`schema.d.ts`).
- `web/scripts/api-types.mjs` generates and checks `schema.d.ts` against the FastAPI OpenAPI schema.

## Benchmark

Run the solver benchmark from `backend/` with `uv run python scripts/benchmark.py`:

| Students | Time | Result |
|---:|---:|---|
| 30 | 0.9 s | 28 of 30 scheduled, proven best |
| 60 | 10.2 s | all scheduled, best found in time, not proven |
| 100 | 10.8 s | all scheduled, best found in time, not proven |
| 150 | 11.7 s | all scheduled, best found in time, not proven |

## Run it locally

You need Python 3.13 with `uv`, Node 24, and PostgreSQL.

Create a database, then copy the settings file and fill it in. The comments in it say what each value is.

```sh
createdb vivagrid_dev
cp backend/.env.example backend/.env
```

Set up and start the backend:

```sh
cd backend
uv sync
set -a; source .env; set +a
uv run alembic upgrade head
uv run uvicorn main:app --reload
```

In another terminal, start the web app:

```sh
cd web
npm ci
npm run dev
```

Open http://localhost:3000. The API documentation is at https://vivagrid.vercel.app/api/docs.

## Tests and CI

Backend tests use `TEST_DATABASE_URL`, which defaults to `postgresql://localhost:5432/vivagrid_test` in [conftest.py](backend/tests/conftest.py). Each run creates a temporary database, runs Alembic migrations to `head`, truncates tables between tests, and drops the temporary database when finished.

```sh
cd backend
uv sync
TEST_DATABASE_URL=postgresql://localhost:5432/vivagrid_test uv run pytest
```

On pushes to `main` and pull requests, [ci.yml](.github/workflows/ci.yml) runs two jobs:

- The backend job starts PostgreSQL 17 and runs `uv run ruff check .`, `uv run ruff format --check .`, `uv run pyright`, and `uv run pytest`.
- The web job syncs backend and web dependencies, checks that `web/src/lib/api/schema.d.ts` matches the backend's `app.openapi()` output via `npm run api:check`, and runs `npm run lint` and `npm run typecheck`.

## Contributing

Read [GLOSSARY.md](GLOSSARY.md) first so the domain terms stay consistent across the code and UI. Branch from `main`, run the backend and web checks above (and `npm run api:types` in `web/` if you changed any API endpoint or schema), and open a pull request. You can browse or file issues at https://github.com/prmanna78-source/VivaGrid/issues.

## License

[MIT](LICENSE)
