# Performance Optimization Guide

## Implemented Optimizations

1. **Zero React re-renders per physics frame:** HiDPI `<canvas>` draws directly from mutable refs (`sceneRef`, `forcesRef`, `trailsRef`).
2. **In-place fixed-timestep stepping (`120 Hz`):** Eliminated `JSON.parse(JSON.stringify(scene))` inside the animation loop.
3. **Zero-allocation integrators & spatial grid:** Typed-array scratch buffers (`Float64Array`, `Int32Array`) prevent GC pauses.
4. **`O(N)` counting-sort `SpatialGrid2D`:** Replaces `O(N²)` naive SPH neighbor loops (seen in `cannon-es/SPHSystem.ts`).
5. **Throttled HUD synchronization (~10 Hz) + `tabular-nums`:** Keeps Inspector/Expressions responsive without layout thrash.

## Planned Future Optimizations

- **Web Workers** for heavy CPU particle/fluid simulations (pattern from `particlesimulator/src/render/worker/`).
- **WASM rigid bodies** via `@dimforge/rapier3d-compat` when upgrading to 3D R3F.
- **WebGPU compute shaders** for 10k+ particles / 3D SPH with automatic WebGL/CPU fallback.
- **SharedArrayBuffer** only when COOP/COEP headers are configured and profiling justifies it.
