/**
 * Unit conversion helpers and mass estimation for imported 3D assets.
 * Physics calculations internally always remain in SI units (m, kg, s, m^2, m^3).
 */

import type { LengthUnit } from "./scene-types";

const TO_METERS: Record<LengthUnit, number> = {
  m: 1,
  cm: 0.01,
  mm: 0.001,
  km: 1000,
  in: 0.0254,
  ft: 0.3048,
};

export const LENGTH_UNIT_OPTIONS: ReadonlyArray<{ value: LengthUnit; label: string }> = [
  { value: "m", label: "Meters (m)" },
  { value: "cm", label: "Centimeters (cm)" },
  { value: "mm", label: "Millimeters (mm)" },
  { value: "km", label: "Kilometers (km)" },
  { value: "in", label: "Inches (in)" },
  { value: "ft", label: "Feet (ft)" },
];

export function toMeters(value: number, unit: LengthUnit): number {
  return value * (TO_METERS[unit] ?? 1);
}

export function fromMeters(valueMeters: number, unit: LengthUnit): number {
  const factor = TO_METERS[unit] ?? 1;
  return factor > 0 ? valueMeters / factor : valueMeters;
}

export function areaFromM2(areaM2: number, unit: LengthUnit): number {
  const f = TO_METERS[unit] ?? 1;
  return areaM2 / (f * f);
}

export function volumeFromM3(volM3: number, unit: LengthUnit): number {
  const f = TO_METERS[unit] ?? 1;
  return volM3 / (f * f * f);
}

export function formatLength(valueMeters: number, unit: LengthUnit, digits = 3): string {
  const v = fromMeters(valueMeters, unit);
  return `${v.toFixed(digits)} ${unit}`;
}

export function estimateMassFromDensity(
  densityKgM3: number,
  enclosedVolumeM3: number | null,
  boundingSizeMeters: { x: number; y: number; z: number }
): { massKg: number; source: "calculated" | "estimated"; note: string } {
  const rho = Math.max(1, Number.isFinite(densityKgM3) ? densityKgM3 : 1000);
  if (enclosedVolumeM3 !== null && Number.isFinite(enclosedVolumeM3) && enclosedVolumeM3 > 1e-9) {
    return {
      massKg: +Math.max(0.05, Math.min(1e7, rho * enclosedVolumeM3)).toFixed(3),
      source: "calculated",
      note: `Calculated from m = ρV using signed mesh volume (${enclosedVolumeM3.toFixed(4)} m³).`,
    };
  }
  const boxVol = Math.max(
    1e-6,
    Math.abs(boundingSizeMeters.x * boundingSizeMeters.y * boundingSizeMeters.z)
  );
  const approxVol = boxVol * 0.6;
  return {
    massKg: +Math.max(0.05, Math.min(1e7, rho * approxVol)).toFixed(3),
    source: "estimated",
    note: `Estimated from 60% of bounding-box volume (${approxVol.toFixed(4)} m³) because mesh may be open or non-manifold.`,
  };
}
