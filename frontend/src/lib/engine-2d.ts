import {
  addVec,
  scaleVec,
  subVec,
  vecMag,
  type EnvironmentRegion,
  type ExperimentScene,
  type ForceBreakdown,
  type PhysicalField,
  type PhysicalObject,
  type Vec3,
} from "./scene-types";

const MAX_SPEED = 40; // m/s safety cap
const MAX_FORCE = 2500; // N safety cap
const MAX_ACCEL = 220; // m/s^2 safety cap
const REST_VEL_THRESHOLD = 0.32; // m/s — suppresses bounce jitter on resting contact
const POS_SLOP = 0.004; // m penetration slop
const SLEEP_SPEED = 0.04; // m/s resting velocity deadband

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  if (edge0 < edge1) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }
  // Descending ramp: 0 at edge0, 1 at edge1 (when edge0 > edge1)
  const t = clamp((edge0 - x) / (edge0 - edge1), 0, 1);
  return t * t * (3 - 2 * t);
}

function sanitizeVec(v: Vec3): Vec3 {
  return { x: finite(v.x), y: finite(v.y), z: finite(v.z) };
}

function clampVecMag(v: Vec3, maxMag: number): Vec3 {
  const s = sanitizeVec(v);
  const mag = vecMag(s);
  if (mag <= maxMag || mag < 1e-9) return s;
  return scaleVec(s, maxMag / mag);
}

/**
 * Smooth spatial blend weight ∈ [0, 1] inside a 2D XY region box.
 * Eliminates step-function force slams / vibration when objects enter or exit
 * Wind, Air, Thermal, or bounded Field regions!
 */
export function getRegionWeight(
  p: Vec3,
  center: Vec3,
  size: Vec3,
  feather = 0.65
): number {
  const hx = Math.max(0.1, size.x * 0.5);
  const hy = Math.max(0.1, size.y * 0.5);
  const dx = Math.abs(p.x - center.x);
  const dy = Math.abs(p.y - center.y);
  if (dx >= hx || dy >= hy) return 0;

  const fx = Math.min(feather, hx * 0.45);
  const fy = Math.min(feather, hy * 0.45);
  const wx = fx > 0.01 ? smoothstep(hx, hx - fx, dx) : 1;
  const wy = fy > 0.01 ? smoothstep(hy, hy - fy, dy) : 1;
  return wx * wy;
}

export function getHalfExtents(obj: PhysicalObject): {
  hx: number;
  hy: number;
  r: number;
  isRound: boolean;
} {
  const sx = Math.max(0.1, finite(obj.transform.scale.x, 1));
  const sy = Math.max(0.1, finite(obj.transform.scale.y, 1));
  const isRound =
    obj.geometry === "sphere" ||
    obj.geometry === "charge" ||
    obj.geometry === "torus";
  if (isRound) {
    const r = Math.max(
      0.12,
      finite(obj.dimensions.radius ?? obj.dimensions.width / 2, 0.35) * sx
    );
    return { hx: r, hy: r, r, isRound: true };
  }
  const hx = Math.max(0.12, finite(obj.dimensions.width, 0.8) * 0.5 * sx);
  const hy = Math.max(0.08, finite(obj.dimensions.height, 0.8) * 0.5 * sy);
  return { hx, hy, r: Math.min(hx, hy), isRound: false };
}

function getCrossSectionArea(obj: PhysicalObject): number {
  const ext = getHalfExtents(obj);
  if (ext.isRound) return Math.PI * ext.r * ext.r;
  return ext.hx * 2 * Math.max(0.2, obj.dimensions.depth);
}

function getEffectiveBuoyancyVolume(obj: PhysicalObject): number {
  const ext = getHalfExtents(obj);
  const geomVol = ext.isRound
    ? (4 / 3) * Math.PI * ext.r * ext.r * ext.r
    : ext.hx * 2 * (ext.hy * 2) * Math.max(0.2, obj.dimensions.depth);
  const rhoObj = Math.max(20, finite(obj.material.density, 1000));
  const massDerivedVol = Math.max(0.05, obj.physics.mass) / rhoObj;
  return obj.physics.autoMassFromDensity
    ? geomVol
    : clamp(massDerivedVol, 1e-6, geomVol);
}

