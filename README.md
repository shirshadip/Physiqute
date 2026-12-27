<p align="center">
  <img src="assets/logo.png" alt="Physiqute logo" width="96" height="96" />
</p>

<h1 align="center">Physiqute</h1>

> **Working Title Notice:** *Physiqute* is the working name for this project and may be finalized or changed before the first public release.

<p align="center">
  <a href="#development-status">Status</a> ·
  <a href="#vision--goals">Vision</a> ·
  <a href="#key-planned-features">Features</a> ·
  <a href="#technology-stack-initial-direction">Stack</a> ·
  <a href="#high-level-architecture">Architecture</a> ·
  <a href="#planned-roadmap">Roadmap</a> ·
  <a href="docs/README.md">Docs</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="LICENSE">License (MIT)</a>
</p>

<details>
<summary><strong>☰ Navigation Menu (Click to expand all Docs &amp; Links)</strong></summary>

<br>

- **Project**
  - [Overview & Status](#development-status)
  - [Vision & Goals](#vision--goals)
  - [Key Planned Features](#key-planned-features)
  - [Supported Platforms](#supported-platforms)
  - [Technology Stack](#technology-stack-initial-direction)
  - [High-Level Architecture](#high-level-architecture)
  - [Planned Repository Structure](#planned-repository-structure)
  - [Planned Roadmap](#planned-roadmap)
  - [Open-Source Philosophy](#open-source-philosophy)
  - [Contributing Guidelines](CONTRIBUTING.md)
  - [MIT License](LICENSE)
- **Full Documentation Hub:** [docs/README.md](docs/README.md)
- **Architecture (`docs/architecture/`)**
  - [Overview](docs/architecture/overview.md) · [3D Scene & Environments](docs/architecture/3d-scene-and-environment-architecture.md) · [System](docs/architecture/system-architecture.md) · [Frontend](docs/architecture/frontend-architecture.md) · [Backend](docs/architecture/backend-architecture.md) · [Android](docs/architecture/android-architecture.md) · [Scientific Engine](docs/architecture/scientific-engine-architecture.md) · [AI](docs/architecture/ai-architecture.md) · [Deployment](docs/architecture/deployment-architecture.md)
- **Design & Schemas (`docs/design/`)**
  - [System Design](docs/design/system-design.md) · [Scene Schema](docs/design/scene-schema.md) · [Experiment Schema](docs/design/experiment-schema.md) · [Database Design](docs/design/database-design.md) · [API Design](docs/design/api-design.md) · [Simulation Execution Flow](docs/design/simulation-execution-flow.md)
- **Engineering (`docs/engineering/`)**
  - [Technology Stack](docs/engineering/technology-stack.md) · [Repository Structure](docs/engineering/repository-structure.md) · [Coding Conventions](docs/engineering/coding-conventions.md) · [Testing Strategy](docs/engineering/testing-strategy.md) · [Performance Strategy](docs/engineering/performance-strategy.md) · [Security](docs/engineering/security.md)
- **Scientific Computing (`docs/scientific/`)**
  - [Physics Domains](docs/scientific/physics-domain-architecture.md) · [Numerical Methods](docs/scientific/numerical-methods.md) · [Symbolic Math](docs/scientific/symbolic-mathematics.md) · [Units & Dimensions](docs/scientific/units-and-dimensional-analysis.md) · [Scientific Validation](docs/scientific/scientific-validation.md)
- **Product (`docs/product/`)**
  - [Vision](docs/product/product-vision.md) · [Features](docs/product/features.md) · [User Workflows](docs/product/user-workflows.md) · [Roadmap](docs/product/roadmap.md)
- **Infrastructure (`docs/infrastructure/`)**
  - [Development Environment](docs/infrastructure/development-environment.md) · [Deployment](docs/infrastructure/deployment.md) · [Database Operations](docs/infrastructure/database-operations.md) · [Monitoring](docs/infrastructure/monitoring.md)
- **Decisions (`docs/decisions/`)**
  - [ADR Index](docs/decisions/README.md) · [All Architecture Decisions](docs/decisions/architecture-decisions.md)

</details>

An open-source, cross-platform **interactive physics simulation and virtual laboratory platform** combining a 2D/3D sandbox, symbolic and numerical mathematics, structured experiment definitions, and an AI-assisted experiment generator.

---

## Development Status

| Component / Capability | Status |
| :--- | :--- |
| Architecture & technical documentation | **In Progress** (updated for 3D-first Blender-style direction) |
| Interactive 2D Studio Prototype (`frontend/`, 3D-first model) | **In Development** (client-side preview solver, no backend yet) |
| Web application (`Next.js` + `Three.js`) | **Planned** |
| Backend API & job orchestration (`Bun` + `Hono`) | **Planned** |
| Python scientific engine (`NumPy`, `SciPy`, `SymPy`) | **Planned** |
| Android hybrid shell (`Kotlin` + `WebView`) | **Planned** |
| AI experiment generator & tutor | **Planned** |
| Offline local compute / `Tauri` desktop wrapper | **Planned (Future)** |
| Native `Rust` compute extensions | **Planned (Future — only if profiling justifies)** |

> **Note:** No application code or infrastructure has been implemented yet. This repository currently contains architecture, system design, and technical planning documentation.

---

## Vision & Goals

Physiqute aims to make physics exploration rigorous, visual, and accessible across desktop and mobile devices. Users can build experiments visually or describe them in natural language—for example:

> *"A block is placed on a 30-degree inclined plane with a friction coefficient of 0.2. Calculate its acceleration and simulate its motion."*

From that prompt (or manual setup), the platform will:

1. Generate a **validated, versioned Experiment Schema** (never arbitrary executable code).
2. Execute authoritative **symbolic and numerical calculations** in the scientific engine.
3. Render an interactive **2D/3D simulation** with force vectors, trajectories, and camera controls.
4. Display **equations, step-by-step derivations, units, and live graphs**.
5. Let users tweak parameters and immediately re-run or compare outcomes.

Long-term domain coverage includes classical and Newtonian mechanics, friction and inclined planes, work/energy/power, rotational mechanics, gravitation, oscillations and waves, fluid mechanics, thermodynamics, electrostatics, circuits, magnetism and induction, optics, modern/atomic/nuclear physics, and relativity. Domains are added progressively through a modular engine architecture.

---

## Key Planned Features

- **Interactive Simulation Canvas:** 2D first, expanding to 3D with Three.js (WebGL initially, WebGPU-ready abstraction), force vectors, grids, measurement probes, and playback controls.
- **Equation & Mathematics Panel:** Symbolic derivations, live variable substitution, units and dimensional analysis, LaTeX rendering, and synchronized graphs.
- **Object & Physics Toolbox / Properties Panel:** Blocks, spheres, planes, ropes, springs, pulleys, fluids, charges, magnets, and light sources with editable physical properties.
- **Versioned Scene & Experiment Format:** Platform-independent JSON Schema decoupled from both Three.js and Python.
- **Authoritative Scientific Backend:** Server-primary Python execution using NumPy, SciPy, SymPy, and Pint with asynchronous jobs, SSE progress streaming, cancellation, and caching.
- **AI Physics Assistant (Planned):** Natural-language experiment creation, structured patches to existing scenes, tutoring, and misconception detection—always delegating actual math to the scientific engine.
- **Cross-Platform Access:** Responsive web app, installable PWA, Android hybrid shell (`Kotlin` + `WebView`), and optional future `Tauri` desktop wrapper.

---

## Supported Platforms

| Platform | Initial Strategy | Future Evolution |
| :--- | :--- | :--- |
| **Web (Desktop & Mobile Browsers)** | Next.js + React + TypeScript + Three.js + Tailwind CSS + shadcn/ui (PWA) | Offline editing, WebGPU renderer, optional local compute |
| **Desktop (Windows / macOS / Linux)** | Web / PWA initially | Tauri wrapper with optional local compute integration |
| **Android** | Kotlin shell + WebView loading the shared web interface + typed JS/Kotlin bridges | Progressive native enhancements (file picker, haptics, offline cache, secure storage) |

---

## Technology Stack (Initial Direction)

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Frontend** | Next.js (App Router), React, TypeScript, Three.js, Tailwind CSS, shadcn/ui | Shared UI, interactive 2D/3D canvas, equation panel, PWA |
| **Android Shell** | Kotlin, Android WebView | Native container, authentication bridge, native capabilities |
| **Backend API** | TypeScript, Bun, Hono | Modular monolith API, auth verification, schema validation, job orchestration, SSE |
| **Scientific Engine** | Python 3.12+, FastAPI, NumPy, SciPy, SymPy, Pint (Numba optional) | Numerical solvers, ODEs, symbolic math, units, graph data |
| **Database & ORM** | Neon PostgreSQL + Drizzle ORM | Relational metadata, versioned schemas, job tracking, compact results |
| **Object Storage** | S3-compatible storage (e.g., Cloudflare R2 / MinIO locally) | Large simulation trajectories, field arrays, exports, attachments |
| **Authentication** | Auth.js (v5) + short-lived JWTs for Android/API | Open-source self-hostable auth with future OIDC/SAML extensibility |
| **Future Systems Lang** | Rust *(deferred)* | Only introduced if profiling justifies hot-loop or WASM compute |

> **Explicit Exclusions:** C++ and Go are **not** part of the initial architecture or technology stack. `scikit-learn` is reserved strictly for future ML features, not core physics solving.

---

## High-Level Architecture

```mermaid
flowchart LR
    subgraph Clients["Clients"]
        Web["Web / PWA Client\n(Next.js + React + Three.js)"]
        Android["Android App\n(Kotlin + WebView)"]
        Desktop["Desktop App (Future)\n(Tauri)"]
    end

    subgraph Backend["Application Backend (Modular Monolith)"]
        API["API & Orchestration Server\n(Bun + Hono + TypeScript)"]
        AI["AI Orchestration Module\n(Structured Output + Tool Calls)"]
    end

    subgraph Compute["Scientific Computing"]
        PyAPI["Internal Compute Service\n(Python + FastAPI)"]
        PyWorkers["Simulation Workers\n(NumPy / SciPy / SymPy / Pint)"]
    end

    subgraph Data["Data & Storage"]
        DB["Neon PostgreSQL\n(Drizzle ORM)"]
        Obj["S3-Compatible Object Storage\n(Large Trajectories / Assets)"]
    end

    Web -->|HTTPS / REST / SSE| API
    Android -->|HTTPS / REST / SSE| API
    Desktop -.->|HTTPS / REST / SSE| API

    API --> AI
    API --> DB
    API --> Obj
    API -->|Internal HTTP / JSON| PyAPI
    PyAPI --> PyWorkers
    PyWorkers --> Obj
    PyWorkers -->|Status & Compact Results| API
```

---

## Planned Repository Structure

```text
physiqute/
├── apps/
│   ├── web/              # Next.js + React + Three.js web & PWA client
│   ├── api/              # Bun + Hono modular backend API & job orchestrator
│   └── android/          # Kotlin + WebView Android shell
├── services/
│   └── engine/           # Python scientific computing service & workers
├── packages/
│   ├── schema/           # Canonical JSON Schemas, Zod types & validators
│   ├── contracts/        # Shared API contracts & OpenAPI definitions
│   ├── ui/               # Reusable design system components (optional split)
│   └── config/           # Shared ESLint, TypeScript & tooling configs
├── docs/                 # Architecture, design, scientific & product docs
└── README.md
```

See [Repository Structure](docs/engineering/repository-structure.md) for full details.

---

## Planned Roadmap

1. **Phase 0 — Architecture & Documentation** *(Current)*: Finalize system design, schemas, ADRs, and validation plan.
2. **Phase 1 — Foundation & Mechanics MVP**: Monorepo setup, Auth.js + Neon + Drizzle, Experiment/Scene Schema v1, Bun API, Python mechanics solver (kinematics, inclined planes, friction, springs), 2D canvas, equations & graphs.
3. **Phase 2 — Guided Labs & AI Assistant**: Natural-language experiment generation (schema-constrained), tutoring panel, Android WebView shell, PWA metadata caching, sharing links.
4. **Phase 3 — Multi-Domain Expansion & 3D**: Rotational mechanics, gravitation, oscillations/waves, electrostatics, circuits, optics, enhanced Three.js 3D view.
5. **Phase 4 — Institutional & Offline Evolution**: Classrooms, assignments, teacher dashboards, Tauri desktop wrapper, optional local compute / Rust extensions where profiled.

See [Roadmap](docs/product/roadmap.md) for milestones and exit criteria.

---

## Documentation Index

Start at [docs/README.md](docs/README.md) or jump straight to a section:

- **Architecture:** [Overview](docs/architecture/overview.md) · [3D Scene & Environments](docs/architecture/3d-scene-and-environment-architecture.md) · [System](docs/architecture/system-architecture.md) · [Frontend](docs/architecture/frontend-architecture.md) · [Backend](docs/architecture/backend-architecture.md) · [Android](docs/architecture/android-architecture.md) · [Scientific Engine](docs/architecture/scientific-engine-architecture.md) · [AI](docs/architecture/ai-architecture.md) · [Deployment](docs/architecture/deployment-architecture.md)
- **Design & Schemas:** [System Design](docs/design/system-design.md) · [Scene Schema](docs/design/scene-schema.md) · [Experiment Schema](docs/design/experiment-schema.md) · [Database Design](docs/design/database-design.md) · [API Design](docs/design/api-design.md) · [Simulation Execution Flow](docs/design/simulation-execution-flow.md)
- **Engineering:** [Technology Stack](docs/engineering/technology-stack.md) · [Repository Structure](docs/engineering/repository-structure.md) · [Coding Conventions](docs/engineering/coding-conventions.md) · [Testing Strategy](docs/engineering/testing-strategy.md) · [Performance Strategy](docs/engineering/performance-strategy.md) · [Security](docs/engineering/security.md)
- **Scientific:** [Physics Domains](docs/scientific/physics-domain-architecture.md) · [Numerical Methods](docs/scientific/numerical-methods.md) · [Symbolic Math](docs/scientific/symbolic-mathematics.md) · [Units & Dimensions](docs/scientific/units-and-dimensional-analysis.md) · [Validation](docs/scientific/scientific-validation.md)
- **Product:** [Vision](docs/product/product-vision.md) · [Features](docs/product/features.md) · [User Workflows](docs/product/user-workflows.md) · [Roadmap](docs/product/roadmap.md)
- **Infrastructure:** [Dev Environment](docs/infrastructure/development-environment.md) · [Deployment](docs/infrastructure/deployment.md) · [Database Ops](docs/infrastructure/database-operations.md) · [Monitoring](docs/infrastructure/monitoring.md)
- **Decisions (ADRs):** [ADR Index](docs/decisions/README.md) · [Architecture Decisions](docs/decisions/architecture-decisions.md)

---

## Open-Source Philosophy

The core platform—interactive sandbox, experiment schema, scientific engine, and self-hostable backend—will remain **free and open source**, usable without mandatory paid services. Future sustainability may come from optional institutional offerings (classrooms, assignments, teacher dashboards, private libraries, managed cloud compute, and priority support) built around the open core.

---

## Contributing

Contributions to the architecture and documentation are welcome while Phase 0 is active. See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines. Before implementation begins:

- Review the [Architecture Decision Records](docs/decisions/architecture-decisions.md).
- Propose structural changes as new ADRs or PRs against `docs/`.
- Follow the [Coding Conventions](docs/engineering/coding-conventions.md) and [Scientific Validation](docs/scientific/scientific-validation.md) guidelines once code lands.

---

## License

Licensed under the [MIT License](LICENSE).

---

<p align="center">
  <a href="#physiqute">↑ Back to Top</a> ·
  <a href="docs/README.md">Documentation Hub</a> ·
  <a href="docs/decisions/README.md">ADRs</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="LICENSE">MIT License</a>
</p>
