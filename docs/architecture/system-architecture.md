# System Architecture

## Context & Boundaries

This document describes how Physiqute's components fit together, their inputs/outputs, dependencies, and communication protocols.

---

## High-Level System Diagram

```mermaid
flowchart TB
    subgraph ClientLayer["Client Layer"]
        Web["Web / PWA Client\nNext.js + React + Three.js\n(apps/web)"]
        Android["Android Shell\nKotlin + WebView\n(apps/android)"]
        Tauri["Desktop Wrapper (Future)\nTauri\n(apps/desktop)"]
    end

    subgraph Edge["Edge / Ingress"]
        TLS["HTTPS Reverse Proxy / CDN\nTLS termination, caching, WAF"]
    end

    subgraph AppLayer["Application Backend (apps/api — Bun + Hono)"]
        AuthMod["Auth & Identity Module\n(Auth.js JWKS + Bearer JWT)"]
        ProjMod["Projects & Experiments\nModule"]
        ValMod["Schema Validation\nModule (Zod)"]
        JobMod["Simulation Jobs &\nCache Module"]
        StreamMod["SSE Streaming Module"]
        AIMod["AI Orchestration Module\n(Phase 2)"]
        ShareMod["Sharing & Future\nInstitutional Module"]
    end

    subgraph ComputeLayer["Scientific Engine (services/engine — Python)"]
        PyAPI["FastAPI Internal Gateway"]
        WorkerPool["Isolated Worker Pool\n(ProcessPoolExecutor / Subprocess)"]
        Registry["Domain Engine Registry\n(Mechanics, Waves, EM, ...)"]
        SymEngine["Symbolic Engine\n(SymPy + Pint)"]
    end

    subgraph DataLayer["Data & Storage"]
        Neon["Neon PostgreSQL\n(Drizzle ORM + Job Table)"]
        ObjStore["S3-Compatible Storage\n(R2 / MinIO)"]
    end

    subgraph External["External Services (Optional)"]
        LLM["LLM Provider API\n(Structured Output — Phase 2)"]
        OAuth["OAuth Providers\n(GitHub / Google)"]
    end

    Web -->|REST + SSE| TLS
    Android -->|REST + SSE + Bearer JWT| TLS
    Tauri -.->|REST + SSE| TLS
    TLS --> AuthMod
    TLS --> ProjMod
    TLS --> JobMod
    TLS --> StreamMod
    TLS --> AIMod

    AuthMod --> OAuth
    ProjMod --> ValMod
    ProjMod --> Neon
    JobMod --> ValMod
    JobMod --> Neon
    JobMod --> ObjStore
    StreamMod --> Neon
    AIMod --> LLM
    AIMod --> ValMod
    AIMod --> JobMod

    JobMod -->|Internal HTTP + Shared Secret| PyAPI
    PyAPI --> WorkerPool
    WorkerPool --> Registry
    WorkerPool --> SymEngine
    WorkerPool --> ObjStore
    PyAPI -->|Callbacks / Result Payload| JobMod
```

---

## Component Responsibilities

| Component | Phase | Responsibility | Inputs | Outputs | Key Dependencies |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`frontend` (`apps/web`)** | Initial (Active) | Blender-inspired workspace UI, Outliner, +Add palette, 2D XY-slice viewport (moving to Three.js + React Three Fiber 3D), Inspector, Expressions panel | User interactions, REST JSON, SSE events, object URLs | Validated Experiment drafts, API requests | React, Next.js, Tailwind CSS, future Three.js + R3F |
| **`apps/android`** | Phase 2 | Kotlin shell hosting `apps/web` in WebView; native bridges (auth storage, files, share, haptics) | Intents, JS bridge calls | Deep links, tokens, native file URIs | Android SDK, Kotlin Coroutines, EncryptedSharedPreferences |
| **`apps/api`** | Initial | Modular monolith API, AuthN/AuthZ, CRUD, schema validation, job queue, caching, SSE, AI orchestration | HTTPS REST requests, internal worker callbacks | JSON responses, SSE streams, presigned URLs | Bun, Hono, Drizzle ORM, Zod, `packages/schema` |
| **`services/engine`** | Initial | Authoritative numerical & symbolic physics computation in isolated Python workers | Canonical `Experiment` JSON, solver config, job ID | Compact summary JSON, step derivations (LaTeX), trajectory/field artifacts | Python 3.12+, FastAPI, Pydantic v2, NumPy, SciPy, SymPy, Pint |
| **`packages/schema`** | Initial | Canonical JSON Schema definitions for Experiment, Scene, Units, API Errors | Authored TypeScript/Zod definitions | Exported JSON Schema v2020-12 + TypeScript types (consumed by Python codegen/tests) | Zod, JSON Schema tooling |
| **Neon PostgreSQL** | Initial | Primary relational store + transactional job queue | SQL via Drizzle ORM | Rows, locks (`SKIP LOCKED`), branching for dev | Managed Postgres / PgBouncer |
| **Object Storage** | Initial | Large immutable simulation outputs, exported CSV/JSON/SVG, attachments | Binary streams / Parquet / JSON.gz | Presigned download URLs | Cloudflare R2 (prod) / MinIO (local) |
| **`AIMod` (in `apps/api`)** | Phase 2 | Natural-language to structured Experiment/Patch, context building, tutoring | Prompt, current Experiment JSON, solver results | Validated Experiment/Patch + explanation | LLM SDK, `ValMod`, `JobMod` |

