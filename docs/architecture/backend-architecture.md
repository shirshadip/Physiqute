# Backend Architecture

## Technology Choice: Bun + Hono (Modular Monolith)

We evaluate two options for the TypeScript backend:

| Option | Pros | Cons | Decision |
| :--- | :--- | :--- | :--- |
| **Next.js Route Handlers only** | Single deployment unit | Harder to share clean standalone SSE streaming/worker lifecycle; couples API scaling to SSR; Bun runtime nuances with Next.js | Not recommended as primary API |
| **Bun + Hono (`apps/api`)** | Native Bun speed, Web Standard `Request`/`Response`, tiny footprint, first-class Zod + OpenAPI middleware, clean SSE, easy Android Bearer auth | One extra lightweight app in monorepo | **Recommended** |
| **NestJS / Heavy Framework** | Built-in DI & conventions | Heavy boilerplate, slower startup, overkill for Phase 1 modular monolith | Deferred / Not needed |

`apps/api` and `apps/web` can still run on a single host/platform initially while preserving clean deployment and scaling boundaries.

---

## Internal Module Layout

Each domain module inside `apps/api/src/modules/` owns its routes, service layer, repository queries, and DTO validators:

```text
apps/api/src/
├── app.ts                  # Hono composition, global middleware, error handler
├── server.ts               # Bun.serve entrypoint & graceful shutdown
├── config/                 # Typed env validation (Zod)
├── lib/                    # DB client (Drizzle), storage (S3), logger, crypto, hash
├── middleware/             # Request ID, auth, rate limit, CORS, security headers
└── modules/
    ├── auth/               # Session verification, Android JWT issuance, token refresh
    ├── users/              # Profile, preferences, account deletion
    ├── projects/           # Project CRUD, listing, pinning, metadata
    ├── experiments/        # Experiment CRUD, scene versioning, forks, templates
    ├── validation/         # Canonical Experiment/Scene schema checks & domain guards
    ├── simulations/        # Job submission, cache lookup, cancellation, result retrieval
    ├── streaming/          # SSE hub for live job progress & status events
    ├── measurements/       # Stored probe snapshots, comparison sets, exports
    ├── files/              # Presigned upload/download URLs, quota checks
    ├── sharing/            # Public/unlisted read-only share links & permissions
    ├── ai/                 # (Phase 2) LLM orchestration, structured output, tool calls
    └── institutions/       # (Future) Organizations, classrooms, assignments, roles
```

### Module Communication Rules

- Modules communicate through exported TypeScript service interfaces—not by reaching directly into another module's Drizzle tables.
- Cross-cutting events (e.g., `job.completed`) trigger internal handlers or persist rows to PostgreSQL; no external message broker is introduced in Phase 1.

---

## Database Access & ORM

- **Neon PostgreSQL** accessed via **Drizzle ORM** (`drizzle-orm/neon-http` or pooled `pg` driver over PgBouncer depending on workload; pooled driver used inside long-lived `apps/api` process for transactions and `SKIP LOCKED` job claiming).
- Repository functions enforce `ownerId` / `organizationId` scoping on every query to prevent IDOR vulnerabilities.

---

## Job Queue & Orchestration (Simple, Reliable Phase 1)

Instead of introducing Redis, Kafka, or RabbitMQ prematurely, Phase 1 uses a **PostgreSQL-backed job queue** inside Neon:

- Table `simulation_jobs` holds `status`, `priority`, `attempts`, `max_attempts`, `locked_by`, `locked_at`, `heartbeat_at`, `cancel_requested`, and `input_hash`.
- A lightweight dispatcher loop inside `apps/api` claims queued jobs with `SELECT ... FOR UPDATE SKIP LOCKED`, checks concurrency limits against `services/engine`, and forwards execution requests.
- Stale job recovery sweeps reset jobs whose `heartbeat_at` exceeds the lease timeout (handling worker crashes cleanly).
- **Scale Trigger:** If sustained queue throughput exceeds ~50–100 jobs/sec or p99 scheduling latency degrades, swap the `JobQueue` adapter interface for Redis + BullMQ without modifying API routes or scientific workers.

---

## Real-Time Updates (SSE vs. WebSockets)

| Mechanism | Use Case in Physiqute | Phase |
| :--- | :--- | :--- |
| **Server-Sent Events (SSE)** | Unidirectional job status, progress percentage, log messages, and completion events | **Phase 1 (Primary)** |
| **WebSockets** | Multi-user collaborative editing, teacher live classroom broadcast, interactive steering | **Future (Optional)** |

SSE works seamlessly over standard HTTP/2, traverses proxies cleanly, supports automatic browser reconnection (`Last-Event-ID`), and maps naturally to `EventSource` or `fetch` streaming on Web and Android WebView.

---

## Error Handling & Observability

- All errors return a uniform JSON envelope (see [API Design](../design/api-design.md)) with stable machine-readable `code`, human-readable `message`, `requestId`, and optional `details`.
- Never leak stack traces, SQL errors, or internal Python tracebacks to clients in production.
- Every request generates or propagates `X-Request-Id`, logged with structured JSON (`pino` or lightweight Bun JSON logger) and passed through to `services/engine`.

---

## Future Institutional Extensibility

The backend anticipates paid/institutional features **without enforcing paywalls on the open-source core**:

- Feature flags toggle institutional modules (`organizations`, `classrooms`, `assignments`, `managed_compute_quotas`).
- Authorization checks use a centralized policy helper (`canAccessProject(actor, project, action)`) designed to support both personal ownership (Phase 1) and org/role-based policies (Phase 4).
