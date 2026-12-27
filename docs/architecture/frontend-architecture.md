# Frontend Architecture

## Technology Choices

| Concern | Technology | Rationale |
| :--- | :--- | :--- |
| Framework | **Next.js (App Router)** | Mature SSR/RSC support, SEO for public experiment galleries, great TypeScript ergonomics |
| UI Library | **React 19+ / TypeScript (strict)** | Component composition, strong ecosystem |
| 2D / 3D Rendering | **Three.js** (WebGL initially) | Unified 2D (orthographic camera) and 3D (perspective camera) pipeline; WebGPU-ready abstraction via `WebGPURenderer` later |
| Styling & Primitives | **Tailwind CSS + shadcn/ui** | Accessible, copy-owned components with zero runtime lock-in; easy theming |
| Math Rendering | **KaTeX** | Fast, lightweight LaTeX rendering for equations and step-by-step derivations |
| Charting | **ECharts** or **uPlot / Recharts** | Lightweight canvas charting for time-series (`x(t)`, `v(t)`, `E(t)`) without blocking React |
| Client State | **Zustand** | Minimal, high-frequency state store for active scene, selection, playback cursor, and undo/redo |
| Server State | **TanStack Query** | Caching, invalidation, retries, and optimistic updates for REST API data |
| Validation | **Zod** (from `packages/schema`) | Instant client-side feedback matching backend validation |
| PWA | **Service Worker + IndexedDB** | App shell caching, saved metadata access, offline banner, draft recovery |

---

## Primary Workspace Layout

The laboratory workspace adapts cleanly between desktop (multi-pane) and mobile/Android WebView (bottom sheet / tabbed drawers):

```text
+-------------------------------------------------------------------------+
| Top Bar: Project Title | Save Status | Undo/Redo | Share | Theme | User |
+---------------+-----------------------------------------+---------------+
|               |                                         |               |
|  Object &     |          Simulation Canvas              |  Properties   |
|  Physics      |       (Three.js WebGL / 2D-3D)          |  Panel        |
|  Toolbox      |   Grid | Vectors | Probes | Camera      |               |
|  (Left Pane)  |                                         |  (Right Pane) |
|               +-----------------------------------------+               |
|               |  Experiment Controls: Run | Pause | Reset | Step | 1.0x |
+---------------+-----------------------------------------+---------------+
|        Equation & Mathematics Panel / Graphs / AI Tutor (Bottom)        |
|   Symbolic Equations | Step-by-Step Derivation | Live Values | Plots    |
+-------------------------------------------------------------------------+
```

### Workspace Component Responsibilities

1. **Simulation Canvas (`CanvasViewport`)**
   - Renders the `Scene` layer using Three.js.
   - Supports orthographic 2D mode (Phase 1 default) and perspective 3D mode (future).
   - Overlays: coordinate axes, snap-to-grid, force/velocity/acceleration vector arrows, trajectory trails, angle/distance measurement tools, and camera pan/zoom/reset.
   - Drives smooth 60 FPS playback by **interpolating pre-fetched trajectory frames** using `requestAnimationFrame`—decoupled from React re-renders.
2. **Equation & Mathematics Panel (`MathPanel`)**
   - Displays symbolic equations rendered via KaTeX, step-by-step derivations returned by SymPy, live variable values at the current playback time `t`, unit/dimensional badges, and synchronized time-series graphs.
3. **Object & Physics Toolbox (`ToolboxPanel`)**
   - Domain-filtered palette of primitives (Phase 1: blocks, spheres, planes, springs, ropes, pulleys; later: fluids, charges, magnets, light sources).
   - Drag-and-drop or tap-to-place inserts a validated default object into the local `Experiment` draft.
4. **Properties Panel (`PropertiesPanel`)**
   - Context-sensitive inspector bound to the selected object or global environment (mass, density, friction coefficients, initial velocity, position, orientation, temperature, charge, material presets, gravity).
   - Performs unit-aware parsing and Zod validation before committing to the undo/redo stack.
5. **Experiment Controls (`PlaybackBar`)**
   - **Run** (triggers simulation submission if draft is dirty, otherwise resumes playback), **Pause**, **Reset** (`t = 0`), **Step Forward/Back**, **Speed Multiplier** (`0.25×`–`4×`), timeline scrubber, and live measurement readouts.

---

## State & Data Flow Architecture

```mermaid
flowchart LR
    UI["Toolbox / Properties /\nCanvas Drag"] --> Store["Zustand Draft Store\n(Experiment + Scene + Undo Stack)"]
    Store -->|Debounced Autosave| API["apps/api\nPATCH /experiments/{id}"]
    Store -->|Click Run / Dirty Submit| Runner["Simulation Controller"]
    Runner -->|POST /simulations| API
    API -->|SSE progress / completed| Runner
    Runner -->|Fetch Frames| Obj["Object Storage"]
    Runner --> FrameBuf["TypedArray Frame Buffer\n(Outside React State)"]
    FrameBuf -->|60fps Interpolation| Three["Three.js Renderer"]
    FrameBuf -->|Throttled 10-15Hz| HUD["Equations / Plots / Readouts"]
```

### Critical Rendering Rule

- **Never put simulation playback frames or 60 FPS cursor ticks into React `useState` or Zustand subscriptions that re-render the whole tree.**
- Store returned trajectory arrays in a lightweight `FrameBuffer` (`Float64Array` / `Float32Array` typed arrays) outside React.
- Three.js reads the `FrameBuffer` directly in its `requestAnimationFrame` loop; numeric HUD readouts and graphs update on a throttled cadence (~10–15 Hz) or when paused/scrubbed.

---

## Three.js Renderer Abstraction

To keep WebGL today and WebGPU tomorrow without rewriting physics UI:

- Define a narrow `SceneRenderer` interface inside `apps/web/src/renderer/`:
  - `mount(container, options)` / `dispose()`
  - `syncScene(scene: SceneSchema)` — reconciles objects, materials, axes, grid
  - `applyFrame(frame: InterpolatedFrame)` — updates transforms & dynamic vector arrows
  - `setCameraMode("2d" | "3d")`
  - `setOverlayFlags({ vectors, grid, trails, measurements })`
- Isolate Three.js imports inside `renderer/` so core workspace logic stays pure TypeScript and unit-testable.

---

## Responsive & Mobile / WebView Adaptations

- Touch-first pointer events (`PointerEvent` API) for pan, pinch-zoom, and object selection.
- Breakpoint layout: desktop uses resizable docked panes; mobile/portrait Android collapses Toolbox, Properties, and Math Panel into accessible bottom sheets/tabs while maximizing Canvas height.
- Safe-area CSS insets (`env(safe-area-inset-*)`) for Android edge-to-edge WebView and mobile browsers.
- Detect optional Android bridge (`window.PhysiquteNative`) gracefully—all core UI features remain fully functional in plain browsers.

---

## PWA & Basic Offline Strategy

- Cache static assets, fonts, and app shell via Service Worker (stale-while-revalidate).
- Store recently opened project metadata and unsaved local drafts in **IndexedDB**.
- When offline:
  - Display a non-blocking offline status banner.
  - Allow reading cached experiment definitions and basic draft editing.
  - Disable server-authoritative `Run` actions with a clear explanation until connectivity returns (future local compute removes this limitation).
