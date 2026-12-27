# Performance Strategy

## Initial Performance Budgets

| Experience | Target (p95) | Strategy |
| :--- | :--- | :--- |
| Initial web shell load (TFI) | < 2.0 s on broadband | Next.js RSC, code-split Three.js/KaTeX/charts |
| Scene edit / pan / zoom | 60 FPS (16.6 ms/frame) | Keep Three.js scene updates outside React tree |
| Simulation playback | 60 FPS smooth | Interpolate `Float64Array`/`Float32Array` `FrameBuffer` in `requestAnimationFrame` |
| Simple mechanics solve (server) | < 500 ms end-to-end | Fast-path dispatch, persistent warm worker pool, cache hits < 50 ms |
| SSE progress latency | < 250 ms | Lightweight HTTP/2 event stream, coalesced updates (max 5–10 Hz) |
| API CRUD operations | < 150 ms | Indexed Drizzle queries, connection pooling via PgBouncer |

---

## Optimization Levers (In Order of Preference)

1. **Result Caching**: Content-addressed physics `inputHash` eliminates duplicate computation completely.
2. **Downsampling & Binary Frames**: Cap interactive visualization sampling to `60 Hz` (configurable) and store large trajectories as compressed JSON.gz or compact binary arrays—never huge uncompressed JSON through React state.
3. **NumPy Vectorization**: Replace Python `for` loops with vectorized NumPy array operations.
4. **Worker Pool Sizing**: Pre-warm lightweight Python processes to avoid cold Python/SciPy import cost on every job.
5. **Numba JIT**: Selectively compile verified hot loops when profiling confirms CPU time is dominated by scalar Python loops.
6. **Rust Native Extensions (Future Trigger)**: Introduce Rust (via PyO3/maturin or WASM) **only** after profiling proves:
   - A specific kernel consumes > 50% of total compute cost, AND
   - NumPy/SciPy/Numba optimizations cannot bring latency/cost within budget, AND
   - A clear benchmark suite exists to verify identical physics accuracy.

---

## Memory & Bandwidth Guardrails

- Reject oversized simulation requests (`tEnd * sampleRateHz > 100,000` frames initially).
- Dispose Three.js geometries, materials, and textures on unmount to prevent GPU memory leaks.
- Keep `apps/api` out of the data path for large trajectory downloads via short-lived presigned object storage URLs.
- Throttle React HUD numeric readouts and graph updates to ~10–15 Hz during playback while keeping the 3D canvas at 60 FPS.
