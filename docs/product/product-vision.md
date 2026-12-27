# Product Vision

## Mission

Make rigorous, interactive physics accessible on every screen—combining the intuition of a visual sandbox, the precision of a scientific computing lab, and the guidance of a context-aware tutor.

---

## Target Audiences

| Audience | Core Need |
| :--- | :--- |
| **High-School & Pre-University Students** | Visualize abstract concepts (inclined planes, friction, vectors, energy, circuits) and test "what-if" questions immediately |
| **Undergraduate / University Learners** | Inspect exact equations, derivations, numerical convergence, and graphs across mechanics, waves, EM, and thermodynamics |
| **Teachers & Tutors** | Demonstrate live labs in class, share reproducible experiment links, and later assign interactive labs |
| **Coaching Centres & Institutions** *(Future)* | Managed classrooms, student progress tracking, private experiment libraries, reliable cloud compute |
| **Self-Learners & Open-Source Contributors** | Free, inspectable, extensible physics simulations without paywalls |

---

## Open-Source & Sustainability Model

### Free & Open-Source Core
The entire core platform will remain **free and open source**, runnable locally or self-hosted without mandatory paid SaaS dependencies:
- Canonical Experiment & Scene Schemas
- Web application & PWA
- Android hybrid shell
- Backend API & PostgreSQL/Drizzle persistence
- Python scientific computing engine
- Public experiment templates

**Recommended License:** **Apache-2.0** (compared with MIT in [Technology Stack](../engineering/technology-stack.md)—adds explicit patent grant for institutional adoption while staying fully open and permissive).

### Future Optional Institutional Offerings
No paywall is built into Phase 1. Later phases can sustain development via optional hosted/institutional value:
- Classroom & cohort management
- Teacher dashboards & student progress analytics
- Assignments & auto-checked parameter submissions
- Institutional workspaces & private experiment libraries
- Managed high-quota cloud computation (parameter sweeps, large grids)
- SSO/SAML & priority support

---

## Offline & Desktop Evolution

| Stage | Offline / Desktop Capability |
| :--- | :--- |
| **Phase 1 (Web / PWA)** | App shell cached, recent project metadata readable offline, drafts saved in IndexedDB, clear banner when server compute is unavailable |
| **Phase 2 (Android Hybrid)** | Same PWA/web capabilities inside Kotlin WebView + native connectivity events & file export |
| **Phase 4 (Tauri Desktop & Local Compute)** | Lightweight desktop app packaging the shared web UI; optional local Python sidecar or WASM/Rust compute kernels for full offline simulation + cloud sync |
