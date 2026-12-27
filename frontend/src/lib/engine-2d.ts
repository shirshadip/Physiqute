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

function pointInBox2D(p: Vec3, center: Vec3, size: Vec3): boolean {
  return (
    Math.abs(p.x - center.x) <= size.x / 2 &&
    Math.abs(p.y - center.y) <= size.y / 2
  );
}

function getEffectiveRadius(obj: PhysicalObject): number {
  if (obj.dimensions.radius) return obj.dimensions.radius * obj.transform.scale.x;
  return Math.max(obj.dimensions.width, obj.dimensions.height) * 0.5 * obj.transform.scale.x;
}

function getCrossSectionArea(obj: PhysicalObject): number {
  const r = getEffectiveRadius(obj);
  if (obj.geometry === "sphere" || obj.geometry === "charge" || obj.geometry === "torus") {
    return Math.PI * r * r;
  }
  return obj.dimensions.width * obj.dimensions.depth;
}

function getObjectVolume(obj: PhysicalObject): number {
  const r = getEffectiveRadius(obj);
  if (obj.geometry === "sphere" || obj.geometry === "charge") {
    return (4 / 3) * Math.PI * r * r * r;
  }
  // Use slightly scaled box volume for clear classroom buoyancy behavior
  return (
    obj.dimensions.width *
    obj.dimensions.height *
    obj.dimensions.depth *
    obj.transform.scale.x *
    obj.transform.scale.y *
    obj.transform.scale.z
  );
}

function computeSubmergedFraction(obj: PhysicalObject, env: EnvironmentRegion): number {
  const halfH = obj.dimensions.radius ?? obj.dimensions.height / 2;
  const objBottom = obj.physics.position.y - halfH;
  const objTop = obj.physics.position.y + halfH;
  const envBottom = env.center.y - env.size.y / 2;
  const envTop = env.center.y + env.size.y / 2;

  const overlapX =
    Math.abs(obj.physics.position.x - env.center.x) <=
    env.size.x / 2 + (obj.dimensions.radius ?? obj.dimensions.width / 2);
  if (!overlapX) return 0;

  const overlapY = Math.max(0, Math.min(objTop, envTop) - Math.max(objBottom, envBottom));
  return Math.max(0, Math.min(1, overlapY / Math.max(0.01, objTop - objBottom)));
}

/**
 * Returns the inclined wedge top slope geometry in world XY space.
 * Triangle vertices: top-left (xL, yTop), bottom-left (xL, yBot), bottom-right (xR, yBot).
 */
export function getWedgeGeometry(wedge: PhysicalObject) {
  const w = wedge.dimensions.width;
  const angleDeg = Math.max(5, Math.min(75, wedge.dimensions.angleDeg ?? 30));
  const rad = (angleDeg * Math.PI) / 180;
  const h = Math.min(5.2, Math.tan(rad) * w);
  const actualW = h / Math.max(0.01, Math.tan(rad));
  const yBot = Math.max(0, wedge.transform.position.y - h / 2);
  const yTop = yBot + h;
  const xL = wedge.transform.position.x - actualW / 2;
  const xR = wedge.transform.position.x + actualW / 2;
  const len = Math.hypot(actualW, h);
  const tx = (xR - xL) / len; // tangent pointing down-right
  const ty = (yBot - yTop) / len;
  const nx = -ty; // outward normal pointing up-right
  const ny = tx;
  return { xL, xR, yBot, yTop, w: actualW, h, len, angleDeg, rad, tx, ty, nx, ny };
}

export function getOverlappingEnvironments(
  obj: PhysicalObject,
  environments: EnvironmentRegion[]
): EnvironmentRegion[] {
  return environments
    .filter((e) => e.visible && pointInBox2D(obj.physics.position, e.center, e.size))
    .sort((a, b) => a.priority - b.priority);
}

export function getOverlappingFields(
  obj: PhysicalObject,
  fields: PhysicalField[]
): PhysicalField[] {
  return fields.filter(
    (f) => f.enabled && (f.isGlobal || pointInBox2D(obj.physics.position, f.center, f.size))
  );
}

