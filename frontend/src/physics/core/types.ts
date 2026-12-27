import type { Quat, Vec3 } from "../math/vec3";

export type IntegratorKind = "explicit_euler" | "semi_implicit_euler" | "velocity_verlet" | "rk4";

export interface PhysicsMaterialDef {
  id: string;
  density: number; // kg/m^3
  frictionStatic: number;
  frictionKinetic: number;
  restitution: number;
  dragCoefficient: number;
  thermalConductivity?: number;
}

export interface RigidBodyState {
  id: string;
  isStatic: boolean;
  mass: number;
  position: Vec3;
  rotation: Quat;
  velocity: Vec3;
  angularVelocity: Vec3;
  charge: number;
  temperature: number;
  material: PhysicsMaterialDef;
}

export interface EnvironmentRegionDef {
  id: string;
  kind: "air" | "water" | "vacuum" | "wind" | "thermal" | "custom";
  center: Vec3;
  size: Vec3;
  priority: number;
  density: number;
  pressure: number;
  temperature: number;
  viscosity: number;
  windVelocity: Vec3;
  dragEnabled: boolean;
  buoyancyEnabled: boolean;
}

export interface ForceFieldDef {
  id: string;
  kind: "gravity" | "electric" | "magnetic" | "custom";
  isGlobal: boolean;
  center: Vec3;
  size: Vec3;
  vector: Vec3;
  enabled: boolean;
}

export interface ConstraintDef {
  id: string;
  kind: "spring" | "distance" | "hinge" | "fixed" | "rope";
  bodyAId: string | null;
  bodyBId: string;
  anchorWorld?: Vec3;
  restLength?: number;
  stiffness?: number;
  damping?: number;
}

export interface ParticleSystemState {
  count: number;
  positions: Float32Array;
  velocities: Float32Array;
  densities?: Float32Array;
  pressures?: Float32Array;
  massPerParticle: number;
}

export interface ConservationReport {
  time: number;
  totalMomentum: Vec3;
  angularMomentumZ: number;
  kineticEnergy: number;
  potentialEnergy: number;
  totalEnergy: number;
  energyDriftRatio: number;
  netCharge: number;
  totalMass: number;
  assumptionsNote: string;
}

export interface SimulationState {
  time: number;
  bodies: RigidBodyState[];
  particles?: ParticleSystemState;
  environments: EnvironmentRegionDef[];
  fields: ForceFieldDef[];
  constraints: ConstraintDef[];
}

export interface SimulationResult {
  engineId: string;
  integrator: IntegratorKind;
  time: number;
  stepDurationMs: number;
  conservation: ConservationReport;
  warnings: string[];
}

export interface PhysicsWorld {
  step(dt: number): SimulationResult;
  reset(): void;
  getState(): SimulationState;
  setIntegrator?(kind: IntegratorKind): void;
}

export interface PhysicsEngine {
  readonly id: string;
  readonly name: string;
  readonly capabilities: ReadonlySet<
    "rigid_body_2d" | "rigid_body_3d" | "particles" | "sph_fluid" | "environments" | "fields" | "wasm" | "webgpu"
  >;
  createWorld(initialState?: Partial<SimulationState>): PhysicsWorld;
}