function computeSubmergedFraction(
  obj: PhysicalObject,
  env: EnvironmentRegion
): number {
  const { hx, hy } = getHalfExtents(obj);
  const objBottom = obj.physics.position.y - hy;
  const objTop = obj.physics.position.y + hy;
  const envBottom = env.center.y - env.size.y / 2;
  const envTop = env.center.y + env.size.y / 2;

  const overlapX =
    Math.abs(obj.physics.position.x - env.center.x) <= env.size.x / 2 + hx;
  if (!overlapX) return 0;

  // Smooth horizontal entry near tank side walls
  const sideDist = env.size.x / 2 + hx - Math.abs(obj.physics.position.x - env.center.x);
  const xWeight = smoothstep(0, Math.min(0.4, hx), sideDist);

  const overlapY = Math.max(
    0,
    Math.min(objTop, envTop) - Math.max(objBottom, envBottom)
  );
  const fSub = clamp(overlapY / Math.max(0.01, objTop - objBottom), 0, 1);
  return fSub * xWeight;
}

export function getWedgeGeometry(wedge: PhysicalObject) {
  const w = Math.max(1.0, finite(wedge.dimensions.width, 4));
  const angleDeg = clamp(wedge.dimensions.angleDeg ?? 30, 5, 75);
  const rad = (angleDeg * Math.PI) / 180;
  const h = Math.min(5.2, Math.tan(rad) * w);
  const actualW = h / Math.max(0.01, Math.tan(rad));
  const yBot = Math.max(0, finite(wedge.transform.position.y, h / 2) - h / 2);
  const yTop = yBot + h;
  const xL = finite(wedge.transform.position.x, 0) - actualW / 2;
  const xR = finite(wedge.transform.position.x, 0) + actualW / 2;
  const len = Math.max(0.1, Math.hypot(actualW, h));
  const tx = (xR - xL) / len;
  const ty = (yBot - yTop) / len;
  const nx = -ty;
  const ny = tx;
  return { xL, xR, yBot, yTop, w: actualW, h, len, angleDeg, rad, tx, ty, nx, ny };
}

export function getOverlappingEnvironments(
  obj: PhysicalObject,
  environments: EnvironmentRegion[]
): Array<{ env: EnvironmentRegion; weight: number }> {
  const { hx, hy } = getHalfExtents(obj);
  const out: Array<{ env: EnvironmentRegion; weight: number }> = [];
  for (const env of environments) {
    if (!env.visible) continue;
    if (env.kind === "water") {
      const inX = Math.abs(obj.physics.position.x - env.center.x) <= env.size.x / 2 + hx;
      const inY = Math.abs(obj.physics.position.y - env.center.y) <= env.size.y / 2 + hy;
      if (inX && inY) {
        const w = computeSubmergedFraction(obj, env);
        if (w > 0.001) out.push({ env, weight: w });
      }
    } else {
      // Smooth feathered entry/exit eliminates wind & vacuum boundary vibration!
      const feather = env.kind === "wind" ? 0.85 : env.kind === "vacuum" ? 0.35 : 0.45;
      const w = getRegionWeight(obj.physics.position, env.center, env.size, feather);
      if (w > 0.001) out.push({ env, weight: w });
    }
  }
  return out.sort((a, b) => a.env.priority - b.env.priority);
}

export function getOverlappingFields(
  obj: PhysicalObject,
  fields: PhysicalField[]
): Array<{ field: PhysicalField; weight: number }> {
  const out: Array<{ field: PhysicalField; weight: number }> = [];
  for (const field of fields) {
    if (!field.enabled) continue;
    if (field.isGlobal) {
      out.push({ field, weight: 1 });
    } else {
      const w = getRegionWeight(obj.physics.position, field.center, field.size, 0.5);
      if (w > 0.001) out.push({ field, weight: w });
    }
  }
  return out;
}

