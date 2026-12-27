# Physics Engine Architecture (Unified Platform)

## Core Principle

Physiqute's simulation layer (`frontend/src/physics/` today; `services/engine/` Python backend later) is **strictly decoupled from React, SVG, Canvas, and Three.js**.

```text
frontend/src/physics/
├── index.ts                      # Unified public barrel export
├── math/
│   ├── constants.ts              # Exact CODATA SI constants (G, g0, k_e, ε0, μ0, kB, R, c, ...)
│   ├── vec3.ts                   # Pure Vec3 & Quaternion SI math helpers
│   └── units.ts                  # Dimensional analysis & SI converter (incl. offset K/°C/°F)
├── core/
│   ├── types.ts                  # Unified PhysicsEngine / World / Body / Region / Field API
│   ├── integrators.ts            # Zero-allocation Explicit Euler, Semi-Implicit, Verlet, RK4
│   ├── spatialGrid.ts            # Bounded O(N) counting-sort SpatialGrid2D
│   └── conservation.ts           # Momentum, Lz, KE/PE/ΔE drift, charge & mass diagnostics
└── adapters/
    ├── SphFluidAdapter.ts        # Interactive 2D SPH fluid solver (O(N) SpatialGrid2D)
    └── RapierAdapterContract.ts  # Future @dimforge/rapier3d-compat + R3F adapter contract
```

## Integration Across Layers

1. **Client Preview Tier (Active):** Fixed-timestep `120 Hz` 2D XY-slice solver (`lib/engine-2d.ts`) + `SphFluid2D` particle mode + `computeConservationReport()` rendered on HiDPI HTML5 `<canvas>` outside React state.
2. **Client 3D Rigid-Body Tier (Planned):** `@dimforge/rapier3d-compat` + `@react-three/rapier` mounted behind `RapierAdapterContract`.
3. **Authoritative Scientific Tier (Planned):** Python `services/engine` (`NumPy`, `SciPy`, `SymPy`, `Pint`) for symbolic derivations, stiff ODEs/DAEs, parameter sweeps, and reproducible experiments.
