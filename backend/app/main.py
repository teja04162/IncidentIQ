import json
import re
import secrets
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Cookie, Depends, FastAPI, HTTPException, Query, Request, Response, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import Base, engine, get_db
from app.core.security import (
    create_token,
    get_current_user,
    hash_password,
    verify_password,
)
from app.models import (
    Incident,
    IncidentAnalysis,
    IncidentFeedback,
    IncidentLog,
    IncidentResolution,
    IncidentTimeline,
    Notification,
    Organization,
    Project,
    RefreshSession,
    User,
)
from app.schemas import (
    ChatRequest,
    FeedbackCreate,
    IncidentCreate,
    IncidentUpdate,
    LoginRequest,
    LogCreate,
    OrganizationCreate,
    ProjectCreate,
    ProjectUpdate,
    RegisterRequest,
    ResolutionCreate,
    StatusUpdate,
    TeamMemberCreate,
)
from app.services.groq_service import GroqService, GroqUnavailable
from app.services.hindsight_service import HindsightService, HindsightUnavailable


app = FastAPI(title="IncidentIQ", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in settings.cors_origins.split(",")],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

ACCESS_TOKEN_MINUTES = 60
REFRESH_TOKEN_DAYS = 7
REFRESH_COOKIE_NAME = "incidentiq_refresh"


@app.on_event("startup")
def startup():
    Base.metadata.create_all(bind=engine)


def org_for(user: User) -> str:
    if not user.organization_id:
        raise HTTPException(status_code=403, detail="User has no organization")
    return user.organization_id


def require_org_admin(user: User) -> None:
    if user.role.lower() not in {"admin", "organization admin"}:
        raise HTTPException(status_code=403, detail="Organization admin access required")


def incident_or_404(db: Session, incident_id: str, organization_id: str) -> Incident:
    incident = db.get(Incident, incident_id)
    if not incident or incident.organization_id != organization_id:
        raise HTTPException(status_code=404, detail="Incident not found")
    return incident


def project_or_404(db: Session, project_id: str, organization_id: str) -> Project:
    project = db.scalar(
        select(Project).where(
            Project.id == project_id,
            Project.organization_id == organization_id,
        )
    )
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return project


def active_member_or_404(db: Session, member_id: str, organization_id: str) -> User:
    member = db.scalar(
        select(User).where(
            User.id == member_id,
            User.organization_id == organization_id,
            User.is_active.is_(True),
        )
    )
    if not member:
        raise HTTPException(status_code=404, detail="Active organization member not found")
    return member


def issue_auth_tokens(db: Session, user: User) -> dict[str, str]:
    token_id = secrets.token_urlsafe(32)
    session = RefreshSession(
        user_id=user.id,
        token_jti=token_id,
        expires_at=datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(days=REFRESH_TOKEN_DAYS),
    )
    db.add(session)
    db.flush()
    return {
        "access_token": create_token(user.id, ACCESS_TOKEN_MINUTES, "access", session.id),
        "refresh_token": create_token(
            user.id,
            REFRESH_TOKEN_DAYS * 24 * 60,
            "refresh",
            session.id,
            token_id,
        ),
        "token_type": "bearer",
    }


def set_refresh_cookie(response: Response, refresh_token: str) -> None:
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=refresh_token,
        max_age=REFRESH_TOKEN_DAYS * 24 * 60 * 60,
        httponly=True,
        secure=settings.environment.lower() not in {"development", "dev", "test"},
        samesite="lax",
        path="/api/v1/auth",
    )


def require_trusted_auth_origin(request: Request) -> None:
    origin = request.headers.get("origin")
    allowed_origins = {item.strip() for item in settings.cors_origins.split(",")}
    if origin and origin not in allowed_origins:
        raise HTTPException(status_code=403, detail="Untrusted request origin")


def auth_response(response: Response, tokens: dict[str, str]) -> dict[str, str]:
    set_refresh_cookie(response, tokens["refresh_token"])
    return {"access_token": tokens["access_token"], "token_type": "bearer"}


@app.get("/api/v1/health")
def health():
    return {"status": "ok", "service": "IncidentIQ", "environment": settings.environment}