export function computeObjectForces(
  obj: PhysicalObject,
  scene: ExperimentScene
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

  const m = Math.max(0.05, obj.physics.mass);

  // 1. Physical Fields
  for (const field of activeFields) {
    if (field.kind === "gravity") {
      totalGravityAccel = addVec(totalGravityAccel, field.vector);
      gravity = addVec(gravity, scaleVec(field.vector, m));
    } else if (field.kind === "electric") {
      electric = addVec(electric, scaleVec(field.vector, obj.physics.charge));
    } else if (field.kind === "magnetic") {
      // Lorentz F = q (v x B), with B = (0, 0, Bz) in XY slice
      const bz = field.vector.z;
      magnetic = addVec(magnetic, {
        x: obj.physics.charge * obj.physics.velocity.y * bz,
        y: -obj.physics.charge * obj.physics.velocity.x * bz,
        z: 0,
      });
    }
  }

  // 2. Environment Regions (Vacuum suppresses lower-priority fluid drag/buoyancy)
  const hasVacuum = activeEnvs.some((e) => e.kind === "vacuum");
  const area = getCrossSectionArea(obj);
  const volume = getObjectVolume(obj);
  let ambientTemp = 293.15;

  if (activeEnvs.length > 0) {
    // Highest-priority region defines ambient temp
    ambientTemp = activeEnvs[activeEnvs.length - 1].properties.temperature;
  }

  if (!hasVacuum) {
    // Determine effective wind velocity (sum contributions from overlapping wind/air regions)
    let windVel: Vec3 = { ...zero };
    for (const env of activeEnvs) {
      if (env.kind === "wind" || env.kind === "air" || env.kind === "thermal") {
        windVel = addVec(windVel, env.properties.windVelocity);
      }
    }

    for (const env of activeEnvs) {
      if (env.properties.dragEnabled && env.properties.density > 0) {
        const vRel = subVec(obj.physics.velocity, windVel);
        const speed = vecMag(vRel);
        // Quadratic aerodynamic/hydrodynamic drag + small Stokes linear term for stability
        const quadCoeff = 0.5 * env.properties.density * obj.material.dragCoefficient * area;
        const linCoeff = env.kind === "water" ? Math.max(0.8, env.properties.viscosity * 1800) : 0.02;
        const envDrag = scaleVec(vRel, -(quadCoeff * speed + linCoeff));
        drag = addVec(drag, envDrag);
      }
      if (env.properties.buoyancyEnabled && env.properties.density > 0) {
        const fSub = computeSubmergedFraction(obj, env);
        if (fSub > 0) {
          submergedFraction = Math.max(submergedFraction, fSub);
          // Archimedes buoyancy opposes gravity vector
          const fBuoy = scaleVec(totalGravityAccel, -env.properties.density * volume * fSub);
          buoyancy = addVec(buoyancy, fBuoy);
        }
      }
    }
  }

  // 3. Spring Constraints
  for (const cst of scene.constraints) {
    if (cst.targetObjectId !== obj.id) continue;
    const delta = subVec(obj.physics.position, cst.anchor);
    const dist = Math.max(1e-5, vecMag(delta));
    const dir = scaleVec(delta, 1 / dist);
    const stretch = dist - cst.restLength;
    const vDot =
      obj.physics.velocity.x * dir.x +
      obj.physics.velocity.y * dir.y +
      obj.physics.velocity.z * dir.z;
    const forceMag = -cst.stiffness * stretch - cst.damping * vDot;
    spring = addVec(spring, scaleVec(dir, forceMag));
  }

  let net = addVec(
    addVec(addVec(gravity, drag), addVec(buoyancy, electric)),
    addVec(magnetic, spring)
  );

  // 4. Check Inclined Plane Contact Force Preview (read-only breakdown)
  let onIncline = false;
  let isStaticHeld = false;
  const halfH = obj.dimensions.radius ?? obj.dimensions.height / 2;

  for (const other of scene.objects) {
    if (other.id === obj.id || other.geometry !== "wedge" || !other.visible) continue;
    const wg = getWedgeGeometry(other);
    const px = obj.physics.position.x;
    const py = obj.physics.position.y;
    if (px >= wg.xL - 0.1 && px <= wg.xR + 0.1) {
      const slopeY = wg.yTop + (px - wg.xL) * (wg.yBot - wg.yTop) / wg.w;
      const distNormal = (py - slopeY) * wg.ny;
      if (Math.abs(distNormal - halfH) < 0.16 && py >= wg.yBot - 0.1) {
        onIncline = true;
        const nMag = Math.max(0, -(net.x * wg.nx + net.y * wg.ny));
        normal = { x: wg.nx * nMag, y: wg.ny * nMag, z: 0 };
        const fParallel = net.x * wg.tx + net.y * wg.ty;
        const vParallel = obj.physics.velocity.x * wg.tx + obj.physics.velocity.y * wg.ty;
        const muS = Math.max(obj.material.frictionStatic, other.material.frictionStatic);
        const muK = Math.max(obj.material.frictionKinetic, other.material.frictionKinetic);
        if (Math.abs(vParallel) < 0.04 && Math.abs(fParallel) <= muS * nMag) {
          isStaticHeld = true;
          friction = { x: -wg.tx * fParallel, y: -wg.ty * fParallel, z: 0 };
          net = { x: 0, y: 0, z: 0 };
        } else {
          const sign = Math.abs(vParallel) >= 0.02 ? Math.sign(vParallel) : Math.sign(fParallel);
          friction = { x: -wg.tx * sign * muK * nMag, y: -wg.ty * sign * muK * nMag, z: 0 };
          net = addVec(addVec(net, normal), friction);
        }
      }
    }
  }

  // Energies
  const speed = vecMag(obj.physics.velocity);
  const kineticEnergy = 0.5 * m * speed * speed;
  let potentialEnergy = m * Math.abs(totalGravityAccel.y) * Math.max(0, obj.physics.position.y - scene.floorY);
  for (const cst of scene.constraints) {
    if (cst.targetObjectId === obj.id) {
      const stretch = vecMag(subVec(obj.physics.position, cst.anchor)) - cst.restLength;
      potentialEnergy += 0.5 * cst.stiffness * stretch * stretch;
    }
  }

  return {
    gravity,
    drag,
    buoyancy,
    electric,
    magnetic,
    spring,
    normal,
    friction,
    net,
    activeEnvironments: activeEnvs.map((e) => e.name),
    activeFields: activeFields.map((f) => f.name),
    ambientTemperatureK: ambientTemp,
    kineticEnergy,
    potentialEnergy,
    submergedFraction,
    onIncline,
    isStaticHeld,
  };
}

