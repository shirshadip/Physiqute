# Deployment Architecture

## Guiding Principle

Start with the **simplest reliable topology** that satisfies security, worker isolation, and scalability—no Kubernetes, Kafka, or multi-region mesh in Phase 1.

---

## Phase 1 Topology (Single Region)

```mermaid
flowchart TB
    Users["Web / PWA / Android Clients"]
    CDN["Edge CDN / DNS / TLS\n(Cloudflare / Platform Edge)"]

    subgraph Hosting["Managed App Platform (Single Region)"]
        WebSvc["apps/web\n(Next.js Server / Static Assets)"]
        ApiSvc["apps/api\n(Bun + Hono Container)"]
        EngSvc["services/engine\n(Python FastAPI + Worker Pool)\nPrivate Network Only"]
    end

    subgraph Data["Managed Data Services"]
        Neon["Neon PostgreSQL\n(Serverless Postgres + PgBouncer)"]
        R2["S3-Compatible Object Storage\n(Cloudflare R2)"]
    end

    subgraph Obs["Observability"]
        Logs["Structured Logs / Error Tracking\n(Sentry + Log Drain)"]
    end

    Users -->|HTTPS| CDN
    CDN --> WebSvc
    CDN -->|/api/*| ApiSvc
    ApiSvc -->|Private HTTP + HMAC| EngSvc
    ApiSvc --> Neon
    ApiSvc --> R2
    EngSvc --> R2
    ApiSvc -.-> Logs
    EngSvc -.-> Logs
    WebSvc -.-> Logs
```

---

## Network & Security Zones

| Zone | Services | Exposure |
| :--- | :--- | :--- |
| **Public Edge** | CDN, TLS termination, WAF / basic rate limiting | Public HTTPS (443) |
| **Application Zone** | `apps/web`, `apps/api` | Reachable via Edge only |
| **Private Compute Zone** | `services/engine` | **Internal network only**; accepts signed requests from `apps/api` |
| **Data Zone** | Neon PostgreSQL, Object Storage | TLS + scoped credentials; presigned URLs for direct client downloads |

---

## Self-Hostable Open-Source Profile

Because the open-source core must work without paid SaaS services, Phase 1 also defines a single-machine **Docker Compose** profile:
- `web` (Next.js)
- `api` (Bun + Hono)
- `engine` (Python FastAPI)
- `postgres` (standard PostgreSQL 16+ container)
- `minio` (S3-compatible local object storage)

No proprietary SaaS dependencies (Clerk, managed queues, paid telemetry) are required to run Physiqute locally or on a school/university server.

---

## Scaling Path

| Stage | Trigger | Change Required |
| :--- | :--- | :--- |
| **Stage 1: Initial Launch** | 0–1,000 active learners | 1× `apps/web`, 1× `apps/api`, 1× `services/engine` (2–4 workers), Neon free/launch tier |
| **Stage 2: Growing Usage** | Compute CPU > 70% sustained or queued jobs > 5s p95 | Scale `services/engine` horizontally to 2–N replicas behind internal load balancer; separate light fast-path workers from heavy sweep workers |
| **Stage 3: High Concurrency** | DB job table polling contention or SSE fanout across multiple `apps/api` nodes | Add managed Redis (pub/sub for cross-instance SSE + optional BullMQ queue); scale `apps/api` horizontally |
| **Stage 4: Institutional / Multi-Region** | Enterprise latency or data residency requirements | Regional compute pools, dedicated institutional DB/tenants, optional Rust compute workers |

Notice that **no application architecture rewrite** is needed between stages—every seam (`JobQueue`, `StorageAdapter`, `EventBus`, `EngineClient`) is isolated behind an interface from Day 1.
