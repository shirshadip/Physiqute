# Integration Decisions

| Decision | Choice | Rationale |
| :--- | :--- | :--- |
| **Rigid-body engine (3D R3F milestone)** | `rapier` (`@dimforge/rapier3d-compat`) + `@react-three/rapier` | Apache-2.0 / MIT, production WASM speed, f32/f64 options, React 19 + R3F v9 compatible. Isolated behind `RapierAdapterContract`. |
| **Current 2D interactive studio** | Custom unified `engine-2d.ts` + `src/physics/` | Zero WASM bloat, offline-safe, exact textbook inclined plane/wind/buoyancy/Lorentz support, instant unit/conservation diagnostics. |
| **Particle / fluid solver (2D now)** | Clean-room `SphFluid2D` with `SpatialGrid2D` | `~O(N)` neighbor search, near-pressure anti-clumping, mass-conserving closed tank, MIT-clean implementation. |
| **Integrators** | `explicitEuler`, `semiImplicitEuler`, `velocityVerlet`, `rk4` | Zero-allocation `Float64Array` implementations matching solver properties to physical problems. |
| **Excluded from code reuse** | `roquefort` (AGPL-3.0), `webGPUphysics` (no license) | License incompatibility / missing license. High-level concepts studied only. |
| **Excluded languages** | C++ and Go | Preserves focused TypeScript + Python + Kotlin stack. |
