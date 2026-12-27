export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type GeometryKind =
  | "cube"
  | "sphere"
  | "cylinder"
  | "cone"
  | "capsule"
  | "plane"
  | "torus"
  | "wedge"
  | "spring"
  | "pendulum"
  | "pulley"
  | "gear"
  | "rope"
  | "container"
  | "fluid_volume"
  | "liquid_source"
  | "lens"
  | "mirror"
  | "prism"
  | "light_source"
  | "charge"
  | "conductor"
  | "magnet"
  | "circuit"
  | "custom_mesh";

export type SupportedAssetFormat = "glb" | "gltf" | "obj" | "stl" | "fbx" | "ply";
export type LengthUnit = "m" | "cm" | "mm" | "km" | "in" | "ft";
export type BodyType =
  | "dynamic"
  | "static"
  | "kinematic_position"
  | "kinematic_velocity";
export type ColliderShapeKind =
  | "auto"
  | "sphere"
  | "box"
  | "capsule"
  | "cylinder"
  | "convex_hull"
  | "trimesh";

export interface ColliderConfig {
  id: string;
  shape: ColliderShapeKind;
  offset: Vec3;
  rotationDeg: Vec3;
  /** Full box extents (m) for box collider overrides */
  size?: Vec3;
  /** Radius (m) for sphere, capsule, cylinder */
  radius?: number;
  /** Half-height (m) for capsule, cylinder */
  halfHeight?: number;
  /** Collision membership bitmask (0..65535) */
  collisionGroup: number;
  /** Collision filter bitmask (0..65535) */
  collisionMask: number;
  /** Solver membership bitmask (0..65535) */
  solverGroup: number;
  /** Solver filter bitmask (0..65535) */
  solverMask: number;
  isSensor?: boolean;
}

export interface AssetRef {
  assetId: string;
  format: SupportedAssetFormat;
  fileName: string;
  fileSizeBytes: number;
  meshCount: number;
  triangleCount: number;
  vertexCount: number;
  materialCount: number;
  textureCount: number;
  boundingSize: Vec3;
  boundingCenter: Vec3;
  boundingRadius: number;
  surfaceArea: number;
  enclosedVolume: number | null;
  volumeNote: string;
  isManifoldApprox: boolean;
  degenerateTriangles: number;
  complexity: "low" | "medium" | "high" | "very_high";
  animations: string[];
  displayUnit: LengthUnit;
  /** Scale multiplier applied on import to convert source file units to meters */
  sourceUnitScale: number;
}

export type ObjectCategory =
  | "Basic Geometry"
  | "Mechanical"
  | "Fluid Objects"
  | "Optical Objects"
  | "Electrical Objects"
  | "Custom";

export type EnvironmentKind =
  | "air"
  | "water"
  | "vacuum"
  | "wind"
  | "thermal"
  | "custom";

export type FieldKind = "gravity" | "electric" | "magnetic" | "custom";

export type EntityKind = "object" | "environment" | "field" | "constraint";

export interface SelectedEntity {
  kind: EntityKind;
  id: string;
}

export interface MaterialProps {
  preset: string;
  color: string;
  density: number; // kg/m^3
  frictionStatic: number;
  frictionKinetic: number;
  restitution: number; // 0..1
  dragCoefficient: number; // Cd
  thermalConductivity: number; // W/(m*K)
  refractiveIndex?: number;
  /** Visual PBR overrides applied per instance without mutating shared cached materials */
  roughness?: number; // 0..1
  metalness?: number; // 0..1
  opacity?: number; // 0..1
  emissive?: string;
  wireframe?: boolean;
  overrideColor?: boolean;
}

export interface ObjectPhysics {
  enabled: boolean;
  isStatic: boolean;
  bodyType?: BodyType;
  mass: number; // kg
  autoMassFromDensity: boolean;
  massSource?: "user" | "calculated" | "estimated";
  charge: number; // C
  temperature: number; // K
  initialVelocity: Vec3;
  linearDamping?: number;
  angularDamping?: number;
  gravityScale?: number;
  canSleep?: boolean;
  freezeTranslation?: { x: boolean; y: boolean; z: boolean };
  freezeRotation?: { x: boolean; y: boolean; z: boolean };
  centerOfMass?: Vec3;
  continuousForce?: Vec3;
  continuousTorque?: Vec3;
  // Live runtime state (separate from initialConditions in reset)
  position: Vec3;
  velocity: Vec3;
  angularVelocity?: Vec3;
  acceleration: Vec3;
  rotationDeg: Vec3;
  angularVelocityZ: number;
  currentTemp: number;
}

