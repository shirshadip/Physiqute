# Physiqute 3D Asset & Physics Studio

Architecture and implementation notes for the **3D Asset Import, Editing, Collider Generation, and Physics Simulation System** (`frontend/`).

## Supported Formats & Licenses
All 3D loaders are imported directly from `three@0.188.0` (**MIT License**):
- **GLB / GLTF** (`GLTFLoader`) — first-class support (embedded binaries, PBR materials, textures, UVs, normals, vertex colors, hierarchy, animations).
- **OBJ** (`OBJLoader`)
- **STL** (`STLLoader`)
- **FBX** (`FBXLoader`)
- **PLY** (`PLYLoader`)

No proprietary code or GPL/AGPL libraries are used. Rigid-body simulation uses `@dimforge/rapier3d-compat@0.21.0` (**Apache-2.0**).

## Key Modules
- **Scene Schema** ([scene-types.ts](file:///d:/Physiqute/frontend/src/lib/scene-types.ts)): Extended with `AssetRef`, `ColliderConfig`, `BodyType`, `LengthUnit`, PBR material overrides, `parentId`, freeze axes, damping, gravity scale, center of mass, continuous forces, and `assetLibraryMeta`.
- **Binary Asset Store** ([assetStore.ts](file:///d:/Physiqute/frontend/src/lib/assetStore.ts)): IndexedDB (`physiqute_assets_v1`) stores raw model binaries separately from scene JSON metadata (50 MB safety cap, format validator, GLTF external HTTP/`javascript:` URI blocker, in-memory fallback for tests/SSR).
- **Unit Conversions & Mass Estimation** ([assetUnits.ts](file:///d:/Physiqute/frontend/src/lib/assetUnits.ts)): SI-internal conversion for `m`, `cm`, `mm`, `km`, `in`, `ft`; distinguishes `calculated` ($m = \rho V$ on closed meshes) from `estimated` (60% bounding-box fallback for open shells).
- **Geometry Analysis & Colliders** ([geometryAnalysis.ts](file:///d:/Physiqute/frontend/src/lib/geometryAnalysis.ts)): Bounding box/sphere, surface area, signed tetrahedral volume, boundary-edge manifold check, degenerate triangle detection, complexity tiering, deterministic hull downsampling (`<= 900` points), safe collider recommendation, and `3×3×3` compound voxel box decomposition.
- **Asset Loader** ([assetLoader.ts](file:///d:/Physiqute/frontend/src/lib/assetLoader.ts)): Abortable multi-format parser, companion sidecar object-URL manager, origin centering, prototype caching, per-instance material cloning (prevents cross-instance leaks), PBR override applicator, and GPU resource disposal.
- **Rapier 3D Adapter** ([RapierAdapter.ts](file:///d:/Physiqute/frontend/src/physics/adapters/RapierAdapter.ts)): Supports `dynamic`, `static`, `kinematic_position`, `kinematic_velocity`; `sphere`, `box`, `capsule`, `cylinder`, `convex_hull`, static `trimesh` (with safe dynamic fallback to `convex_hull`), compound multi-colliders, collision/solver bitmasks, sensors, freeze axes, center of mass, damping, gravity scale, live impulses/torques, and live contact point extraction.
- **Studio UI**:
  - [ImportAssetModal.tsx](file:///d:/Physiqute/frontend/src/components/ImportAssetModal.tsx): Drag-drop & multi-file picker, progress bar, cancel button, source unit picker, and persistent IndexedDB Asset Library (`Ctrl+I`).
  - [InspectorPanel.tsx](file:///d:/Physiqute/frontend/src/components/InspectorPanel.tsx): 7-tab Blender-style inspector (`Trans | Obj | Mat | Phys | Coll | Env | Adv`).
  - [Viewport3D.tsx](file:///d:/Physiqute/frontend/src/components/Viewport3D.tsx): Direct canvas drag-drop import, Snap toggle (`0.5m` / `15°` / `0.25×`), `Colliders` wireframe overlay, `COM` markers, live velocity (cyan) / force (orange) vectors, and live contact point spheres (pink).

## Known Scope Notes
- Automatic convex decomposition uses a fast approximate `3×3×3` voxel compound-box builder rather than full offline VHACD.
- Soft-body/cloth solvers remain deferred to future milestones; `ExperimentScene` keeps extensible interfaces without exposing fake controls.
