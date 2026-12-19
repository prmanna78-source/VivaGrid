def test_health_reaches_the_database(client):
    assert client.get("/api/health").json() == {"ok": True}


def test_errors_share_one_shape(client):
    answer = client.get("/api/nothing")
    assert answer.status_code == 404
    assert answer.json().keys() == {"code", "message", "fields", "request_id"}
