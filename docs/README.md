# Documentation Index

<p>
  <a href="../README.md">← Home (README)</a> ·
  <a href="decisions/README.md">ADRs</a> ·
  <a href="../CONTRIBUTING.md">Contributing</a> ·
  <a href="../LICENSE">License (MIT)</a>
</p>

<details>
<summary><strong>☰ Quick Jump Menu</strong></summary>

- [Architecture](#architecture-architecture)
- [Design & Schemas](#design--schemas-design)
- [Engineering](#engineering-engineering)
- [Scientific Computing](#scientific-computing-scientific)
- [Product](#product-product)
- [Infrastructure](#infrastructure-infrastructure)
- [Decisions (ADRs)](#decisions-decisions)

</details>

Welcome to the technical documentation for **Physiqute** *(working title)*, a cross-platform interactive physics simulation and virtual laboratory platform.

All documents here reflect the **Phase 0 architecture and planning baseline**. No application code or infrastructure has been deployed yet; planned capabilities and future extensions are clearly labeled as such.

---

## How to Read These Docs

- **New to the project?** Start with [Product Vision](product/product-vision.md), [Architecture Overview](architecture/overview.md), and the [Root README](../README.md).
- **Implementing the web or Android client?** Read [Frontend Architecture](architecture/frontend-architecture.md), [Android Architecture](architecture/android-architecture.md), [Scene Schema](design/scene-schema.md), and [API Design](design/api-design.md).
- **Implementing the backend or database?** Read [Backend Architecture](architecture/backend-architecture.md), [Database Design](design/database-design.md), [Simulation Execution Flow](design/simulation-execution-flow.md), and [Security](engineering/security.md).
- **Implementing physics solvers?** Read [Scientific Engine Architecture](architecture/scientific-engine-architecture.md), [Physics Domain Architecture](scientific/physics-domain-architecture.md), [Numerical Methods](scientific/numerical-methods.md), [Units & Dimensional Analysis](scientific/units-and-dimensional-analysis.md), and [Scientific Validation](scientific/scientific-validation.md).
- **Evaluating trade-offs?** Read [Architecture Decisions (ADRs)](decisions/architecture-decisions.md).

---

## Directory Map

### Architecture (`architecture/`)
- [overview.md](architecture/overview.md) — Goals, principles, architectural style, and phase boundaries.
- [3d-scene-and-environment-architecture.md](architecture/3d-scene-and-environment-architecture.md) — 3D-first Blender-inspired object system, environment regions, physical fields, and airflow vs. CFD.
- [system-architecture.md](architecture/system-architecture.md) — Component boundaries, responsibilities, and communication diagrams.
- [frontend-architecture.md](architecture/frontend-architecture.md) — Next.js, React, Three.js, workspace layout, state management, and PWA.
- [backend-architecture.md](architecture/backend-architecture.md) — Bun + Hono modular monolith, modules, job queue, and API boundaries.
- [android-architecture.md](architecture/android-architecture.md) — Kotlin + WebView hybrid shell, JS bridges, auth, and native evolution.
- [scientific-engine-architecture.md](architecture/scientific-engine-architecture.md) — Python FastAPI compute service, worker pool, solver plugin model.
- [ai-architecture.md](architecture/ai-architecture.md) — Schema-constrained AI orchestration, tool calling, safety, and tutoring.
- [deployment-architecture.md](architecture/deployment-architecture.md) — Initial single-region topology and horizontal scaling path.

### Design & Schemas (`design/`)
- [system-design.md](design/system-design.md) — End-to-end data flow, caching, offline boundaries, and failure handling.
- [scene-schema.md](design/scene-schema.md) — Visual/spatial scene representation decoupled from renderers.
- [experiment-schema.md](design/experiment-schema.md) — Canonical, versioned, platform-independent experiment definition.
- [database-design.md](design/database-design.md) — Neon PostgreSQL ER diagram, Drizzle schema model, and object storage split.
- [api-design.md](design/api-design.md) — REST endpoints, SSE streams, auth headers, pagination, and error format.
- [simulation-execution-flow.md](design/simulation-execution-flow.md) — Full execution lifecycle, job states, cancellation, and retries.

### Engineering (`engineering/`)
- [technology-stack.md](engineering/technology-stack.md) — Stack choices, alternatives evaluated, exclusions, and license notes.
- [repository-structure.md](engineering/repository-structure.md) — Planned monorepo layout and package ownership.
- [coding-conventions.md](engineering/coding-conventions.md) — TypeScript, Python, Kotlin, API, and schema conventions.
- [testing-strategy.md](engineering/testing-strategy.md) — Unit, integration, contract, E2E, and physics regression testing.
- [performance-strategy.md](engineering/performance-strategy.md) — Latency budgets, streaming, caching, profiling, and future Rust triggers.
- [security.md](engineering/security.md) — AuthN/AuthZ, schema safety, sandboxed compute, rate limits, and secrets.

### Scientific Computing (`scientific/`)
- [physics-domain-architecture.md](scientific/physics-domain-architecture.md) — Domain engine registry, shared core, and progressive rollout.
- [numerical-methods.md](scientific/numerical-methods.md) — ODE/DAE integration, events, collisions, constraints, and sweeps.
- [symbolic-mathematics.md](scientific/symbolic-mathematics.md) — SymPy usage, safe AST expressions, derivations, and LaTeX output.
- [units-and-dimensional-analysis.md](scientific/units-and-dimensional-analysis.md) — SI normalization, Pint integration, and validation rules.
- [scientific-validation.md](scientific/scientific-validation.md) — Analytical benchmarks, conservation checks, and reproducibility.

### Product (`product/`)
- [product-vision.md](product/product-vision.md) — Mission, audiences, open-source model, and institutional sustainability.
- [features.md](product/features.md) — Feature catalog grouped by Initial MVP vs. Later Phases.
- [user-workflows.md](product/user-workflows.md) — Core journeys for learners, educators, and AI-assisted labs.
- [roadmap.md](product/roadmap.md) — Phased implementation plan with milestones and exit criteria.

### Infrastructure (`infrastructure/`)
- [development-environment.md](infrastructure/development-environment.md) — Local toolchain, Neon branching, MinIO, and workflow.
- [deployment.md](infrastructure/deployment.md) — Hosting recommendations, CI/CD, environments, and rollback.
- [database-operations.md](infrastructure/database-operations.md) — Drizzle migrations, pooling, backups, retention, and recovery.
- [monitoring.md](infrastructure/monitoring.md) — Logs, metrics, tracing, error tracking, and SLOs.

### Decisions (`decisions/`)
- [README.md](decisions/README.md) — ADR process, lifecycle statuses, and index.
- [architecture-decisions.md](decisions/architecture-decisions.md) — Complete ADRs covering all major technical decisions.

### Research & Audits (`research/`)
- [repository-analysis.md](research/repository-analysis.md) — Source-level analysis & comparison matrix for all 11 repos in `repo-clones/`.
- [algorithm-comparison.md](research/algorithm-comparison.md) — Integrators, spatial partitioning, and fluid solver comparison.
- [mathematical-improvements.md](research/mathematical-improvements.md) — Numerical stability, conservation, and unit improvements.
- [benchmark-results.md](research/benchmark-results.md) — Measured Bun v1.4.3 benchmarks (no fabricated metrics).
- [license-audit.md](research/license-audit.md) — License compliance audit (flagging AGPL-3.0 `roquefort` & unlicensed `webGPUphysics`).
- [graphing-repos-audit.md](research/graphing-repos-audit.md) — License audit across all 21 math & graphing repos.

### Unified Engine & Fluid Additions
- [physics-engine-architecture.md](architecture/physics-engine-architecture.md) · [3d-viewport.md](architecture/3d-viewport.md) · [rapier-integration.md](architecture/rapier-integration.md) · [graphing-studio.md](architecture/graphing-studio.md) · [physics-adapters.md](architecture/physics-adapters.md) · [environment-system.md](architecture/environment-system.md) · [simulation-data-flow.md](architecture/simulation-data-flow.md)
- [first-release.md](product/first-release.md)
- [fluid-simulation.md](scientific/fluid-simulation.md) · [physics-validation.md](scientific/physics-validation.md)
- [performance-optimization.md](engineering/performance-optimization.md) · [integration-decisions.md](engineering/integration-decisions.md)
