export type PhysicsStateMode = "solid" | "spring" | "liquid";

export interface ShapeTool {
  id: string;
  label: string;
  category: "Mechanics" | "Elastic" | "Fluid" | "EM & Optics";
  mode: PhysicsStateMode;
  description: string;
  availableInPreview: boolean;
}

export const SHAPE_TOOLS: ShapeTool[] = [
  {
    id: "block",
    label: "Block",
    category: "Mechanics",
    mode: "solid",
    description: "Rigid rectangular mass on a surface",
    availableInPreview: true,
  },
  {
    id: "plane",
    label: "Inclined Plane",
    category: "Mechanics",
    mode: "solid",
    description: "Adjustable angle wedge with friction",
    availableInPreview: true,
  },
  {
    id: "sphere",
    label: "Sphere",
    category: "Mechanics",
    mode: "solid",
    description: "Point/rolling spherical mass",
    availableInPreview: true,
  },
  {
    id: "spring",
    label: "Spring",
    category: "Elastic",
    mode: "spring",
    description: "Hooke's law damped harmonic oscillator",
    availableInPreview: true,
  },
  {
    id: "rope",
    label: "Rope / Pulley",
    category: "Elastic",
    mode: "spring",
    description: "Tension coupling (Phase 1 engine)",
    availableInPreview: false,
  },
  {
    id: "fluid",
    label: "Fluid Region",
    category: "Fluid",
    mode: "liquid",
    description: "Buoyancy tank with tunable density ρ",
    availableInPreview: true,
  },
  {
    id: "charge",
    label: "Point Charge",
    category: "EM & Optics",
    mode: "solid",
    description: "Electrostatic charge (Phase 3)",
    availableInPreview: false,
  },
  {
    id: "prism",
    label: "Light / Prism",
    category: "EM & Optics",
    mode: "solid",
    description: "Optical ray refraction (Phase 3)",
    availableInPreview: false,
  },
];

export interface SolidConfig {
  mass: number; // kg
  angleDeg: number; // deg
  muStatic: number;
  muKinetic: number;
  gravity: number; // m/s^2
  rampLength: number; // m
  shapeKind: "block" | "sphere";
}

export interface SpringConfig {
  mass: number; // kg
  stiffness: number; // N/m
  damping: number; // N*s/m
  initialDisp: number; // m
  gravity: number; // m/s^2
}

export interface LiquidConfig {
  mass: number; // kg
  volume: number; // m^3
  fluidDensity: number; // kg/m^3
  drag: number; // N*s/m
  gravity: number; // m/s^2
  fluidName: "Water" | "Oil" | "Honey" | "Custom";
}

export interface SimSnapshot {
  t: number;
  pos: number;
  vel: number;
  acc: number;
  primaryForce: number;
  secondaryForce: number;
  tertiaryForce: number;
  kineticEnergy: number;
  potentialEnergy: number;
  totalEnergy: number;
  statusLabel: string;
}

export function evaluateSolid(cfg: SolidConfig, t: number): SimSnapshot {
  const rad = (cfg.angleDeg * Math.PI) / 180;
  const g = cfg.gravity;
  const m = cfg.mass;
  const wParallel = m * g * Math.sin(rad);
  const normal = m * g * Math.cos(rad);
  const maxStaticFriction = cfg.muStatic * normal;
  const kineticFriction = cfg.muKinetic * normal;

  const isStationary = wParallel <= maxStaticFriction;
  const a = isStationary ? 0 : (wParallel - kineticFriction) / m;
  const maxDist = Math.max(0.5, cfg.rampLength - 0.6);

  const tStop = a > 1e-6 ? Math.sqrt((2 * maxDist) / a) : Infinity;
  const effectiveT = Math.min(t, tStop);
  const dist = isStationary ? 0 : Math.min(maxDist, 0.5 * a * effectiveT * effectiveT);
  const vel = isStationary || t >= tStop ? (t >= tStop && !isStationary ? a * tStop : 0) : a * effectiveT;
  const height = Math.max(0, (maxDist - dist) * Math.sin(rad));

  const ke = 0.5 * m * vel * vel;
  const pe = m * g * height;

  return {
    t,
    pos: dist,
    vel,
    acc: isStationary || t >= tStop ? 0 : a,
    primaryForce: m * g, // Weight
    secondaryForce: normal, // Normal
    tertiaryForce: isStationary ? wParallel : kineticFriction, // Friction
    kineticEnergy: ke,
    potentialEnergy: pe,
    totalEnergy: ke + pe,
    statusLabel: isStationary
      ? "Static hold (μₛ ≥ tan θ)"
      : t >= tStop
        ? "Reached bottom of incline"
        : "Sliding down incline",
  };
}

