# Repository Analysis (`repo-clones/`)

This report analyzes all **11 open-source repositories** inspected under `repo-clones/` (3 top-level repositories + 8 repositories under `repo-clones/physics-engine-research/`). Findings are based directly on source code, manifests, licenses, and repository structure—not marketing claims.

---

## Executive Summary

| Repository | Remote URL | License | Primary Language | Category | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`rapier`** | `dimforge/rapier` | Apache-2.0 | Rust (+ WASM bindings) | Rigid-body physics | **Target 3D engine (via adapter)** |
| **`react-three-rapier`** | `pmndrs/react-three-rapier` | MIT | TypeScript | R3F Rapier bindings | **Target R3F bridge (Phase 3D)** |
| **`cannon-es`** | `pmndrs/cannon-es` | MIT | TypeScript | Rigid-body + constraints | Studied (reference solver; SPH weak) |
| **`particlesimulator`** | `PouyanJay/particlesimulator` | MIT | TypeScript + WebGPU | Educational particles | **Patterns integrated (integrators, conservation, Coulomb)** |
| **`party`** | `cazala/party` | MIT | TypeScript + WebGPU | Modular particles/fluids | **Patterns integrated (SPH near-pressure, modular roles)** |
| **`fluid-particles`** | `PSCactux/fluid-particles` | MIT | TypeScript + WebGL2 | Flow/boids/fluid particles | **Algorithm integrated (counting-sort `SpatialGrid`)** |
| **`fluid-simulation`** | `RealAbdurRehman/fluid-simulation` | MIT | TypeScript + Three.js WebGPU | GPU SPH + SDF colliders | Studied (future WebGPU SPH reference) |
| **`softbody3d`** | `tasksat/softbody3d` | MIT | TypeScript + Three.js | XPBD tetrahedral soft bodies | Studied (future soft-body adapter) |
| **`webgl-fluid-simulation`** | `Locko2901/webgl-fluid-simulation` | MIT | TypeScript + WebGL | Eulerian visual fluid | Studied (visual FX only, not CFD) |
| **`roquefort`** | `Bercon/roquefort` | **AGPL-3.0** | JS + WebGPU WGSL | 3D Multigrid Eulerian fluid | **Blocked for code reuse (license)** |
| **`webGPUphysics`** | `ubernaut/webGPUphysics` | **No license** | JS + WebGPU WGSL | Particle-backed rigid body | **Blocked for code reuse (no license)** |

---

## Detailed Repository Findings

### 1. `rapier` (`475caa3f`)
- **URL:** https://github.com/dimforge/rapier
- **License:** Apache-2.0
- **Purpose:** Production 2D/3D rigid-body physics engine in pure Rust with official WASM/JS (`@dimforge/rapier3d-compat`), C, and Python (`bindings/python/rapier-py-3d`) bindings.
- **Architecture:** Shared source crates parameterized across 2D/3D and `f32`/`f64` precision (`rapier2d`, `rapier3d`, `rapier3d-f64`, plus `rapier3d-urdf`, `mjcf-rs`).
- **Algorithms:** BVH broadphase, contact manifolds, sequential impulse constraint solver, CCD, joints, queries.
- **Browser / WebGPU Compatibility:** Excellent via WASM (`@dimforge/rapier3d-compat`). Not WebGPU compute.
- **Reusability:** **Primary candidate** for 3D rigid bodies via `PhysicsAdapters/RapierAdapter`.
- **Limitations:** Not a fluid/CFD solver; WASM binary initialization adds bundle/startup cost.
- **Benchmarks:** Upstream benchmarks exist on rapier.rs; **local benchmarks untested** in this phase.

### 2. `react-three-rapier` (`ae5c3fe`)
- **URL:** https://github.com/pmndrs/react-three-rapier
- **License:** MIT
- **Purpose:** Declarative React Three Fiber bindings (`@react-three/rapier@2.2.0`) wrapping `@dimforge/rapier3d-compat@0.19.2`.
- **Compatibility:** React `^19`, R3F `^9.0.4`, Three.js `>=0.159.0` — compatible with our Next.js 16 + React 19 stack.
- **Reusability:** Preferred R3F bridge when upgrading `frontend/` from the 2D canvas slice to 3D.
- **Limitations:** Tightly couples scene definitions to React components unless isolated behind our unified adapter layer.

