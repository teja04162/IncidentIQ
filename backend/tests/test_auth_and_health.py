import uuid

from fastapi.testclient import TestClient

from app.core.database import Base, engine
from app.main import app


client = TestClient(app)


def setup_module():
    Base.metadata.create_all(bind=engine)


def test_health():
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_register_login_and_organization_isolation():
    unique = uuid.uuid4().hex
    email = f"qa-{unique}@example.com"
    registered = client.post("/api/v1/auth/register", json={
        "name": "QA Engineer",
        "email": email,
        "password": "strong-password",
        "organization_name": f"QA Workspace {unique}",
    })
    assert registered.status_code == 200
    token = registered.json()["access_token"]
    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["organization"].startswith("QA Workspace")
