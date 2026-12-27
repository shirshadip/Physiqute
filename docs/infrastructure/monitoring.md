# Monitoring & Observability

## Observability Pillars

| Pillar | Initial Approach | Key Details |
| :--- | :--- | :--- |
| **Structured Logging** | JSON logs to stdout (`apps/api`, `services/engine`) | Include `timestamp`, `level`, `service`, `requestId`, `jobId`, `durationMs`, `status`; **redact PII & tokens** |
| **Error Reporting** | Sentry (or self-hosted GlitchTip for open-source parity) | Track frontend crashes, API 5xx errors, Python unhandled exceptions |
| **Health Checks** | `/health/live`, `/health/ready`, `/internal/v1/health` | Verify DB connectivity, S3 reachability, and active engine worker count |
| **Metrics** | Lightweight Prometheus/OTLP-compatible counters & histograms | Zero heavy stack required on Day 1; exportable to Grafana/managed host later |

---

## Key Metrics to Track

### Application & API
- Request latency (p50 / p95 / p99) per route
- HTTP 4xx / 5xx error rates
- Schema validation failure count (and top failing JSON paths)
- Auth failures and rate-limit triggers

### Simulation Engine & Jobs
- Queue depth (`status = 'queued'`) and oldest queued job age
- Job execution duration by domain & solver
- Cache hit ratio (`simulation_results` reuse rate)
- Timeout, OOM, cancellation, and `SOLVER_DIVERGED` rates
- Active worker utilization (CPU / RSS memory)

### AI Module (Phase 2)
- Generation latency & token cost per request
- Schema validation repair rate (0, 1, 2 retries, hard failure)

---

## Initial SLO Targets (Informational)

| Metric | Target |
| :--- | :--- |
| API availability | 99.5% (Phase 1), 99.9% (Institutional Phase 4) |
| Simulation cache hit latency (p95) | < 100 ms |
| Simple mechanics job completion (p95) | < 2.0 s |
| Zero silent data corruption / leaked secrets | Mandatory |

---

## Alerting Essentials

Configure minimal, high-signal alerts first:
1. API 5xx error rate > 2% for 5 minutes.
2. `services/engine` unreachable or failing health check for 2 minutes.
3. Oldest queued simulation job > 60 seconds.
4. Neon DB connection exhaustion or disk usage > 80%.