@app.post("/api/v1/auth/register")
def register(payload: RegisterRequest, response: Response, db: Session = Depends(get_db)):
    if db.scalar(select(User).where(User.email == payload.email.lower())):
        raise HTTPException(status_code=409, detail="Email is already registered")
    slug = re.sub(r"[^a-z0-9]+", "-", payload.organization_name.lower()).strip("-")
    organization = Organization(name=payload.organization_name, slug=slug)
    db.add(organization)
    db.flush()
    user = User(
        email=payload.email.lower(),
        name=payload.name,
        password_hash=hash_password(payload.password),
        organization_id=organization.id,
        role="Organization Admin",
    )
    db.add(user)
    db.flush()
    tokens = issue_auth_tokens(db, user)
    db.commit()
    return auth_response(response, tokens)


@app.post("/api/v1/auth/login")
def login(payload: LoginRequest, response: Response, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == payload.email.lower()))
    if not user or not user.is_active or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    tokens = issue_auth_tokens(db, user)
    db.commit()
    return auth_response(response, tokens)


@app.post("/api/v1/auth/refresh")
def refresh_token(
    request: Request,
    response: Response,
    refresh_token: str | None = Cookie(default=None, alias=REFRESH_COOKIE_NAME),
    db: Session = Depends(get_db),
):
    require_trusted_auth_origin(request)
    if not refresh_token:
        raise HTTPException(status_code=401, detail="Invalid refresh token")
    try:
        claims = jwt.decode(refresh_token, settings.secret_key, algorithms=["HS256"])
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=401, detail="Invalid refresh token") from exc
    subject = claims.get("sub")
    session_id = claims.get("sid")
    token_id = claims.get("jti")
    if (
        claims.get("type") != "refresh"
        or not isinstance(subject, str)
        or not isinstance(session_id, str)
        or not isinstance(token_id, str)
    ):
        raise HTTPException(status_code=401, detail="Invalid refresh token")
    session = db.get(RefreshSession, session_id)
    user = db.get(User, subject)
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    if (
        not session
        or session.user_id != subject
        or session.token_jti != token_id
        or session.revoked_at is not None
        or session.expires_at <= now
        or not user
        or not user.is_active
    ):
        raise HTTPException(status_code=401, detail="Invalid refresh token")
    next_token_id = secrets.token_urlsafe(32)
    result = db.execute(
        update(RefreshSession)
        .where(
            RefreshSession.id == session_id,
            RefreshSession.user_id == subject,
            RefreshSession.token_jti == token_id,
            RefreshSession.revoked_at.is_(None),
            RefreshSession.expires_at > now,
        )
        .values(
            token_jti=next_token_id,
            expires_at=now + timedelta(days=REFRESH_TOKEN_DAYS),
        )
    )
    if result.rowcount != 1:
        db.rollback()
        raise HTTPException(status_code=401, detail="Invalid refresh token")
    db.commit()
    tokens = {
        "access_token": create_token(user.id, ACCESS_TOKEN_MINUTES, "access", session_id),
        "refresh_token": create_token(
            user.id,
            REFRESH_TOKEN_DAYS * 24 * 60,
            "refresh",
            session_id,
            next_token_id,
        ),
        "token_type": "bearer",
    }
    return auth_response(response, tokens)


@app.post("/api/v1/auth/logout")
def logout(
    request: Request,
    response: Response,
    refresh_token: str | None = Cookie(default=None, alias=REFRESH_COOKIE_NAME),
    db: Session = Depends(get_db),
):
    require_trusted_auth_origin(request)
    if refresh_token:
        try:
            claims = jwt.decode(refresh_token, settings.secret_key, algorithms=["HS256"])
        except jwt.PyJWTError:
            claims = {}
        subject = claims.get("sub")
        session_id = claims.get("sid")
        if claims.get("type") == "refresh" and isinstance(subject, str) and isinstance(session_id, str):
            result = db.execute(
                update(RefreshSession)
                .where(
                    RefreshSession.id == session_id,
                    RefreshSession.user_id == subject,
                    RefreshSession.revoked_at.is_(None),
                )
                .values(revoked_at=datetime.now(timezone.utc).replace(tzinfo=None))
            )
            if result.rowcount:
                db.commit()
    response.delete_cookie(key=REFRESH_COOKIE_NAME, path="/api/v1/auth", httponly=True, samesite="lax")
    return {"message": "Logged out"}