/**
 * Advances the entire shared scene by dt seconds using sub-stepped semi-implicit Euler.
 * Mutates a cloned/working scene cleanly and returns force breakdowns.
 */
export function stepScenePhysics(
  scene: ExperimentScene,
  dt: number
): Record<string, ForceBreakdown> {
  const substeps = 4;
  const h = Math.min(0.05, dt) / substeps;
  const latestForces: Record<string, ForceBreakdown> = {};

  for (let s = 0; s < substeps; s++) {
    for (const obj of scene.objects) {
      if (!obj.visible || !obj.physics.enabled || obj.physics.isStatic) continue;

      const fb = computeObjectForces(obj, scene);
      latestForces[obj.id] = fb;
      const m = Math.max(0.05, obj.physics.mass);

      if (fb.isStaticHeld) {
        obj.physics.acceleration = { x: 0, y: 0, z: 0 };
        obj.physics.velocity = { x: 0, y: 0, z: 0 };
        continue;
      }

      const acc: Vec3 = scaleVec(fb.net, 1 / m);
      obj.physics.acceleration = acc;
      obj.physics.velocity = addVec(obj.physics.velocity, scaleVec(acc, h));
      obj.physics.position = addVec(obj.physics.position, scaleVec(obj.physics.velocity, h));

      // Simplified Newtonian heating/cooling toward overlapping environment temperature
      const activeEnvs = getOverlappingEnvironments(obj, scene.environments);
      if (activeEnvs.length > 0) {
        const topEnv = activeEnvs[activeEnvs.length - 1];
        if (topEnv.kind !== "vacuum") {
          const k = topEnv.properties.heatTransferCoeff;
          obj.physics.currentTemp += (topEnv.properties.temperature - obj.physics.currentTemp) * k * h;
        }
      }

      const halfH = obj.dimensions.radius ?? obj.dimensions.height / 2;
      const halfW = obj.dimensions.radius ?? obj.dimensions.width / 2;

      // Collide with inclined plane wedges
      for (const other of scene.objects) {
        if (other.id === obj.id || other.geometry !== "wedge" || !other.visible) continue;
        const wg = getWedgeGeometry(other);
        const px = obj.physics.position.x;
        const py = obj.physics.position.y;
        if (px >= wg.xL - 0.1 && px <= wg.xR + 0.1) {
          const slopeY = wg.yTop + (px - wg.xL) * (wg.yBot - wg.yTop) / wg.w;
          const distNormal = (py - slopeY) * wg.ny;
          if (distNormal < halfH && py >= wg.yBot - 0.15) {
            const push = halfH - distNormal;
            obj.physics.position.x += wg.nx * push;
            obj.physics.position.y += wg.ny * push;
            const vn = obj.physics.velocity.x * wg.nx + obj.physics.velocity.y * wg.ny;
            if (vn < 0) {
              const e = Math.min(obj.material.restitution, other.material.restitution);
              obj.physics.velocity.x -= (1 + e) * vn * wg.nx;
              obj.physics.velocity.y -= (1 + e) * vn * wg.ny;
            }
            obj.physics.rotationDeg.z = -wg.angleDeg;
          }
        }
      }

      // Floor collision
      if (obj.physics.position.y - halfH < scene.floorY) {
        obj.physics.position.y = scene.floorY + halfH;
        if (obj.physics.velocity.y < 0) {
          obj.physics.velocity.y = -obj.physics.velocity.y * obj.material.restitution;
          if (Math.abs(obj.physics.velocity.y) < 0.15) obj.physics.velocity.y = 0;
        }
        // Floor sliding friction
        obj.physics.velocity.x *= Math.max(0, 1 - obj.material.frictionKinetic * 4 * h);
        if (Math.abs(obj.physics.velocity.x) < 0.02) obj.physics.velocity.x = 0;
      }

      // Ceiling & wall bounds
      const [minX, maxX] = scene.worldBoundsX;
      if (obj.physics.position.x - halfW < minX) {
        obj.physics.position.x = minX + halfW;
        if (obj.physics.velocity.x < 0) obj.physics.velocity.x *= -obj.material.restitution;
      } else if (obj.physics.position.x + halfW > maxX) {
        obj.physics.position.x = maxX - halfW;
        if (obj.physics.velocity.x > 0) obj.physics.velocity.x *= -obj.material.restitution;
      }
      if (obj.physics.position.y + halfH > 8.4) {
        obj.physics.position.y = 8.4 - halfH;
        if (obj.physics.velocity.y > 0) obj.physics.velocity.y *= -obj.material.restitution;
      }
    }

    // Dynamic sphere-sphere collisions
    const dyn = scene.objects.filter(
      (o) => o.visible && o.physics.enabled && !o.physics.isStatic
    );
    for (let i = 0; i < dyn.length; i++) {
      for (let j = i + 1; j < dyn.length; j++) {
        const a = dyn[i];
        const b = dyn[j];
        const dx = b.physics.position.x - a.physics.position.x;
        const dy = b.physics.position.y - a.physics.position.y;
        const dist = Math.hypot(dx, dy);
        const minDist = getEffectiveRadius(a) * 0.92 + getEffectiveRadius(b) * 0.92;
        if (dist > 1e-4 && dist < minDist) {
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = minDist - dist;
          const totalM = a.physics.mass + b.physics.mass;
          a.physics.position.x -= nx * overlap * (b.physics.mass / totalM);
          a.physics.position.y -= ny * overlap * (b.physics.mass / totalM);
          b.physics.position.x += nx * overlap * (a.physics.mass / totalM);
          b.physics.position.y += ny * overlap * (a.physics.mass / totalM);

          const rvx = b.physics.velocity.x - a.physics.velocity.x;
          const rvy = b.physics.velocity.y - a.physics.velocity.y;
          const velAlong = rvx * nx + rvy * ny;
          if (velAlong < 0) {
            const e = Math.min(a.material.restitution, b.material.restitution);
            const jImp = (-(1 + e) * velAlong) / (1 / a.physics.mass + 1 / b.physics.mass);
            a.physics.velocity.x -= (jImp / a.physics.mass) * nx;
            a.physics.velocity.y -= (jImp / a.physics.mass) * ny;
            b.physics.velocity.x += (jImp / b.physics.mass) * nx;
            b.physics.velocity.y += (jImp / b.physics.mass) * ny;
          }
        }
      }
    }
  }

  // Ensure forces computed even for static objects (for inspection)
  for (const obj of scene.objects) {
    if (!latestForces[obj.id]) {
      latestForces[obj.id] = computeObjectForces(obj, scene);
    }
  }
  return latestForces;
}

export function resetScenePositions(scene: ExperimentScene): void {
  for (const obj of scene.objects) {
    obj.physics.position = { ...obj.transform.position };
    obj.physics.velocity = { ...obj.physics.initialVelocity };
    obj.physics.acceleration = { x: 0, y: 0, z: 0 };
    obj.physics.rotationDeg = { ...obj.transform.rotationDeg };
    obj.physics.currentTemp = obj.physics.temperature;
  }
}
