# Repository Structure

## Planned Monorepo Layout

Use a single monorepo managed with **Bun workspaces** (with `uv` or `poetry` managing Python dependencies inside `services/engine/`). Keep tooling minimal—add Turborepo only if build times justify it.

```text
physiqute/
├── apps/
│   ├── web/                      # Next.js (App Router) + React + Three.js + PWA
│   │   ├── public/               # Icons, manifest.json, static assets
│   │   └── src/
│   │       ├── app/              # Routes (gallery, studio/[id], auth, settings)
│   │       ├── components/       # Workspace panels, toolbar, properties, math panel
│   │       ├── renderer/         # Three.js abstraction (WebGL -> future WebGPU)
│   │       ├── state/            # Zustand draft store & FrameBuffer
│   │       ├── lib/              # API client, SSE client, platformBridge, IndexedDB
│   │       └── styles/           # Tailwind CSS config & tokens
│   │
│   ├── api/                      # Bun + Hono modular backend API & job orchestrator
│   │   └── src/
│   │       ├── app.ts            # Hono routes & middleware
│   │       ├── server.ts         # Bun.serve entrypoint
│   │       ├── db/               # Drizzle schema, client & migrations
│   │       ├── modules/          # Domain modules (projects, simulations, ai, etc.)
│   │       ├── middleware/       # Auth, CORS, rate limit, request ID
│   │       └── lib/              # Storage adapter, HMAC signer, logger
│   │
│   └── android/                  # (Phase 2) Kotlin + WebView hybrid shell
│       └── app/src/main/java/    # MainActivity, JsBridge, AuthManager, NativeAdapters
│
├── services/
│   └── engine/                   # Python 3.12+ scientific computing service
│       ├── pyproject.toml        # uv/pip dependencies & ruff/mypy/pytest config
│       ├── src/engine/
│       │   ├── api/              # FastAPI internal gateway
│       │   ├── schemas/          # Pydantic v2 models mirrored from packages/schema
│       │   ├── units/            # Pint SI normalizer & validators
│       │   ├── symbolic/         # SymPy safe AST parser & LaTeX derivation engine
│       │   ├── solvers/          # ODE/DAE integrators, events, parameter sweeps
│       │   ├── constraints/      # Surface contact, joints, ropes, springs
│       │   ├── collisions/       # Analytical & narrow-phase collision handlers
│       │   ├── domains/          # Pluggable DomainEngine implementations
│       │   ├── collectors/       # Probes, energy/conservation diagnostics
│       │   ├── graphs/           # Downsampled plot series generators
│       │   └── serialization/    # Summary JSON + object storage writer
│       └── tests/                # Analytical benchmarks, unit & contract tests
│
├── packages/
│   ├── schema/                   # Canonical Experiment & Scene schemas (Zod -> JSON Schema)
│   ├── contracts/                # Shared API DTOs, error codes & SSE event types
│   └── config/                   # Shared tsconfig, ESLint/Biome rules
│
├── infra/                        # Docker Compose for self-hosting / local dev (Postgres + MinIO)
├── docs/                         # Architecture, design, scientific, product & ADR docs
├── package.json                  # Bun workspace root
└── README.md
```

---

## Ownership & Dependency Rules

- `apps/web` may import from `packages/schema` and `packages/contracts`—**never** from `apps/api` or `services/engine`.
- `apps/api` may import from `packages/schema` and `packages/contracts`—**never** from `apps/web`.
- `services/engine` validates against JSON Schema artifacts exported by `packages/schema`; no direct TypeScript runtime dependency.
- `packages/schema` has **zero** React, Three.js, Next.js, Hono, or Drizzle dependencies so it stays completely platform-independent.
