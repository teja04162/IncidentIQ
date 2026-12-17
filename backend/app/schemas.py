from pydantic import BaseModel, EmailStr, Field
from typing import Literal, Optional


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    organization_name: str = Field(min_length=2, max_length=100)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class OrganizationCreate(BaseModel):
    name: str


class ProjectCreate(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    description: str = Field(default="", max_length=1000)


class ProjectUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=100)
    description: Optional[str] = Field(default=None, max_length=1000)


class TeamMemberCreate(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    role: Literal["Engineer", "Organization Admin"] = "Engineer"


class IncidentCreate(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    description: str = ""
    service_name: str = "Unknown"
    environment: str = "production"
    severity: str = "SEV-3"
    priority: str = "Medium"
    error_message: str = ""
    stack_trace: str = ""
    application_logs: str = ""
    tags: str = ""
    project_id: Optional[str] = None
    synthetic: bool = False


class IncidentUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    service_name: Optional[str] = None
    project_id: Optional[str] = None
    environment: Optional[str] = None
    severity: Optional[str] = None
    priority: Optional[str] = None
    assigned_to: Optional[str] = None
    root_cause: Optional[str] = None
    resolution: Optional[str] = None
    tags: Optional[str] = None


class StatusUpdate(BaseModel):
    status: Literal["Open", "Acknowledged", "Investigating", "Mitigating", "Resolved", "Closed"]


class LogCreate(BaseModel):
    content: str = Field(min_length=1, max_length=2_000_000)
    source: str = "manual"


class ResolutionCreate(BaseModel):
    root_cause: str = Field(min_length=3)
    resolution: str = Field(min_length=3)
    troubleshooting_steps: str = ""
    successful_approaches: str = ""
    unsuccessful_approaches: str = ""
    lessons_learned: str = ""


class FeedbackCreate(BaseModel):
    category: str
    comment: str = ""


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=5000)
    incident_id: Optional[str] = None
