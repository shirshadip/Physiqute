# Security Architecture

## Security Principles

- **Zero trust at every boundary:** Validate client inputs, AI outputs, imported files, and internal service messages.
- **Least privilege:** Minimal DB roles, scoped object storage keys, read-only share links.
- **Safe by construction:** Never execute user- or AI-generated code anywhere in the stack.

---

## Threat Matrix & Controls

| Area | Primary Controls |
| :--- | :--- |
| **Authentication** | Auth.js v5 with `HttpOnly; Secure; SameSite=Lax` cookies (web); OAuth 2.0 + PKCE + short-lived Ed25519/RS256 JWT (15 min) + rotating refresh tokens stored in Android Keystore (Android). |
| **Authorization** | Centralized `canAccessProject` / `canAccessJob` policy checks on every endpoint. Never rely on client-supplied `ownerId`. Share links store SHA-256 token hashes only. |
| **API Security** | Strict HTTPS/TLS, security headers (CSP, HSTS, X-Content-Type-Options), strict CORS allowlist, CSRF protection on cookie-authenticated mutations. |
| **Schema & Input Validation** | Strict Zod (`apps/api`) and Pydantic (`services/engine`, `extra="forbid"`) validation. Reject `NaN`/`Infinity`, oversized arrays, deep nesting, and unknown properties. |
| **Expression / AI Safety** | No `eval`/`exec`/`import` in Python or JS. Symbolic expressions parsed via strict SymPy/AST math allowlist. AI outputs always treated as untrusted input. |
| **Rate Limiting** | Token-bucket rate limits per IP and per user on auth, simulation submission, and AI endpoints (in-memory initially for single node; Redis adapter at multi-node scale). |
| **Simulation Resource Limits** | Hard caps on object count, duration, sample rate, wall-clock timeout (30 s interactive / 120 s sweep), and memory per worker subprocess. |
| **Worker Isolation** | Dedicated OS subprocess per heavy job; non-root container user; read-only root filesystem except scoped `/tmp` job directory; no DB credentials inside `services/engine`. |
| **Internal Service Auth** | `services/engine` runs on private network only; requests signed with HMAC-SHA256 + timestamp replay window. |
| **File Upload / Export Security** | Presigned URLs with MIME type and size limits; no inline rendering of untrusted SVGs/HTML from user uploads. |
| **Database Security** | Parameterized queries via Drizzle ORM (zero raw string interpolation); TLS-required Neon connection; separate migration vs. runtime credentials. |
| **Android WebView Security** | Explicit HTTPS origin allowlist; `allowFileAccess = false`; `allowUniversalAccessFromFileURLs = false`; mixed content disabled; origin validation inside `PhysiquteJsBridge`. |
| **Secrets Management** | Environment variables via platform secret manager; never committed to Git; rotate signing keys and HMAC secrets periodically. |

---

## Security Monitoring & Incident Basics

- Log failed auth attempts, rate-limit hits, schema validation spikes, worker crashes, and suspicious expression parse rejections.
- Never log raw access tokens, refresh tokens, session cookies, passwords, or OAuth secrets.
- Provide a `SECURITY.md` disclosure policy once the repository opens publicly.
