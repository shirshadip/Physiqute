# Scientific Validation

## Goal

Ensure every result Physiqute shows learners and educators is **physically accurate, numerically converged, dimensionally sound, and reproducible**.

---

## Validation Pillars

### 1. Analytical Benchmarks
Every solver is verified against textbook closed-form solutions:

| Scenario | Analytical Reference | Default Acceptance Tolerance |
| :--- | :--- | :--- |
| Block on 30° incline, `μ = 0.2`, `g = 9.81 m/s²` | `a = g(sin 30° - 0.2 cos 30°) ≈ 3.2059 m/s²` | Rel. error `< 1e-6` |
| Static friction hold (`θ = 30°`, `μ_s = 0.7 > tan 30°`) | `a = 0`, `v(t) = 0`, `f_s = mg sin 30°` | Abs. error `< 1e-9` |
| Simple harmonic oscillator (`k, m`) | `x(t) = A cos(ωt + φ)`, `ω = sqrt(k/m)` | Rel. error `< 1e-5` over 10 periods |
| Projectile motion (vacuum) | Exact parabola, range `v₀² sin(2θ) / g` | Rel. error `< 1e-6` |
| Damped harmonic oscillator | Under/critical/over-damped closed forms | Rel. error `< 1e-5` |

### 2. Conservation & Physical Invariant Checks
At runtime (or in post-solve diagnostics), compute lightweight quality metrics:
- **Conservative systems:** Relative total mechanical energy drift `|E(t) - E(0)| / max(|E(0)|, ε)` reported in diagnostics.
- **Dissipative systems (friction/drag):** Monotonic non-increase of mechanical energy (within numerical tolerance).
- **Work–energy theorem:** `ΔK = W_net` verified across the trajectory.
- **Momentum conservation:** Verified for isolated collisions.

If drift exceeds warning thresholds (e.g., `1%`), `services/engine` attaches a non-fatal diagnostic warning so the UI can flag solver accuracy transparently.

### 3. Convergence & Tolerance Checks
In CI tests, compare results across refined tolerances (`rtol = 1e-4` vs `1e-7` vs `1e-10`) or step sizes to verify expected order of convergence and confirm no hidden instability.

### 4. Dimensional Consistency
Verify all equations and outputs satisfy SI dimensional homogeneity via Pint.

### 5. Reproducibility Guarantee
Every `simulation_results` record stores:
- `input_hash` (canonical SHA-256 of physics-only payload)
- `schema_version`
- `engine_version`
- `solver_used` + tolerances (`rtol`, `atol`)
- `seed` (when stochastic features exist)

Any user or educator can re-verify an archived result against the exact same engine version and configuration.

---

## Transparency in the UI

- Label every simulation output with its **Solver Method** and **Assumptions** (e.g., *"vacuum, point mass, constant g = 9.81 m/s², kinetic friction μ = 0.2"*).
- Visually distinguish **Authoritative Engine Results** from **AI Explanations** (Phase 2+).
