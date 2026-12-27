# Contributing to Physiqute

Thank you for your interest in contributing to **Physiqute** *(working title)*! This project is currently in **Phase 0 (Architecture & Documentation)**—no application code or infrastructure has been implemented yet.

---

## How You Can Contribute

- **Architecture & Docs:** Improve clarity, fix broken links or Mermaid diagrams, refine schemas, or propose improvements to existing docs under [`docs/`](docs/).
- **Architecture Decision Records (ADRs):** Propose significant technical changes as a new entry in [`docs/decisions/architecture-decisions.md`](docs/decisions/architecture-decisions.md) and update [`docs/decisions/README.md`](docs/decisions/README.md).
- **Scientific Design & Benchmarks:** Suggest analytical test cases, domain solver approaches, dimensional checks, or error-tolerance criteria under [`docs/scientific/`](docs/scientific/).
- **Future Implementation (Phase 1+):** Once scaffolding begins, contributions to `apps/web`, `apps/api`, `apps/android`, `services/engine`, and `packages/schema` will be welcome.

---

## Ground Rules

1. **Stay aligned with the architecture:** Read [`docs/README.md`](docs/README.md) and the relevant ADRs before proposing changes.
2. **Respect current stack boundaries:**
   - Python is the initial scientific computing language (`NumPy`, `SciPy`, `SymPy`, `Pint`).
   - **Rust** is deferred until profiling justifies it.
   - **C++ and Go** are excluded from the initial stack.
   - AI features must output validated structured Experiment JSON—never arbitrary executable code.
3. **Keep the core open and self-hostable:** Core functionality must never require mandatory paid SaaS services.
4. **Scientific correctness first:** Every physics calculation or solver proposal must include SI unit conventions, assumptions, and analytical or invariant validation criteria.

---

## Pull Request Workflow

1. Fork the repository and create a descriptive branch from `main` (e.g., `docs/clarify-scene-schema`).
2. Keep changes focused and well-scoped.
3. Follow [Coding Conventions](docs/engineering/coding-conventions.md):
   - Use **Conventional Commits** (`docs:`, `feat:`, `fix:`, `refactor:`, `test:`, `chore:`).
   - Ensure all internal Markdown links resolve cleanly.
   - Validate Mermaid diagram syntax.
4. Open a pull request explaining:
   - What changed and why.
   - Which docs/ADRs are affected.
   - How you verified accuracy (or links/diagrams for documentation PRs).

---

## Reporting Issues & Security

- **Bugs & Proposals:** Open a GitHub Issue with clear steps, context, or references to the relevant document/ADR.
- **Security Vulnerabilities:** Do not disclose security issues publicly. Contact the maintainers privately with reproduction details so the issue can be addressed before public disclosure.

---

## Code of Conduct

Be respectful, constructive, and welcoming to contributors of all backgrounds—whether students, educators, scientists, or engineers.

---

## License

By contributing to Physiqute, you agree that your contributions will be licensed under the [MIT License](LICENSE).