### 3. `cannon-es` (`dd971c4`)
- **URL:** https://github.com/pmndrs/cannon-es
- **License:** MIT
- **Purpose:** Pure TypeScript 3D rigid-body engine (fork of cannon.js).
- **Algorithms Inspected:** `GSSolver.ts` (Gauss-Seidel iterative constraint solver with SPOOK regularization), `SAPBroadphase`, `GridBroadphase`, `Narrowphase`, `ContactEquation`, `FrictionEquation`, `SPHSystem.ts`.
- **Weaknesses Found in Source:** `src/objects/SPHSystem.ts` uses an **`O(N²)` brute-force loop** inside `getNeighbors()` without spatial partitioning and lacks typed-array buffers.
- **Reusability:** Clean algorithmic reference for SPOOK constraints and `Vec3Pool`; superseded by Rapier for production 3D rigid-body performance.

### 4. `particlesimulator` (`PouyanJay/particlesimulator`)
- **URL:** https://github.com/PouyanJay/particlesimulator
- **License:** MIT
- **Purpose:** Browser-based, GPU-accelerated educational particle physics lab (React + Three.js WebGPU + R3F).
- **Algorithms Inspected:**
  - `src/sim-core/integrators/integrators.ts`: Zero-allocation flat `Float64Array` **`semiImplicitEuler`** and **`velocityVerlet`** symplectic integrators (explaining why non-symplectic RK4 drifts on long conservative runs).
  - `src/sim-core/measure/conservedQuantities.ts`: Pure bulk conservation calculators (`totalMomentum`, `kineticEnergy`, equipartition `temperature`).
  - `src/sim-core/physics/coulomb.ts`: Symmetric `i < j` Newton's 3rd-law Coulomb solver with Plummer softening `ε²` eliminating `1/r²` singularities.
  - Clean separation: `sim-core/` (pure TS, Vitest-tested), `render/worker/` (Web Worker driver), `render/gpu/` (WebGPU N-body).
- **Reusability:** **Highest architectural relevance** for our educational physics core! Directly inspired our `integrators.ts`, `conservation.ts`, and softening patterns.

### 5. `party` (`cazala/party`)
- **URL:** https://github.com/cazala/party
- **License:** MIT
- **Purpose:** Modular particle simulation system with dual CPU and WebGPU runtimes.
- **Algorithms Inspected:** `modules/forces/fluids.ts` (dual `sph` + `picflip` modes, explicit near-pressure anti-clumping term, `maxAcceleration` clamp), `modules/forces/environment.ts` (gravity modes: directional/inwards/outwards/custom, friction, damping).
- **Reusability:** Strong reference for modular `Force` module interfaces and dual-runtime (CPU fallback + WebGPU) design.

### 6. `fluid-particles` (`PSCactux/fluid-particles`)
- **URL:** https://github.com/PSCactux/fluid-particles
- **License:** MIT
- **Purpose:** Raw WebGL2 fluid, flow-field, and boids simulations.
- **Algorithms Inspected:** `src/sim/grid.ts` — remarkably clean **counting-sort `SpatialGrid`** (`cellStart`, `items`, `cellOf` typed arrays) turning `O(N²)` neighbor queries into `~O(N)`.
- **Limitations:** Toroidal wrap-around assumption (must adapt for bounded solid-wall laboratory tanks).
- **Reusability:** Directly inspired our bounded `SpatialGrid2D` implementation!

### 7. `fluid-simulation` (`RealAbdurRehman/fluid-simulation`)
- **URL:** https://github.com/RealAbdurRehman/fluid-simulation
- **License:** MIT
- **Purpose:** Three.js + WebGPU SPH fluid simulator with terrain and baked SDF colliders (`three-mesh-bvh`).
- **Algorithms Inspected:** `src/simulation.ts` — 8-stage WGSL compute pipeline (`externalForces` → `countParticles` → `prefixSumGrid` → `scatterParticles` → `calculateDensities` → `calculateForces` → `integratePositions` → `sampleProbes`) + SSFR rendering.
- **Limitations:** WebGPU-only compute; heavy `12M`-float SDF buffer; **untested locally**.
- **Reusability:** Excellent blueprint for Phase 4+ WebGPU SPH fluid engine with solid-object coupling.

