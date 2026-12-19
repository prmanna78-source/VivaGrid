import os

from alembic import context
from sqlalchemy import NullPool, create_engine

from vivagrid.settings import sqlalchemy_url
from vivagrid.tables import Base

# Only the database address, so a migration needs none of the app's secrets.
engine = create_engine(sqlalchemy_url(os.environ["DATABASE_URL_UNPOOLED"]), poolclass=NullPool)
with engine.connect() as connection:
    context.configure(connection=connection, target_metadata=Base.metadata)
    with context.begin_transaction():
        context.run_migrations()
