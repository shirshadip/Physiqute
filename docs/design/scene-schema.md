# Scene Schema

## Purpose

The **Scene Schema** defines the platform-independent visual, spatial, and annotation representation of a simulation scene. It is deliberately decoupled from Three.js, React, and the Python physics solver so the same scene can be rendered in WebGL, future WebGPU, SVG/2D exporters, or native clients.

The Scene Schema is embedded inside (or referenced alongside) the canonical [Experiment Schema](experiment-schema.md).

---

## Design Rules

1. **Right-handed SI coordinate system:** `1 unit = 1 meter`. `+X` right, `+Y` up, `+Z` out of screen (in 2D mode, motion lies in the `XY` plane with `z = 0`).
2. **Visual-only separation:** Changing camera, colors, grid, or vector visibility **must not** change the physics `inputHash`.
3. **Strict versioning:** Carries `schemaVersion` matching `packages/schema`.
4. **No executable assets or untrusted URLs:** Only enumerated primitives, procedural materials, or validated internal asset IDs.

---

## Schema Structure

| Section | Fields | Purpose |
| :--- | :--- | :--- |
| `schemaVersion` | `"1.0.0"` | Version tag for migrations |
| `mode` | `"2d" \| "3d"` | Active viewport dimensionality |
| `coordinateSystem` | `handedness`, `upAxis`, `lengthUnit` | Explicit frame convention (`right`, `y`, `m`) |
| `camera` | `type` (`orthographic`/`perspective`), `position`, `target`, `zoom`, `fov` | Initial viewpoint |
| `environmentVisuals` | `backgroundColor`, `theme` (`light`/`dark`/`auto`), `grid`, `axes`, `skybox` | Canvas appearance |
| `nodes[]` | `id`, `objectId`, `geometry`, `material`, `transform`, `visible`, `locked` | Visual mesh/sprite bound to a physical `objectId` |
| `overlays` | `forceVectors`, `velocityVectors`, `accelerationVectors`, `trajectories`, `labels`, `freeBodyDiagram` | Educational vector & trail visibility |
| `measurements[]` | `id`, `type` (`ruler`/`protractor`/`stopwatch`/`probe`), `anchors`, `label` | On-canvas measurement tools |
| `annotations[]` | `id`, `position`, `text`, `style` | Text callouts and educator notes |

---

## Representative JSON Example

```json
{
  "schemaVersion": "1.0.0",
  "mode": "2d",
  "coordinateSystem": {
    "handedness": "right",
    "upAxis": "y",
    "lengthUnit": "m"
  },
  "camera": {
    "type": "orthographic",
    "position": [2.0, 1.5, 10.0],
    "target": [2.0, 1.5, 0.0],
    "zoom": 1.2
  },
  "environmentVisuals": {
    "theme": "auto",
    "grid": { "visible": true, "majorStep": 1.0, "minorSubdivisions": 4, "snap": true },
    "axes": { "visible": true, "showLabels": true }
  },
  "nodes": [
    {
      "id": "node_incline_1",
      "objectId": "obj_incline_1",
      "geometry": { "type": "wedge", "width": 4.0, "angleDeg": 30.0, "depth": 1.0 },
      "material": { "preset": "slate", "color": "#475569", "opacity": 1.0 },
      "visible": true,
      "locked": false
    },
    {
      "id": "node_block_1",
      "objectId": "obj_block_1",
      "geometry": { "type": "box", "size": [0.6, 0.4, 0.6] },
      "material": { "preset": "wood", "color": "#d97706", "opacity": 1.0 },
      "visible": true,
      "locked": false
    }
  ],
  "overlays": {
    "forceVectors": { "visible": true, "components": ["gravity", "normal", "friction"], "scale": 0.1 },
    "velocityVectors": { "visible": true, "scale": 0.25 },
    "accelerationVectors": { "visible": false, "scale": 0.25 },
    "trajectories": { "visible": true, "maxPoints": 200 },
    "freeBodyDiagram": { "visible": false },
    "labels": { "visible": true }
  },
  "measurements": [
    {
      "id": "meas_angle_1",
      "type": "protractor",
      "anchors": [{ "objectId": "obj_incline_1", "localPoint": [0, 0, 0] }],
      "label": "θ = 30°"
    }
  ],
  "annotations": []
}
```

---

## Mapping to Renderer (Three.js)

- `node.objectId` links each visual node to the authoritative physics object in `Experiment.objects[]`.
- At runtime, Three.js updates `mesh.position` and `mesh.quaternion` strictly from the interpolated simulation frame—never mutating the canonical Scene JSON during playback.
- `overlays.forceVectors` reads per-frame force component arrays (e.g., `normal`, `friction`, `gravity`, `net`) emitted by `services/engine` and draws scaled arrows.
- Unknown future geometry types render a safe placeholder wireframe box so older clients do not crash on newer scenes.
