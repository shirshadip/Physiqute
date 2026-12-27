# Mathematical Improvements

Key numerical and mathematical issues identified across the inspected repositories and our earlier 2D prototype, along with the improvements implemented in `frontend/src/physics/`:

| Issue Identified | Source | Mathematical Fix Implemented |
| :--- | :--- | :--- |
| **`O(N²)` SPH neighbor search** | `cannon-es/src/objects/SPHSystem.ts` | Replaced with bounded **counting-sort `SpatialGrid2D`** (`~O(N)` with `3×3` cell lookup, zero per-frame allocations). |
| **Explicit quadratic drag explosion (`NaN`)** | Earlier `frontend/src/lib/engine-2d.ts` | Replaced with **implicitly damped drag coefficient** `c_eff = c / (1 + c·dt/m)` so relative velocity never overshoots `v_wind` or diverges in dense fluids. |
| **Descending `smoothstep` returning `0`** | Earlier `frontend/src/lib/engine-2d.ts` | Fixed `smoothstep(edge0, edge1, x)` to handle both ascending (`edge0 < edge1`) and descending (`edge0 > edge1`) feathered ramps across region boundaries. |
| **Discontinuous wind/vacuum boundaries** | Earlier prototype | Feathered spatial weight `w(x, y) ∈ [0, 1]` smoothly blends Wind, Air, Thermal, Vacuum, and bounded Fields. |
| **Energy drift on conservative systems** | Explicit Euler demos | Added **symplectic Velocity Verlet** (`integrators.ts`) alongside **Semi-Implicit Euler** and **RK4**, allowing direct runtime comparison. |
| **`1/r²` singularities & asymmetric forces** | Naive pair loops | Documented and adopted symmetric `i < j` Newton's 3rd-law pair accumulation with softening length `ε²` (pattern from `particlesimulator/coulomb.ts`). |
| **Silent unit mixing** | Common in browser sims | Built typed **SI dimensional analysis & unit converter** (`units.ts`) validating dimensions and handling offset temperatures (`K`, `°C`, `°F`) explicitly. |
| **SPH particle clumping** | Basic SPH without near-pressure | Added near-density/near-pressure repulsion (pattern from `party/fluids.ts`) and acceleration clamping for numerical stability. |
| **Missing conservation diagnostics** | Most visual physics demos | Implemented `conservation.ts` tracking total momentum `Σp`, kinetic/potential/total energy, energy drift %, angular momentum `L_z`, mass error, and net charge `Σq`. |
