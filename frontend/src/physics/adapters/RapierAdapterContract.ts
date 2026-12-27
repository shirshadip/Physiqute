/**
 * Contract & future adapter stub for @dimforge/rapier3d-compat (Apache-2.0)
 * and @react-three/rapier (MIT).
 *
 * Intentionally avoids importing WASM packages until the 3D React Three Fiber
 * viewport milestone installs and configures them, keeping the current 2D
 * XY-slice studio zero-bloat and offline-safe.
 */

import type { PhysicsEngine } from "../core/types";

export const RAPIER_INTEGRATION_PLAN = {
  package: "@dimforge/rapier3d-compat",
  r3fBridge: "@react-three/rapier",
  versionObservedInRepoClones: "0.19.2 (rapier3d-compat) / 2.2.0 (react-three-rapier)",
  license: "Apache-2.0 / MIT",
  status: "planned_for_3d_r3f_milestone" as const,
};

export function createUnavailableRapierAdapter(): PhysicsEngine {
  return {
    id: "rapier-3d-wasm",
    name: "Rapier 3D (WASM — Planned for R3F Phase)",
    capabilities: new Set(["rigid_body_3d", "wasm"]),
    createWorld() {
      throw new Error(
        "Rapier 3D WASM adapter is not yet installed in frontend/. Install @dimforge/rapier3d-compat when enabling the 3D React Three Fiber viewport."
      );
    },
  };
}
