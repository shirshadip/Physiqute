# Benchmark Results (Measured Locally)

Measured directly on **Bun v1.4.3 (Windows x64)** via a headless benchmark harness invoking the production modules under `frontend/src/`. No numbers are estimated or extrapolated; upstream repo benchmarks remain marked *untested locally*.

---

## 2D Scene Engine (`stepSceneFixed`, `dt = 1/120 s`)

| Preset Scene | Steps | Total Time (ms) | Mean Time (ms/step) | Real-Time Margin (`8.33 ms/step`) |
| :--- | :---: | :---: | :---: | :---: |
| `preset_aero_wind` | 1,200 | 62.83 | 0.0524 | ~159× faster |
| `preset_incline` | 1,200 | 29.65 | 0.0247 | ~337× faster |
| `preset_buoyancy` | 1,200 | 30.52 | 0.0254 | ~328× faster |
| `preset_fields_spring` | 1,200 | 17.33 | 0.0144 | ~578× faster |

---

## 2D SPH Fluid Solver (`SphFluid2D`, `dt = 1/120 s`)

| Particle Count (`n`) | Steps | Total Time (ms) | Mean Time (ms/step) | Scaling Check |
| :---: | :---: | :---: | :---: | :--- |
| 200 | 240 | 76.95 | 0.3206 | Baseline |
| 360 *(studio default)* | 240 | 134.59 | 0.5608 | `1.80×` count → `1.75×` time |
| 600 | 240 | 248.42 | 1.0351 | `1.67×` count → `1.85×` time |

At `n = 360`, 2 substeps per rendered frame consume **~1.12 ms** out of a `16.67 ms` 60 FPS frame budget.

---

## Integrators & Spatial Grid Microbenchmarks

| Benchmark | Workload | Total Time (ms) | Unit Cost |
| :--- | :--- | :---: | :---: |
| `velocityVerlet` (1D oscillator) | 100,000 steps | 3.92 | `0.039 µs/step` |
| `rk4` (1D oscillator) | 100,000 steps | 6.25 | `0.063 µs/step` |
| `SpatialGrid2D` build + 3×3 query | 50 passes × `n = 1,000` | 74.79 | `1.496 ms/pass` |

---

## Not Yet Benchmarked Locally

- `rapier` / `@dimforge/rapier3d-compat` WASM vs `cannon-es` in browser.
- WebGPU SPH (`fluid-simulation`, `party`, `particlesimulator`).
- Full browser frame-timing profiles under Chrome DevTools (tested headless in Bun only).
