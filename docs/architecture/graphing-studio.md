# Graphing Studio Architecture (`/graphing`)

Integrated directly inside `frontend/src/app/graphing/page.tsx` sharing the existing Next.js 16, React 19, Three.js, React Three Fiber, Drei, KaTeX, and Tailwind v4 design system.

## Responsive Default Modes
- **Desktop (`>= 768px`):** Defaults to the **3D Graphing Engine** (`GraphCanvas3D` via R3F + Three.js).
- **Mobile (`< 768px`):** Defaults to the **2D Graphing Engine** (`GraphCanvas2D` HiDPI HTML5 `<canvas>` with pinch-zoom) + expandable bottom-sheet expression drawer.
- Explicit manual `3D` / `2D` toggle is never overwritten on resize; all expressions, sliders, and tables share one `GraphProject` format.

## Core Modules (`frontend/src/graphing/`)
- `types.ts` — Shared `GraphProject`, expressions, sliders, data tables, settings.
- `evaluator.ts` — Safe **`mathjs`** AST parser & classifier (no `eval()`): explicit 2D, implicit 2D, inequality, polar, parametric 2D/3D, surface 3D, implicit 3D, vector fields 2D/3D, symbolic `d/dx`, Simpson integral, root finder, intersections, linear regression.
- `geometry3d.ts` — Explicit surface meshes (colormapped), parametric curves, **Marching Tetrahedra** implicit isosurfaces, 3D vector field sampler.
- `persistence.ts` — Local project Save/Load/Import/Export.
- `physicsBridge.ts` — Live typed telemetry bridge importing `y(t)`, `|v|(t)`, `|a|(t)`, `KE`, `PE`, `E_total` directly from the 3D Physics Lab (`/`).
