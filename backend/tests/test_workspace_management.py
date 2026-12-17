import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.main import app
from app.models import User


@pytest.fixture
def test_db():
    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=test_engine)
    test_sessions = sessionmaker(bind=test_engine, autoflush=False, autocommit=False)
    yield test_sessions
    test_engine.dispose()


@pytest.fixture
def client(test_db):
    def override_get_db():
        db = test_db()
        try:
            yield db
        finally:
            db.close()

    original_overrides = app.dependency_overrides.copy()
    app.dependency_overrides[get_db] = override_get_db
    yield TestClient(app)
    app.dependency_overrides.clear()
    app.dependency_overrides.update(original_overrides)


def test_service_crud_team_access_and_incident_status(client):
    unique = uuid.uuid4().hex
    registered = client.post(
        "/api/v1/auth/register",
        json={
            "name": "QA Admin",
            "email": f"admin-{unique}@example.com",
            "password": "strong-password",
            "organization_name": f"QA Workspace {unique}",
        },
    )
    assert registered.status_code == 200
    admin_headers = {"Authorization": f"Bearer {registered.json()['access_token']}"}

    created_project = client.post(
        "/api/v1/projects",
        json={"name": "Payments API", "description": "Payment processing"},
        headers=admin_headers,
    )
    assert created_project.status_code == 200
    project_id = created_project.json()["id"]

    incident = client.post(
        "/api/v1/incidents",
        json={"title": "Payment failures", "project_id": project_id},
        headers=admin_headers,
    )
    assert incident.status_code == 201
    incident_id = incident.json()["id"]

    updated_project = client.put(
        f"/api/v1/projects/{project_id}",
        json={"name": "Payments Platform"},
        headers=admin_headers,
    )
    assert updated_project.status_code == 200
    assert updated_project.json()["name"] == "Payments Platform"

    status_update = client.patch(
        f"/api/v1/incidents/{incident_id}/status",
        json={"status": "Investigating"},
        headers=admin_headers,
    )
    assert status_update.status_code == 200
    assert status_update.json()["status"] == "Investigating"
    assert client.patch(
        f"/api/v1/incidents/{incident_id}/status",
        json={"status": "Unknown"},
        headers=admin_headers,
    ).status_code == 422

    created_member = client.post(
        "/api/v1/team",
        json={"name": "QA Engineer", "email": f"engineer-{unique}@example.com", "role": "Engineer"},
        headers=admin_headers,
    )
    assert created_member.status_code == 201
    member_data = created_member.json()
    assert member_data["temporary_password"]
    assert "temporary_password" not in client.get("/api/v1/team", headers=admin_headers).json()[1]
    assert client.post(
        "/api/v1/auth/login",
        json={"email": member_data["email"], "password": member_data["temporary_password"]},
    ).status_code == 200

    engineer_headers = {
        "Authorization": f"Bearer {client.post('/api/v1/auth/login', json={'email': member_data['email'], 'password': member_data['temporary_password']}).json()['access_token']}"
    }
    assert client.post(
        "/api/v1/team",
        json={"name": "Another Engineer", "email": f"another-{unique}@example.com"},
        headers=engineer_headers,
    ).status_code == 403

    other_registration = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Other Admin",
            "email": f"other-{unique}@example.com",
            "password": "strong-password",
            "organization_name": f"Other Workspace {unique}",
        },
    )
    assert other_registration.status_code == 200
    other_headers = {"Authorization": f"Bearer {other_registration.json()['access_token']}"}
    assert client.post(
        "/api/v1/incidents",
        json={"title": "Cross-workspace project", "project_id": project_id},
        headers=other_headers,
    ).status_code == 404
    other_incident = client.post(
        "/api/v1/incidents",
        json={"title": "Workspace isolation check"},
        headers=other_headers,
    )
    assert client.put(
        f"/api/v1/incidents/{other_incident.json()['id']}",
        json={"project_id": project_id},
        headers=other_headers,
    ).status_code == 404

    deleted_project = client.delete(f"/api/v1/projects/{project_id}", headers=admin_headers)
    assert deleted_project.status_code == 200
    assert client.get(f"/api/v1/incidents/{incident_id}", headers=admin_headers).json()["project_id"] is None


