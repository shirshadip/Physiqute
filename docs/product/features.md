# Features Catalog

All features below are **Planned** (no application code exists yet).

---

## Phase 1 — Initial MVP (Classical Mechanics & Core Lab)

- **Simulation Canvas (2D via Three.js Orthographic):** Pan, zoom, grid, snap-to-grid, axes, object placement/selection, force/velocity/acceleration vector arrows, trajectory trail.
- **Object Toolbox (Mechanics):** Blocks, spheres, inclined planes/wedges, springs, fixed anchors, basic ropes/pulleys.
- **Properties Panel:** Edit mass, friction (`μ_s`, `μ_k`), restitution, position, angle, initial velocity, gravity, and material presets with unit-aware validation.
- **Experiment Controls:** Run, Pause, Reset, Step Forward/Back, simulation speed multiplier, timeline scrub, live readouts.
- **Equation & Mathematics Panel:** KaTeX symbolic equations, step-by-step derivations (SymPy), variable values, units, and synchronized time-series plots (`x(t)`, `v(t)`, `a(t)`, `E(t)`).
- **Starter Templates:** Inclined plane with friction, free fall & projectile, damped/undamped spring, static equilibrium.
- **Projects & Versioning:** Auth.js accounts, project CRUD, immutable experiment revisions, result caching.
- **PWA Basics:** Installable shell, offline banner, IndexedDB draft recovery.

---

## Phase 2 — AI Assistant, Sharing & Android Shell

- **AI Experiment Generator:** Natural-language prompt → validated structured Experiment JSON → authoritative Python solve → visual scene & grounded explanation.
- **AI Experiment Modification:** Follow-up prompts (e.g., *"Add friction"*, *"Change angle to 45°"*) producing safe JSON patches.
- **Read-Only Share Links:** Version-pinned public/unlisted URLs for teachers and learners.
- **Android Hybrid App:** Kotlin + WebView shell, Chrome Custom Tabs OAuth/PKCE, native share sheet, Storage Access Framework export, haptics.
- **CSV / JSON Data Export:** Export simulation trajectories and probe snapshots.

---

## Phase 3 — Multi-Domain Expansion & 3D Lab

- **3D Perspective Mode:** Toggle 2D/3D camera, orbit controls, 3D force vectors, 3D projectile/orbital labs.
- **New Physics Domains:** Rotational mechanics, gravitation & orbits, oscillations & waves, electrostatics, electric circuits (MNA), basic optics.
- **Parameter Sweeps:** Sweep variables across ranges with comparative multi-curve plots.
- **AI Context-Aware Tutoring:** Misconception detection and interactive follow-up Q&A grounded in simulation diagnostics.

---

## Phase 4 — Institutional, Desktop & Local Compute

- **Institutional Suite (Optional Hosted):** Organizations, classrooms, join codes, assignments, teacher dashboards, student progress, private template libraries.
- **Tauri Desktop Wrapper:** Native desktop packaging reusing `apps/web`.
- **Offline Local Compute:** Optional local Python sidecar or compiled WASM/Rust compute kernels with cloud sync.