export function computeObjectForces(
  obj: PhysicalObject,
  scene: ExperimentScene,
  stepDt = 1 / 120
): ForceBreakdown {
  const zero: Vec3 = { x: 0, y: 0, z: 0 };
  const activeEnvs = getOverlappingEnvironments(obj, scene.environments);
  const activeFields = getOverlappingFields(obj, scene.fields);

  let gravity: Vec3 = { ...zero };
  let electric: Vec3 = { ...zero };
  let magnetic: Vec3 = { ...zero };
  let drag: Vec3 = { ...zero };
  let buoyancy: Vec3 = { ...zero };
  let spring: Vec3 = { ...zero };
  let normal: Vec3 = { ...zero };
  let friction: Vec3 = { ...zero };
  let totalGravityAccel: Vec3 = { ...zero };
  let submergedFraction = 0;

  const m = Math.max(0.05, finite(obj.physics.mass, 1));
  const v = sanitizeVec(obj.physics.velocity);

  // 1. Physical Fields (smoothly feathered when bounded)
  for (const { field, weight } of activeFields) {
    const fVec = scaleVec(sanitizeVec(field.vector), weight);
    if (field.kind === "gravity") {
      totalGravityAccel = addVec(totalGravityAccel, fVec);
      gravity = addVec(gravity, scaleVec(fVec, m));
    } else if (field.kind === "electric") {
      electric = addVec(electric, scaleVec(fVec, finite(obj.physics.charge)));
    } else if (field.kind === "magnetic") {
      const bz = fVec.z;
      const q = finite(obj.physics.charge);
      magnetic = addVec(magnetic, {
        x: q * v.y * bz,
        y: -q * v.x * bz,
        z: 0,
      });
    }
  }

  // 2. Environment Regions — vacuum smoothly blends suppression factor ∈ [0, 1]
  let vacuumBlend = 0;
  let ambientTemp = 293.15;
  for (const { env, weight } of activeEnvs) {
    ambientTemp = finite(env.properties.temperature, ambientTemp);
    if (env.kind === "vacuum") {
      vacuumBlend = Math.max(vacuumBlend, weight);
    }
  }
  const mediumScale = 1 - vacuumBlend;

  if (mediumScale > 0.001) {
    const area = getCrossSectionArea(obj);
    const cd = Math.max(0.05, finite(obj.material.dragCoefficient, 0.5));
    const volume = getEffectiveBuoyancyVolume(obj);

    for (const { env, weight } of activeEnvs) {
      if (env.kind === "vacuum") continue;
      const effW = weight * mediumScale;

      if (env.properties.dragEnabled && env.properties.density > 0) {
        // Compute drag relative to THIS region's wind/flow velocity weighted smoothly!
        const wVel = sanitizeVec(env.properties.windVelocity);
        const vRel = subVec(v, wVel);
        const speedRel = vecMag(vRel);
        const kQuad = 0.5 * env.properties.density * cd * area * effW;
        const kLin =
          (env.kind === "water"
            ? Math.max(2.6, env.properties.viscosity * 2200)
            : env.kind === "wind"
              ? 0.25
              : 0.035) * effW;
        const rawCoeff = kQuad * speedRel + kLin;
        // Implicitly damped drag: unconditionally stable, zero oscillation or rebound!
        const effectiveCoeff = rawCoeff / (1 + (rawCoeff * stepDt) / m);
        drag = addVec(drag, scaleVec(vRel, -effectiveCoeff));
      }

      if (env.properties.buoyancyEnabled && env.properties.density > 0) {
        const fSub = env.kind === "water" ? weight : 1;
        if (env.kind === "water") {
          submergedFraction = Math.max(submergedFraction, fSub);
        }
        const fBuoy = scaleVec(
          totalGravityAccel,
          -env.properties.density * volume * fSub * mediumScale
        );
        buoyancy = addVec(buoyancy, fBuoy);
      }
    }
  }

  drag = clampVecMag(drag, MAX_FORCE);
  buoyancy = clampVecMag(buoyancy, MAX_FORCE);

  // 3. Spring Constraints
  for (const cst of scene.constraints) {
    if (cst.targetObjectId !== obj.id) continue;
    const delta = subVec(obj.physics.position, cst.anchor);
    const dist = Math.max(1e-4, vecMag(delta));
    const dir = scaleVec(delta, 1 / dist);
    const stretch = clamp(dist - cst.restLength, -12, 12);
    const vDot = v.x * dir.x + v.y * dir.y;
    const forceMag = clamp(
      -cst.stiffness * stretch - cst.damping * vDot,
      -MAX_FORCE,
      MAX_FORCE
    );
    spring = addVec(spring, scaleVec(dir, forceMag));
  }

  let net = clampVecMag(
    addVec(
      addVec(addVec(gravity, drag), addVec(buoyancy, electric)),
      addVec(magnetic, spring)
    ),
    MAX_FORCE
  );

  // 4. Inclined Plane Contact Force (stable resting band — zero flicker)
  let onIncline = false;
  let isStaticHeld = false;
  const { hy } = getHalfExtents(obj);

  for (const other of scene.objects) {
    if (other.id === obj.id || other.geometry !== "wedge" || !other.visible) continue;
    const wg = getWedgeGeometry(other);
    const px = obj.physics.position.x;
    const py = obj.physics.position.y;
    if (px >= wg.xL - 0.04 && px <= wg.xR + 0.04) {
      const slopeY = wg.yTop + ((px - wg.xL) * (wg.yBot - wg.yTop)) / wg.w;
      const distNormal = (py - slopeY) * wg.ny;
      if (distNormal <= hy + 0.035 && distNormal >= hy - 0.14 && py >= wg.yBot - 0.06) {
        onIncline = true;
        const nMag = Math.max(0, -(net.x * wg.nx + net.y * wg.ny));
        normal = { x: wg.nx * nMag, y: wg.ny * nMag, z: 0 };
        const fParallel = net.x * wg.tx + net.y * wg.ty;
        const vParallel = v.x * wg.tx + v.y * wg.ty;
        const muS = Math.max(obj.material.frictionStatic, other.material.frictionStatic);
        const muK = Math.max(obj.material.frictionKinetic, other.material.frictionKinetic);
        if (Math.abs(vParallel) < SLEEP_SPEED && Math.abs(fParallel) <= muS * nMag) {
          isStaticHeld = true;
          friction = { x: -wg.tx * fParallel, y: -wg.ty * fParallel, z: 0 };
          net = { x: 0, y: 0, z: 0 };
        } else {
          const sign =
            Math.abs(vParallel) >= 0.02 ? Math.sign(vParallel) : Math.sign(fParallel);
          friction = { x: -wg.tx * sign * muK * nMag, y: -wg.ty * sign * muK * nMag, z: 0 };
          net = clampVecMag(addVec(addVec(net, normal), friction), MAX_FORCE);
        }
      }
    }
  }

  // Energies
  const speed = vecMag(v);
  const kineticEnergy = finite(0.5 * m * speed * speed);
  let potentialEnergy = finite(
    m * Math.abs(totalGravityAccel.y) * Math.max(0, obj.physics.position.y - scene.floorY)
  );
  for (const cst of scene.constraints) {
    if (cst.targetObjectId === obj.id) {
      const stretch = vecMag(subVec(obj.physics.position, cst.anchor)) - cst.restLength;
      potentialEnergy += finite(0.5 * cst.stiffness * stretch * stretch);
    }
  }

  return {
    gravity: sanitizeVec(gravity),
    drag: sanitizeVec(drag),
    buoyancy: sanitizeVec(buoyancy),
    electric: sanitizeVec(electric),
    magnetic: sanitizeVec(magnetic),
    spring: sanitizeVec(spring),
    normal: sanitizeVec(normal),
    friction: sanitizeVec(friction),
    net: sanitizeVec(net),
    activeEnvironments: activeEnvs.map((e) => e.env.name),
    activeFields: activeFields.map((f) => f.field.name),
    ambientTemperatureK: ambientTemp,
    kineticEnergy,
    potentialEnergy,
    submergedFraction,
    onIncline,
    isStaticHeld,
  };
}

