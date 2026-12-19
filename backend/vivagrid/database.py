from collections.abc import Iterator
from functools import cache
from typing import Annotated

from fastapi import Depends
from sqlalchemy import Engine, NullPool, create_engine
from sqlalchemy.orm import Session

from vivagrid import settings


@cache
def engine() -> Engine:
    return create_engine(
        settings.get().database_url,
        # Neon's pooler owns the connections, and it can't share prepared statements.
        poolclass=NullPool,
        connect_args={"prepare_threshold": None},
        # Parameters hold emails and phone numbers, which must not reach the logs.
        hide_parameters=True,
    )


def session() -> Iterator[Session]:
    """Commits when the endpoint succeeds. An error skips the commit, and closing rolls back.
    An endpoint may also commit early, so that nothing stays open while the solver runs."""
    with Session(engine(), expire_on_commit=False) as db:
        yield db
        db.commit()


# scope="function" commits before the response is sent, so a failed commit never looks like success.
Db = Annotated[Session, Depends(session, scope="function")]
