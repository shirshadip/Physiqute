# Architecture Decision Records (ADRs)

This directory records the significant technical and architectural decisions made during **Phase 0** of **Physiqute** *(working title)*, including context, alternatives considered, trade-offs, consequences, and conditions that would trigger a revisit.

---

## Decision Statuses

- **Accepted** — Current baseline direction for initial implementation.
- **Proposed / Recommended** — Strong recommendation pending final team/maintainer sign-off before coding starts.
- **Deferred** — Explicitly postponed until evidence (profiling or product needs) justifies it.
- **Superseded** — Replaced by a newer ADR.

---

## ADR Index

| ID | Title | Status |
| :--- | :--- | :--- |
| [ADR-001](architecture-decisions.md#adr-001-use-nextjs-for-the-web-frontend) | Use Next.js for the Web Frontend | Accepted |
| [ADR-002](architecture-decisions.md#adr-002-android-starts-with-kotlin--webview) | Android Starts with Kotlin + WebView | Accepted |
| [ADR-003](architecture-decisions.md#adr-003-python-as-the-initial-scientific-computing-language) | Python as the Initial Scientific Computing Language | Accepted |
| [ADR-004](architecture-decisions.md#adr-004-defer-rust-until-profiling-justifies-it) | Defer Rust Until Profiling Justifies It | Deferred / Accepted |
| [ADR-005](architecture-decisions.md#adr-005-exclude-c-and-go-from-the-initial-stack) | Exclude C++ and Go from the Initial Stack | Accepted |
| [ADR-006](architecture-decisions.md#adr-006-server-primary-simulation-execution-model) | Server-Primary Simulation Execution Model | Accepted |
| [ADR-007](architecture-decisions.md#adr-007-platform-independent-versioned-experiment-schema) | Platform-Independent Versioned Experiment Schema | Accepted |
| [ADR-008](architecture-decisions.md#adr-008-select-neon-postgresql-as-primary-database) | Select Neon PostgreSQL as Primary Database | Accepted |
| [ADR-009](architecture-decisions.md#adr-009-orm-recommendation-drizzle-orm) | ORM Recommendation: Drizzle ORM | Recommended |
| [ADR-010](architecture-decisions.md#adr-010-authentication-recommendation-authjs-v5) | Authentication Recommendation: Auth.js (v5) | Recommended |
| [ADR-011](architecture-decisions.md#adr-011-avoid-premature-microservices-modular-monolith--compute-service) | Avoid Premature Microservices | Accepted |
| [ADR-012](architecture-decisions.md#adr-012-separate-bun--hono-api-service-alongside-nextjs) | Separate Bun + Hono API Service Alongside Next.js | Recommended |
| [ADR-013](architecture-decisions.md#adr-013-3d-first-blender-inspired-scene-with-environment-regions--fields) | 3D-First Blender-Inspired Scene with Environment Regions & Fields | Accepted |

Read all full records in [architecture-decisions.md](architecture-decisions.md).