function resolveDynamicPair(a: PhysicalObject, b: PhysicalObject) {
  const ea = getHalfExtents(a);
  const eb = getHalfExtents(b);
  const dx = b.physics.position.x - a.physics.position.x;
  const dy = b.physics.position.y - a.physics.position.y;

  let nx = 0;
  let ny = 0;
  let overlap = 0;

  if (ea.isRound && eb.isRound) {
    const dist = Math.hypot(dx, dy);
    const minDist = ea.r + eb.r;
    if (dist >= minDist) return;
    if (dist < 1e-4) {
      nx = 1;
      ny = 0;
      overlap = minDist * 0.5;
    } else {
      nx = dx / dist;
      ny = dy / dist;
      overlap = minDist - dist;
    }
  } else if (!ea.isRound && !eb.isRound) {
    const ox = ea.hx + eb.hx - Math.abs(dx);
    const oy = ea.hy + eb.hy - Math.abs(dy);
    if (ox <= 0 || oy <= 0) return;
    if (ox < oy) {
      nx = dx >= 0 ? 1 : -1;
      ny = 0;
      overlap = ox;
    } else {
      nx = 0;
      ny = dy >= 0 ? 1 : -1;
      overlap = oy;
    }
  } else {
    const circle = ea.isRound ? a : b;
    const box = ea.isRound ? b : a;
    const ec = ea.isRound ? ea : eb;
    const ebox = ea.isRound ? eb : ea;
    const cx = circle.physics.position.x - box.physics.position.x;
    const cy = circle.physics.position.y - box.physics.position.y;
    const closestX = clamp(cx, -ebox.hx, ebox.hx);
    const closestY = clamp(cy, -ebox.hy, ebox.hy);
    const rx = cx - closestX;
    const ry = cy - closestY;
    const dist = Math.hypot(rx, ry);
    if (dist >= ec.r) return;
    if (dist < 1e-4) {
      nx = 0;
      ny = cy >= 0 ? 1 : -1;
      overlap = ec.r;
    } else {
      nx = rx / dist;
      ny = ry / dist;
      overlap = ec.r - dist;
    }
    if (!ea.isRound) {
      nx = -nx;
      ny = -ny;
    }
  }

  const mA = Math.max(0.05, a.physics.mass);
  const mB = Math.max(0.05, b.physics.mass);
  const invA = 1 / mA;
  const invB = 1 / mB;
  const invSum = invA + invB;

  // Soft Baumgarte-style positional correction prevents snappy jitter
  const corr = Math.max(0, overlap - POS_SLOP) * 0.48;
  if (corr > 0) {
    a.physics.position.x -= nx * corr * (invA / invSum);
    a.physics.position.y -= ny * corr * (invA / invSum);
    b.physics.position.x += nx * corr * (invB / invSum);
    b.physics.position.y += ny * corr * (invB / invSum);
  }

  const rvx = b.physics.velocity.x - a.physics.velocity.x;
  const rvy = b.physics.velocity.y - a.physics.velocity.y;
  const velAlong = rvx * nx + rvy * ny;
  if (velAlong >= 0) return;

  const rawE = Math.min(a.material.restitution, b.material.restitution);
  const e = Math.abs(velAlong) < REST_VEL_THRESHOLD ? 0 : rawE;
  const j = (-(1 + e) * velAlong) / invSum;

  a.physics.velocity.x -= j * invA * nx;
  a.physics.velocity.y -= j * invA * ny;
  b.physics.velocity.x += j * invB * nx;
  b.physics.velocity.y += j * invB * ny;
}

