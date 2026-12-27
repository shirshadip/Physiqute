# Scene Schema

## Purpose

The **Scene Schema** defines the platform-independent, **3D-first** visual, spatial, and annotation representation of a physics laboratory scene. Every position, velocity, size, and force uses 3D SI coordinates (`{ x, y, z }`) even when viewed through the simplified **2D XY-slice camera (`z = 0`)**.

---

## Core Design Rules

1. **3D-First Shared World (Right-Handed SI):** `1 unit = 1 meter`. `+X` right, `+Y` up, `+Z` out of screen. The 2D mode is strictly an orthographic XY slice (`z = 0`).
2. **Independent Entity Layers:** Solid **physical objects**, invisible/translucent **environment regions** (`air`, `water`, `vacuum`, `wind`, `thermal`, `custom`), **physical fields** (`gravity`, `electric`, `magnetic`), and **constraints** are distinct arrays—not ordinary meshes.
3. **Visual-only separation:** Changing camera, colors, grid, or vector visibility **must not** invalidate the physics cache hash.
4. **Strict versioning:** Carries `schemaVersion` (evolving toward `2.0.0` for the 3D-first environment/field model).
5. **No executable code or untrusted assets:** Only enumerated primitives, procedural materials, or validated internal asset IDs.

---

## Schema Structure

| Section | Fields | Purpose |
| :--- | :--- | :--- |
| `schemaVersion` | `"2.0.0-draft"` | Version tag for migrations |
| `viewMode` | `"2d_xy_slice" \| "3d_perspective"` | Current viewport projection |
| `coordinateSystem` | `handedness`, `upAxis`, `lengthUnit` | Explicit SI frame (`right`, `y`, `m`) |
| `camera` | `type`, `position`, `target`, `zoom`, `fov` | Active camera transform |
| `objects[]` | `id`, `name`, `category`, `geometry`, `transform`, `dimensions`, `material`, `physics`, `visible`, `locked` | Basic, complex, mechanical, fluid, optical, electrical, and custom bodies |
| `environments[]` | `id`, `name`, `kind` (`air`/`water`/`vacuum`/`wind`/`thermal`/`custom`), `center`, `size`, `priority`, `properties` | Spatial simulation regions affecting overlapping bodies |
| `fields[]` | `id`, `name`, `kind` (`gravity`/`electric`/`magnetic`/`custom`), `isGlobal`, `center`, `size`, `vector`, `distribution`, `enabled` | Global or bounded force fields |
| `constraints[]` | `id`, `type` (`spring`, future `rope`/`hinge`/`pulley`), `anchor`, `targetObjectId`, `restLength`, `stiffness`, `damping` | Mechanical couplings |
| `overlays` | `grid`, `regions`, `fields`, `vectors`, `trails`, `labels` | Educational overlay toggles |
| `measurements[]` | `id`, `type` (`ruler`/`protractor`/`stopwatch`/`probe`), `anchors`, `label` | On-canvas measurement tools |

---

## Representative Example: Sphere in Air + Gravity + Wind Region

```json
{
  "schemaVersion": "2.0.0-draft",
  "viewMode": "2d_xy_slice",
  "coordinateSystem": { "handedness": "right", "upAxis": "y", "lengthUnit": "m" },
  "objects": [
    {
      "id": "obj_sphere_aero",
      "name": "Aerodynamic Sphere",
      "category": "Basic Geometry",
      "geometry": "sphere",
      "visible": true,
      "transform": {
        "position": { "x": -4.2, "y": 4.8, "z": 0 },
        "rotationDeg": { "x": 0, "y": 0, "z": 0 },
        "scale": { "x": 1, "y": 1, "z": 1 }
      },
      "dimensions": { "width": 0.72, "height": 0.72, "depth": 0.72, "radius": 0.36 },
      "material": { "preset": "Rubber", "density": 1100, "dragCoefficient": 0.47, "restitution": 0.72 },
      "physics": { "mass": 0.85, "initialVelocity": { "x": 4.2, "y": 4.8, "z": 0 }, "charge": 0, "temperature": 293.15 }
    }
  ],
  "environments": [
    {
      "id": "env_air_world",
      "name": "Air Atmosphere",
      "kind": "air",
      "priority": 1,
      "center": { "x": 0, "y": 3.6, "z": 0 },
      "size": { "x": 15, "y": 7.2, "z": 8 },
      "properties": { "density": 1.225, "pressure": 101325, "temperature": 293.15, "dragEnabled": true, "buoyancyEnabled": true }
    },
    {
      "id": "env_wind_tunnel",
      "name": "Crosswind Region",
      "kind": "wind",
      "priority": 4,
      "center": { "x": 1.2, "y": 4.1, "z": 0 },
      "size": { "x": 7.4, "y": 3.6, "z": 4 },
      "properties": { "density": 1.225, "windVelocity": { "x": -8.5, "y": 2.2, "z": 0 }, "dragEnabled": true, "buoyancyEnabled": false }
    }
  ],
  "fields": [
    {
      "id": "field_gravity_earth",
      "name": "Earth Gravity",
      "kind": "gravity",
      "isGlobal": true,
      "vector": { "x": 0, "y": -9.81, "z": 0 },
      "distribution": "uniform",
      "enabled": true
    }
  ],
  "constraints": [],
  "overlays": { "grid": true, "regions": true, "fields": true, "vectors": true, "trails": true, "labels": true }
}
```

---

## Mapping to Renderers

- **2D XY-Slice Viewport (`frontend/src/components/Viewport2D.tsx` — Current):** Projects `{ x, y, z }` onto the XY plane, draws environment regions with translucent bounds, animated wind streamlines (*not CFD*), magnetic field `⊙`/`⊗` glyphs, and interactive drag gizmos.
- **3D Viewport (Planned — Three.js + React Three Fiber):** Consumes the exact same `objects`, `environments`, `fields`, and `constraints` arrays in full 3D space with orbit controls and volumetric field overlays.