### 8. `softbody3d` (`tasksat/softbody3d`)
- **URL:** https://github.com/tasksat/softbody3d
- **License:** MIT
- **Purpose:** Three.js tetrahedral soft-body simulator.
- **Algorithms Inspected:** `src/simulation/solver.ts` — **XPBD** (Extended Position Based Dynamics) with `edgeCompliance`, `volCompliance`, substep loop (`preSolve` → `solve` → `postSolve`), and clean `SolverGrabber` (`invMass = 0` while grabbing).
- **Reusability:** Strong future reference for deformable/soft-body adapters and interactive 3D grabbing.

### 9. `webgl-fluid-simulation` (`Locko2901/webgl-fluid-simulation`)
- **URL:** https://github.com/Locko2901/webgl-fluid-simulation
- **License:** MIT (original Pavel Dobryakov + Lockoo)
- **Purpose:** TypeScript WebGL reimplementation of Jos Stam's Eulerian smoke/dye fluid demo.
- **Algorithms:** Advection, divergence, Jacobi pressure projection, vorticity confinement in GLSL.
- **Limitations:** Visual/artistic 2D dye simulation—not calibrated for SI physical pressure/density/drag experiments.

### 10. `roquefort` (`Bercon/roquefort`)
- **URL:** https://github.com/Bercon/roquefort
- **License:** **AGPL-3.0**
- **Purpose:** Dependency-free 3D WebGPU Eulerian fluid simulator.
- **Algorithms Inspected:** `src/simulation/pressure.js` — Jacobi, Red-Black Jacobi, and **multigrid** restriction/prolongation WGSL compute shaders.
- **Reusability:** **Concept study only — zero code reused** due to AGPL-3.0 incompatibility with MIT.

### 11. `webGPUphysics` (`ubernaut/webGPUphysics`)
- **URL:** https://github.com/ubernaut/webGPUphysics
- **License:** **NONE FOUND (missing `LICENSE` file)**
- **Purpose:** Plain JS + WGSL particle-backed rigid-body compute prototype.
- **Algorithms Inspected:** `src/world.js` — double-buffered GPU state, fixed `1/120 s` timestep, 14 WGSL shaders (`build_grid`, `update_force`, `reduce_force`, `update_body_quaternion`).
- **Reusability:** **Concept study only — zero code reused** due to missing license.

---

## Comparison Matrix

Ratings: `High` / `Medium` / `Low` / `Untested` (no fabricated benchmarks).

| Repo | Math Correctness | Performance | Code Quality | TS Compat | Browser Compat | WebGPU | License Compat (MIT) | Integration Complexity | Test Coverage |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `rapier` | High | High (WASM) | High | High | High | No | High (Apache-2.0) | Medium | High |
| `react-three-rapier` | High | High | High | High | High | No | High (MIT) | Low (w/ R3F) | Medium |
| `cannon-es` | Medium–High | Medium | Medium | High | High | No | High (MIT) | Low | Medium (Jest) |
| `particlesimulator` | High | High | High | High | High | Yes | High (MIT) | Low (patterns) | High (Vitest) |
| `party` | Medium | High | High | High | High | Yes | High (MIT) | Medium | Low–Medium |
| `fluid-particles` | Medium | High | High | High | High (WebGL2) | No | High (MIT) | Low | Present (Vitest) |
| `fluid-simulation` | Medium–High | Untested | High | High | WebGPU only | Yes | High (MIT) | High | None found |
| `softbody3d` | High (XPBD) | Untested | High | High | High | No | High (MIT) | Medium | None found |
| `webgl-fluid-simulation` | Visual | High (WebGL) | High | High | High | No | High (MIT) | Low (FX only) | None found |
| `roquefort` | Medium–High | Untested | Medium | Low (JS) | WebGPU only | Yes | **Incompatible (AGPL-3.0)** | High | None found |
| `webGPUphysics` | Medium | Untested | Medium | Low (JS) | WebGPU only | Yes | **Unclear (no license)** | High | None found |
