# Implementation Roadmap

## Phase 0 — Architecture & Documentation *(Current)*
- **Status:** In Progress (completing in this package).
- **Deliverables:** Root `README.md`, `docs/` architecture/design/scientific/product/infra/ADR suite.
- **Exit Criteria:** Team aligns on stack, schemas, execution model, and exclusions (no C++/Go; Rust deferred).

---

## Phase 0.5 — Interactive 2D Studio Prototype *(Active in `frontend/`)*
- **Status:** In Progress — built **without backend** using a 3D-first (`{ x, y, z }`) client-side model projected onto a 2D XY slice (`z = 0`).
- **Deliverables:** Blender-inspired `+Add / Outliner`, `Viewport2D` with drag/pan/zoom/gizmos, `InspectorPanel`, `Expressions` area, physical objects + environment regions (`Air`, `Water`, `Vacuum`, `Wind`, `Thermal`) + physical fields (`Gravity`, `Electric`, `Magnetic`).
- **Exit Criteria:** User validates UX and interactions before connecting the Three.js + R3F 3D viewport and Python `services/engine` backend.

---

## Phase 1 — Foundation & Classical Mechanics MVP
- **Goal:** Ship a usable, scientifically accurate 2D mechanics virtual lab end-to-end.
- **Key Milestones:**
  1. Monorepo scaffold (`apps/web`, `apps/api`, `services/engine`, `packages/schema`, `packages/contracts`).
  2. Canonical Experiment & Scene Schema v1 + shared fixture contract tests.
  3. Neon PostgreSQL + Drizzle migrations + Auth.js v5 authentication.
  4. Python FastAPI engine with `classical_mechanics` domain (kinematics, inclined planes, friction, springs, energy) + SymPy derivations + Pint validation.
  5. Bun + Hono API with job table queue, caching, and SSE streaming.
  6. Next.js + Three.js 2D canvas, Toolbox, Properties, Playback Bar, KaTeX Math Panel, and time-series plots.
- **Exit Criteria:** Inclined plane with friction benchmark passes `< 1e-6` relative error; end-to-end Create → Run → Visualize → Modify → Re-run flow works reliably; Docker Compose self-host works without paid services.

---

## Phase 2 — AI Assistant, Sharing & Android Hybrid Shell
- **Goal:** Enable natural-language experiment generation and mobile distribution.
- **Key Milestones:**
  1. Schema-constrained AI generator & patch flow with safety guardrails and bounded repair loop.
  2. Read-only version-pinned share links + fork workflow.
  3. Android Kotlin + WebView shell with Custom Tabs OAuth/PKCE, token storage, share/export bridges.
  4. Trajectory CSV/JSON export & improved PWA offline draft recovery.
- **Exit Criteria:** AI reliably creates/modifies valid mechanics experiments without executable code; Android app passes origin-security and WebGL smoothness checks.

---

## Phase 3 — Multi-Domain Expansion & 3D
- **Goal:** Broaden scientific depth and interactive 3D capability.
- **Key Milestones:**
  1. 3D perspective mode and orbit camera in Three.js.
  2. Rotational mechanics, gravitation/orbits, oscillations & waves, electrostatics, circuits (MNA), optics.
  3. Parameter sweeps with parallel workers and multi-curve comparison graphs.
  4. Context-aware AI tutoring and misconception detection.
- **Exit Criteria:** Each new domain passes full analytical validation suite before release.

---

## Phase 4 — Institutional, Desktop & Local Compute
- **Goal:** Support schools/coaching centres and explore offline compute.
- **Key Milestones:**
  1. Organizations, classrooms, assignments, teacher dashboards, student progress.
  2. Tauri desktop wrapper reusing `apps/web`.
  3. Evaluate local Python sidecar or profiled **Rust** (WASM/PyO3) kernels for offline execution.
  4. Horizontal scaling milestones (Redis/BullMQ only if metrics trigger it).
