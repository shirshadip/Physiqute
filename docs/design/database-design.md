# Database Design

## Database & ORM Recommendation

- **Database:** **Neon PostgreSQL** (serverless Postgres, standard SQL, branch-per-PR dev workflow, PgBouncer pooling).
- **ORM:** **Drizzle ORM** (recommended over Prisma ORM — see [ADR-009](../decisions/architecture-decisions.md#adr-009-orm-recommendation-drizzle-orm)).

---

## Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ PROJECTS : owns
    USERS ||--o{ SESSIONS : has
    USERS ||--o{ ACCOUNTS : links
    USERS ||--o{ SHARED_LINKS : creates
    USERS ||--o{ ORGANIZATION_MEMBERS : belongs_to

    ORGANIZATIONS ||--o{ ORGANIZATION_MEMBERS : has
    ORGANIZATIONS ||--o{ PROJECTS : owns_institutional
    ORGANIZATIONS ||--o{ CLASSROOMS : manages

    CLASSROOMS ||--o{ ASSIGNMENTS : contains
    ASSIGNMENTS }o--|| EXPERIMENTS : references

    PROJECTS ||--o{ EXPERIMENTS : groups
    EXPERIMENTS ||--o{ SCENE_VERSIONS : versions
    EXPERIMENTS ||--o{ SIMULATION_JOBS : triggers
    EXPERIMENTS ||--o{ MEASUREMENTS : records
    EXPERIMENTS ||--o{ SHARED_LINKS : exposes

    SIMULATION_JOBS ||--o| SIMULATION_RESULTS : produces
    EXPERIMENT_TEMPLATES ||--o{ EXPERIMENTS : seeds

    USERS {
        uuid id PK
        text email UK
        text name
        text avatar_url
        timestamptz created_at
        timestamptz updated_at
    }
    ACCOUNTS {
        uuid id PK
        uuid user_id FK
        text provider
        text provider_account_id
    }
    SESSIONS {
        uuid id PK
        uuid user_id FK
        text token_hash UK
        timestamptz expires_at
    }
    ORGANIZATIONS {
        uuid id PK
        text name
        text slug UK
        text plan_tier
        timestamptz created_at
    }
    ORGANIZATION_MEMBERS {
        uuid id PK
        uuid organization_id FK
        uuid user_id FK
        text role
    }
    CLASSROOMS {
        uuid id PK
        uuid organization_id FK
        text name
        text join_code UK
    }
    ASSIGNMENTS {
        uuid id PK
        uuid classroom_id FK
        uuid experiment_id FK
        text title
        timestamptz due_at
    }
    PROJECTS {
        uuid id PK
        uuid owner_id FK
        uuid organization_id FK
        text title
        text description
        boolean is_archived
        timestamptz created_at
        timestamptz updated_at
    }
    EXPERIMENTS {
        uuid id PK
        uuid project_id FK
        uuid template_id FK
        uuid current_version_id
        text title
        text domain
        text schema_version
        timestamptz updated_at
    }
    SCENE_VERSIONS {
        uuid id PK
        uuid experiment_id FK
        integer revision
        text schema_version
        jsonb experiment_doc
        text physics_input_hash
        uuid created_by FK
        timestamptz created_at
    }
    SIMULATION_JOBS {
        uuid id PK
        uuid experiment_id FK
        uuid scene_version_id FK
        uuid requested_by FK
        text input_hash
        text status
        integer priority
        integer attempts
        boolean cancel_requested
        integer progress_pct
        text error_code
        text error_message
        timestamptz heartbeat_at
        timestamptz created_at
        timestamptz completed_at
    }
    SIMULATION_RESULTS {
        uuid id PK
        uuid job_id FK
        text input_hash
        text engine_version
        text solver_used
        jsonb summary_json
        jsonb symbolic_report
        text artifact_storage_key
        bigint artifact_size_bytes
        integer execution_ms
        timestamptz created_at
    }
    MEASUREMENTS {
        uuid id PK
        uuid experiment_id FK
        uuid result_id FK
        text label
        jsonb data_json
        timestamptz created_at
    }
    EXPERIMENT_TEMPLATES {
        uuid id PK
        text slug UK
        text title
        text domain
        text difficulty
        jsonb experiment_doc
        boolean is_published
    }
    SHARED_LINKS {
        uuid id PK
        uuid experiment_id FK
        uuid scene_version_id FK
        uuid created_by FK
        text token_hash UK
        text visibility
        timestamptz expires_at
    }
```

*Note: `ORGANIZATIONS`, `ORGANIZATION_MEMBERS`, `CLASSROOMS`, and `ASSIGNMENTS` are schema-ready for future institutional phases and are **not** required to be populated or exposed in Phase 1.*

---

## PostgreSQL vs. Object Storage Split

| Data Type | Storage Target | Reasoning |
| :--- | :--- | :--- |
| Users, accounts, sessions, orgs | **Neon PostgreSQL** | Relational integrity, transactional updates, fast indexed lookups |
| Projects, experiments, templates | **Neon PostgreSQL** | Small structured JSONB + relational metadata, searchable |
| Immutable `scene_versions` | **Neon PostgreSQL (`jsonb`)** | Typically 2–50 KB; enables SQL querying, versioning, and atomic rollback |
| `simulation_jobs` queue state | **Neon PostgreSQL** | Enables `FOR UPDATE SKIP LOCKED`, atomic status transitions, zero extra infra |
| Compact result summary & LaTeX derivations | **Neon PostgreSQL (`jsonb`)** | Typically < 100 KB; returned directly with job completion |
| Large trajectory arrays (> ~256 KB), 2D/3D field grids, parameter sweep matrices | **Object Storage (R2 / MinIO)** | Keeps Postgres lean, avoids memory pressure, enables direct CDN/presigned downloads |
| Exported CSV/JSON/SVG/PNG bundles & user attachments | **Object Storage (R2 / MinIO)** | Immutable blobs with lifecycle TTL rules |

---

## Key Indexes & Constraints

- `scene_versions`: `UNIQUE (experiment_id, revision)`
- `simulation_jobs`: partial index on `(priority DESC, created_at ASC) WHERE status = 'queued'` for instant job claiming
- `simulation_jobs`: index on `(input_hash, status)` for deduplication
- `simulation_results`: index on `(input_hash, engine_version)` for fast cache hits
- `experiments`: index on `(project_id, updated_at DESC)`
- `shared_links`: `UNIQUE (token_hash)` — store SHA-256 hash of share token, never raw secret

---

## Data Retention & Soft Deletion

- Completed transient job payloads (for anonymous/unsaved runs) expire via scheduled cleanup (e.g., 7–30 days for unpinned object artifacts).
- User account deletion cascades cleanly through personal data while retaining anonymized aggregate metrics if applicable.
