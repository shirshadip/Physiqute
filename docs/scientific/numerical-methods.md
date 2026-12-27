# Numerical Methods

## Matching Solvers to Physics

Different physics domains have fundamentally different mathematical properties. Physiqute selects solvers deliberately rather than using a single naive fixed-step Euler loop.

---

## Solver Families

| Method / Solver | Library | Best Used For | Key Notes |
| :--- | :--- | :--- | :--- |
| **RK45 (Dormand–Prince)** | `scipy.integrate.solve_ivp` | Non-stiff classical mechanics, projectiles, inclined planes, damped springs | Default adaptive ODE solver; good balance of speed and accuracy |
| **DOP853** | `scipy.integrate.solve_ivp` | High-accuracy trajectories, smooth dynamics requiring tight tolerances | 8th-order adaptive Runge–Kutta |
| **Radau / BDF** | `scipy.integrate.solve_ivp` | Stiff ODEs/DAEs (stiff springs, RC/RLC circuits with disparate time constants) | Implicit solvers; prevents instability without tiny time steps |
| **Velocity Verlet / Symplectic** | Custom NumPy kernel | Long-horizon conservative systems (orbits, pendulums, harmonic oscillators) | Preserves phase-space volume and bounds long-term energy drift |
| **Sparse Linear / Newton–Raphson** | `scipy.sparse.linalg` / `scipy.optimize` | Steady-state circuits (MNA), static equilibrium | Fast exact or iterative algebraic solves |
| **Root Finding & Event Detection** | `solve_ivp(..., events=...)` | Ground impact, peak height, static-to-kinetic friction transition, end of incline | Prevents tunneling and records exact event timestamps |
| **Parameter Sweeps** | Vectorized NumPy / parallel worker pool | Sweeping `θ`, `μ`, `k`, `m` across grids to plot response curves | Embarrassingly parallel across worker processes |

---

## Discrete Events & Hybrid Systems

Real introductory physics problems are often **piecewise continuous**:
- **Static → Kinetic Friction Transition:** Block stays stationary while `|F_parallel| <= μ_s * N`; transitions smoothly to sliding when exceeded, and stops if `v` crosses `0` while net driving force cannot overcome static friction.
- **Collisions & Bounces:** Event stops integration at exact contact time `t_hit`, applies restitution impulse `v' = -e * v`, and resumes integration cleanly.
- **Leaving an Inclined Plane:** Transitions from surface-constrained 1D motion along the ramp to free-fall 2D projectile motion.

Handling these via solver `events` guarantees accuracy independent of display frame rate (`60 Hz`).

---

## Time Stepping vs. Output Sampling

- **Internal solver step (`dt_internal`)**: Adaptive, controlled by `rtol` (default `1e-6`) and `atol` (default `1e-9`).
- **Output sampling (`sampleRateHz`)**: Uniform interpolation grid (default `60 Hz`) produced via dense output (`dense_output=True`) for smooth client playback.
- This ensures changing visual playback speed never alters the underlying physics solution.

---

## Future High-Compute Methods

- **1D/2D PDE solvers** (finite differences / finite volume) for heat conduction, waves, and future fluid mechanics.
- **Ray tracing** for geometric optics.
- **Optional Numba JIT or future Rust (PyO3)** kernels only where profiling proves vectorized NumPy/SciPy is insufficient.