export interface PhysicalObject {
  id: string;
  name: string;
  category: ObjectCategory;
  geometry: GeometryKind;
  visible: boolean;
  locked: boolean;
  /** Optional parent object ID for hierarchical grouping */
  parentId?: string | null;
  // Transform in shared 3D SI world (1 unit = 1 m; 2D view slices XY at z = 0)
  transform: {
    position: Vec3;
    rotationDeg: Vec3;
    scale: Vec3;
  };
  dimensions: {
    width: number; // m (or diameter X)
    height: number; // m
    depth: number; // m
    radius?: number; // m (for sphere/cylinder/torus/charge)
    angleDeg?: number; // deg (for wedge / inclined plane)
  };
  material: MaterialProps;
  physics: ObjectPhysics;
  /** Imported 3D asset reference & extracted metadata */
  asset?: AssetRef;
  /** Separate collision shape definitions (multiple allowed for compound bodies) */
  colliders?: ColliderConfig[];
  /** Non-fatal warning regarding collider generation / mesh quality */
  colliderWarning?: string;
  /** Optional custom metadata tag */
  notes?: string;
  /** Marks non-simulated showcase items in the 2D preview */
  previewSimulated: boolean;
}

export interface EnvironmentRegion {
  id: string;
  name: string;
  kind: EnvironmentKind;
  visible: boolean;
  locked: boolean;
  /** Center position in 3D SI world */
  center: Vec3;
  /** Region box extents (m) */
  size: Vec3;
  /** Higher priority overrides lower (e.g., Vacuum inside Air) */
  priority: number;
  properties: {
    density: number; // kg/m^3
    pressure: number; // Pa
    temperature: number; // K
    viscosity: number; // Pa*s
    windVelocity: Vec3; // m/s
    heatTransferCoeff: number; // 1/s simplified cooling rate
    dragEnabled: boolean;
    buoyancyEnabled: boolean;
    color: string;
    opacity: number;
  };
}

export interface PhysicalField {
  id: string;
  name: string;
  kind: FieldKind;
  visible: boolean;
  enabled: boolean;
  /** If true, applies to entire world; otherwise bounded to center/size */
  isGlobal: boolean;
  center: Vec3;
  size: Vec3;
  /** Vector strength: g (m/s^2), E (N/C), or B (T, using z in 2D XY plane) */
  vector: Vec3;
  distribution: "uniform" | "radial";
  strengthLabel: string;
  color: string;
}

export interface SpringConstraint {
  id: string;
  name: string;
  visible: boolean;
  anchor: Vec3;
  targetObjectId: string;
  restLength: number; // m
  stiffness: number; // N/m
  damping: number; // N*s/m
}

export interface ExperimentScene {
  schemaVersion: string;
  id: string;
  name: string;
  description: string;
  /** World floor elevation in meters */
  floorY: number;
  /** Soft containment walls in X */
  worldBoundsX: [number, number];
  /** Ambient baseline note */
  solverMode: "2d_xy_slice";
  objects: PhysicalObject[];
  environments: EnvironmentRegion[];
  fields: PhysicalField[];
  constraints: SpringConstraint[];
  /** Metadata index of reusable imported assets referenced by this scene */
  assetLibraryMeta?: AssetRef[];
}

export interface ForceBreakdown {
  gravity: Vec3;
  drag: Vec3;
  buoyancy: Vec3;
  electric: Vec3;
  magnetic: Vec3;
  spring: Vec3;
  normal: Vec3;
  friction: Vec3;
  net: Vec3;
  activeEnvironments: string[];
  activeFields: string[];
  ambientTemperatureK: number;
  kineticEnergy: number;
  potentialEnergy: number;
  submergedFraction: number;
  onIncline: boolean;
  isStaticHeld: boolean;
}

export interface TrailPoint {
  x: number;
  y: number;
}

export interface SimRuntimeData {
  time: number;
  forcesByObject: Record<string, ForceBreakdown>;
  trailsByObject: Record<string, TrailPoint[]>;
  totalKinetic: number;
  totalPotential: number;
  totalEnergy: number;
}

export const ZERO_VEC: Vec3 = { x: 0, y: 0, z: 0 };

export function vecMag(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

export function addVec(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function subVec(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scaleVec(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

export function cloneScene(scene: ExperimentScene): ExperimentScene {
  return JSON.parse(JSON.stringify(scene)) as ExperimentScene;
}
