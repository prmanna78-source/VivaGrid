from fastapi import Depends, FastAPI
from sqlalchemy import text

from vivagrid import (
    access,
    availability,
    csv_import,
    demo,
    errors,
    my_page,
    roster,
    rounds,
    settings,
    timetables,
)
from vivagrid.database import Db

settings.get()

app = FastAPI(
    title="VivaGrid",
    docs_url="/api/docs",
    redoc_url=None,
    openapi_url="/api/openapi.json",
    dependencies=[Depends(access.same_origin)],
)
errors.install(app)
for area in (access, rounds, roster, availability, csv_import, timetables, my_page, demo):
    app.include_router(area.router)


@app.get("/api/health")
def health(db: Db) -> dict[str, bool]:
    db.execute(text("SELECT 1"))
    return {"ok": True}
