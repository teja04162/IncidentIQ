# Security

IncidentIQ isolates organizations through organization IDs on incidents, memories, projects, and notifications. Passwords use salted PBKDF2-SHA256. Access and refresh JWTs are tied to persisted sessions; refresh tokens rotate on use, live in an HttpOnly same-site cookie, and logout revokes the session. Set `SECRET_KEY` to a unique random value of at least 32 bytes before starting the API.

Log content is treated as untrusted text and is never executed. AI suggestions require human review. Hindsight memory calls are isolated by organization-specific bank names. Secrets belong in local environment files, not `.env.example` or source control. Rotate any Groq or Hindsight credentials that were previously copied into an example file.

The Docker Compose port bindings are loopback-only for local development and are not a production deployment configuration. Production deployments should terminate TLS, restrict CORS origins, use PostgreSQL TLS, add server-side rate limiting, and run dependency/security scans. If `SECRET_KEY` is changed, existing sessions are invalidated.
