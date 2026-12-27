# Architecture Decision Records

---

## ADR-001: Use Next.js for the Web Frontend

- **Status:** Accepted
- **Context:** Physiqute requires a responsive web workspace combining rich client-side interactivity (Three.js, Zustand, KaTeX, live graphs) with SEO-friendly public pages (gallery, templates, shared experiments), PWA support, and a future Tauri desktop wrapper.
- **Decision:** Use **Next.js (App Router)** with React and TypeScript (`strict: true`).
- **Alternatives:**
  - *Vite + React SPA*: Simpler client build, less SSR/SEO out of the box for public shared experiments and templates.
  - *Remix / SvelteKit*: Strong alternatives, smaller Three.js/shadcn-ui ecosystem compared to React/Next.js.
- **Advantages:** Huge ecosystem (shadcn/ui, Three.js bindings, KaTeX), hybrid SSR/RSC + client components, strong TypeScript DX.
- **Disadvantages:** App Router mental model adds slight complexity; requires disciplined `"use client"` boundaries around Three.js and browser-only APIs.
- **Consequences:** All Three.js canvas code lives cleanly inside client-only renderer modules. Static export compatibility is considered if needed for future Tauri packaging.
- **Revisit Conditions:** If Next.js server coupling blocks Tauri desktop bundling or significantly hurts build/runtime simplicity.

---

## ADR-002: Android Starts with Kotlin + WebView

- **Status:** Accepted
- **Context:** We need Android support alongside desktop/mobile web without doubling frontend engineering effort on a complex Three.js + math UI.
- **Decision:** Ship Android initially as a **Kotlin shell hosting the shared web interface in Android WebView**, communicating through a typed, origin-allowlisted JS/Kotlin bridge.
- **Alternatives:**
  - *Fully native Jetpack Compose + OpenGL/Filament*: Best native feel, but requires rebuilding the entire canvas, math UI, and state layer twice.
  - *React Native / Flutter*: Still diverges from Three.js web rendering and KaTeX maturity.
- **Advantages:** Maximum code reuse, single source of UI truth, fast time-to-market, progressive path to native screens (Custom Tabs OAuth, Keystore, haptics, sensors).
- **Disadvantages:** WebView GPU performance varies on low-end Android devices; OAuth requires Custom Tabs + PKCE bridge rather than raw WebView login.
- **Consequences:** `apps/web` must remain touch-friendly, safe-area aware, and feature-detect native bridges gracefully.
- **Revisit Conditions:** If low-end Android WebGL benchmarks fall below acceptable usability thresholds or native sensor/offline lab requirements outgrow WebView.

---

## ADR-003: Python as the Initial Scientific Computing Language

- **Status:** Accepted
- **Context:** Physiqute requires numerical ODE/DAE integration, linear algebra, symbolic algebra with LaTeX derivations, dimensional analysis, and future multi-domain physics solvers.
- **Decision:** Use **Python 3.12+** (`FastAPI`, `NumPy`, `SciPy`, `SymPy`, `Pint`, optional `Numba`) for `services/engine`.
- **Alternatives:**
  - *TypeScript-only solvers*: Weak symbolic math, sparse linear algebra, and stiff ODE/DAE ecosystem.
  - *Rust from Day 1*: Much slower iteration speed for prototyping diverse physics domains and symbolic derivations.
  - *Julia*: Strong numerics, smaller web-service ecosystem and steeper hiring/contributor curve.
- **Advantages:** Best-in-class open-source scientific libraries, rapid domain iteration, exact symbolic derivations via SymPy, huge contributor pool.
- **Disadvantages:** Slower pure-Python loops (mitigated by NumPy vectorization / SciPy C/Fortran backends / optional Numba); higher memory footprint per worker process.
- **Consequences:** Runs as an isolated internal service decoupled behind the canonical Experiment JSON contract.
- **Revisit Conditions:** Never wholesale—individual hot kernels can move to Numba or Rust (PyO3) while keeping Python orchestration.