def test_refresh_rotation_logout_and_inactive_user(client, test_db):
    unique = uuid.uuid4().hex
    email = f"session-{unique}@example.com"
    registered = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Session QA",
            "email": email,
            "password": "strong-password",
            "organization_name": f"Session Workspace {unique}",
        },
    )
    assert registered.status_code == 200
    cookie_header = registered.headers["set-cookie"].lower()
    assert "httponly" in cookie_header
    assert "samesite=lax" in cookie_header
    old_refresh = client.cookies.get("incidentiq_refresh")

    assert client.post(
        "/api/v1/auth/refresh",
        headers={"Origin": "http://untrusted.example"},
    ).status_code == 403
    refreshed = client.post("/api/v1/auth/refresh")
    assert refreshed.status_code == 200
    tokens = refreshed.json()
    new_refresh = client.cookies.get("incidentiq_refresh")
    assert new_refresh != old_refresh
    client.cookies.set("incidentiq_refresh", old_refresh)
    assert client.post("/api/v1/auth/refresh").status_code == 401
    client.cookies.set("incidentiq_refresh", new_refresh)

    session_headers = {"Authorization": f"Bearer {tokens['access_token']}"}
    assert client.get("/api/v1/auth/me", headers=session_headers).status_code == 200
    assert client.post("/api/v1/auth/logout").status_code == 200
    assert client.get("/api/v1/auth/me", headers=session_headers).status_code == 401
    assert client.post("/api/v1/auth/refresh").status_code == 401

    active_login = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "strong-password"},
    )
    active_tokens = active_login.json()
    with test_db() as db:
        user = db.query(User).filter(User.email == email).one()
        user.is_active = False
        db.commit()
    assert client.post("/api/v1/auth/refresh").status_code == 401
    assert client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {active_tokens['access_token']}"},
    ).status_code == 401
    assert client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "strong-password"},
    ).status_code == 401


def test_incident_assignment_requires_active_organization_member(client, test_db):
    unique = uuid.uuid4().hex
    admin = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Workspace Admin",
            "email": f"admin-{unique}@example.com",
            "password": "strong-password",
            "organization_name": f"Assignment Workspace {unique}",
        },
    )
    admin_headers = {"Authorization": f"Bearer {admin.json()['access_token']}"}
    incident = client.post(
        "/api/v1/incidents",
        json={"title": "Assignment tenant check"},
        headers=admin_headers,
    )
    own_member = client.get("/api/v1/team", headers=admin_headers).json()[0]

    other_admin = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Other Admin",
            "email": f"other-{unique}@example.com",
            "password": "strong-password",
            "organization_name": f"Other Assignment Workspace {unique}",
        },
    )
    other_headers = {"Authorization": f"Bearer {other_admin.json()['access_token']}"}
    other_member = client.get("/api/v1/team", headers=other_headers).json()[0]

    assert client.post(
        f"/api/v1/incidents/{incident.json()['id']}/assign",
        params={"assignee_id": other_member["id"]},
        headers=admin_headers,
    ).status_code == 404
    assert client.put(
        f"/api/v1/incidents/{incident.json()['id']}",
        json={"assigned_to": other_member["id"]},
        headers=admin_headers,
    ).status_code == 404
    assert client.post(
        f"/api/v1/incidents/{incident.json()['id']}/assign",
        params={"assignee_id": own_member["id"]},
        headers=admin_headers,
    ).status_code == 200

    inactive_member = client.post(
        "/api/v1/team",
        json={
            "name": "Inactive Engineer",
            "email": f"inactive-{unique}@example.com",
            "role": "Engineer",
        },
        headers=admin_headers,
    ).json()
    with test_db() as db:
        member = db.get(User, inactive_member["id"])
        member.is_active = False
        db.commit()
    assert client.post(
        f"/api/v1/incidents/{incident.json()['id']}/assign",
        params={"assignee_id": inactive_member["id"]},
        headers=admin_headers,
    ).status_code == 404
    assert client.put(
        f"/api/v1/incidents/{incident.json()['id']}",
        json={"assigned_to": inactive_member["id"]},
        headers=admin_headers,
    ).status_code == 404