export function evaluateSpring(cfg: SpringConfig, t: number): SimSnapshot {
  const m = Math.max(0.1, cfg.mass);
  const k = Math.max(0.5, cfg.stiffness);
  const c = Math.max(0, cfg.damping);
  const x0 = cfg.initialDisp;

  const omega0 = Math.sqrt(k / m);
  const zeta = c / (2 * Math.sqrt(k * m));

  let x = 0;
  let v = 0;
  let regime = "Underdamped";

  if (zeta < 0.999) {
    const omegaD = omega0 * Math.sqrt(1 - zeta * zeta);
    const decay = Math.exp(-zeta * omega0 * t);
    const cosT = Math.cos(omegaD * t);
    const sinT = Math.sin(omegaD * t);
    const b = (zeta * omega0 * x0) / omegaD;
    x = decay * (x0 * cosT + b * sinT);
    v =
      decay *
      ((-zeta * omega0) * (x0 * cosT + b * sinT) +
        (-x0 * omegaD * sinT + b * omegaD * cosT));
    regime = zeta === 0 ? "Simple harmonic (undamped)" : "Underdamped oscillation";
  } else if (zeta <= 1.001) {
    const decay = Math.exp(-omega0 * t);
    x = x0 * (1 + omega0 * t) * decay;
    v = -x0 * omega0 * omega0 * t * decay;
    regime = "Critically damped";
  } else {
    const s = Math.sqrt(zeta * zeta - 1);
    const r1 = -omega0 * (zeta - s);
    const r2 = -omega0 * (zeta + s);
    const c1 = (x0 * r2) / (r2 - r1);
    const c2 = x0 - c1;
    x = c1 * Math.exp(r1 * t) + c2 * Math.exp(r2 * t);
    v = c1 * r1 * Math.exp(r1 * t) + c2 * r2 * Math.exp(r2 * t);
    regime = "Overdamped";
  }

  const fSpring = -k * x;
  const fDamp = -c * v;
  const acc = (fSpring + fDamp) / m;
  const ke = 0.5 * m * v * v;
  const pe = 0.5 * k * x * x;

  return {
    t,
    pos: x,
    vel: v,
    acc,
    primaryForce: fSpring,
    secondaryForce: fDamp,
    tertiaryForce: m * cfg.gravity,
    kineticEnergy: ke,
    potentialEnergy: pe,
    totalEnergy: ke + pe,
    statusLabel: regime,
  };
}

export function evaluateLiquid(cfg: LiquidConfig, t: number): SimSnapshot {
  const g = cfg.gravity;
  const m = Math.max(0.1, cfg.mass);
  const vObj = Math.max(0.0005, cfg.volume);
  const objDensity = m / vObj;
  const fBuoy = cfg.fluidDensity * vObj * g;
  const fWeight = m * g;
  const netStatic = fBuoy - fWeight;

  // Approximate damped vertical motion relative to surface (y = 0 at surface, negative submerged)
  const b = Math.max(0.5, cfg.drag);
  const yStart = 0.15;
  const eqOffset = objDensity < cfg.fluidDensity
    ? -(objDensity / cfg.fluidDensity) * 0.65
    : -1.15; // Sinks to tank floor
  const tau = m / b;
  const decay = Math.exp(-t / Math.max(0.25, tau));
  const osc = Math.cos(Math.min(4.2, Math.sqrt(fBuoy / m) * 0.35) * t);
  const y = objDensity < cfg.fluidDensity
    ? eqOffset + (yStart - eqOffset) * decay * osc
    : Math.max(-1.15, yStart + (eqOffset - yStart) * (1 - decay));

  const vel = (eqOffset - y) / Math.max(0.45, tau);
  const acc = (netStatic - b * vel) / m;
  const ke = 0.5 * m * vel * vel;
  const pe = Math.max(0, m * g * (y + 1.2));

  return {
    t,
    pos: y,
    vel,
    acc,
    primaryForce: fWeight,
    secondaryForce: fBuoy,
    tertiaryForce: -b * vel,
    kineticEnergy: ke,
    potentialEnergy: pe,
    totalEnergy: ke + pe,
    statusLabel:
      objDensity < cfg.fluidDensity
        ? `Floats (ρ_obj ${objDensity.toFixed(0)} < ρ_fluid ${cfg.fluidDensity})`
        : objDensity > cfg.fluidDensity
          ? `Sinks (ρ_obj ${objDensity.toFixed(0)} > ρ_fluid ${cfg.fluidDensity})`
          : "Neutral buoyancy",
  };
}
