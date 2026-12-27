# Scientific Engine Architecture

## Purpose & Role

`services/engine` is the **authoritative scientific computing backend** for Physiqute. It is implemented in **Python 3.12+** using **FastAPI** for the internal service boundary and isolated worker processes for computation.

> **Core Rule:** The scientific engine is completely independent of Next.js, React, Three.js, Android, and PostgreSQL. It speaks strictly in canonical Experiment JSON, SI-normalized values, and structured result payloads.

---

## Technology Stack

| Library | Role | Phase |
| :--- | :--- | :--- |
| **Python 3.12+** | Core scientific runtime | Initial |
| **FastAPI + Uvicorn** | Internal HTTP service boundary | Initial |
| **Pydantic v2** | Strict runtime schema validation mirrored from `packages/schema` | Initial |
| **NumPy** | Vectorized arrays, linear algebra, time-series buffers | Initial |
| **SciPy** | ODE/DAE solvers (`solve_ivp`), optimization, root finding, interpolation | Initial |
| **SymPy** | Symbolic algebra, equations of motion, differentiation, LaTeX derivations | Initial |
| **Pint** | Physical quantities, SI unit conversion, dimensional analysis | Initial |
| **Numba** | Optional JIT compilation for profiled tight numerical loops | As needed |
| **scikit-learn** | Reserved strictly for **future ML features** (never core physics solver) | Future |
| **Rust (via PyO3/maturin)** | Future optional native extension **only if profiling justifies** | Future |

*C++ and Go are explicitly excluded from the initial architecture.*

---

## Internal Architecture

```mermaid
flowchart TB
    InternalAPI["FastAPI Internal Gateway\n(/internal/v1/jobs/execute, /health)"]
    Validator["Pydantic Schema & Unit Validator\n(Experiment JSON + Pint dimensions)"]
    Dispatcher["Worker Pool Manager\n(Isolated subprocesses, timeouts, memory caps)"]

    subgraph Core["Shared Scientific Core"]
        Model["Domain Model & State Vector"]
        Units["SI Normalizer (Pint)"]
        Sym["Symbolic Engine (SymPy)\nSafe AST -> Expressions -> LaTeX"]
        Num["Numerical Core (NumPy / SciPy)\nODE, Events, Constraints, Sweeps"]
        Collect["Data Collector & Probes\n(Energy, Momentum, Errors)"]
        Serial["Result Serializer\n(Compact JSON + Trajectory Buffer)"]
    end

    subgraph Domains["Pluggable Domain Engines"]
        Mech["Mechanics Engine\n(Phase 1)"]
        Waves["Oscillations & Waves\n(Phase 3)"]
        EM["Electromagnetism & Circuits\n(Phase 3)"]
        Fluids["Fluid Mechanics\n(Future)"]
        Thermo["Thermodynamics\n(Future)"]
        Optics["Optics\n(Future)"]
    end

    InternalAPI --> Validator --> Dispatcher
    Dispatcher --> Domains
    Mech --> Core
    Waves --> Core
    EM --> Core
    Fluids --> Core
    Thermo --> Core
    Optics --> Core
```

---

## Separation of Responsibilities

| Subpackage | Responsibility |
| :--- | :--- |
| `engine/schemas/` | Pydantic v2 models mirroring canonical `Experiment` and `Result` JSON Schemas |
| `engine/units/` | Pint unit registry, SI normalization at ingest, output conversion back to display units |
| `engine/symbolic/` | Safe expression parser (AST allowlist, no `eval`/`exec`), symbolic differentiation, analytical closed-form checks, step-by-step LaTeX derivation builder |
| `engine/solvers/` | Reusable numerical integrators (RK45, DOP853, Radau/BDF for stiff systems, Symplectic/Verlet for energy conservation), root/event detection, parameter sweep runner |
| `engine/constraints/` | Contact/surface constraints (e.g., inclined plane normals), holonomic constraints, ropes/pulleys, spring couplings |
| `engine/collisions/` | Narrow-phase analytical collision events (plane/block, sphere/sphere) where applicable in Phase 1+; extensible to broader contact solvers |
| `engine/domains/` | Domain-specific physics engines registered via `EngineRegistry` |
| `engine/collectors/` | Measurement probes (position, velocity, acceleration, kinetic/potential/thermal energy, forces), conservation diagnostics |
| `engine/graphs/` | Structured plot series metadata & downsampled chart arrays (client renders interactively; optional static SVG export) |
| `engine/serialization/` | Splits compact JSON summary (returned to API) from large trajectory/field arrays (uploaded to S3/MinIO) |

---

## Domain Engine Contract

Every physics domain implements a uniform interface so new domains plug in cleanly without changing the dispatcher or API:

```text
DomainEngine Protocol:
  domain_id: str                  # e.g., "classical_mechanics"
  supported_capabilities: set     # e.g., {"symbolic", "ode", "events", "sweep"}
  validate(experiment) -> list[ValidationIssue]
  derive_symbolic(experiment) -> SymbolicReport
  compile_system(experiment) -> CompiledSystem
  run(experiment, progress_cb, cancel_token) -> SimulationOutput
```

This allows **different domains to use completely different numerical methods**:
- Rigid/particle mechanics → ODE integration (`RK45`/`DOP853`/Symplectic) + event detection.
- Electric circuits → Modified Nodal Analysis (linear/nonlinear sparse systems, stiff DAE).
- Fluids (future) → Grid/mesh PDE or SPH particle solvers.
- Optics (future) → Ray tracing or wave interference summation.

---

## Worker Isolation & Resource Safety

Because simulations are triggered by user-defined parameters (and later AI-generated definitions):

- **Subprocess Isolation**: Execute each heavy job in a dedicated OS subprocess with explicit **CPU time limit**, **wall-clock timeout**, and **memory cap** (`rlimit` / cgroup limits in container).
- **No Arbitrary Code Execution**: Symbolic expressions are parsed with a strict SymPy/AST allowlist of math symbols and functions. Never call Python `eval`, `exec`, `import`, or attribute traversal on user input.
- **Cancellation**: Workers periodically check a cancellation flag (or receive `SIGTERM` from the dispatcher) and exit cleanly, removing partial temp files.
- **Determinism**: Pin solver versions in lockfile, fix RNG seeds (when stochastic features exist), normalize input ordering, and compute a canonical SHA-256 `inputHash` so results are reproducible.

---

## Future Evolution to Rust

When profiling identifies a bottleneck that NumPy vectorization and Numba cannot resolve:
1. Build a narrow native module in **Rust** exposed to Python via **PyO3 / maturin**, keeping the exact same `DomainEngine` contract.
2. Alternatively, compile pure-math kernels to **WebAssembly (WASM)** for offline client-side execution.
3. No changes are required to `apps/api`, `apps/web`, or stored Experiment Schemas.
