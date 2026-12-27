# AI Architecture

## Core Principles

1. **AI is the assistant, never the physics engine.** All numerical results, symbolic derivations, and conservation checks come exclusively from `services/engine` (Python).
2. **Structured output only.** AI may never emit arbitrary executable JavaScript, Python, or shell code as an experiment format. Every generated or modified experiment must validate against the canonical JSON Schema.
3. **Human-in-the-loop transparency.** Show users proposed experiment diffs or newly created setups with clear explanations and editable parameters.
4. **Provider-agnostic.** Isolate LLM calls behind an internal `LLMProvider` adapter so models (cloud or self-hosted) can be swapped without rewriting orchestration logic.

*Status: Architecture planned now; initial implementation targeted for Phase 2.*

---

## AI Capabilities Roadmap

| Capability | Phase | Description |
| :--- | :--- | :--- |
| Natural-language experiment creation | Phase 2 | Turn prompts (e.g., *"30° incline, μ=0.2"*) into a valid Experiment JSON |
| Incremental experiment modification | Phase 2 | Apply validated JSON patches (e.g., *"Add friction"*, *"Double the mass"*) |
| Physics & equation explanations | Phase 2 | Explain SymPy derivations and numerical results in plain language |
| Context-aware tutoring | Phase 3 | Answer follow-ups grounded in the active experiment & latest simulation output |
| Misconception detection | Phase 3 | Spot invalid physical assumptions (e.g., confusing static vs. kinetic friction) |
| Guided lab authoring | Phase 3–4 | Generate structured multi-step learning objectives and checkpoints |

---

## Experiment Generation & Execution Flow

```mermaid
sequenceDiagram
    autonumber
    participant User as Learner / Educator
    participant Web as Web / Android UI
    participant API as apps/api (AI Module)
    participant LLM as LLM Provider (Tool / JSON Mode)
    participant Val as Schema & Physics Validator
    participant Engine as services/engine (Python)

    User->>Web: "Block on 30° inclined plane, μ = 0.2. Simulate motion."
    Web->>API: POST /api/v1/ai/experiments/generate (prompt, optional experimentId)
    API->>API: Build bounded context (current schema summary + domain capabilities)
    API->>LLM: Structured prompt + JSON Schema / Tool definitions
    LLM-->>API: Tool call: create_or_patch_experiment(structuredPayload)
    API->>Val: Validate JSON Schema, units (SI/Pint), bounds & forbidden keys
    alt Validation Failed (up to 2 repair retries)
        Val-->>API: Structured validation errors
        API->>LLM: Repair request with exact schema error paths
        LLM-->>API: Corrected structuredPayload
        API->>Val: Re-validate
    end
    alt Validated Experiment
        API->>Engine: Run simulation & symbolic derivation
        Engine-->>API: Authoritative results (a, N, f_k, equations, trajectory)
        API->>LLM: Optional explanation turn grounded in engine outputs
        LLM-->>API: Grounded step-by-step explanation
        API-->>Web: { experiment, patch, simulationJob/result, explanation }
        Web-->>User: Renders scene, vectors, equations, and grounded narrative
    else Still Invalid
        API-->>Web: Clear fallback error + partial safe draft for manual editing
    end
```

---

## Orchestration Components (Inside `apps/api/src/modules/ai/`)

| Component | Responsibility |
| :--- | :--- |
| **Context Manager** | Builds minimal, token-bounded context: active `Experiment` JSON (excluding large trajectory arrays), recent user turns, latest compact simulation summary, and supported domain schema fragment |
| **Prompt Registry** | Versioned system prompts per task (`generate`, `patch`, `explain`, `tutor`) stored in repo |
| **Structured Output Adapter** | Enforces JSON Schema / tool-calling mode on the chosen LLM provider |
| **Schema & Domain Validator** | Runs `packages/schema` Zod validation + unit checks + physical sanity limits (max objects, finite bounds, max simulation duration) |
| **Repair Loop** | Bounded retry loop (max 2 attempts) feeding structured validation errors back to the model |
| **Tool Router** | Exposes safe, allowlisted tools only: `create_experiment`, `patch_experiment`, `run_simulation`, `inspect_results`, `list_templates` |
| **Audit & Cost Logger** | Tracks token usage, latency, schema retry rate, validation failure reasons (redacting PII) |

---

## Example: Modification Flow

**User:** *"Add friction to the inclined plane."*

1. Context Manager attaches the current inclined plane experiment (without raw trajectory arrays).
2. AI returns a **RFC 6902 JSON Patch** (or typed domain patch) adding `materials` friction coefficients (`muStatic`, `muKinetic`) and enabling the friction constraint—not a full hallucinated rewrite.
3. Validator applies the patch to an in-memory copy, runs full schema validation + unit validation + physical bounds checks.
4. Backend stores a new experiment version (or returns a preview diff) and triggers `services/engine` to compute updated acceleration and motion.
5. Explanation references the **exact** numeric output from Python (e.g., acceleration dropped from `4.905 m/s²` to `3.206 m/s²`).

---

## Safety & Guardrails Against Invalid / Malicious Outputs

- **No Code Execution**: Outputs containing scripts, URLs to external assets, HTML, or unknown keys are rejected by strict Zod schemas (`z.strict()`).
- **Prompt Injection Defense**: User prompts and imported experiment text are separated from system instructions; LLM tool calls still pass through exact server-side authorization (`ownerId`) and resource caps.
- **Resource Caps**: AI cannot request 10,000 objects, 100-hour high-frequency ODE runs, or unbounded parameter sweeps. Server-side `SimulationLimits` clamp or reject excessive workloads.
- **Rate Limits & Quotas**: Per-user/IP token and request budgets protect API spend; the open-source core works completely without an LLM API key configured (AI UI hides/disables gracefully).
- **Hallucination Mitigation**: Numeric answers in explanations are cross-checked against engine output tokens, and the UI always separates **Authoritative Engine Result** badges from **AI Explanation** text.
