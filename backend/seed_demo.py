from app.core.database import Base, SessionLocal, engine
from app.core.security import hash_password
from app.models import Incident, Organization, Project, User


def seed():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    if db.query(Organization).count():
        demo = db.query(User).filter(User.email == "demo@incidentiq.local").first()
        if demo:
            demo.email = "demo@incidentiq.example"
            db.commit()
        return
    org = Organization(name="Acme Engineering", slug="acme-engineering")
    db.add(org)
    db.flush()
    db.add(User(
        email="demo@incidentiq.example",
        name="Demo Engineer",
        password_hash=hash_password("incidentiq-demo"),
        organization_id=org.id,
        role="Organization Admin",
    ))
    project = Project(organization_id=org.id, name="Payments Platform", description="Synthetic demo services")
    db.add(project)
    db.flush()
    sample = [
        ("Payment API connection pool exhaustion", "Payment API is returning HTTP 500 errors. Database connection pool is exhausted.", "Payment API", "SEV-1", "Database connection pool exhaustion caused by connections not being released.", "Correct connection lifecycle handling and configure an appropriate pool limit."),
        ("API gateway timeout", "Upstream service requests are timing out under load.", "API Gateway", "SEV-2", "Upstream timeout was too aggressive.", "Tune timeout budgets and add circuit breaking."),
        ("Memory leak in worker", "Worker memory usage grows until the pod is restarted.", "Background Worker", "SEV-2", "Long-lived event objects were retained.", "Release event references and add memory limit alerts."),
        ("Failed deployment", "New release health checks fail after rollout.", "Deployment Controller", "SEV-2", "Migration incompatibility.", "Rollback and gate migrations with health checks."),
        ("Redis cache failures", "Sessions intermittently fail to read cache keys.", "Session Service", "SEV-3", "Redis connection pool exhaustion.", "Reuse connections and configure pool limits."),
    ]
    for title, description, service, severity, root_cause, resolution in sample:
        db.add(Incident(
            organization_id=org.id,
            project_id=project.id,
            title=title,
            description=description,
            service_name=service,
            environment="production",
            severity=severity,
            status="Resolved",
            root_cause=root_cause,
            resolution=resolution,
            synthetic=True,
        ))
    db.commit()
    print("Demo workspace seeded.")


if __name__ == "__main__":
    seed()