---

## ADR-004: Defer Rust Until Profiling Justifies It

- **Status:** Deferred / Accepted
- **Context:** Long-term scientific simulations (e.g., dense fluid grids, large N-body runs) or offline client-side WASM compute may eventually benefit from a systems language.
- **Decision:** Do **not** include Rust in the initial implementation. Keep architecture boundaries ready for future Rust adoption via PyO3/maturin (server) or WASM (client).
- **Alternatives:** Adopt Rust immediately for the physics core (premature optimization, high complexity for early MVP).
- **Advantages:** Faster MVP delivery, single scientific language to maintain, lower onboarding barrier for contributors.
- **Disadvantages:** Very high-scale or client-offline compute kernels remain server-bound initially.
- **Consequences:** Benchmarks and profiling are mandatory prerequisites before introducing Rust.
- **Revisit Conditions:** A profiled kernel exceeds >50% of compute cost after NumPy/SciPy/Numba optimization, OR offline client-side compute requires high-speed WASM solvers.

---

## ADR-005: Exclude C++ and Go from the Initial Stack

- **Status:** Accepted
- **Context:** Expanding the initial stack with too many languages fragments tooling, slows onboarding, and increases operational overhead for an open-source project.
- **Decision:** Explicitly **exclude C++ and Go** from the initial architecture and technology stack.
- **Alternatives:** Using C++ for physics kernels or Go for the API gateway.
- **Advantages:** Focused 3-language ecosystem (TypeScript + Python + Kotlin for Android shell), simpler CI/CD, memory safety without C++ footguns, and Rust already earmarked as the single future systems-language candidate.
- **Disadvantages:** Misses Go's lightweight concurrency binary or legacy C++ physics engines (e.g., Box2D/Bullet native bindings).
- **Consequences:** Do not add C++ or Go services/dependencies to the initial stack.
- **Revisit Conditions:** Only via a formal superseding ADR backed by a concrete requirement impossible to satisfy cleanly with TypeScript, Python, or future Rust.

---

## ADR-006: Server-Primary Simulation Execution Model

- **Status:** Accepted
- **Context:** We need accurate, deterministic, multi-domain physics with symbolic math (SymPy) and heavy numerical solvers (SciPy) across desktop browsers and mobile Android devices.
- **Decision:** Execute authoritative simulations on the **server (`services/engine`)** initially. Clients edit locally, submit snapshots, and interpolate returned trajectory frames smoothly at 60 FPS.
- **Alternatives:** Browser-only physics (JavaScript/WASM engines) — limits symbolic math, stiff ODEs, and low-end mobile performance.
- **Advantages:** Authoritative determinism, identical results across Web and Android, access to full SciPy/SymPy stack, easy caching and reproducibility.
- **Disadvantages:** Network latency on re-runs, server compute costs, limited offline execution initially.
- **Consequences:** Mitigated by content-hash result caching, debounced runs, fast-path dispatch, and a schema design ready for future local compute.
- **Revisit Conditions:** When offline-first lab usage or interactive real-time dragging physics demands zero-latency local execution (handled via future Tauri sidecar or WASM).

---

## ADR-007: Platform-Independent Versioned Experiment Schema

- **Status:** Accepted
- **Context:** Experiments must work across Web, Android, Python solvers, AI generation, sharing links, and future desktop/local engines without lock-in or security risk.
- **Decision:** Define a canonical, versioned, declarative **Experiment Schema** (embedding/referencing the visual **Scene Schema**) authored in `packages/schema` and exported as JSON Schema v2020-12.
- **Alternatives:** Storing raw Three.js scene graphs or Python scripts (tight coupling, severe arbitrary code execution risk with AI).
- **Advantages:** Safe declarative data, cross-language validation (Zod + Pydantic), clean visual vs. physics cache separation, safe AI target format, forward migrations.
- **Disadvantages:** Upfront schema design effort and maintaining fixture parity across TypeScript and Python.
- **Consequences:** AI may never output executable code; all math expressions pass strict safe AST parsing.
- **Revisit Conditions:** Schema structure evolves via semver major/minor revisions, never abandoned.

