# Coding Conventions

## General Standards

- **Clarity over cleverness:** Small, cohesive modules with explicit input/output types.
- **No silent errors:** Return typed errors or raise domain exceptions with actionable context.
- **Single source of truth:** Never hand-duplicate schema fields across `web`, `api`, and `engine` without contract test coverage.
- **Zero secrets in repo:** Use `.env.example` templates with placeholder values only.

---

## TypeScript (`apps/web`, `apps/api`, `packages/*`)

- `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true` (where practical).
- Prefer **named exports** and explicit return types on public service/module functions.
- Validate all external boundaries (API inputs, query params, env vars, AI outputs, `localStorage`/`IndexedDB` reads) with **Zod**.
- Naming:
  - Files: `kebab-case.ts` (React components: `PascalCase.tsx` or consistent repo rule).
  - Types/Interfaces: `PascalCase`.
  - Variables/functions: `camelCase`.
  - Constants/env keys: `UPPER_SNAKE_CASE`.
- Formatter/Linter: Biome (or ESLint + Prettier) enforced in CI.

---

## Python (`services/engine`)

- Python **3.12+** with strict type annotations (`mypy --strict` or `pyright`).
- Formatter/Linter: `ruff` (lint + format).
- Data models: **Pydantic v2** with `model_config = ConfigDict(extra="forbid")` matching strict Zod schemas.
- Always work in **SI base units internally** (meters, kilograms, seconds, radians, newtons, joules, coulombs, kelvins). Convert to/from display units only at the API/UI edge.
- Never use `eval()`, `exec()`, `pickle`, or dynamic `importlib` on user-supplied data.
- Always document solver assumptions, coordinate conventions, and units in docstrings for every physics function.

---

## Kotlin (`apps/android`)

- Official Kotlin coding conventions, formatted with `ktlint` / `spotless`.
- Use Kotlin Coroutines + `Flow` for async work; never block the main thread.
- Restrict `@JavascriptInterface` exposure to a single typed `PhysiquteJsBridge` router with explicit origin checking.

---

## Git & Documentation Workflow

- Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`).
- Any breaking change to `Experiment Schema`, `Scene Schema`, or public `/api/v1` endpoints requires:
  1. A migration function or API version bump.
  2. Updated schema documentation.
  3. Contract test updates.
  4. An ADR entry if architectural.
