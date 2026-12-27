# License Audit (`repo-clones/`)

**Project Target License:** MIT ([`LICENSE`](../../LICENSE))

All repositories under `repo-clones/` were inspected directly for `LICENSE` files and copyright notices before designing or integrating any algorithms.

---

## Audit Summary

| Repository | License Found | Redistribution / MIT Compatibility | Copyright Holder | Decision |
| :--- | :--- | :--- | :--- | :--- |
| `rapier` | **Apache-2.0** | Compatible (include NOTICE/LICENSE when bundled as dependency) | Dimforge | Approved as future dependency |
| `react-three-rapier` | **MIT** | Compatible | Poimandres (2022) | Approved as future dependency |
| `cannon-es` | **MIT** | Compatible | cannon.js Authors (2015) | Concept reference only |
| `particlesimulator` | **MIT** | Compatible | Pouyan Jahangiri (2026) | Clean-room pattern inspiration (credit in docs) |
| `party` | **MIT** | Compatible | cazala (2025) | Clean-room pattern inspiration (credit in docs) |
| `fluid-particles` | **MIT** | Compatible | PSCactux (2026) | Clean-room counting-sort grid adaptation (credit in code/docs) |
| `fluid-simulation` | **MIT** | Compatible | Abdur Rehman (2026) | Future WebGPU SPH reference only |
| `softbody3d` | **MIT** | Compatible | tasksat (2026) | Future XPBD reference only |
| `webgl-fluid-simulation` | **MIT** | Compatible | Pavel Dobryakov (2017), Lockoo (2026) | Visual FX reference only |
| `roquefort` | **AGPL-3.0** | **INCOMPATIBLE with MIT** | Bercon | **NO code copied.** High-level algorithm noted conceptually only. |
| `webGPUphysics` | **MISSING** | **UNKNOWN — Treated as All Rights Reserved** | Unknown | **NO code copied.** High-level architecture noted conceptually only. |

---

## Compliance Rules Applied

1. **Zero code copied** from `roquefort` (AGPL-3.0) or `webGPUphysics` (no license).
2. **Original TypeScript implementations** written inside `frontend/src/physics/` using standard textbook physics/numerical formulas and clean-room patterns.
3. **Attribution preserved** in module headers and research docs whenever a design pattern or data structure was inspired by an MIT-licensed repository (`fluid-particles`, `particlesimulator`, `party`).
4. **Dependency preference:** When integrating `rapier` and `react-three-rapier` in the 3D R3F milestone, consume them as pinned npm dependencies rather than vendoring source code.
5. **Repo clones excluded from app build:** `repo-clones/` is used solely for research and must not be imported directly by `frontend/`.
