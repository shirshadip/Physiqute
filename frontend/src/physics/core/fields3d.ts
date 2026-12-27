/**
 * Spatially-queryable 3D Physical Field System.
 * Clean mathematical separation from field visualization.
 * Supports uniform & point-mass gravity, uniform & point-charge electric fields,
 * and uniform magnetic field with Lorentz force F = q(E + v × B).
 */

import { CONSTANTS } from "../math/constants";
import { add, cross, scale, sub, type Vec3 } from "../math/vec3";

export interface SpatialFieldQueryResult {
  gravityAccel: Vec3;
  electricField: Vec3;
  magneticField: Vec3;
  lorentzForce: Vec3;
}

export interface PointSource {
  position: Vec3;
  /** Mass in kg for gravitational source, or charge in C for electrostatic source */
  strength: number;
  /** Softening length ε (m) preventing 1/r² singularities */
  softening?: number;
}

/** Point-mass gravitational acceleration: a = -G * M * r / (|r|² + ε²)^(3/2) */
export function pointMassGravityAccel(point: Vec3, source: PointSource): Vec3 {
  const r = sub(point, source.position);
  const eps = source.softening ?? 0.2;
  const distSq = r.x * r.x + r.y * r.y + r.z * r.z + eps * eps;
  const invR = 1 / Math.sqrt(distSq);
  const invR3 = invR * invR * invR;
  return scale(r, -CONSTANTS.G * source.strength * invR3);
}

/** Point-charge electric field: E = k_e * Q * r / (|r|² + ε²)^(3/2) */
export function pointChargeElectricField(point: Vec3, source: PointSource): Vec3 {
  const r = sub(point, source.position);
  const eps = source.softening ?? 0.2;
  const distSq = r.x * r.x + r.y * r.y + r.z * r.z + eps * eps;
  const invR = 1 / Math.sqrt(distSq);
  const invR3 = invR * invR * invR;
  return scale(r, CONSTANTS.kCoulomb * source.strength * invR3);
}

/** Lorentz force on charge q moving at velocity v inside electric E & magnetic B fields. */
export function computeLorentzForce(
  charge: number,
  velocity: Vec3,
  electricField: Vec3,
  magneticField: Vec3
): Vec3 {
  return scale(add(electricField, cross(velocity, magneticField)), charge);
}

/** Helper checking whether a 3D point lies within an axis-aligned box. */
export function pointInBox3D(p: Vec3, center: Vec3, size: Vec3): boolean {
  return (
    Math.abs(p.x - center.x) <= size.x * 0.5 &&
    Math.abs(p.y - center.y) <= size.y * 0.5 &&
    Math.abs(p.z - center.z) <= size.z * 0.5
  );
}
