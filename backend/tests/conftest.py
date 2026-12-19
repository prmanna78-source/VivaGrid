import os

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL", "postgresql://localhost:5432/vivagrid_test")

os.environ.update(
    DATABASE_URL=TEST_DATABASE_URL,
    DATABASE_URL_UNPOOLED=TEST_DATABASE_URL,
    SECRET_KEY="test-secret",
    # Argon2 hash of "correct horse", made with the lowest cost so tests stay quick.
    COORDINATOR_PASSWORD_HASH="$argon2id$v=19$m=8,t=1,p=1$sq6/jIK3J7DDbTsSlTnSPQ$MUHfIwPGfmY5s4dRlsWGHRVaqY9gYHHV2ylpEHBcqUw",
    PUBLIC_URL="https://vivagrid.test",
)
os.environ.pop("GMAIL_USER", None)
os.environ.pop("GMAIL_APP_PASSWORD", None)
