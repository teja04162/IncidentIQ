# IncidentIQ

IncidentIQ is an AI-assisted incident response workspace. It stores incidents and verified resolutions in PostgreSQL, retains verified resolutions in organization-scoped Hindsight memory banks, recalls relevant history during later investigations, and uses Groq to produce structured diagnostic suggestions.

> AI output is advisory. Engineers remain responsible for verifying diagnoses and resolutions. Demo records are synthetic.

## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [System architecture](#system-architecture)
- [Incident lifecycle](#incident-lifecycle)
- [Before-and-after memory demo](#before-and-after-memory-demo)
- [Requirements](#requirements)
- [Setup](#setup)
- [Hindsight and Groq integration](#hindsight-and-groq-integration)
- [API reference](#api-reference)
- [Testing](#testing)
- [Security and privacy](#security-and-privacy)
- [Troubleshooting](#troubleshooting)
- [Project structure](#project-structure)

## Features

- Organization-scoped incident, project, team, analytics, and memory views.
- Incident intake, severity/status tracking, assignment, logs, timeline, analysis, feedback, and verified resolution.
- Hindsight operations for creating an organization bank, recalling similar incidents, reflecting on incident context, and retaining verified resolutions.
- Groq-backed structured diagnosis with historical memory supplied as context.
- PostgreSQL persistence for users, organizations, incidents, resolutions, analysis results, and related workspace records.
- Bearer access tokens and rotating, revocable refresh sessions using an HttpOnly cookie.
- Monitoring-event ingestion endpoint and interactive integration examples.

## Screenshots

These screenshots use the synthetic Acme Engineering demo workspace.

| Screen | Preview |
|---|---|
| Sign in | ![IncidentIQ sign-in screen](docs/screenshots/sign-in.png) |
| Operations overview | ![IncidentIQ overview with synthetic incident metrics](docs/screenshots/overview.png) |
| Incident queue | ![IncidentIQ incident queue](docs/screenshots/incidents.png) |
| Memory Explorer | ![IncidentIQ Memory Explorer showing Hindsight and verified resolutions](docs/screenshots/memory-explorer.png) |

## System architecture

The browser calls the FastAPI REST API. PostgreSQL is the source of truth for application records. Hindsight stores verified operational memories in a bank scoped to the signed-in organization. When configured, Groq receives the current incident and recalled memory and returns JSON validated against the diagnosis schema.

```mermaid
flowchart LR
    Engineer["On-call engineer"] --> Browser["React + TypeScript<br/>Vite :5174"]
    Browser -->|"REST /api/v1<br/>Bearer access token"| API["FastAPI :8000"]
    API -->|"Users, workspaces, incidents,<br/>resolutions, analysis"| PG[("PostgreSQL")]
    API -->|"Organization-scoped<br/>retain / recall / reflect"| Hindsight["Hindsight"]
    API -->|"Incident + recalled memories"| Groq["Groq API"]
    Groq -->|"Structured diagnosis JSON"| API
    API --> Browser
```

### Main data responsibilities

| Component | Responsibility |
|---|---|
| React, Vite, TypeScript | Sign-in, incident workflow, team and service management, analytics, integrations, and Memory Explorer. |
| FastAPI | Authentication, organization authorization, REST endpoints, orchestration, and validation of provider responses. |
| PostgreSQL | Users, organizations, projects, incidents, logs, timelines, verified resolution records, and saved analysis. |
| Hindsight | Persistent organization-scoped memory. Verified resolutions are retained; similar memories can be recalled and incident context can be reflected on. |
| Groq | Generates a schema-shaped diagnosis from incident details and the recalled memory supplied by the API. |

The Docker Compose configuration is for local development. Its web and API ports are bound to loopback; it is not a production deployment or TLS configuration.

## Incident lifecycle

This sequence shows the two-incident learning loop. In a clean workspace, the first analysis has no relevant prior memory. After a human confirms the resolution, the second analysis can recall that verified record. Hindsight reflection is returned as analysis context; recalled memories are passed to Groq.

```mermaid
sequenceDiagram
    actor Engineer
    participant UI as IncidentIQ UI
    participant API as FastAPI
    participant DB as PostgreSQL
    participant H as Hindsight
    participant G as Groq

    Engineer->>UI: Report first incident
    UI->>API: POST /api/v1/incidents
    API->>DB: Save incident
    DB-->>API: Incident ID
    API-->>UI: Incident created

    Engineer->>UI: Analyze first incident
    UI->>API: POST /incidents/{id}/analyze
    API->>DB: Load incident
    API->>H: Create organization bank and recall similar memories
    H-->>API: No relevant memory in a fresh bank
    API->>H: Reflect on incident details
    H-->>API: Reflection result
    API->>G: Incident + recalled memories
    G-->>API: Structured diagnosis
    API->>DB: Save diagnosis and memory status
    API-->>UI: Diagnosis + memory details

    Engineer->>UI: Confirm root cause and resolution
    UI->>API: POST /incidents/{id}/resolve
    API->>DB: Save verified resolution
    API->>H: Retain resolution tagged verified-resolution
    H-->>API: Retained or unavailable status
    API-->>UI: Resolution status

    Engineer->>UI: Report a similar second incident
    UI->>API: POST /api/v1/incidents
    API->>DB: Save second incident
    Engineer->>UI: Analyze second incident
    UI->>API: POST /incidents/{id}/analyze
    API->>H: Recall and reflect using organization bank
    H-->>API: Similar historical memory + reflection
    API->>G: Second incident + recalled memories
    G-->>API: Context-aware structured diagnosis
    API->>DB: Save second analysis
    API-->>UI: Diagnosis with historical context
```

## Before-and-after memory demo

Use a **fresh development workspace and empty Hindsight bank** for a clean comparison. An existing bank may already contain memories, so the first analysis is not guaranteed to be memory-free.

1. Configure valid `HINDSIGHT_API_KEY` and `GROQ_API_KEY` values and start the application.
2. Sign in to a fresh workspace. Create an incident such as:

   - Service: `Payment API`
   - Title: `Payment API returns HTTP 500`
   - Description/error: `Requests fail while database connections are accumulating.`

3. Run **Analyze**. With an empty bank, the first diagnosis has no relevant historical resolution. The API still returns a provider/memory status if a provider is unavailable.
4. Resolve the incident after human investigation. Enter the verified cause, resolution, and any successful/unsuccessful approaches or lessons learned. IncidentIQ saves the resolution in PostgreSQL and asks Hindsight to retain it as a `verified-resolution`.
5. Create a second, similar incident in the **same organization**, for example `Checkout requests intermittently time out while database connections rise`.
6. Run **Analyze** again. Hindsight recalls similar memories and reflects on the new incident; recalled memories are included in the Groq request. Review `similar_historical_incidents`, `previously_successful_fixes`, and the memory status in the result.

The exact diagnosis and recall ranking are provider-generated and may vary. Hindsight/Groq outages do not erase the incident or verified resolution saved in PostgreSQL. See [docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md) for a shorter walkthrough.

## Requirements

- **Docker path:** Docker Desktop with Docker Compose.
- **Local development:** Python 3.12 recommended, Node.js 20+, npm, and a reachable PostgreSQL database.
- A Hindsight API endpoint and API key for persistent memory operations.
- A Groq API key for LLM-generated diagnosis.

Hindsight and Groq credentials are optional for starting the API, but the corresponding live provider features will report unavailable until configured. Keep provider credentials in ignored local `.env` files; the example file intentionally contains blank provider keys.

## Setup

### Option A: Docker Compose (local)

From the repository root in PowerShell:

```powershell
Copy-Item .env.example .env
```

Edit `.env` before starting:

- Replace the example `SECRET_KEY` with a unique random value of at least 32 bytes. Generate one with `python -c "import secrets; print(secrets.token_urlsafe(48))"`.
- Set `GROQ_API_KEY` and `HINDSIGHT_API_KEY` if you want live AI and memory calls.
- Keep `CORS_ORIGINS` aligned with the browser origin. The local Compose UI is `http://localhost:5174`.

Then run:

```powershell
docker compose up --build
```

Open [http://localhost:5174](http://localhost:5174). The API health check is [http://localhost:8000/api/v1/health](http://localhost:8000/api/v1/health); interactive API documentation is at [http://localhost:8000/docs](http://localhost:8000/docs).

Compose starts a local PostgreSQL container and binds the UI/API to `127.0.0.1`. The database credentials in the Compose file are **development-only**; do not expose this Compose setup as a production service. Use `docker compose down` to stop the stack. Avoid `docker compose down -v` if you want to keep the database volume.

### Option B: Run against an installed PostgreSQL

1. Create a PostgreSQL database and user, and make sure the database server is running.
2. Copy the example environment file for both the repository root and backend working directory:

   ```powershell
   Copy-Item .env.example .env
   Copy-Item .env.example backend\.env
   ```

3. Edit both local files as needed:
   - Set a unique `SECRET_KEY` (at least 32 bytes); the application rejects the example placeholder.
   - Set `DATABASE_URL` in `backend\.env` to your PostgreSQL connection string, for example `postgresql+psycopg://USER:PASSWORD@127.0.0.1:5432/incidentiq`.
   - Set `GROQ_API_KEY`, `GROQ_MODEL`, `HINDSIGHT_API_URL`, `HINDSIGHT_API_KEY`, and `CORS_ORIGINS` as appropriate.
   - The root `.env` is used by Compose; `backend\.env` is read when running the API from the `backend` directory.
4. From the repository root, create a virtual environment and install backend dependencies:

   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   python -m pip install -r backend\requirements.txt
   ```

5. In one terminal, run the API from `backend`:

   ```powershell
   Set-Location backend
   python seed_demo.py
   python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
   ```

   The seed script is for a disposable development database. It seeds synthetic sample incidents only when the database has no organizations.

6. In a second terminal, start the UI:

   ```powershell
   Set-Location frontend
   npm ci
   npm run dev
   ```

   Vite uses port `5174` and requires it to be free. The default API URL is `http://localhost:8000/api/v1`; set `VITE_API_URL` in a local frontend environment file if your API runs elsewhere.

The API reads `.env` from its current working directory. Run Uvicorn from `backend`; starting `app.main:app` from the repository root without setting an app directory will fail to import the `app` package.

### Configuration reference

| Variable | Purpose |
|---|---|
| `SECRET_KEY` | Required signing secret; use a unique random value of at least 32 bytes. Changing it invalidates existing sessions. |
| `DATABASE_URL` | SQLAlchemy database URL. Compose overrides this for its internal PostgreSQL service. |
| `CORS_ORIGINS` | Comma-separated, exact browser origins allowed by the API. |
| `HINDSIGHT_API_URL` | Hindsight service base URL. |
| `HINDSIGHT_API_KEY` | Hindsight credential; blank disables live memory calls. |
| `GROQ_API_KEY` | Groq credential; blank disables LLM diagnosis. |
| `GROQ_MODEL` | Groq model name used for structured diagnosis. |
| `VITE_API_URL` | Optional frontend API base URL; defaults to `http://localhost:8000/api/v1`. |

For browser access from another LAN device, `localhost` refers to that device, not the development computer. Configure `VITE_API_URL` with the development computer's LAN address, allow the matching frontend origin in `CORS_ORIGINS`, and deliberately bind the backend/firewall for trusted LAN use. Do not expose the development API to the public internet.

## Hindsight and Groq integration

### Hindsight

IncidentIQ uses the `hindsight-client` package and the configured `HINDSIGHT_API_URL`/`HINDSIGHT_API_KEY`.

- Memory bank IDs are derived from the authenticated organization ID (`incidentiq-{organization_id}`), keeping workspace memory separated.
- Analysis creates/initializes the organization's bank, recalls similar incidents, and reflects on current incident details.
- A human-confirmed resolution is first stored in PostgreSQL, then retained in Hindsight with a `verified-resolution` tag.
- Memory Explorer shows provider availability and verified resolutions. Memory status and recall/reflection endpoints are available through the API.
- If Hindsight is unavailable, the incident/resolution remains in PostgreSQL; the UI/API report the unavailable memory state.

The current resolution workflow retains **verified resolutions**, not every newly reported incident as long-term Hindsight memory.

### Groq

When `GROQ_API_KEY` is configured, the API sends incident details and recalled memory to the configured `GROQ_MODEL`. The response is parsed against the `Diagnosis` Pydantic schema before saving/returning it. Without a key or when the provider is unavailable, the API returns an explicit unavailable diagnosis rather than claiming that a model ran.

## API reference

All routes are under `/api/v1`. Except for health, registration, and login, routes require a bearer access token unless noted. Login/registration/refresh also use the HttpOnly refresh cookie; the browser client sends credentials and refreshes access tokens automatically. The live OpenAPI schema and request/response models are available at `/docs` and `/openapi.json`.

### Health and authentication

| Method | Path | Access / purpose |
|---|---|---|
| `GET` | `/health` | Public health check. |
| `POST` | `/auth/register` | Public registration; creates the initial organization and user. |
| `POST` | `/auth/login` | Public sign-in. |
| `POST` | `/auth/refresh` | Refresh cookie; rotates the session refresh token. |
| `POST` | `/auth/logout` | Refresh cookie; revokes the session and clears the cookie. |
| `GET` | `/auth/me` | Current authenticated user and organization. |

### Workspace and incidents

| Method | Path | Access / purpose |
|---|---|---|
| `GET` | `/organizations` | List the current user's organization. |
| `POST` | `/organizations` | Authenticated; currently returns `403` because initial organization creation is through registration. |
| `GET`, `POST` | `/projects` | List or create projects; create requires an organization admin. |
| `PUT`, `DELETE` | `/projects/{project_id}` | Update/delete a project; requires an organization admin. |
| `GET`, `POST` | `/team` | List members; creating a member requires an organization admin. |
| `GET` | `/incidents` | List incidents; accepts `status`, `severity`, `search`, `page`, and `page_size` filters. |
| `POST` | `/incidents` | Create an incident in the current organization. |
| `GET`, `PUT` | `/incidents/{incident_id}` | Read/update an organization-scoped incident. |
| `PATCH` | `/incidents/{incident_id}/status` | Update incident status. |
| `POST` | `/incidents/{incident_id}/assign` | Assign to an active member of the same organization (`assignee_id` query parameter). |
| `POST` | `/incidents/{incident_id}/logs` | Append incident logs. |
| `POST` | `/incidents/{incident_id}/resolve` | Save a verified resolution and retain it in Hindsight when available. |
| `POST` | `/incidents/{incident_id}/analyze` | Recall/reflect, request structured diagnosis, and save the analysis. |
| `POST` | `/incidents/{incident_id}/reanalyze` | Run analysis again. |
| `GET` | `/incidents/{incident_id}/analysis` | Read the most recent saved analysis; returns `204` if none exists. |
| `POST` | `/incidents/{incident_id}/feedback` | Record feedback on an incident. |
| `GET` | `/incidents/{incident_id}/timeline` | Read the incident timeline. |

### AI, memory, analytics, and integrations

| Method | Path | Access / purpose |
|---|---|---|
| `POST` | `/assistant/chat` | Ask the AI assistant with optional incident context. |
| `GET` | `/memory/status` | Check Hindsight availability and the current organization's bank. |
| `POST` | `/memory/recall` | Search organization-scoped memories with a JSON `query`. |
| `POST` | `/memory/reflect` | Ask Hindsight to reflect on supplied incident/context JSON. |
| `GET` | `/memory/incidents` | List local incidents with recorded root cause/resolution. |
| `GET` | `/analytics/overview` | Summary counts and resolution-time metrics. |
| `GET` | `/analytics/severity` | Incident counts grouped by severity. |
| `GET` | `/analytics/services` | Incident counts grouped by service. |
| `GET` | `/notifications` | List organization notifications. |
| `POST` | `/integrations/events` | Create an incident from a monitoring event JSON body. |

Example incident request body:

```json
{
  "title": "Payment API returns HTTP 500",
  "description": "Requests fail while database connections accumulate.",
  "service_name": "Payment API",
  "environment": "production",
  "severity": "SEV-2",
  "error_message": "Connection pool exhausted"
}
```

Example verified resolution body for `POST /incidents/{incident_id}/resolve`:

```json
{
  "root_cause": "Connections were not returned to the pool.",
  "resolution": "Correct connection lifecycle handling and add pool saturation alerts.",
  "successful_approaches": "Verified connection release in the request cleanup path.",
  "unsuccessful_approaches": "Increasing the pool limit alone did not resolve the leak.",
  "lessons_learned": "Alert on connection wait time as well as pool utilization."
}
```

Use the interactive `/docs` page for authentication, complete schemas, and trying endpoints against a running local API.

## Testing

From the repository root, with the backend virtual environment active:

```powershell
Set-Location backend
python -m pytest tests -q
```

Build and type-check the frontend:

```powershell
Set-Location frontend
npm ci
npm run build
```

Validate Docker Compose configuration without starting containers:

```powershell
Set-Location ..
docker compose config --quiet
```

Backend tests cover authentication/session rotation and revocation, active-user checks, organization isolation, assignment authorization, and workspace workflows. There is not currently a separate frontend test suite.

## Security and privacy

- Never commit `.env`, `backend/.env`, provider credentials, database files, or generated secrets. `.env.example` contains placeholders only.
- Hindsight refresh credentials are held in an HttpOnly same-site cookie; access requests use bearer tokens. Changing `SECRET_KEY` invalidates sessions.
- Organization-scoped API access and Hindsight bank IDs are derived from the authenticated user. Never trust a client-supplied organization ID for access control.
- Incident text, logs, and stack traces can contain sensitive data. When configured, relevant incident details are sent to Hindsight and Groq; redact secrets and follow your organization's data-handling requirements.
- Verify AI suggestions and all historical context before acting. A remembered resolution is not automatically suitable for a new incident.
- Compose is loopback-only for local development. Production requires HTTPS/TLS, production database credentials and TLS, strict CORS, rate limiting, secret management, backups, operational monitoring, and a deployment migration strategy.

See [docs/SECURITY.md](docs/SECURITY.md) for the security policy and deployment considerations.

## Troubleshooting

| Symptom | Check |
|---|---|
| `ModuleNotFoundError: No module named 'app'` | Run Uvicorn from `backend`, or set the app directory explicitly. |
| API connection/CORS error | Confirm the API responds at `/api/v1/health`, Vite is on `5174`, and `CORS_ORIGINS` contains the exact browser origin. |
| API refuses to start about `SECRET_KEY` | Replace the example value with a unique random value of at least 32 bytes in the `.env` file loaded by that process. |
| PostgreSQL connection failure | Confirm PostgreSQL is running, the database exists, and `DATABASE_URL` points to the correct host/port/database. |
| Hindsight or Groq unavailable | Check the relevant key, endpoint, network connectivity, and API/provider status. Incidents and verified resolutions remain in PostgreSQL. |
| Port `5174` is busy | Stop the existing Vite process or change the Vite port and update the API's allowed `CORS_ORIGINS`. |

## Project structure

```text
backend/
  app/
    core/          Settings, database, and authentication
    services/      Hindsight and Groq adapters
    main.py        FastAPI routes and incident orchestration
    models.py      SQLAlchemy data models
    schemas.py     Pydantic request/response schemas
  tests/           Backend API and security tests
  seed_demo.py     Synthetic development data
frontend/
  src/             React application, API client, and styles
docs/
  screenshots/     README screenshots from the synthetic demo workspace
  DEMO_GUIDE.md
  SECURITY.md
docker-compose.yml
.env.example
```
