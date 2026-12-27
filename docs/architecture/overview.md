# Architecture Overview

## Purpose

This document summarizes the high-level architecture of **Physiqute** *(working title)*, its core design principles, architectural style, and the clear boundary between the **initial implementation (Phase 1)** and **future capabilities**.

---

## Architectural Style

Physiqute adopts a **modular monolith + dedicated scientific compute service** architecture:

1. **Web Client (`apps/web`)**: Next.js (App Router), React, TypeScript, Three.js, Tailwind CSS, shadcn/ui. Deployed as a responsive web app and installable PWA.
2. **Android Hybrid Client (`apps/android`)**: Thin Kotlin shell hosting the shared web interface inside a configured Android WebView, with typed native bridges.
3. **Application Backend (`apps/api`)**: A single modular TypeScript backend powered by **Bun** and **Hono**. Owns authentication verification, projects, experiments, schema validation, job orchestration, SSE progress streaming, caching, and AI orchestration.
4. **Scientific Engine (`services/engine`)**: A dedicated **Python 3.12+ / FastAPI** service with isolated worker processes running **NumPy**, **SciPy**, **SymPy**, and **Pint**. Completely decoupled from React, Three.js, and HTTP client concerns.
5. **Data Layer**: **Neon PostgreSQL** (via **Drizzle ORM**) for structured data and job queueing, plus **S3-compatible object storage** for large simulation arrays, plots, and exported artifacts.

We deliberately **avoid** premature microservices, Kubernetes, Kafka, and extra runtime languages. A single backend + single compute service + managed Postgres can serve thousands of concurrent learners before horizontal scaling is needed.

---

## Core Architecture Principles

| Principle | How It Manifests in Physiqute |
| :--- | :--- |
| **Modular & Extensible** | Backend features are isolated modules; physics domains register via a shared engine interface. |
| **Clear Separation of Concerns** | UI renders & edits; API orchestrates & persists; Python solves physics; AI proposes structured experiments. |
| **Engine Independent of Frontend** | `services/engine` accepts canonical JSON Experiment definitions and returns JSON/binary results—zero Three.js or React coupling. |
| **Platform-Independent Representation** | Canonical `Experiment Schema` and `Scene Schema` (JSON Schema v2020-12) shared across TypeScript, Python, and future clients. |
| **Cross-Platform Reuse** | Web and Android share the exact same React/Three.js workspace, API contracts, and auth tokens. |
| **Versioned Formats** | Every experiment and scene snapshot carries a semver `schemaVersion` with explicit migration hooks. |
| **Strong API Contracts** | Shared Zod / OpenAPI / Pydantic contracts generated from a single source of truth in `packages/schema`. |
| **Type Safety** | Strict TypeScript across web/api, Pydantic v2 + type hints in Python, Kotlin strong typing on Android. |
| **Scientific Correctness & Determinism** | Fixed seeds, SI normalization, explicit solver tolerances, symbolic cross-checks, and reproducible job snapshots. |
| **Testability & Reproducibility** | Every simulation run stores its exact input snapshot hash, engine version, solver config, and seed. |
| **Observability & Error Handling** | Structured JSON logs, correlation/request IDs, typed domain errors, and job lifecycle metrics. |
| **No Premature Microservices** | Modular boundaries inside one API repo; extract services only when scaling or fault isolation demands it. |

---

## Server-Primary Execution Model

Initially, **the server is authoritative for all physics computation**:

- Clients handle scene editing, UI interaction, camera controls, vector overlays, and smooth playback of returned simulation frames.
- Clients do **not** send every animation frame to the server.
- Clients submit an immutable `Experiment` snapshot; the server computes either:
  - A **synchronous fast-path result** (for tiny analytical/ODE solves finishing under ~1–2 s), or
  - An **asynchronous background job** with SSE progress updates, cancellation, and object-storage artifacts.

### Trade-offs Accepted

| Dimension | Trade-off | Mitigation |
| :--- | :--- | :--- |
| **Network Latency** | 100–500 ms+ round-trip for parameter tweaks | Client debouncing, fast-path endpoint, content-hash result cache, instant local visual preview for transforms |
| **Server Cost** | CPU/RAM grows with concurrent sweeps and ODE runs | Strict per-job CPU/memory/time limits, result caching, anonymous rate limits, horizontal worker scaling |
| **Scalability** | Single compute node can saturate under spikes | Stateless workers polling PostgreSQL job queue; add worker replicas without redesign |
| **Offline Usage** | Cannot execute new authoritative simulations offline | PWA caches shell & recent project metadata; clear offline banner; future local compute via Tauri / WASM / local Python |

---

## Initial vs. Future Scope

| Area | Phase 1 (Initial) | Later Phases |
| :--- | :--- | :--- |
| **Rendering** | **3D-first data model** rendered initially as a **2D XY-slice** Blender-style viewport in `frontend/` | Full 3D perspective labs with **Three.js + React Three Fiber (R3F)** & WebGPU |
| **Scene Entities** | Independent **Physical Objects**, **Environment Regions** (air, water, vacuum, wind, thermal), and **Physical Fields** (gravity, electric, magnetic) | Imported meshes (glTF), optical/circuit components, custom expression fields, true CFD solver plugin |
| **Physics Domains** | Classical mechanics (kinematics, inclined planes, friction, springs, energy) | Rotation, gravitation, waves, fluids, thermodynamics, EM, circuits, optics, modern/nuclear |
| **Execution** | Server-primary Python (`FastAPI` + worker pool) | Optional client-side WASM/Rust or local Tauri Python sidecar |
| **Queue** | PostgreSQL `FOR UPDATE SKIP LOCKED` job table | Redis/BullMQ or dedicated broker only if queue contention appears |
| **AI** | Schema & architecture ready; basic prompt-to-experiment in Phase 2 | Multi-turn tutoring, misconception detection, guided labs |
| **Auth & Orgs** | Auth.js (v5) personal accounts + sharing links | Organizations, classrooms, assignments, OIDC/SAML SSO |
| **Systems Language** | Python only (NumPy/SciPy/SymPy/Pint; optional Numba) | Rust extensions (PyO3/WASM) **only if profiling justifies** |

> **Explicit Exclusion:** C++ and Go are excluded from the initial architecture and technology stack.