---

## ADR-008: Select Neon PostgreSQL as Primary Database

- **Status:** Accepted
- **Context:** Physiqute needs reliable relational persistence for users, projects, immutable versioned scenes, transactional job queues (`FOR UPDATE SKIP LOCKED`), and future institutional multi-tenancy.
- **Decision:** Use **Neon PostgreSQL** (standard Postgres 16+ compatible, so self-hosters use vanilla PostgreSQL via Docker).
- **Alternatives:** MongoDB (weaker relational integrity and transactional job queues), SQLite (limits multi-container scaling).
- **Advantages:** Full PostgreSQL power (JSONB, partial indexes, row locks), serverless branching for dev/PRs, zero vendor lock-in for self-hosters.
- **Disadvantages:** Serverless cold-start/pooling nuances require careful PgBouncer configuration.
- **Consequences:** Large binary/trajectory outputs stay in S3-compatible object storage, not PostgreSQL.
- **Revisit Conditions:** If institutional data residency requires dedicated self-managed Postgres clusters (trivial switch since it is standard SQL).

---

## ADR-009: ORM Recommendation: Drizzle ORM

- **Status:** Recommended
- **Context:** We evaluated **Drizzle ORM** vs. **Prisma ORM** for accessing Neon PostgreSQL from our TypeScript/Bun backend.
- **Decision:** Recommend **Drizzle ORM** as the single primary ORM (avoid using both).
- **Alternatives:** Prisma ORM (mature, great schema language, but heavier binary engine, less native Bun ergonomics, and requires raw SQL workarounds for `SKIP LOCKED` queue queries).
- **Advantages:** Lightweight, zero binary runtime overhead, first-class Bun support, strongly typed `jsonb`, explicit SQL-like queries for job locking and indexing, transparent migrations with `drizzle-kit`.
- **Disadvantages:** Smaller ecosystem of third-party plugins than Prisma; developers should be comfortable with SQL concepts.
- **Consequences:** All DB schema and migrations live under `apps/api/src/db/`.
- **Revisit Conditions:** If major team pain arises with Drizzle migrations or tooling maturity.

---

## ADR-010: Authentication Recommendation: Auth.js (v5)

- **Status:** Recommended
- **Context:** We evaluated **Auth.js (v5)** vs. **Clerk** considering web sessions, Android WebView/native token auth, and the requirement that the **open-source core remain usable without paid services**.
- **Decision:** Recommend **Auth.js (v5)** backed by the Drizzle/Neon PostgreSQL adapter for web sessions, paired with a small PKCE + short-lived Ed25519/RS256 JWT exchange endpoint for Android/API clients. Abstract auth behind a thin service interface so institutions can plug in OIDC/SAML or managed providers later.
- **Alternatives:** Clerk (superior turnkey UI and native Android SDK, faster initial setup, **but** proprietary hosted SaaS with MAU pricing tiers that conflicts with a self-hostable paywall-free open-source core).
- **Advantages:** 100% open-source, self-hostable, free at any scale, user data lives directly in our Neon PostgreSQL DB, no external sync webhooks.
- **Disadvantages:** Requires implementing and testing the Android PKCE/Custom Tabs + refresh-token rotation flow carefully.
- **Consequences:** Never commit to proprietary auth-vendor user IDs inside physics schemas; always reference internal UUID `users.id`.
- **Revisit Conditions:** If maintaining OAuth/PKCE/JWT security in-house creates excessive burden or enterprise customers demand turnkey managed SAML SSO.

---

## ADR-011: Avoid Premature Microservices (Modular Monolith + Compute Service)

