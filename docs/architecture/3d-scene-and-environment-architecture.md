# 3D Scene, Environment & Field Architecture

## Product Direction

Physiqute is a **3D-first, Blender-inspired, general-purpose interactive physics simulation laboratory**.

Every experiment lives in a **shared 3D world** composed of **four independent entity layers**—not just solid shapes on a flat canvas:

```mermaid
flowchart TB
    Scene["Shared 3D Experiment Scene (SI Units: m, kg, s, K, C, T)"]
    Scene --> Objects["Physical Objects\n(Shapes, meshes, mechanical, fluid,\noptical, electrical, custom)"]
    Scene --> Envs["Environment Regions\n(Air, water, vacuum, wind,\nthermal, custom media)"]
    Scene --> Fields["Physical Fields\n(Gravity, electric, magnetic,\ncustom force fields)"]
    Scene --> Sim["Simulation System\n(Solvers, collisions, drag, buoyancy,\nconstraints & measurements)"]
```

> **Current Implementation Note:** The frontend studio currently renders a **2D XY-slice view (`z = 0`)** backed by this exact 3D-first (`{ x, y, z }`) data model. Full Three.js + React Three Fiber 3D perspective rendering builds directly on top without changing the scene schema.

---

## 1. Blender-Style 3D Object System

Users compose scenes freely from categorized objects:

| Category | Objects |
| :--- | :--- |
| **Basic Geometry** | Cube/Block, Sphere, Cylinder, Cone, Plane, Torus |
| **Complex Geometry** | Meshes, imported models (glTF/OBJ), custom shapes |
| **Mechanical** | Blocks, inclined planes/wedges, pulleys, gears, springs, ropes, pendulums |
| **Fluid Objects** | Containers, water volumes, liquid sources |
| **Optical Objects** | Lenses, mirrors, prisms, light sources |
| **Electrical Objects** | Point charges, conductors, bar magnets, circuits |
| **Custom** | User-created shapes with configurable physical properties |

Every object carries:
1. **Transform** (`position`, `rotationDeg`, `scale` in right-handed SI coordinates).
2. **Geometry** (procedural primitive or future mesh reference).
3. **Material** (density, friction `μₛ`/`μₖ`, restitution, drag coefficient `C_d`, thermal conductivity, refractive index).
4. **Optional Physical Properties** (mass, auto-mass from density, initial velocity, charge, temperature, static/dynamic flag).

---

## 2. Environmental Physics System (Simulation Regions)

**Air, water, vacuum, wind, and temperature are NOT ordinary solid meshes.** They are **spatial simulation regions** with priority-based overlap semantics (for example, a **Vacuum Chamber** placed inside an **Air Atmosphere** has higher priority and suppresses air drag and buoyancy inside its bounds).

| Environment Region | Properties & Physical Effects |
| :--- | :--- |
| **Air** | Density (`ρ`), pressure (`P`), temperature (`T`), wind vector, viscosity, aerodynamic drag |
| **Water** | Density (`ρ`), pressure (`P`), viscosity, Archimedes buoyancy, hydrodynamic drag, flow |
| **Vacuum** | Zero surrounding fluid, zero drag, zero buoyancy (overrides lower-priority media) |
| **Wind Region** | Localized wind direction and velocity (`v_wind`), relative-velocity drag |
| **Thermal Region** | Ambient temperature (`T`), heat transfer coefficient (simplified cooling/heating or future PDE) |
| **Custom Region** | User-defined medium properties and interaction toggles |

---

## 3. Physical Fields

Invisible force fields act globally or inside bounded regions:

| Field | Parameters | Effect |
| :--- | :--- | :--- |
| **Gravity Field** | Vector `g` (m/s²), uniform or radial | `F_g = m · g` |
| **Electric Field** | Vector `E` (N/C), potential | `F_e = q · E` |
| **Magnetic Field** | Vector `B` (T; `B_z` shown as ⊙/⊗ in 2D XY slice) | Lorentz `F_m = q · (v × B)` |
| **Custom Field** | Safe mathematical expression / vector field | User-defined force distribution (future) |

---

## 4. Eight Conceptual Modules

| Module | Responsibility |
| :--- | :--- |
| **3D Scene Editor** | Blender-like outliner, object/region/field creation, selection, gizmos, camera |
| **Geometry System** | Parametric 3D primitives, wedges, planes, and future imported meshes |
| **Material System** | Presets (Steel, Wood, Rubber, Foam, Ice, Glass, Custom) and physical coefficients |
| **Environment System** | Air, water, vacuum, wind, thermal, and custom simulation regions with priority rules |
| **Field System** | Gravity, electric, magnetic, and custom spatial fields |
| **Interaction System** | Collisions, friction, drag, buoyancy, Lorentz force, springs, constraints |
| **Physics Engine** | Deterministic numerical integration (preview client-side 2D now; authoritative Python later) |
| **Visualization Engine** | 2D XY slice now → Three.js + React Three Fiber 3D, force vectors, particles, field lines |

---

## 5. Crucial Scientific Distinction: Airflow Visualization vs. CFD

> **Displaying airflow streamlines/particles around an object is computationally cheap.**
> **Accurately computing turbulent airflow requires Computational Fluid Dynamics (CFD)** (Navier–Stokes / lattice-Boltzmann / SPH), which is orders of magnitude more expensive.

Physiqute strictly separates these two capabilities:
- **Simplified Medium Model (Initial / Interactive):** Uses analytical aerodynamic drag (`F_d = -½ ρ C_d A |v - v_wind| (v - v_wind)`), Archimedes buoyancy, and **illustrative animated streamline particles** showing the configured wind direction/magnitude. Clearly labeled in the UI as *Visual airflow streamlines (not CFD)*.
- **True CFD Solver (Future Optional Backend Engine):** Dedicated solver plugin running asynchronously in the Python/compute backend with mesh/grid generation, boundary conditions, and pressure/velocity field outputs.

---

## 6. Rendering Direction

- **Initial interactive prototype (Current):** `frontend/` implements the Blender-inspired studio (Outliner, +Add, Viewport, Inspector, Expressions) as a **2D XY-slice view** over the shared 3D `{ x, y, z }` scene model.
- **3D Web Viewport (Planned):** **Three.js + React Three Fiber (R3F)** consuming the exact same scene schema, with WebGL initially and optional WebGPU later.
