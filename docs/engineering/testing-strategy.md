# Testing Strategy

## Testing Pyramid

| Layer | Tools | Scope | Target Frequency |
| :--- | :--- | :--- | :--- |
| **Unit Tests** | `bun test` / Vitest, `pytest` | Pure logic, schema validators, unit conversions, helper math, Zustand stores | Every commit / PR |
| **Scientific Validation Tests** | `pytest` + Hypothesis (property-based) | Analytical benchmarks, energy/momentum conservation, convergence rates | Every PR touching `services/engine` |
| **Contract Tests** | JSON Schema v2020-12 fixtures | Verify TypeScript Zod & Python Pydantic accept/reject identical payloads | Every PR |
| **Integration Tests** | `bun test` + ephemeral Neon branch / Postgres + MinIO | API routes, AuthZ checks, job queue claiming, cache hits, SSE lifecycle | Every PR |
| **E2E Tests** | Playwright | Critical user journeys (create incline lab → run → verify vectors & equations) | Main branch / release |
| **Android Bridge Tests** | JUnit + Espresso / instrumentation | Origin allowlist, token refresh, JS bridge message routing | Phase 2+ PRs |

---

## Critical Contract Fixture Suite

Maintain a shared folder `packages/schema/fixtures/`:
- `valid/` — canonical experiments (inclined plane with friction, damped spring, projectile motion, simple pendulum).
- `invalid/` — missing required fields, unknown keys (`extra`), `NaN`/`Infinity`, negative mass, broken `materialId` references, forbidden script strings inside `equations`.

CI runs both `apps/api` (Zod) and `services/engine` (Pydantic + Pint) against the exact same fixture files so schema drift is impossible.

---

## Scientific Regression Policy

Every physics domain solver must ship with:
1. **Closed-form analytical test** (exact error tolerance asserted, e.g., relative error < `1e-5`).
2. **Boundary / degenerate cases** (`θ = 0°`, `θ = 90°`, `μ = 0`, `μ_s > tan(θ)` stationary block).
3. **Physical invariant checks** (energy conservation within tolerance for conservative systems; monotonic entropy/energy loss with friction).
4. **Determinism test** (identical input run twice produces bit-identical or tolerance-identical output).

---

## AI Safety Tests (Phase 2)

- Prompt fixture suite verifying AI outputs parse into valid schemas without forbidden keys.
- Fuzz tests simulating malformed JSON, huge object counts, or prompt injection attempts.
- Grounding checks verifying explanation numbers come from the engine response, not fabricated model output.
