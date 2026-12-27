# User Workflows

## 1. Manual Experiment Workflow (Core MVP)

1. Learner opens Physiqute and selects **New Experiment** (or picks the *Inclined Plane* template).
2. Adds a **Block** onto the **Inclined Plane** from the Toolbox.
3. Adjusts `θ = 30°`, `μ_k = 0.2`, `m = 2.0 kg` in the Properties Panel.
4. Clicks **Run**.
5. Backend validates the Experiment JSON, dispatches it to the Python scientific engine, and streams completion via SSE.
6. Canvas animates the block sliding down at `a = 3.206 m/s²` with scaled gravity, normal, and friction vectors.
7. Equation Panel shows symbolic + substituted formulas, step-by-step derivation, and `v(t)` / `E(t)` graphs.
8. Learner pauses, scrubs the timeline, modifies `μ_k` to `0.6`, clicks **Run**, and observes the block remaining stationary (`μ_s > tan 30°`).

---

## 2. Natural-Language AI Experiment Workflow (Phase 2)

1. Learner types: *"A block is placed on a 30-degree inclined plane with a friction coefficient of 0.2. Calculate its acceleration and simulate its motion."*
2. `apps/api` AI module generates a schema-constrained Experiment JSON.
3. Validator verifies schema, SI units, and bounds (repairing up to 2 times if needed).
4. Python engine computes authoritative equations and trajectory.
5. UI opens the rendered simulation, equations, and grounded AI explanation.
6. Learner follows up: *"Increase the angle until it starts sliding faster, and explain why the normal force decreases."*
7. AI applies a validated patch, re-runs Python, and explains using the exact new numbers.

---

## 3. Educator Sharing Workflow (Phase 2)

1. Teacher builds a curated experiment and saves revision `v3`.
2. Clicks **Share** → generates a read-only link pinned to `v3`.
3. Students open the link on desktop or Android, inspect the simulation, and click **Fork to My Projects** to experiment freely without altering the teacher's original.

---

## 4. Mobile / Android Workflow (Phase 2)

1. Student signs in via Chrome Custom Tabs (OAuth + PKCE).
2. Opens an experiment inside the Kotlin WebView shell.
3. Uses pinch-zoom and touch gestures on the canvas; switches between Canvas, Properties, and Equations via bottom tabs.
4. Exports trajectory CSV via Android's native file picker or shares the lab via the Android share sheet.