@app.get("/api/v1/auth/me")
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    org = db.get(Organization, org_for(user))
    return {"id": user.id, "name": user.name, "email": user.email, "role": user.role, "organization": org.name}


@app.get("/api/v1/organizations")
def organizations(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    org = db.get(Organization, org_for(user))
    return [{"id": org.id, "name": org.name, "slug": org.slug}]


@app.post("/api/v1/organizations")
def create_org(payload: OrganizationCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    raise HTTPException(status_code=403, detail="Use registration to create the initial organization")


@app.get("/api/v1/projects")
def projects(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.scalars(select(Project).where(Project.organization_id == org_for(user))).all()


@app.post("/api/v1/projects")
def create_project(payload: ProjectCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require_org_admin(user)
    project = Project(organization_id=org_for(user), name=payload.name, description=payload.description)
    db.add(project)
    db.commit()
    db.refresh(project)
    return project


@app.put("/api/v1/projects/{project_id}")
def update_project(
    project_id: str,
    payload: ProjectUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_org_admin(user)
    project = project_or_404(db, project_id, org_for(user))
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(project, key, value)
    db.commit()
    db.refresh(project)
    return project


@app.delete("/api/v1/projects/{project_id}")
def delete_project(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require_org_admin(user)
    project = project_or_404(db, project_id, org_for(user))
    incidents = db.scalars(select(Incident).where(Incident.project_id == project.id)).all()
    for incident in incidents:
        incident.project_id = None
    db.delete(project)
    db.commit()
    return {"message": "Project deleted"}


@app.get("/api/v1/team")
def list_team(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    members = db.scalars(
        select(User)
        .where(User.organization_id == org_for(user))
        .order_by(User.created_at.asc())
    ).all()
    return [
        {
            "id": member.id,
            "name": member.name,
            "email": member.email,
            "role": member.role,
            "is_active": member.is_active,
            "created_at": member.created_at,
        }
        for member in members
    ]


@app.post("/api/v1/team", status_code=201)
def create_team_member(
    payload: TeamMemberCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_org_admin(user)
    email = str(payload.email).lower()
    if db.scalar(select(User).where(func.lower(User.email) == email)):
        raise HTTPException(status_code=409, detail="Email is already registered")
    temporary_password = secrets.token_urlsafe(18)
    member = User(
        email=email,
        name=payload.name,
        password_hash=hash_password(temporary_password),
        organization_id=org_for(user),
        role=payload.role,
    )
    db.add(member)
    db.commit()
    db.refresh(member)
    return {
        "id": member.id,
        "name": member.name,
        "email": member.email,
        "role": member.role,
        "is_active": member.is_active,
        "created_at": member.created_at,
        "temporary_password": temporary_password,
    }


@app.get("/api/v1/incidents")
def list_incidents(
    status: str | None = None,
    severity: str | None = None,
    search: str | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = select(Incident).where(Incident.organization_id == org_for(user))
    if status:
        query = query.where(Incident.status == status)
    if severity:
        query = query.where(Incident.severity == severity)
    if search:
        pattern = f"%{search}%"
        query = query.where((Incident.title.ilike(pattern)) | (Incident.error_message.ilike(pattern)))
    total = len(db.scalars(query).all())
    items = db.scalars(query.order_by(Incident.created_at.desc()).offset((page - 1) * page_size).limit(page_size)).all()
    return {"items": items, "total": total, "page": page, "page_size": page_size}


@app.post("/api/v1/incidents", status_code=201)
def create_incident(payload: IncidentCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if payload.project_id:
        project_or_404(db, payload.project_id, org_for(user))
    incident = Incident(organization_id=org_for(user), **payload.model_dump())
    db.add(incident)
    db.flush()
    db.add(IncidentTimeline(incident_id=incident.id, action="Incident created", details=payload.title))
    db.commit()
    db.refresh(incident)
    return incident


@app.get("/api/v1/incidents/{incident_id}")
def get_incident(incident_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return incident_or_404(db, incident_id, org_for(user))


@app.put("/api/v1/incidents/{incident_id}")
def update_incident(
    incident_id: str,
    payload: IncidentUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    incident = incident_or_404(db, incident_id, org_for(user))
    updates = payload.model_dump(exclude_unset=True)
    if updates.get("project_id"):
        project_or_404(db, updates["project_id"], org_for(user))
    if updates.get("assigned_to"):
        active_member_or_404(db, updates["assigned_to"], org_for(user))
    for key, value in updates.items():
        setattr(incident, key, value)
    db.add(IncidentTimeline(incident_id=incident.id, action="Incident updated", details="Incident details changed"))
    db.commit()
    db.refresh(incident)
    return incident


@app.patch("/api/v1/incidents/{incident_id}/status")
def update_status(
    incident_id: str,
    payload: StatusUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    incident = incident_or_404(db, incident_id, org_for(user))
    old_status = incident.status
    incident.status = payload.status
    if payload.status == "Acknowledged" and not incident.acknowledged_at:
        incident.acknowledged_at = datetime.utcnow()
    if payload.status in {"Resolved", "Closed"}:
        incident.resolved_at = datetime.utcnow()
    db.add(IncidentTimeline(
        incident_id=incident.id,
        action="Status changed",
        details=f"{old_status} -> {payload.status}",
    ))
    db.commit()
    db.refresh(incident)
    return incident


@app.post("/api/v1/incidents/{incident_id}/assign")
def assign_incident(
    incident_id: str,
    assignee_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    incident = incident_or_404(db, incident_id, org_for(user))
    active_member_or_404(db, assignee_id, incident.organization_id)
    incident.assigned_to = assignee_id
    db.add(IncidentTimeline(incident_id=incident.id, action="Incident assigned", details=assignee_id))
    db.commit()
    return incident


@app.post("/api/v1/incidents/{incident_id}/logs")
def add_log(
    incident_id: str,
    payload: LogCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    incident = incident_or_404(db, incident_id, org_for(user))
    incident.application_logs = (incident.application_logs + "\n" + payload.content).strip()
    log = IncidentLog(incident_id=incident.id, content=payload.content, source=payload.source)
    db.add(log)
    db.commit()
    return {"message": "Log added", "incident_id": incident.id}


@app.post("/api/v1/incidents/{incident_id}/resolve")
def resolve_incident(
    incident_id: str,
    payload: ResolutionCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    incident = incident_or_404(db, incident_id, org_for(user))
    incident.root_cause = payload.root_cause
    incident.resolution = payload.resolution
    incident.status = "Resolved"
    incident.resolved_at = datetime.utcnow()
    resolution = IncidentResolution(
        incident_id=incident.id,
        confirmed_by=user.id,
        **payload.model_dump(),
    )
    db.add(resolution)
    db.add(IncidentTimeline(incident_id=incident.id, action="Verified resolution confirmed", details=payload.root_cause))
    db.commit()

    memory_payload = {
        "incident_id": incident.id,
        "service": incident.service_name,
        "environment": incident.environment,
        "category": incident.error_message[:200],
        "root_cause": payload.root_cause,
        "resolution": payload.resolution,
        "successful_approaches": payload.successful_approaches,
        "unsuccessful_approaches": payload.unsuccessful_approaches,
        "lessons_learned": payload.lessons_learned,
        "verified": True,
    }
    try:
        retained = HindsightService().retain_resolution(org_for(user), memory_payload)
        memory_status = "retained"
    except HindsightUnavailable as exc:
        retained = {"error": str(exc)}
        memory_status = "unavailable"
    return {"message": "Incident resolved", "memory_status": memory_status, "retained": retained}


@app.post("/api/v1/incidents/{incident_id}/analyze")
def analyze_incident(incident_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    incident = incident_or_404(db, incident_id, org_for(user))
    incident_data = {
        "incident_id": incident.id,
        "title": incident.title,
        "description": incident.description,
        "service": incident.service_name,
        "environment": incident.environment,
        "severity": incident.severity,
        "error_message": incident.error_message,
        "logs": incident.application_logs,
        "stack_trace": incident.stack_trace,
        "category": incident.error_message[:200] or incident.title,
    }
    memories: list[dict] = []
    memory_status = "no_memories"
    memory_details: dict = {}
    hindsight = HindsightService()
    try:
        try:
            hindsight.create_memory_bank(org_for(user))
        except HindsightUnavailable:
            pass
        query = f"{incident.service_name} {incident.error_message} {incident.description}"
        recalled = hindsight.recall_similar_incidents(org_for(user), query)
        raw_memories = recalled.get("memories", recalled.get("results", []))
        memories = [item for item in raw_memories if isinstance(item, dict)]
        memory_status = "recalled" if memories else "no_memories"
        try:
            memory_details = hindsight.reflect_on_incident(org_for(user), incident_data)
        except HindsightUnavailable:
            memory_details = {"status": "reflection_unavailable"}
    except HindsightUnavailable as exc:
        memory_status = "unavailable"
        memory_details = {"status": "unavailable", "message": str(exc)}

    try:
        diagnosis = GroqService().analyze(incident_data, memories)
        result = diagnosis.model_dump()
    except GroqUnavailable as exc:
        result = {
            "summary": "Groq analysis is unavailable. The incident is preserved for later analysis.",
            "detected_error_type": "Provider unavailable",
            "potential_root_causes": [],
            "similar_historical_incidents": [],
            "previously_successful_fixes": [],
            "failed_approaches_to_avoid": [],
            "recommended_troubleshooting_sequence": ["Review the incident details and original logs manually."],
            "risk_level": "Unknown",
            "confidence_or_uncertainty": str(exc),
            "preventive_recommendations": [],
            "memory_usage_explanation": (
                "Relevant historical memories were used." if memories
                else "No relevant historical memory was used."
            ),
        }

    if memories:
        result["similar_historical_incidents"] = memories
    analysis = IncidentAnalysis(
        incident_id=incident.id,
        organization_id=org_for(user),
        result_json=json.dumps(result),
        memory_status=memory_status,
    )
    db.add(analysis)
    db.commit()
    return {"diagnosis": result, "memory_status": memory_status, "memory_details": memory_details}


@app.post("/api/v1/incidents/{incident_id}/reanalyze")
def reanalyze(incident_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return analyze_incident(incident_id, user, db)


@app.get("/api/v1/incidents/{incident_id}/analysis")
def get_analysis(incident_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    incident = incident_or_404(db, incident_id, org_for(user))
    analysis = db.scalar(
        select(IncidentAnalysis)
        .where(IncidentAnalysis.incident_id == incident.id)
        .order_by(IncidentAnalysis.created_at.desc())
    )
    if not analysis:
        return Response(status_code=204)
    return {"diagnosis": json.loads(analysis.result_json), "memory_status": analysis.memory_status}


@app.post("/api/v1/incidents/{incident_id}/feedback")
def feedback(
    incident_id: str,
    payload: FeedbackCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    incident = incident_or_404(db, incident_id, org_for(user))
    db.add(IncidentFeedback(
        incident_id=incident.id,
        user_id=user.id,
        category=payload.category,
        comment=payload.comment,
    ))
    db.commit()
    return {"message": "Feedback recorded"}


@app.get("/api/v1/incidents/{incident_id}/timeline")
def timeline(incident_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    incident = incident_or_404(db, incident_id, org_for(user))
    return db.scalars(
        select(IncidentTimeline).where(IncidentTimeline.incident_id == incident.id).order_by(IncidentTimeline.created_at)
    ).all()


@app.post("/api/v1/assistant/chat")
def chat(payload: ChatRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    memories: list[dict] = []
    incident_context = ""
    if payload.incident_id:
        incident = incident_or_404(db, payload.incident_id, org_for(user))
        incident_context = f"{incident.title} {incident.description} {incident.error_message}"
    try:
        recalled = HindsightService().recall_similar_incidents(
            org_for(user),
            f"{payload.message} {incident_context}",
        )
        memories = recalled.get("memories", recalled.get("results", []))
    except HindsightUnavailable:
        memories = []

    if settings.groq_api_key:
        try:
            return {
                "answer": GroqService().analyze(
                    {"title": payload.message, "description": incident_context},
                    memories,
                ).model_dump(),
                "memories": memories,
            }
        except GroqUnavailable:
            pass
    return {
        "answer": {
            "summary": "Configure GROQ_API_KEY to enable conversational analysis.",
            "memory_usage_explanation": (
                f"{len(memories)} relevant memory result(s) were available."
                if memories else "No relevant historical memory was available."
            ),
        },
        "memories": memories,
    }


@app.get("/api/v1/memory/status")
def memory_status(user: User = Depends(get_current_user)):
    return HindsightService().status(org_for(user))


@app.post("/api/v1/memory/recall")
def recall_memory(payload: dict, user: User = Depends(get_current_user)):
    try:
        return HindsightService().recall_similar_incidents(org_for(user), str(payload.get("query", "")))
    except HindsightUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.post("/api/v1/memory/reflect")
def reflect_memory(payload: dict, user: User = Depends(get_current_user)):
    try:
        return HindsightService().reflect_on_incident(org_for(user), payload)
    except HindsightUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.get("/api/v1/memory/incidents")
def memory_incidents(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    incidents = db.scalars(
        select(Incident).where(
            Incident.organization_id == org_for(user),
            Incident.root_cause != "",
        ).order_by(Incident.updated_at.desc())
    ).all()
    return [
        {
            "incident_id": item.id,
            "title": item.title,
            "service": item.service_name,
            "root_cause": item.root_cause,
            "resolution": item.resolution,
            "created_at": item.created_at,
        }
        for item in incidents
    ]


@app.get("/api/v1/analytics/overview")
def analytics_overview(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    incidents = db.scalars(select(Incident).where(Incident.organization_id == org_for(user))).all()
    resolved = [item for item in incidents if item.status in {"Resolved", "Closed"}]
    active = [item for item in incidents if item.status not in {"Resolved", "Closed"}]
    critical = [item for item in incidents if item.severity == "SEV-1"]
    resolve_times = [
        (item.resolved_at - item.created_at).total_seconds() / 60
        for item in resolved
        if item.resolved_at
    ]
    return {
        "total_incidents": len(incidents),
        "active_incidents": len(active),
        "critical_incidents": len(critical),
        "resolved_incidents": len(resolved),
        "mttr_minutes": round(sum(resolve_times) / len(resolve_times), 1) if resolve_times else 0,
        "mtta_minutes": 0,
        "synthetic_incidents": sum(1 for item in incidents if item.synthetic),
    }


@app.get("/api/v1/analytics/severity")
def analytics_severity(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.execute(
        select(Incident.severity, func.count(Incident.id))
        .where(Incident.organization_id == org_for(user))
        .group_by(Incident.severity)
    ).all()
    return [{"severity": severity, "count": count} for severity, count in rows]


@app.get("/api/v1/analytics/services")
def analytics_services(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.execute(
        select(Incident.service_name, func.count(Incident.id))
        .where(Incident.organization_id == org_for(user))
        .group_by(Incident.service_name)
    ).all()
    return [{"service": service, "count": count} for service, count in rows]


@app.get("/api/v1/notifications")
def notifications(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.scalars(
        select(Notification)
        .where(Notification.organization_id == org_for(user))
        .order_by(Notification.created_at.desc())
    ).all()


@app.post("/api/v1/integrations/events")
def ingest_event(payload: dict, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    incident = Incident(
        organization_id=org_for(user),
        title=str(payload.get("title", "Ingested monitoring event")),
        description=str(payload.get("description", "")),
        service_name=str(payload.get("service", "Unknown")),
        environment=str(payload.get("environment", "production")),
        severity=str(payload.get("severity", "SEV-3")),
        error_message=str(payload.get("error_message", "")),
        application_logs=str(payload.get("logs", "")),
    )
    db.add(incident)
    db.commit()
    db.refresh(incident)
    return incident
