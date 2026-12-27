/**
 * Dimensional analysis & SI unit conversion system.
 * Supports length, mass, time, angle, velocity, acceleration, force, energy,
 * power, pressure, density, temperature (including explicit offset units K/degC/degF),
 * electric charge, current, voltage, and magnetic field.
 */

export type QuantityDimension =
  | "length"
  | "mass"
  | "time"
  | "angle"
  | "velocity"
  | "acceleration"
  | "force"
  | "energy"
  | "power"
  | "pressure"
  | "density"
  | "temperature"
  | "charge"
  | "current"
  | "voltage"
  | "magnetic_field"
  | "dimensionless";

export class DimensionMismatchError extends Error {
  constructor(
    public readonly fromUnit: string,
    public readonly toUnit: string,
    public readonly fromDim: string,
    public readonly toDim: string
  ) {
    super(
      `Incompatible units: cannot convert '${fromUnit}' (${fromDim}) to '${toUnit}' (${toDim}).`
    );
    this.name = "DimensionMismatchError";
  }
}

interface UnitSpec {
  dim: QuantityDimension;
  /** Converts value -> SI base unit */
  toSI: (v: number) => number;
  /** Converts SI base unit -> value */
  fromSI: (v: number) => number;
}

const lin = (dim: QuantityDimension, factor: number): UnitSpec => ({
  dim,
  toSI: (v) => v * factor,
  fromSI: (v) => v / factor,
});

export const UNIT_REGISTRY: Record<string, UnitSpec> = {
  // Dimensionless
  "1": lin("dimensionless", 1),
  "%": lin("dimensionless", 0.01),

  // Length (SI: m)
  m: lin("length", 1),
  cm: lin("length", 0.01),
  mm: lin("length", 0.001),
  km: lin("length", 1000),
  ft: lin("length", 0.3048),
  in: lin("length", 0.0254),

  // Mass (SI: kg)
  kg: lin("mass", 1),
  g: lin("mass", 0.001),
  mg: lin("mass", 1e-6),
  lb: lin("mass", 0.45359237),

  // Time (SI: s)
  s: lin("time", 1),
  ms: lin("time", 0.001),
  min: lin("time", 60),
  h: lin("time", 3600),

  // Angle (SI: rad)
  rad: lin("angle", 1),
  deg: lin("angle", Math.PI / 180),

  // Velocity (SI: m/s)
  "m/s": lin("velocity", 1),
  "cm/s": lin("velocity", 0.01),
  "km/h": lin("velocity", 1 / 3.6),

  // Acceleration (SI: m/s^2)
  "m/s^2": lin("acceleration", 1),
  "g_std": lin("acceleration", 9.80665),

  // Force (SI: N)
  N: lin("force", 1),
  kN: lin("force", 1000),
  dyn: lin("force", 1e-5),
  lbf: lin("force", 4.4482216152605),

  // Energy (SI: J)
  J: lin("energy", 1),
  kJ: lin("energy", 1000),
  cal: lin("energy", 4.184),
  eV: lin("energy", 1.602176634e-19),

  // Power (SI: W)
  W: lin("power", 1),
  kW: lin("power", 1000),
  hp: lin("power", 745.6998715822702),

  // Pressure (SI: Pa)
  Pa: lin("pressure", 1),
  kPa: lin("pressure", 1000),
  bar: lin("pressure", 1e5),
  atm: lin("pressure", 101325),

  // Density (SI: kg/m^3)
  "kg/m^3": lin("density", 1),
  "g/cm^3": lin("density", 1000),

  // Temperature (SI: K — explicit offset handling)
  K: { dim: "temperature", toSI: (v) => v, fromSI: (v) => v },
  degC: {
    dim: "temperature",
    toSI: (v) => v + 273.15,
    fromSI: (v) => v - 273.15,
  },
  degF: {
    dim: "temperature",
    toSI: (v) => ((v - 32) * 5) / 9 + 273.15,
    fromSI: (v) => ((v - 273.15) * 9) / 5 + 32,
  },

  // Electromagnetism
  C: lin("charge", 1),
  mC: lin("charge", 1e-3),
  uC: lin("charge", 1e-6),
  nC: lin("charge", 1e-9),
  A: lin("current", 1),
  mA: lin("current", 1e-3),
  V: lin("voltage", 1),
  kV: lin("voltage", 1000),
  mV: lin("voltage", 1e-3),
  T: lin("magnetic_field", 1),
  mT: lin("magnetic_field", 1e-3),
  G: lin("magnetic_field", 1e-4),
};

export interface Quantity {
  value: number;
  unit: string;
}

export function getUnitDimension(unit: string): QuantityDimension {
  const spec = UNIT_REGISTRY[unit];
  if (!spec) {
    throw new Error(`Unknown physical unit: '${unit}'.`);
  }
  return spec.dim;
}

export function convertUnit(value: number, fromUnit: string, toUnit: string): number {
  const from = UNIT_REGISTRY[fromUnit];
  const to = UNIT_REGISTRY[toUnit];
  if (!from) throw new Error(`Unknown source unit: '${fromUnit}'.`);
  if (!to) throw new Error(`Unknown target unit: '${toUnit}'.`);
  if (from.dim !== to.dim) {
    throw new DimensionMismatchError(fromUnit, toUnit, from.dim, to.dim);
  }
  if (!Number.isFinite(value)) {
    throw new Error(`Non-finite quantity value: ${value} ${fromUnit}`);
  }
  return to.fromSI(from.toSI(value));
}

export function toSI(value: number, unit: string): number {
  const spec = UNIT_REGISTRY[unit];
  if (!spec) throw new Error(`Unknown unit: '${unit}'.`);
  return spec.toSI(value);
}

export function assertDimension(unit: string, expected: QuantityDimension): void {
  const actual = getUnitDimension(unit);
  if (actual !== expected) {
    throw new DimensionMismatchError(unit, expected, actual, expected);
  }
}

export function baseSIUnit(dim: QuantityDimension): string {
  const table: Record<QuantityDimension, string> = {
    length: "m",
    mass: "kg",
    time: "s",
    angle: "rad",
    velocity: "m/s",
    acceleration: "m/s^2",
    force: "N",
    energy: "J",
    power: "W",
    pressure: "Pa",
    density: "kg/m^3",
    temperature: "K",
    charge: "C",
    current: "A",
    voltage: "V",
    magnetic_field: "T",
    dimensionless: "1",
  };
  return table[dim];
}
