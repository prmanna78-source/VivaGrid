from importlib.metadata import version

from fastapi import FastAPI
from sqlalchemy import text

from vivagrid import errors, settings
from vivagrid.database import Db

settings.get()

app = FastAPI(
    title="VivaGrid", docs_url="/api/docs", redoc_url=None, openapi_url="/api/openapi.json"
)
errors.install(app)


@app.get("/api/health")
def health(db: Db) -> dict[str, bool | str]:
    from ortools.sat.python import cp_model  # noqa: F401 - milestone 1 only: proves it loads on Vercel

    db.execute(text("SELECT 1"))
    return {"ok": True, "ortools": version("ortools")}
