# VivaGrid

VivaGrid helps a college department place project vivas around student, examiner and room availability, then repair the timetable when plans change. It checks bookings against scheduling rules and explains why a student could not be placed. Try it at https://vivagrid.vercel.app.

## How scheduling works

A round holds its students, examiners, rooms, availability and slots. A booking puts one viva in one slot and room with two different examiners. The guide cannot examine their own student, participants and rooms must be available, examiner daily limits apply, and at least one examiner must cover the student's subject when that rule is on.

The OR-Tools CP-SAT solver works in stages. It first schedules as many students as possible, then optimises the selected goal:

- **Fairest:** penalises higher examiner workloads more heavily.
- **Fewest examiner days:** reduces the number of days examiners attend, then balances workloads.
- **Finish earliest:** moves the final viva earlier, then reduces the sum of slot positions and balances workloads.

For repair, it keeps the most previously booked students, prefers unchanged bookings and cheaper changes, then places new students without undoing those choices. Frozen and pinned bookings stay put where possible. A separate pass checks each unplaced student against the final timetable and returns a reason code, a plain explanation and supporting facts. Reasons include missing availability, no suitable subject examiner, no common slot, no room, daily limits, and slots taken by other vivas.

## Benchmark

| Students | Time | Result |
|---:|---:|---|
| 30 | 0.9 s | 28 of 30 scheduled, proven best |
| 60 | 10.2 s | all scheduled, best found in time, not proven |
| 100 | 10.8 s | all scheduled, best found in time, not proven |
| 150 | 11.7 s | all scheduled, best found in time, not proven |

## Stack

The web app uses Next.js and TypeScript. The API uses Python, FastAPI and OR-Tools. PostgreSQL stores application data, and `uv` manages the Python project.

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