function resolveStaticPlane(obj: PhysicalObject, plane: PhysicalObject) {
  const eo = getHalfExtents(obj);
  const ep = getHalfExtents(plane);
  const dx = obj.physics.position.x - plane.transform.position.x;
  const dy = obj.physics.position.y - plane.transform.position.y;
  const ox = eo.hx + ep.hx - Math.abs(dx);
  const oy = eo.hy + ep.hy - Math.abs(dy);
  if (ox <= 0 || oy <= 0) return;

  if (oy <= ox) {
    const sign = dy >= 0 ? 1 : -1;
    obj.physics.position.y += sign * oy;
    if (sign * obj.physics.velocity.y < 0) {
      const e =
        Math.abs(obj.physics.velocity.y) < REST_VEL_THRESHOLD
          ? 0
          : Math.min(obj.material.restitution, plane.material.restitution);
      obj.physics.velocity.y = -obj.physics.velocity.y * e;
    }
    if (sign > 0) obj.physics.velocity.x *= 0.96;
  } else {
    const sign = dx >= 0 ? 1 : -1;
    obj.physics.position.x += sign * ox;
    if (sign * obj.physics.velocity.x < 0) {
      obj.physics.velocity.x =
        -obj.physics.velocity.x *
        Math.min(obj.material.restitution, plane.material.restitution);
    }
  }
}

