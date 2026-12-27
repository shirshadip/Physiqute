# 3D Viewport Architecture (React Three Fiber + Three.js)

Implemented in [`frontend/src/components/Viewport3D.tsx`](../../frontend/src/components/Viewport3D.tsx) using **Three.js `0.188.0`**, **React Three Fiber `9.8.2`**, and **Drei `10.7.9`**.

- **Dual Mode:** Switch smoothly between **3D** (`Viewport3D` + Rapier 3D WASM) and **2D** (`Viewport2D` HiDPI canvas XY slice) over the exact same `ExperimentScene` model.
- **Cameras & Navigation:** Toggle **Perspective** / **Orthographic** cameras, Orbit/Pan/Zoom via damped `OrbitControls`, and Blender-style view buttons (`Iso`, `Front`, `Back`, `Left`, `Right`, `Top`, `Bottom`, `Focus`).
- **Gizmos:** `TransformControls` (`Move`, `Rot`, `Scale`) auto-pausing `OrbitControls` during drags and syncing transforms straight into Rapier and Undo/Redo history.
- **Zero Per-Frame React Overhead:** `useFrame` reads directly from `rapierRef`, `sceneRef`, and `InstancedMesh` buffers (`SphFluid3D`).
- **GPU Feature Detection:** Detects `WebGPU + WebGL2` vs `WebGL2` gracefully at runtime without failing on older browsers or Android WebView.
