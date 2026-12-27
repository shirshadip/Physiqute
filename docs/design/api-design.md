# API Design

## Conventions

- **Base URL:** `/api/v1` (versioned from Day 1).
- **Content-Type:** `application/json` (SSE endpoints return `text/event-stream`).
- **Authentication:**
  - Web browser: `HttpOnly; Secure; SameSite=Lax` session cookie (Auth.js v5).
  - Android / programmatic clients: `Authorization: Bearer <short-lived-jwt>`.
- **Idempotency:** Mutating simulation submissions accept an `Idempotency-Key` header.
- **Correlation:** Every response echoes `X-Request-Id`.
- **Pagination:** Cursor-based (`?cursor=...&limit=25`, max `100`).

---

## Standard Error Envelope

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Experiment definition failed schema validation.",
    "requestId": "req_01J...",
    "details": [
      { "path": "/objects/1/mass/value", "message": "Must be greater than 0" }
    ]
  }
}
```

Standard HTTP codes: `400` malformed request, `401` unauthenticated, `403` forbidden, `404` not found, `409` conflict/revision mismatch, `422` schema/physics validation failed, `429` rate limited, `503` compute unavailable.

---

## Public API Endpoints (`apps/api`)

### Auth & User
| Method | Endpoint | Phase | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/mobile/token` | Phase 2 | Exchange OAuth PKCE code for short-lived JWT + rotating refresh token |
| `POST` | `/api/v1/auth/mobile/refresh` | Phase 2 | Rotate refresh token and issue new access JWT |
| `POST` | `/api/v1/auth/logout` | Phase 1 | Revoke session / refresh token |
| `GET` | `/api/v1/me` | Phase 1 | Current user profile & preferences |

### Projects & Experiments
| Method | Endpoint | Phase | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/projects` | Phase 1 | List user's projects |
| `POST` | `/api/v1/projects` | Phase 1 | Create project |
| `GET` | `/api/v1/projects/{projectId}` | Phase 1 | Fetch project & experiment summaries |
| `PATCH` | `/api/v1/projects/{projectId}` | Phase 1 | Update metadata / archive |
| `DELETE` | `/api/v1/projects/{projectId}` | Phase 1 | Delete project |
| `POST` | `/api/v1/projects/{projectId}/experiments` | Phase 1 | Create experiment (blank or from template) |
| `GET` | `/api/v1/experiments/{experimentId}` | Phase 1 | Fetch experiment + latest `scene_version` |
| `PUT` | `/api/v1/experiments/{experimentId}/version` | Phase 1 | Save validated new immutable revision |
| `GET` | `/api/v1/experiments/{experimentId}/versions` | Phase 1 | List revision history |
| `POST` | `/api/v1/experiments/validate` | Phase 1 | Dry-run schema + unit validation |
| `GET` | `/api/v1/templates` | Phase 1 | List published starter templates |

### Simulations & Streaming
| Method | Endpoint | Phase | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/simulations` | Phase 1 | Submit Experiment JSON (returns `200` on cache hit or `202` with `jobId`) |
| `GET` | `/api/v1/simulations/{jobId}` | Phase 1 | Get job status, progress, error, or completed result summary + presigned artifact URL |
| `GET` | `/api/v1/simulations/{jobId}/events` | Phase 1 | **SSE stream** (`queued`, `started`, `progress`, `completed`, `failed`, `cancelled`) |
| `POST` | `/api/v1/simulations/{jobId}/cancel` | Phase 1 | Request cooperative cancellation |
| `GET` | `/api/v1/experiments/{experimentId}/measurements` | Phase 1 | List saved measurement snapshots |
| `POST` | `/api/v1/experiments/{experimentId}/measurements` | Phase 1 | Save probe snapshot |

### Sharing & AI
| Method | Endpoint | Phase | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/experiments/{experimentId}/shares` | Phase 2 | Create read-only share link pinned to a revision |
| `GET` | `/api/v1/shares/{token}` | Phase 2 | Public read-only fetch of shared experiment |
| `POST` | `/api/v1/ai/experiments/generate` | Phase 2 | Natural-language prompt → validated Experiment / Patch + explanation |
| `POST` | `/api/v1/ai/explain` | Phase 2 | Explain equations/results grounded in authoritative engine output |

---

## SSE Event Format

`GET /api/v1/simulations/{jobId}/events`

```text
event: progress
id: 3
data: {"jobId":"job_123","status":"running","percent":45,"phase":"integrating","tCurrent":1.12}

event: completed
id: 4
data: {"jobId":"job_123","status":"completed","executionMs":284,"summary":{"acceleration_m_s2":3.206},"artifactUrl":"https://..."}
```

Heartbeat comments (`: keep-alive\n\n`) are emitted every 15 seconds so proxies never close idle connections.

---

## Internal Service API (`apps/api` → `services/engine`)

Private network only; authenticated via HMAC-SHA256 (`X-Physiqute-Signature`, `X-Physiqute-Timestamp`):

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/internal/v1/health` | Liveness + active worker count + available domains |
| `POST` | `/internal/v1/validate` | Deep Pint dimensional & symbolic safety check |
| `POST` | `/internal/v1/jobs/execute` | Dispatch simulation job to isolated worker subprocess |
| `POST` | `/internal/v1/jobs/{jobId}/cancel` | Terminate or signal running worker |
| `POST` | `/internal/v1/jobs/{jobId}/callback` | *(Engine → API)* Report progress, completion, or failure |
