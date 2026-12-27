# Rapier 3D WASM Integration

Implemented in [`frontend/src/physics/adapters/RapierAdapter.ts`](../../frontend/src/physics/adapters/RapierAdapter.ts) using **`@dimforge/rapier3d-compat@0.21.0` (Apache-2.0)** — completely decoupled from React and Three.js.

- **Body & Collider Mapping:** Dynamic/static bodies for `sphere`, `cube`, `cylinder`, `cone`, `torus`, `plane`, `charge`, and extruded triangular prism `wedge` (convex hull ramp).
- **Environment & Field Coupling:** Internal Rapier gravity is zeroed so Physiqute's spatially queryable 3D **Fields** (`gravity`, `electric`, `magnetic` Lorentz `q(E + v × B)`) and feathered **Environment Regions** (`air`, `water` buoyancy, `wind` drag, `vacuum` override) apply exact per-body forces every step.
- **Collision Events:** Drained via Rapier `EventQueue` each step.
- **Reset & Sync:** `syncFromScene()` rebuilds deterministic initial state cleanly; `setBodyTransform()` handles gizmo repositioning without tunneling.
- **Validated:** Verified by `bun test` (`frontend/tests/integration-3d.test.ts`) for vacuum free fall, floor collision, and clean reset.
