from alembic import context
from sqlalchemy import NullPool, create_engine

from vivagrid import settings

engine = create_engine(settings.get().database_url_unpooled, poolclass=NullPool)
with engine.connect() as connection:
    context.configure(connection=connection, target_metadata=None)
    with context.begin_transaction():
        context.run_migrations()
