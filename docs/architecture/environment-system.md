# Environment System Architecture

Physical environments (`Air`, `Water`, `Vacuum`, `Wind`, `Thermal`, `Custom`) and force fields (`Gravity`, `Electric`, `Magnetic`) are **first-class spatial entities** separate from solid meshes.

## Priority & Feathered Blending

- **Overlap priority:** Higher-priority regions override lower-priority media (e.g., a **Vacuum Chamber** placed inside an **Air Atmosphere** suppresses drag and buoyancy inside its bounds).
- **Smooth edge feathering (`smoothstep`):** Wind, Air, Thermal, Vacuum, and bounded Fields ramp `weight ∈ [0, 1]` smoothly across their boundary margins (`0.35–0.85 m`), eliminating step-function force slams and boundary vibration.
- **Water continuous submersion:** Uses object half-extents against tank bounds so buoyancy ramps continuously from `0%` to `100%` as bodies enter or float at the surface.
- **Implicit drag stability:** Effective drag coefficient `c_eff = c / (1 + c·dt/m)` prevents quadratic drag overshoot in dense fluids.
- **Visual vs. physical clarity:** Wind streamlines are strictly visual indicators of the configured wind velocity vector—never misrepresented as turbulent CFD.
