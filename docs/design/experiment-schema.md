# Experiment Schema

## Purpose

The **Experiment Schema** is the canonical, versioned, platform-independent representation of a physics experiment. It is the single contract shared across:

- Frontend editor (`apps/web`)
- Android hybrid client (`apps/android`)
- Backend validator & cache (`apps/api`)
- Python scientific engine (`services/engine`)
- AI experiment generator (Phase 2)

> **Security Rule:** AI-generated or user-imported experiments are **pure declarative data**. Arbitrary executable JavaScript, Python, or shell code is strictly forbidden inside the Experiment Schema.

---

## Top-Level Structure

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `schemaVersion` | string (semver) | Yes | Canonical schema version (initially `"1.0.0"`) |
| `metadata` | object | Yes | Title, description, tags, difficulty, author/template ref |
| `domain` | enum | Yes | Primary physics domain (`classical_mechanics`, `oscillations_waves`, `electrostatics`, `circuits`, `optics`, `thermodynamics`, `fluids`, etc.) |
| `parameters` | array | Yes | Named user-editable quantities with value, SI unit, min/max bounds, and display label |
| `materials` | array | Yes | Reusable material definitions (density, static/kinetic friction, restitution, drag coefficient `C_d`, thermal conductivity, optical index) |
| `objects` | array | Yes | Physical bodies, surfaces, springs, ropes, pulleys, charges, magnets, light sources, custom shapes |
| `environments` | array | Yes | Spatial simulation regions (`air`, `water`, `vacuum`, `wind`, `thermal`, `custom`) with priority overlap rules, density, pressure, temperature, viscosity, wind velocity |
| `fields` | array | Yes | Global or bounded physical fields (`gravity`, `electric`, `magnetic`, `custom`) with strength, direction, and distribution |
| `environment` | object | *Legacy v1* | Global ambient baseline (superseded by `environments[]` + `fields[]` in v2 3D-first model) |
| `forces` | array | Yes | Explicit external or custom forces (constant, time-dependent, or position-dependent safe expressions) |
| `constraints` | array | Yes | Surface contact, fixed joints, hinge/pin, rope tension, pulley couplings, inclined plane bindings |
| `initialConditions` | object | Yes | Explicit initial state overrides (`position`, `orientation`, `velocity`, `angularVelocity`, `temperature`, `charge`) |
| `equations` | array | No | User- or template-supplied symbolic expressions (safe math string format, e.g., LaTeX/ASCII math parsed by SymPy AST allowlist) |
| `probes` | array | Yes | Requested measurements (`position`, `velocity`, `acceleration`, `energy`, `force_breakdown`, `period`) |
| `simulation` | object | Yes | Time span (`tStart`, `tEnd`), output sampling (`sampleRateHz`), solver preference (`auto` / `rk45` / `dop853` / `radau` / `symplectic`), tolerances (`rtol`, `atol`), determinism seed |
| `scene` | object | Yes | Visual representation conforming to [Scene Schema](scene-schema.md) |

---

## Example: Block on a 30° Inclined Plane with Friction

This directly represents the core vision example: *"A block is placed on a 30-degree inclined plane with a friction coefficient of 0.2. Calculate its acceleration and simulate its motion."*

