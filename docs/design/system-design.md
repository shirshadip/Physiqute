# System Design

## Purpose

This document translates the architecture into concrete end-to-end design decisions: project & scene data flow, caching strategy, versioning, failure handling, and offline behavior.

---

## Project and Scene Data Flow

```mermaid
flowchart LR
    User["User Action\n(Edit / Place / Prompt)"] --> Draft["Client Draft State\n(Experiment + Scene)"]
    Draft --> LocalIDB["IndexedDB\n(Local Crash Recovery)"]
    Draft -->|Debounced PATCH| API["apps/api"]
    API --> Val["Zod Schema + Domain\nValidation"]
    Val --> DB["Neon PostgreSQL\n(experiments + scene_versions)"]
    Draft -->|Explicit Run| Hash["Canonical JSON +\nSHA-256 inputHash"]
    Hash --> SimAPI["POST /api/v1/simulations"]
    SimAPI --> Cache{"Cache Hit in\nsimulation_results?"}
    Cache -->|Yes| FastResp["Return Cached Result +\nPresigned Artifact URL"]
    Cache -->|No| Queue["Enqueue simulation_job"]
    Queue --> Engine["services/engine\n(Python Worker)"]
    Engine --> Obj["Object Storage\n(Trajectory / Fields)"]
    Engine --> ResultDB["Save Compact Result +\nMetadata in Postgres"]
    ResultDB --> FastResp
    FastResp --> Playback["Three.js Playback +\nEquations + Graphs"]
```

---

## Versioning Strategy

Every `Experiment` and `Scene` document is immutable once snapshotted into a `scene_version` row or submitted to a simulation job:

1. **Schema Version (`schemaVersion`)**: Semver string (e.g., `"1.0.0"`).
   - Patch/minor additions are backward compatible (optional fields with defaults).
   - Breaking changes bump the major version and ship an explicit deterministic migration function (`migrateExperimentV1ToV2`) inside `packages/schema`.
2. **Content Revision (`revision`)**: Monotonic integer incremented on each saved version of an experiment, supporting undo history, share links pinned to a version, and classroom assignment baselines.
3. **Engine Version (`engineVersion`)**: Recorded on every `simulation_result` (e.g., `"0.1.0"`) so results remain traceable when solver algorithms improve.

---

## Result Caching & Deduplication

Simulations are deterministic for a given `(inputHash, solverVersion, schemaVersion)`:

- **Canonicalization**: Sort object keys, normalize numbers to SI base units (IEEE-754 float64), strip purely visual fields (camera zoom, grid color, labels) before hashing so **panning the camera or changing a block's color never invalidates the physics cache**.
- **Cache Key**: `SHA-256(canonicalPhysicsPayload + engineVersion + solverProfile)`.
- **Deduplication**: If another user submits the identical physics hash while a job is already `queued` or `running`, attach the new requester to the existing job result rather than wasting compute. (Private ownership metadata stays isolated on `simulation_jobs`.)

---

## Separation of Visual State vs. Physics State

| Visual Only (in `scene`) | Physics Authoritative (in `experiment`) |
| :--- | :--- |
| Camera position, target, zoom | Gravity, air density, temperature |
| Grid visibility, snap size, background theme | Object mass, density, dimensions, shape |
| Object colors, opacity, wireframe flags | Friction coefficients, restitution, charge |
| Vector arrow display toggles & scaling | Initial position, orientation, velocity |
| Label visibility, annotation pins | Forces, constraints, springs, ropes, fluids |
| Playback speed multiplier (`0.25×`–`4×`) | Time span `tStart`/`tEnd`, solver method, tolerances |

This split enables instant client-side styling/camera edits with zero server round-trips.

---

## Failure Modes & Graceful Degradation

| Failure | Expected System Behavior |
| :--- | :--- |
| **Schema validation error** | Return HTTP `422` with exact JSON Pointer paths (`objects[0].mass`); highlight invalid field in Properties Panel |
| **Python engine unavailable** | API returns `503` (or keeps job `queued` with retry backoff); UI displays retry banner without losing user draft |
| **Worker timeout / OOM** | Subprocess terminated by supervisor; job marked `failed` with typed error `SIMULATION_TIMEOUT` or `RESOURCE_LIMIT_EXCEEDED` |
| **Numerical non-convergence** | Engine returns structured `SOLVER_DIVERGED` diagnostics (last valid `t`, suggested smaller `dt` or stiff solver) |
| **Object storage outage** | Compact summary and equations still display; artifact retry button shown for full trajectory |
| **Client goes offline** | PWA banner shown; unsaved draft preserved in IndexedDB; new server runs disabled until back online |
