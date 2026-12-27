# Development Environment

## Required Local Tooling (When Implementation Begins)

| Tool | Version | Purpose |
| :--- | :--- | :--- |
| **Bun** | Latest stable (1.x+) | TypeScript runtime, package manager, test runner, `apps/api` |
| **Node.js** | LTS (20/22+) | Optional compatibility for Next.js tooling where needed |
| **Python** | 3.12+ | `services/engine` runtime |
| **uv** *(recommended)* | Latest | Fast, deterministic Python virtualenvs & lockfiles |
| **Docker & Docker Compose** | Latest | Local PostgreSQL (optional vs. Neon dev branch) and MinIO (S3-compatible) |
| **Android Studio + JDK 17+** | Latest *(Phase 2)* | Building/testing `apps/android` Kotlin shell |

---

## Planned Local Service Topology

```text
apps/web        -> http://localhost:3000  (Next.js dev server)
apps/api        -> http://localhost:4000  (Bun + Hono hot reload)
services/engine -> http://localhost:8000  (FastAPI + Uvicorn --reload, internal)
PostgreSQL      -> Neon dev branch OR local Docker postgres:16 (:5432)
Object Storage  -> Local Docker MinIO (:9000 API / :9001 Console)
```

---

## Environment Variables (Template Outline)

Each app/service maintains a committed `.env.example` (never real secrets):

- `apps/web`: `NEXT_PUBLIC_API_URL`, `AUTH_SECRET`, `AUTH_URL`
- `apps/api`: `DATABASE_URL`, `DIRECT_DATABASE_URL`, `ENGINE_BASE_URL`, `ENGINE_HMAC_SECRET`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `JWT_PRIVATE_KEY`, `JWT_PUBLIC_KEY`, `LLM_API_KEY` *(optional, Phase 2)*
- `services/engine`: `ENGINE_HMAC_SECRET`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `MAX_WORKER_COUNT`, `MAX_JOB_SECONDS`, `MAX_WORKER_MEMORY_MB`

---

## Developer Workflow Guidelines

- Use **Neon database branches** for feature/PR isolation when testing against cloud Postgres, or local Docker Postgres for completely offline development.
- Run contract tests across `packages/schema/fixtures/` whenever modifying either Zod or Pydantic models.
- Never require an LLM API key to boot, develop, or run tests on the core platform.