```json
{
  "schemaVersion": "1.0.0",
  "metadata": {
    "title": "Block on a 30° Inclined Plane with Friction",
    "description": "Calculates net acceleration and simulates motion of a 2 kg block sliding down a 30-degree incline with μ = 0.2.",
    "tags": ["mechanics", "friction", "inclined-plane", "newton-second-law"]
  },
  "domain": "classical_mechanics",
  "parameters": [
    { "id": "theta", "label": "Incline angle", "value": 30, "unit": "deg", "min": 0, "max": 85 },
    { "id": "mu_k", "label": "Kinetic friction coefficient", "value": 0.2, "unit": "1", "min": 0, "max": 2 },
    { "id": "block_mass", "label": "Block mass", "value": 2.0, "unit": "kg", "min": 0.01, "max": 1000 }
  ],
  "environment": {
    "gravity": { "vector": [0, -9.81, 0], "unit": "m/s^2" },
    "medium": { "type": "vacuum" },
    "ambientTemperature": { "value": 293.15, "unit": "K" }
  },
  "materials": [
    {
      "id": "mat_block_surface",
      "name": "Wood on Slate",
      "friction": { "static": 0.25, "kinetic": 0.2 },
      "restitution": 0.1
    }
  ],
  "objects": [
    {
      "id": "obj_incline_1",
      "kind": "inclined_plane",
      "label": "Inclined Plane",
      "isStatic": true,
      "shape": { "type": "wedge", "width": 4.0, "angleParam": "theta", "unit": "m" },
      "transform": { "position": [0, 0, 0], "rotationDeg": [0, 0, 0] },
      "materialId": "mat_block_surface"
    },
    {
      "id": "obj_block_1",
      "kind": "rigid_body",
      "label": "Sliding Block",
      "isStatic": false,
      "shape": { "type": "box", "size": [0.6, 0.4, 0.6], "unit": "m" },
      "mass": { "value": 2.0, "unit": "kg", "paramRef": "block_mass" },
      "density": null,
      "materialId": "mat_block_surface",
      "properties": { "charge": { "value": 0, "unit": "C" } }
    }
  ],
  "forces": [],
  "constraints": [
    {
      "id": "cst_surface_1",
      "type": "surface_contact",
      "bodyId": "obj_block_1",
      "surfaceId": "obj_incline_1",
      "frictionEnabled": true,
      "frictionParam": "mu_k"
    }
  ],
  "initialConditions": {
    "obj_block_1": {
      "surfaceDistance": { "value": 3.4, "unit": "m" },
      "velocity": { "value": [0, 0, 0], "unit": "m/s" }
    }
  },
  "equations": [
    {
      "id": "eq_newton_parallel",
      "label": "Net Force Parallel to Plane",
      "expression": "m * a = m * g * sin(theta) - mu_k * m * g * cos(theta)",
      "format": "safe_math"
    }
  ],
  "probes": [
    { "id": "probe_pos", "targetId": "obj_block_1", "quantity": "position" },
    { "id": "probe_vel", "targetId": "obj_block_1", "quantity": "velocity" },
    { "id": "probe_acc", "targetId": "obj_block_1", "quantity": "acceleration" },
    { "id": "probe_forces", "targetId": "obj_block_1", "quantity": "force_breakdown" },
    { "id": "probe_energy", "targetId": "system", "quantity": "mechanical_energy" }
  ],
  "simulation": {
    "tStart": 0,
    "tEnd": 2.5,
    "unit": "s",
    "sampleRateHz": 60,
    "solver": "auto",
    "tolerances": { "rtol": 1e-6, "atol": 1e-9 },
    "seed": 42,
    "includeSymbolicDerivation": true
  },
  "scene": { "$ref": "scene-schema.md#representative-json-example" }
}
```

---

## Validation Layers

1. **Structural Validation (TypeScript Zod / Python Pydantic v2):** Rejects missing required fields, wrong types, unknown keys (`strict`), non-finite numbers (`NaN`/`Infinity`), and oversized arrays.
2. **Referential Integrity:** Every `materialId`, `paramRef`, `surfaceId`, `bodyId`, and `scene.nodes[].objectId` must point to an existing ID.
3. **Dimensional Validation (Pint):** Every quantity's unit must be dimensionally compatible with its field (e.g., force in `N` or `lbf`, mass in `kg` or `g`, angle in `deg` or `rad`).
4. **Domain & Resource Limits:** Enforces max object count, max `tEnd * sampleRateHz`, and supported domain capabilities.
5. **Expression Safety:** `equations[].expression` is parsed strictly via SymPy/AST math allowlist—never executed with `eval`/`exec`.

---

## Canonical Source of Truth

- Schemas are authored in `packages/schema/` using Zod + JSON Schema export scripts.
- CI exports JSON Schema v2020-12 files consumed by Python Pydantic contract tests and documentation checks so TypeScript and Python cannot silently drift.
