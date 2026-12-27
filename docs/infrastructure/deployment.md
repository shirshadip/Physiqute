# Deployment Guide (Planned)

## Environments

| Environment | Purpose | Database | Object Storage |
| :--- | :--- | :--- | :--- |
| **Local** | Developer workstations | Docker Postgres or Neon dev branch | MinIO |
| **Preview / Staging** | Per-PR & pre-release verification | Neon branch | Staging R2 bucket |
| **Production** | Live user traffic | Neon production branch (PITR enabled) | Production R2 bucket |

---

## Recommended Hosting Options (Simple Initial Setup)

Keep deployment platform-agnostic using standard Dockerfiles for `apps/api` and `services/engine`:
- **`apps/web`**: Vercel, Cloudflare Pages/Workers (OpenNext), or Node/Bun container.
- **`apps/api`**: Railway, Fly.io, Render, or any container host supporting HTTP/2 SSE and long-lived connections.
- **`services/engine`**: Container on the **same private network/region** as `apps/api` with memory/CPU limits and non-root execution.
- **Database**: Neon PostgreSQL (same cloud region as `apps/api` to minimize RTT).
- **Object Storage**: Cloudflare R2 (zero egress fees for client trajectory downloads).

---

## Deployment Architecture Diagram

```mermaid
flowchart LR
    GH["GitHub Push / PR"] --> CI["CI Pipeline\n(Lint, Typecheck, Unit, Contract,\nScientific Benchmarks, Build)"]
    CI --> Mig["Run Drizzle Migrations\n(Separate Direct DB URL)"]
    CI --> DeployWeb["Deploy apps/web"]
    CI --> DeployAPI["Deploy apps/api\n(Rolling Zero-Downtime)"]
    CI --> DeployEng["Deploy services/engine\n(Graceful Drain Active Workers)"]
    Mig --> Neon["Neon PostgreSQL"]
    DeployAPI --> Smoke["Post-Deploy Smoke Test\n(/health + incl. plane check)"]
    DeployEng --> Smoke
```

---

## Rollback Strategy

- **Application Rollback:** Redeploy previous immutable container image tag / Next.js deployment.
- **Database Safety:** Prefer **expand-and-contract** schema migrations so the previous app version stays compatible during rolling deploys or quick rollbacks.
- **Engine Safety:** `simulation_results` records `engine_version`, so rolling back the engine does not corrupt cached results from newer or older versions.
