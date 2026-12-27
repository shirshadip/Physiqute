/**
 * Real-time conservation law diagnostics.
 * Pattern inspired by particlesimulator's conservedQuantities.ts (MIT),
 * extended with angular momentum, mass conservation, charge sum, and energy drift.
 */

import type { Vec3 } from "../math/vec3";
import type { ConservationReport } from "./types";

export interface BodySample {
  mass: number;
  position: Vec3;
  velocity: Vec3;
  charge: number;
  potentialEnergy: number;
  isStatic: boolean;
}

export function computeConservationReport(
  bodies: BodySample[],
  time: number,
  initialEnergy: number | null,
  hasDissipationOrExternalForces: boolean
): ConservationReport {
  let px = 0;
  let py = 0;
  let pz = 0;
  let lz = 0;
  let ke = 0;
  let pe = 0;
  let totalMass = 0;
  let netCharge = 0;

  for (const b of bodies) {
    netCharge += b.charge;
    if (b.isStatic) continue;
    const m = Math.max(0, b.mass);
    totalMass += m;
    px += m * b.velocity.x;
    py += m * b.velocity.y;
    pz += m * b.velocity.z;
    lz += m * (b.position.x * b.velocity.y - b.position.y * b.velocity.x);
    ke += 0.5 * m * (b.velocity.x ** 2 + b.velocity.y ** 2 + b.velocity.z ** 2);
    pe += b.potentialEnergy;
  }

  const totalEnergy = ke + pe;
  const baseline = initialEnergy ?? totalEnergy;
  const denom = Math.max(1e-6, Math.abs(baseline));
  const energyDriftRatio = (totalEnergy - baseline) / denom;

  return {
    time,
    totalMomentum: { x: px, y: py, z: pz },
    angularMomentumZ: lz,
    kineticEnergy: ke,
    potentialEnergy: pe,
    totalEnergy,
    energyDriftRatio,
    netCharge,
    totalMass,
    assumptionsNote: hasDissipationOrExternalForces
      ? "Drag, friction, or bounded regions active — energy/momentum not strictly conserved."
      : "Isolated conservative check — ΔE/E₀ measures numerical integration drift.",
  };
}
