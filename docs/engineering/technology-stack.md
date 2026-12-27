# Technology Stack

## Approved Initial Stack

| Layer | Technology | Version Target | License | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Web Frontend** | Next.js (App Router) + React | Latest LTS | MIT | Initial |
| **Language (Web/API)** | TypeScript (`strict: true`) | 5.x | Apache-2.0 | Initial |
| **3D / 2D Rendering** | 2D XY-slice SVG viewport (Current) → Three.js + React Three Fiber (R3F) | Latest stable | MIT | Active / Planned |
| **UI Styling** | Tailwind CSS + shadcn/ui | v4 / copy-owned | MIT | Initial |
| **Math Rendering** | KaTeX | Latest stable | MIT | Initial |
| **Client State** | Zustand + TanStack Query | Latest stable | MIT | Initial |
| **Schema Validation** | Zod (+ JSON Schema v2020-12 export) | Latest stable | MIT | Initial |
| **Backend Runtime & API** | Bun + Hono | Latest stable | MIT | Initial |
| **Android Shell** | Kotlin + Android WebView | Latest stable | Apache-2.0 | Phase 2 |
| **Scientific Runtime** | Python + FastAPI + Uvicorn + Pydantic v2 | 3.12+ | PSF / MIT | Initial |
| **Numerical Computing** | NumPy + SciPy | Latest stable | BSD-3-Clause | Initial |
| **Symbolic Math** | SymPy | Latest stable | BSD-3-Clause | Initial |
| **Units & Dimensions** | Pint | Latest stable | BSD-3-Clause | Initial |
| **Optional JIT** | Numba | Latest stable | BSD-2-Clause | Optional |
| **Database** | Neon PostgreSQL (PgBouncer) | Postgres 16+ | PostgreSQL | Initial |
| **ORM** | Drizzle ORM + `drizzle-kit` | Latest stable | Apache-2.0 | Initial |
| **Object Storage** | S3-compatible (Cloudflare R2 / MinIO) | S3 API v4 | AGPL/SaaS* | Initial |
| **Authentication** | Auth.js (v5) + Ed25519/RS256 JWTs | v5 | ISC | Initial |
| **Future ML (non-core)** | scikit-learn | — | BSD-3-Clause | Future Only |
| **Future Systems Lang** | Rust (PyO3 / WASM) | — | MIT/Apache-2.0 | Deferred |
| **Future Desktop** | Tauri | v2+ | MIT/Apache-2.0 | Future |

*\*MinIO is used only as a replaceable local/self-hosted S3-compatible dev service; Physiqute never links MinIO source code.*

---

## Explicit Exclusions

- **C++** is **excluded** from the initial architecture and technology stack.
- **Go** is **excluded** from the initial architecture and technology stack.
- **Rust** is **deferred** and must not be added until profiling demonstrates a real bottleneck that NumPy/SciPy/Numba cannot solve.
- **scikit-learn** is reserved strictly for future ML features—never for core physics solving.

---

## Key Evaluations

### ORM: Drizzle ORM vs. Prisma ORM
| Criterion | Drizzle ORM | Prisma ORM |
| :--- | :--- | :--- |
| Bun compatibility | Native, lightweight, zero binary engine | Larger query engine overhead |
| SQL transparency | Mirrors SQL closely; easy `FOR UPDATE SKIP LOCKED` | Requires raw SQL for advanced queue locks |
| JSONB ergonomics | First-class typed `$type<T>()` | Works, weaker complex typing |
| Cold starts / bundle | Tiny | Heavier |
| **Recommendation** | **Selected (Primary ORM)** | Not selected |

### Authentication: Auth.js (v5) vs. Clerk
| Criterion | Auth.js (v5) | Clerk |
| :--- | :--- | :--- |
| Open-source core compatibility | **100% open-source, self-hostable, free** | Proprietary SaaS with MAU pricing tiers |
| Neon PostgreSQL ownership | Users live directly in our DB | External source of truth requiring sync webhooks |
| Android integration | Requires PKCE + short-lived JWT bridge | Polished native SDK out of the box |
| Institutional SSO later | Supports OIDC; SAML via adapter/enterprise layer | Built-in paid tier |
| **Recommendation** | **Selected for open-core freedom** | Evaluated; keep auth behind adapter interface |

---

## Licensing

Physiqute is licensed under the **MIT License** (see [`LICENSE`](../../LICENSE)).

- **MIT (Selected)**: Minimal, maximally permissive for open-source, educational, and commercial adoption.
- **Apache-2.0 (Alternative Considered)**: Adds an explicit patent grant and formal contribution terms; MIT was chosen for simplicity.
- **Dependency compatibility**: All core libraries (MIT, ISC, BSD-2/3, Apache-2.0, PSF, PostgreSQL) are fully compatible with MIT distribution.