- **Status:** Accepted
- **Context:** Physics platforms naturally tempt teams into splitting auth, projects, AI, jobs, notifications, and every physics domain into separate microservices with Kafka and Kubernetes.
- **Decision:** Use **one modular backend (`apps/api`)**, **one scientific compute service (`services/engine`)**, **one PostgreSQL DB**, and **one S3-compatible bucket** initially.
- **Alternatives:** Full microservices + Kafka + Redis + Kubernetes from Day 1 (massive operational overhead with zero product validation).
- **Advantages:** Dramatic reduction in latency, infra cost, debugging friction, and deployment complexity while preserving clean module boundaries.
- **Disadvantages:** Requires discipline to avoid tangled cross-module DB imports.
- **Consequences:** `JobQueue`, `StorageAdapter`, `EventBus`, and `EngineClient` are abstracted behind clean interfaces so extraction later is surgical.
- **Revisit Conditions:** Clear scaling triggers documented in [Deployment Architecture](../architecture/deployment-architecture.md) (e.g., >50–100 jobs/sec queue contention, multi-node SSE fanout).

---

## ADR-012: Separate Bun + Hono API Service Alongside Next.js

- **Status:** Recommended
- **Context:** We evaluated hosting API endpoints solely inside Next.js Route Handlers vs. running a dedicated lightweight Bun + Hono service (`apps/api`).
- **Decision:** Recommend a separate lightweight **`apps/api` (Bun + Hono)** service sharing contracts with `apps/web` via `packages/contracts`.
- **Alternatives:** Next.js Route Handlers only (fewer deployments initially, but couples SSE streaming/job dispatcher lifecycle to Next.js SSR workers and creates Bun compatibility friction).
- **Advantages:** Clean API boundary for Web, Android, and future Tauri clients; dedicated long-lived process for SSE streams and PostgreSQL job dispatching; native Bun performance and tiny footprint.
- **Disadvantages:** One extra container to run/deploy (trivial via Docker Compose and single-region PaaS).
- **Consequences:** `apps/web` communicates with `apps/api` exclusively through typed HTTP/SSE contracts.
- **Revisit Conditions:** If maintainers strongly prefer a single-process deployment for Phase 1 experiments, Hono routes can optionally be mounted or proxied seamlessly under the same domain.

---

## ADR-013: 3D-First Blender-Inspired Scene with Environment Regions & Fields

- **Status:** Accepted
- **Context:** A general-purpose physics laboratory needs to simulate interactions across solid objects, invisible surrounding media (air, water, vacuum, wind, thermal zones), and force fields (gravity, electric, magnetic) in one shared coordinate space—not just isolated textbook widgets.
- **Decision:** Adopt a **3D-first, Blender-inspired architecture** where every entity uses 3D SI coordinates (`{ x, y, z }`) and **Physical Objects**, **Environment Regions**, **Physical Fields**, and **Constraints/Simulation System** are separate entity types. Render **2D immediately as an XY-slice view (`z = 0`)** in `frontend/` and upgrade the 3D viewport to **Three.js + React Three Fiber (R3F)** progressively. Keep **visual airflow streamlines** explicitly separated from **true Computational Fluid Dynamics (CFD)** solvers.
- **Alternatives:**
  - *2D-only model first, rewrite for 3D later*: Forces breaking schema migrations and duplicates UI/physics logic.
  - *Treat air/water as regular solid meshes*: Breaks priority overlap (e.g., vacuum inside air) and conflates visual rendering with medium physics.
- **Advantages:** Clean extensibility from 2D XY slice to full 3D R3F; faithful representation of real physical environments; honest separation of simplified drag/streamlines vs. CFD.
- **Disadvantages:** Slightly richer initial scene schema and UI inspector.
- **Consequences:** All frontend prototype components in `frontend/src/lib/` store 3D `Vec3` state even while rendering in 2D.
- **Revisit Conditions:** Only if a domain requires specialized non-Cartesian coordinates (handled via solver adapters inside `services/engine`).
