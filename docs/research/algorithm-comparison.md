# Algorithm Comparison

## Numerical Integrators

| Integrator | Order | Symplectic | Best For | Weaknesses |
| :--- | :--- | :--- | :--- | :--- |
| **Explicit Euler** | 1st | No | Pedagogical contrast only | Gains energy continuously; unstable on oscillators & stiff drag |
| **Semi-Implicit Euler** | 1st | **Yes** | Interactive rigid bodies, games, damped environments | Lower accuracy per step than Verlet/RK4 |
| **Velocity Verlet** | 2nd | **Yes** | Conservative systems (orbits, springs, N-body, MD, pendulum) | Requires evaluating acceleration twice per step |
| **RK4 (Classical)** | 4th | No | Smooth non-stiff ODEs (projectiles, single-pass trajectories) | Slight secular energy drift over very long orbital runs |
| **Implicit / Radau (Python)** | High | A-stable | Stiff circuits, extreme damping, high-precision backend solves | Too complex for lightweight client preview |

---

## Spatial Partitioning / Neighbor Search

| Approach | Complexity | Seen In | Notes |
| :--- | :--- | :--- | :--- |
| **All-pairs brute force** | `O(N²)` | `cannon-es/SPHSystem.ts`, `particlesimulator/coulomb.ts` | Acceptable only for small N (< ~200) or exact N-body |
| **Counting-sort Uniform Grid** | `~O(N)` build + query | `fluid-particles/grid.ts`, `fluid-simulation` | Zero allocations, cache-friendly typed arrays, ideal for SPH particles |
| **BVH / SAP Broadphase** | `O(N log N)` | `rapier`, `cannon-es/SAPBroadphase.ts` | Best for multi-sized rigid bodies |

---

## Fluid Simulation Families

| Method | Strengths | Limitations | Role in Physiqute |
| :--- | :--- | :--- | :--- |
| **Simplified Medium (Drag + Buoyancy)** | Exact analytical textbook match, < 1 ms | No fluid-fluid waves or wake turbulence | **Active (Rigid-body preview)** |
| **2D/3D SPH (Smoothed Particle Hydrodynamics)** | Natural free surfaces, mass conservation, particle-friendly | Sensitive to pressure stiffness / compressibility | **Active (2D SPH particle mode w/ `O(N)` grid)** |
| **PBF / XPBD Fluids** | Very stable incompressible look at larger `dt` | Artificial viscosity / tuning needed | Future option |
| **PIC/FLIP** | Crisp splashes, low dissipation | Higher grid + particle memory | Future option (see `party`) |
| **Eulerian Grid (Jos Stam)** | Fast artistic smoke/dye waves | Weak free surface & mass conservation | Visual FX only (not CFD) |
| **Full CFD (Navier-Stokes FVM/Multigrid)** | Engineering accuracy | Heavy compute (server-side Python/future Rust/WebGPU) | Future backend engine |
