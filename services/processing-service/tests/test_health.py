"""Health endpoint tests for processing-service."""

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_returns_ok() -> None:
    """Verify GET /health returns 200 with expected payload."""
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["service"] == "processing-service"
    assert body["status"] == "ok"
    assert "timestamp" in body
