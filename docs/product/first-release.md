# First Release Milestone Summary

Status of the **3D-First Interactive Physics Studio (`frontend/`)**:

## Implemented & Verified
- **Mobile-friendly Docs Site:** Root `index.html`, `assets/site.css`, `assets/site.js` upgraded with `minmax(0, 1fr)` grid fix, safe-area insets, `100dvh` drawer, quick links inside mobile menu, collapsible mobile TOC, and scroll lock.
- **3D Viewport (`Viewport3D.tsx`):** Three.js + React Three Fiber + Drei with Perspective/Orthographic cameras, `Iso/Front/Back/Left/Right/Top/Bottom/Focus`, Move/Rot/Scale gizmos, lighting, shadows, translucent 3D environment regions, and 3D SPH `InstancedMesh`.
- **Real 3D Physics (`RapierAdapter.ts`):** `@dimforge/rapier3d-compat@0.21.0` WASM rigid bodies, collisions, friction, restitution, springs, feathered 3D air/water/wind/vacuum regions, and Lorentz fields.
- **2D Mode Preserved:** HiDPI 60 FPS `Viewport2D` (`120 Hz` fixed-step engine) + `SphViewport` (`2D SPH`, 360 particles).
- **3D SPH Fluid (`SphFluid3D.ts`):** 420-particle 3D dam-break over `O(N)` `SpatialGrid3D` (not turbulent CFD).
- **Scientific UI:** **KaTeX** live substituted equations (`EquationPanel.tsx`), live **Graphs & CSV export** (`TelemetryGraphs.tsx`), **Conservation** diagnostics (`Σp`, `Lz`, `Σm`, `Σq`, `E`), SI dimensional analysis (`units.ts`).
- **Project Management:** Local Save/Load/Duplicate/Delete + JSON Export/Import (`ProjectModal.tsx`, `persistence.ts`), Undo/Redo (`Ctrl+Z`/`Ctrl+Y`), `Space` Play/Pause.
- **Tests:** 25 passing tests (`bun test`), `0` TypeScript errors, `0` ESLint issues.

## Known Limitations / Deferred
- Backend Python service (`services/engine` for SymPy/SciPy) and cloud Neon PostgreSQL sync are still planned.
- Engineering-grade turbulent CFD, multi-body articulated pulleys/gears, and optical ray tracing are deferred to later milestones.
- Android Kotlin + WebView native shell is planned for Phase 2.