---

## Frontend / Backend / Scientific Service Communication

```mermaid
sequenceDiagram
    autonumber
    participant Client as Web / Android Client
    participant API as apps/api (Bun + Hono)
    participant DB as Neon PostgreSQL
    participant Engine as services/engine (FastAPI)
    participant Worker as Python Worker Process
    participant Obj as Object Storage (R2/MinIO)

    Client->>API: POST /api/v1/simulations (Experiment JSON + Idempotency-Key)
    API->>API: Authenticate & validate against Experiment Schema
    API->>DB: Lookup result cache by canonical input hash
    alt Cache Hit
        DB-->>API: Existing result metadata + artifact pointer
        API-->>Client: 200 OK { status: "completed", cached: true, result }
    else Cache Miss
        API->>DB: Insert simulation_job (status = "queued")
        API-->>Client: 202 Accepted { jobId, status: "queued", streamUrl }
        Client->>API: GET /api/v1/simulations/{jobId}/events (SSE)
        API->>Engine: POST /internal/v1/jobs/execute (Signed internal request)
        Engine->>Worker: Dispatch isolated subprocess with CPU/mem/time limits
        Worker->>API: Progress update (e.g. 40%, phase = "integrating")
        API-->>Client: SSE event: progress { percent: 40 }
        Worker->>Obj: Upload full trajectory JSON.gz / binary frames
        Worker-->>Engine: Compact summary, equations (LaTeX), artifact key
        Engine-->>API: POST /internal/v1/jobs/{jobId}/complete
        API->>DB: Update job = "completed" & save simulation_result
        API-->>Client: SSE event: completed { resultSummary, artifactUrl }
        Client->>Obj: GET presigned artifactUrl (trajectory frames)
        Obj-->>Client: Streamed frame data for Three.js playback
    end
```

---

## Communication Rules

1. **Public Boundary (`Client ↔ apps/api`)**: HTTPS only. Versioned REST (`/api/v1/...`). SSE (`text/event-stream`) for unidirectional simulation progress and job events. WebSockets are intentionally deferred until multi-user real-time collaboration or interactive live steering is built.
2. **Internal Boundary (`apps/api ↔ services/engine`)**: Private network / VPC only (never publicly exposed). Authenticated via HMAC-SHA256 shared service token + mTLS where supported by the host. Strict request timeouts.
3. **Large Payloads**: Never stream multi-megabyte float arrays through PostgreSQL or hold them in `apps/api` memory. Workers write large outputs directly to S3-compatible object storage and return a content-addressed key; clients fetch via short-lived presigned URLs.
4. **No Direct DB Access from Python**: `services/engine` is stateless with respect to user/project tables. All persistence of job states, ownership, and permissions lives in `apps/api` + PostgreSQL.

---

## Architectural Guardrails

- **No Shared Mutable Runtime State**: Neither `apps/api` nor `services/engine` stores authoritative job state solely in RAM. Restarts recover cleanly from Neon PostgreSQL.
- **Idempotency**: Submitting the same experiment snapshot twice reuses the cache or deduplicates identical in-flight jobs.
- **Backpressure**: When active Python workers hit capacity, jobs remain safely `queued` in PostgreSQL rather than crashing the engine with OOM errors.
- **Future Language Insertion**: Because `apps/api` talks to `services/engine` over a versioned internal HTTP/JSON (or future gRPC) contract with canonical Experiment JSON, a future **Rust** compute worker can register for specific domains or solver kernels without changing `apps/web`, `apps/android`, or database schemas.
