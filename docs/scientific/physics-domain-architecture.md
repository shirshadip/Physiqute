# Physics Domain Architecture

## Progressive Multi-Domain Model

Physiqute supports a wide spectrum of physics over time without forcing every domain into a single monolithic solver. Each domain is an isolated plugin implementing the shared `DomainEngine` protocol and sharing common infrastructure (units, symbolic math, validation, collectors, serialization).

---

## Domain Registry & Rollout Plan

| Domain ID | Covered Topics | Primary Mathematical Model | Rollout Phase |
| :--- | :--- | :--- | :--- |
| `classical_mechanics` | Kinematics, Newton's laws, inclined planes, static/kinetic friction, springs, ropes, pulleys, work/energy/power | ODEs + event detection + surface constraints | **Phase 1 (MVP)** |
| `rotational_mechanics` | Torque, moment of inertia, angular momentum, rolling without slipping | Coupled translational/rotational ODEs | Phase 2–3 |
| `gravitation` | Two-body / N-body orbits, Kepler's laws, escape velocity, potential wells | Symplectic ODE integrators | Phase 3 |
| `oscillations_waves` | SHM, damped/driven oscillators, resonance, standing waves, superposition | ODEs + 1D wave PDE / analytical modes | Phase 3 |
| `electrostatics` | Point charges, Coulomb force, electric field/potential lines, Gauss setups | Analytical superposition + vectorized field grids | Phase 3 |
| `circuits` | DC/AC resistors, capacitors, inductors, transient & steady-state analysis | Modified Nodal Analysis (sparse linear/stiff DAE) | Phase 3 |
| `magnetism_induction` | Magnetic fields, Lorentz force, Faraday induction, motional EMF | ODEs + Biot–Savart / numerical field sampling | Phase 3–4 |
| `optics` | Reflection, Snell's law, thin lenses, mirrors, interference/diffraction | Geometric ray tracing + scalar wave summation | Phase 3–4 |
| `thermodynamics` | Ideal gas laws, PV/TS diagrams, Carnot/Otto cycles, heat conduction | Algebraic EOS + 1D diffusion PDE | Phase 4 |
| `fluid_mechanics` | Hydrostatics, buoyancy, continuity, Bernoulli, Poiseuille, future 2D flow | Analytical/1D initially; future grid/SPH solver | Phase 4+ |
| `modern_nuclear_relativity` | Photoelectric effect, Bohr levels, radioactive decay, Lorentz transforms, time dilation | Analytical + algebraic + stochastic decay | Future |

---

## Shared Core vs. Domain-Specific Modules

| Shared Infrastructure (All Domains) | Domain-Specific Engine |
| :--- | :--- |
| Experiment Schema parsing & referential checks | Domain validation rules (e.g., positive resistance or valid lens focal length) |
| Pint SI unit normalization & dimensional analysis | Equations of motion / governing laws |
| SymPy safe AST expression handling & LaTeX formatting | Symbolic derivation templates |
| Worker isolation, progress callbacks, cancellation | Solver selection & event functions |
| Result serialization & object storage upload | Domain-specific probes (e.g., `normal_force`, `Q_factor`, `focal_point`) |
| Reproducibility metadata (`inputHash`, `engineVersion`) | Conservation checks tailored to the domain |

---

## Adding a New Domain (Checklist)

1. Add the domain identifier and object/constraint variants to `packages/schema`.
2. Create `services/engine/src/engine/domains/<domain_name>/` implementing `DomainEngine`.
3. Register the engine in `EngineRegistry`.
4. Add analytical validation tests, degenerate edge cases, and shared fixtures.
5. Add corresponding toolbox icons, property editors, and overlay renderers in `apps/web`.
6. Ship starter templates in `EXPERIMENT_TEMPLATES`.

No changes are required to `apps/api` job routing, Neon database tables, or Android shell code.