/**
 * Advances scene IN-PLACE by a single fixed substep dt (recommended 1/120 s).
 * Zero allocations of scene JSON — built for locked 60–120 FPS animation.
 */
export function stepSceneFixed(
  scene: ExperimentScene,
  h: number,
  draggedObjectId: string | null = null
): Record<string, ForceBreakdown> {
  const latestForces: Record<string, ForceBreakdown> = {};

  for (const obj of scene.objects) {
    if (!obj.visible || !obj.physics.enabled || obj.physics.isStatic) continue;
    if (obj.id === draggedObjectId) {
      obj.physics.velocity.x = 0;
      obj.physics.velocity.y = 0;
      obj.physics.acceleration.x = 0;
      obj.physics.acceleration.y = 0;
      continue;
    }

    const fb = computeObjectForces(obj, scene, h);
    latestForces[obj.id] = fb;
    const m = Math.max(0.05, finite(obj.physics.mass, 1));

    if (fb.isStaticHeld) {
      obj.physics.acceleration.x = 0;
      obj.physics.acceleration.y = 0;
      obj.physics.velocity.x = 0;
      obj.physics.velocity.y = 0;
      continue;
    }

    const acc = clampVecMag(scaleVec(fb.net, 1 / m), MAX_ACCEL);
    obj.physics.acceleration = acc;

    const nextVel = clampVecMag(addVec(obj.physics.velocity, scaleVec(acc, h)), MAX_SPEED);
    obj.physics.velocity = nextVel;
    obj.physics.position.x = finite(obj.physics.position.x + nextVel.x * h);
    obj.physics.position.y = finite(obj.physics.position.y + nextVel.y * h);

    // Simplified thermal drift
    const activeEnvs = getOverlappingEnvironments(obj, scene.environments);
    if (activeEnvs.length > 0) {
      const top = activeEnvs[activeEnvs.length - 1];
      if (top.env.kind !== "vacuum") {
        const k = clamp(top.env.properties.heatTransferCoeff * top.weight, 0, 2);
        obj.physics.currentTemp = finite(
          obj.physics.currentTemp + (top.env.properties.temperature - obj.physics.currentTemp) * k * h,
          293.15
        );
      }
    }

    const ext = getHalfExtents(obj);
    let touchingIncline = false;

    for (const other of scene.objects) {
      if (other.id === obj.id || !other.visible) continue;
      if (other.geometry === "plane" && other.physics.isStatic) {
        resolveStaticPlane(obj, other);
        continue;
      }
      if (other.geometry !== "wedge") continue;
      const wg = getWedgeGeometry(other);
      const px = obj.physics.position.x;
      const py = obj.physics.position.y;
      if (px >= wg.xL - 0.04 && px <= wg.xR + 0.04) {
        const slopeY = wg.yTop + ((px - wg.xL) * (wg.yBot - wg.yTop)) / wg.w;
        const distNormal = (py - slopeY) * wg.ny;
        if (distNormal < ext.hy && py >= wg.yBot - 0.08) {
          touchingIncline = true;
          const push = ext.hy - distNormal;
          if (push > POS_SLOP * 0.5) {
            obj.physics.position.x += wg.nx * push;
            obj.physics.position.y += wg.ny * push;
          }
          const vn = obj.physics.velocity.x * wg.nx + obj.physics.velocity.y * wg.ny;
          if (vn < 0) {
            const e =
              Math.abs(vn) < REST_VEL_THRESHOLD
                ? 0
                : Math.min(obj.material.restitution, other.material.restitution);
            obj.physics.velocity.x -= (1 + e) * vn * wg.nx;
            obj.physics.velocity.y -= (1 + e) * vn * wg.ny;
          }
          // Smooth rotation interpolation (never snaps)
          obj.physics.rotationDeg.z += (-wg.angleDeg - obj.physics.rotationDeg.z) * 0.25;
        }
      }
    }

    // Floor contact & gentle sleep
    if (obj.physics.position.y - ext.hy < scene.floorY) {
      obj.physics.position.y = scene.floorY + ext.hy;
      if (obj.physics.velocity.y < 0) {
        const e =
          Math.abs(obj.physics.velocity.y) < REST_VEL_THRESHOLD
            ? 0
            : obj.material.restitution;
        obj.physics.velocity.y = -obj.physics.velocity.y * e;
        if (e === 0) obj.physics.velocity.y = 0;
      }
      if (!touchingIncline && !fb.onIncline) {
        obj.physics.rotationDeg.z *= 0.88;
        if (Math.abs(obj.physics.rotationDeg.z) < 0.2) obj.physics.rotationDeg.z = 0;
      }
      obj.physics.velocity.x *= Math.max(0, 1 - obj.material.frictionKinetic * 4.5 * h);
      if (Math.abs(obj.physics.velocity.x) < SLEEP_SPEED * 0.7) {
        obj.physics.velocity.x = 0;
      }
    }

    // Walls & ceiling
    const [minX, maxX] = scene.worldBoundsX;
    if (obj.physics.position.x - ext.hx < minX) {
      obj.physics.position.x = minX + ext.hx;
      if (obj.physics.velocity.x < 0) {
        const e = Math.abs(obj.physics.velocity.x) < REST_VEL_THRESHOLD ? 0 : obj.material.restitution;
        obj.physics.velocity.x = -obj.physics.velocity.x * e;
      }
    } else if (obj.physics.position.x + ext.hx > maxX) {
      obj.physics.position.x = maxX - ext.hx;
      if (obj.physics.velocity.x > 0) {
        const e = Math.abs(obj.physics.velocity.x) < REST_VEL_THRESHOLD ? 0 : obj.material.restitution;
        obj.physics.velocity.x = -obj.physics.velocity.x * e;
      }
    }
    if (obj.physics.position.y + ext.hy > 8.4) {
      obj.physics.position.y = 8.4 - ext.hy;
      if (obj.physics.velocity.y > 0) {
        const e = Math.abs(obj.physics.velocity.y) < REST_VEL_THRESHOLD ? 0 : obj.material.restitution;
        obj.physics.velocity.y = -obj.physics.velocity.y * e;
      }
    }

    obj.physics.position.x = clamp(obj.physics.position.x, minX - 1, maxX + 1);
    obj.physics.position.y = clamp(obj.physics.position.y, scene.floorY, 9.5);
    obj.physics.position.z = 0;
    obj.physics.velocity = clampVecMag(obj.physics.velocity, MAX_SPEED);
  }

  // Dynamic-dynamic collision pass
  const dyn = scene.objects.filter(
    (o) =>
      o.visible &&
      o.previewSimulated &&
      o.physics.enabled &&
      !o.physics.isStatic &&
      o.id !== draggedObjectId
  );
  for (let i = 0; i < dyn.length; i++) {
    for (let j = i + 1; j < dyn.length; j++) {
      resolveDynamicPair(dyn[i], dyn[j]);
    }
  }

  for (const obj of scene.objects) {
    if (!latestForces[obj.id]) {
      latestForces[obj.id] = computeObjectForces(obj, scene, h);
    }
  }
  return latestForces;
}

/** Convenience wrapper used by Step button and headless stress test */
export function stepScenePhysics(
  scene: ExperimentScene,
  dt: number,
  draggedObjectId: string | null = null
): Record<string, ForceBreakdown> {
  const clamped = clamp(dt, 0, 0.05);
  const substeps = Math.max(1, Math.ceil(clamped / (1 / 120)));
  const h = clamped / substeps;
  let latest: Record<string, ForceBreakdown> = {};
  for (let s = 0; s < substeps; s++) {
    latest = stepSceneFixed(scene, h, draggedObjectId);
  }
  return latest;
}

export function resetScenePositions(scene: ExperimentScene): void {
  for (const obj of scene.objects) {
    obj.physics.position = sanitizeVec(obj.transform.position);
    obj.physics.velocity = sanitizeVec(obj.physics.initialVelocity);
    obj.physics.acceleration = { x: 0, y: 0, z: 0 };
    obj.physics.rotationDeg = sanitizeVec(obj.transform.rotationDeg);
    obj.physics.currentTemp = finite(obj.physics.temperature, 293.15);
  }
}
