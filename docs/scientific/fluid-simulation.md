# Fluid Simulation

## Active Implementation: `SphFluid2D`

Located in `frontend/src/physics/adapters/SphFluidAdapter.ts`.

- **Algorithm:** Lagrangian 2D Smoothed Particle Hydrodynamics (SPH) over a bounded **`SpatialGrid2D`** counting-sort neighbor table (`~O(N)`).
- **Kernels:** 2D Poly6 density kernel, symmetric Spiky pressure gradient, and quadratic near-density/near-pressure anti-clumping term (synthesized from clean-room patterns studied in `fluid-particles` and `party`).
- **Stability Controls:** Non-negative clamped pressure (prevents tensile clumping), acceleration clamping (`maxAccel`), mild global damping, symplectic semi-implicit Euler stepping (`1/120 s`), and damped wall restitution.
- **Mass Conservation:** Closed-tank particle count and mass per particle stay strictly constant (`Δm = 0`).

## Clear Distinction: Interactive SPH vs. Engineering CFD

- **Interactive 2D SPH (Active):** Real-time educational dam-break and splashing demonstration in the browser.
- **Streamline Wind Zones (Active):** Analytical quadratic drag + visual airflow indicators (*not CFD*).
- **True CFD (Future Backend):** Grid/mesh Navier–Stokes or GPU SPH with validated boundary conditions and pressure-field probes (deferred to Python/WebGPU engine phases).
