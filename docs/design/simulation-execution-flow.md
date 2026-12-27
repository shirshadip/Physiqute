# Simulation Execution Flow

## Complete End-to-End Lifecycle

1. **User creates or modifies an experiment** in the Simulation Canvas, Toolbox, Properties Panel, or (Phase 2) via AI prompt.
2. **Frontend updates its draft** conforming to the versioned `Experiment Schema` and runs instant Zod validation for immediate UX feedback.
3. **User clicks Run** (or triggers a debounced recalculation). Frontend sends the snapshot + `Idempotency-Key` to `POST /api/v1/simulations`.
4. **Backend validates** authentication, authorization, rate limits, strict Zod schema, physical bounds, and referential integrity.
5. **Backend canonicalizes** the physics-only payload, computes `inputHash`, and checks `simulation_results` for a cache hit:
   - On **cache hit**, returns `200 OK` immediately with compact summary, LaTeX derivation, and presigned artifact URL.
   - On **cache miss**, inserts a `simulation_jobs` row (`status = "queued"`) and returns `202 Accepted` with `jobId` and `streamUrl`.
6. **Client subscribes** to `GET /api/v1/simulations/{jobId}/events` (SSE).
7. **Dispatcher claims job** from PostgreSQL (`FOR UPDATE SKIP LOCKED`), verifies engine worker capacity, and posts to `services/engine` (`/internal/v1/jobs/execute`).
8. **Python scientific service** validates dimensions via Pint, runs optional SymPy symbolic derivation, and executes the numerical solver in an isolated subprocess with CPU/memory/time limits.
9. **Results are persisted**:
   - Progress updates stream back via callback → SSE.
   - Large trajectory/field arrays are written directly to S3-compatible object storage (R2/MinIO).
   - Compact summary, equations, diagnostics, and artifact key are saved in `simulation_results`.
10. **Frontend receives completion**, downloads the trajectory artifact into a `Float64Array`/`Float32Array` `FrameBuffer`, and drives 60 FPS Three.js playback while updating equations, graphs, and live measurements.

---

## Job State Machine

```mermaid
stateDiagram-v2
    [*] --> queued : Job created (cache miss)
    queued --> running : Dispatcher claims & engine accepts
    queued --> cancelled : User cancels before start
    running --> completed : Results persisted & validated
    running --> failed : Solver/validation error or timeout
    running --> cancelled : Cooperative cancel or SIGTERM
    running --> queued : Transient worker crash (attempts < max)
    completed --> [*]
    failed --> [*]
    cancelled --> [*]
```

---

## Key Operational Mechanics

| Mechanism | Design |
| :--- | :--- |
| **Job Queue** | PostgreSQL `simulation_jobs` table (`FOR UPDATE SKIP LOCKED`). Simple, transactional, zero extra broker in Phase 1. |
| **Worker Processes** | Isolated Python subprocesses per heavy job with `timeout`, memory cap, and clean temp-dir teardown. |
| **Fast Path vs. Async** | Small mechanics/analytical jobs still share the exact same job contract; fast jobs typically finish in 50–300 ms and may resolve within the initial request lifecycle if completed before a short ~500 ms wait window. |
| **Cancellation** | Client calls `POST .../cancel` → DB sets `cancel_requested = true` → API signals engine → worker checks token / receives `SIGTERM` → partial temp artifacts discarded. |
| **Retry Behavior** | Retry up to `max_attempts = 2` **only** for transient infrastructure errors (network hiccup, crashed worker). **Never** retry deterministic validation or physics divergence errors. |
| **Result Caching** | Content-addressed by `SHA-256(canonicalPhysicsPayload + engineVersion + solverProfile)`. |
| **Resource Limits** | Default initial limits: 30 s wall-clock (interactive), 120 s (heavy sweep), 512 MB–1 GB worker RAM, max 100k output frames per job. |
| **Error Propagation** | Typed machine codes (`INVALID_UNITS`, `SOLVER_DIVERGED`, `SIMULATION_TIMEOUT`, `RESOURCE_LIMIT_EXCEEDED`, `ENGINE_UNAVAILABLE`) mapped to actionable UI guidance. |

---

## Future Streaming Optimization

For very long simulations or parameter sweeps (Phase 3+), the engine can emit incremental chunk keys (`chunk_000.bin`, `chunk_001.bin`) so the UI starts plotting partial curves before the full run finishes—using the exact same SSE event stream.
