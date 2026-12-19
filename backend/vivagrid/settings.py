import os
from dataclasses import dataclass
from functools import cache

REQUIRED = (
    "DATABASE_URL",
    "DATABASE_URL_UNPOOLED",
    "SECRET_KEY",
    "COORDINATOR_PASSWORD_HASH",
    "PUBLIC_URL",
)


@dataclass(frozen=True, repr=False)
class Settings:
    database_url: str
    database_url_unpooled: str
    secret_key: str
    coordinator_password_hash: str
    public_url: str
    gmail_user: str | None
    gmail_app_password: str | None


def _sqlalchemy_url(url: str) -> str:
    _, rest = url.split("://", 1)
    return f"postgresql+psycopg://{rest}"


@cache
def get() -> Settings:
    missing = [name for name in REQUIRED if not os.environ.get(name)]
    if missing:
        raise SystemExit(f"Missing settings: {', '.join(missing)}")
    return Settings(
        database_url=_sqlalchemy_url(os.environ["DATABASE_URL"]),
        database_url_unpooled=_sqlalchemy_url(os.environ["DATABASE_URL_UNPOOLED"]),
        secret_key=os.environ["SECRET_KEY"],
        coordinator_password_hash=os.environ["COORDINATOR_PASSWORD_HASH"],
        public_url=os.environ["PUBLIC_URL"].rstrip("/"),
        gmail_user=os.environ.get("GMAIL_USER") or None,
        gmail_app_password=os.environ.get("GMAIL_APP_PASSWORD") or None,
    )
