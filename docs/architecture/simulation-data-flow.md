# Simulation Data Flow

```mermaid
flowchart LR
    Editor["Outliner / Inspector /\nDrag-and-Drop"] --> SceneRef["Mutable sceneRef\n(3D-First SI Data Model)"]
    SceneRef --> Loop["Fixed-Timestep Loop\n(120 Hz, zero JSON clone)"]
    Loop --> Engine["engine-2d / SphFluid2D /\nFuture Rapier & Python"]
    Engine --> ForcesRef["forcesRef + trailsRef"]
    ForcesRef --> Canvas["HiDPI Canvas Viewport\n(60fps rAF, zero React re-renders)"]
    ForcesRef -.->|Throttled ~10 Hz| HUD["React Studio HUD\n(Equations, Conservation, Telemetry)"]
```

## Key Invariants

- **Zero per-frame React state updates** for object positions, velocities, or particle buffers.
- **Zero JSON cloning** inside the hot physics/rendering `requestAnimationFrame` loop.
- **SI base units everywhere** inside `sceneRef` and solvers (`m`, `kg`, `s`, `K`, `C`, `T`, `N`, `J`).
- **Throttled telemetry (~10 Hz)** with `tabular-nums` eliminates layout jitter in the Inspector and Expressions panels.
