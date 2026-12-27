# Physics Adapters

To avoid locking the scene editor or UI to any single third-party solver, Physiqute isolates solvers behind the `PhysicsEngine` / `PhysicsWorld` contracts defined in `frontend/src/physics/core/types.ts`.

| Adapter | Status | Solver / Library | Best Domain |
| :--- | :--- | :--- | :--- |
| **Unified 2D Preview Adapter** | Active (`lib/engine-2d.ts`) | Custom fixed-timestep (`120 Hz`) + implicit drag + feathered regions | Classroom XY-slice mechanics, buoyancy, wind, Lorentz |
| **`SphFluid2D` Adapter** | Active (`physics/adapters/SphFluidAdapter.ts`) | Lagrangian SPH + near-pressure + `SpatialGrid2D` (`~O(N)`) | Interactive 2D dam-break / free-surface particles |
| **`RapierAdapter`** | Contract ready (`RapierAdapterContract.ts`) | `@dimforge/rapier3d-compat` (Apache-2.0) + `@react-three/rapier` (MIT) | 3D rigid bodies, convex/trimesh collisions, joints |
| **Python Scientific Service** | Planned (`services/engine`) | `NumPy` / `SciPy` / `SymPy` / `Pint` | Authoritative symbolic derivations, stiff ODEs, sweeps |
| **WebGPU Fluid / Particle Adapter** | Future | WGSL compute shaders (reference: `fluid-simulation`, `particlesimulator`, `party`) | High-particle-count real-time simulations |
