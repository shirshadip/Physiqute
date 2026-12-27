# Physics Validation Matrix

Automated analytical and invariant tests live in [`frontend/tests/physics.test.ts`](../../frontend/tests/physics.test.ts) and execute with `bun test`.

| Test Case | Reference Law / Invariant | Status |
| :--- | :--- | :--- |
| Vector dot/cross & quaternion rotation | Right-hand rule, 90° Z-rotation | Automated (`bun test`) |
| SI Unit Conversions | Length, mass, force, pressure, angle, B-field, offset `K/°C/°F` | Automated (`bun test`) |
| Incompatible Unit Rejection | Throws `DimensionMismatchError` (`kg → N`, `m → s`) | Automated (`bun test`) |
| Free Fall | `v = u − gt`, `s = ut − ½gt²` (Velocity Verlet) | Automated (`bun test`) |
| Ideal Projectile Motion | Range `R = v₀² sin(2θ) / g` (RK4) | Automated (`bun test`) |
| Simple Pendulum | Small-angle `T = 2π√(L/g)` & Verlet vs Euler energy drift | Automated (`bun test`) |
| Harmonic Oscillator | Bounded amplitude with semi-implicit Euler | Automated (`bun test`) |
| Inclined Plane (30°, `μₖ = 0.2`) | `a = g(sin θ − μₖ cos θ) ≈ 3.206 m/s²` | Automated (`bun test`) |
| Buoyancy Tank | Foam floats, Wood floats, Steel sinks (Archimedes) | Automated (`bun test`) |
| Ideal Elastic Collision | Momentum & KE conservation in vacuum/zero-g | Automated (`bun test`) |
| Determinism | Two identical runs produce bit-equal coordinates | Automated (`bun test`) |
| Conservation Diagnostics | `Σp`, `Lz`, `Σq`, `Σm`, `ΔE/E₀` | Automated (`bun test`) |
| `SpatialGrid2D` Parity | Matches brute-force `O(N²)` neighbor sets exactly | Automated (`bun test`) |
| `SphFluid2D` Stability | Finite coordinates, zero tank escapes, exact mass conservation | Automated (`bun test`) |
