from fastapi.testclient import TestClient

from main import app


def test_health_reaches_the_database():
    with TestClient(app) as client:
        assert client.get("/api/health").json()["ok"] is True


def test_errors_share_one_shape():
    with TestClient(app) as client:
        answer = client.get("/api/nothing")
    assert answer.status_code == 404
    assert answer.json().keys() == {"code", "message", "fields", "request_id"}
