/**
 * Real Rapier 3D WASM Physics Adapter (@dimforge/rapier3d-compat, Apache-2.0).
 *
 * Bridges Physiqute's platform-independent 3D ExperimentScene (physical objects,
 * imported 3D assets, multi-collider definitions, feathered environment regions,
 * physical fields, and constraints) into Rapier's rigid-body, collider, and contact solver.
 */

import RAPIER from "@dimforge/rapier3d-compat";
import type { ExtractedColliderGeometry } from "@/lib/assetLoader";
import type {
  BodyType,
  ColliderConfig,
  ExperimentScene,
  ForceBreakdown,
  PhysicalObject,
  Vec3,
} from "@/lib/scene-types";
import { computeLorentzForce } from "../core/fields3d";

let rapierInitPromise: Promise<typeof RAPIER> | null = null;

export function ensureRapierInit(): Promise<typeof RAPIER> {
  if (!rapierInitPromise) {
    rapierInitPromise = RAPIER.init().then(() => RAPIER);
  }
  return rapierInitPromise;
}

function clamp(v: number, min: number, max: number): number {
  return Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : min;
}

function eulerDegToQuat(deg: Vec3): { x: number; y: number; z: number; w: number } {
  const rx = (deg.x * Math.PI) / 180;
  const ry = (deg.y * Math.PI) / 180;
  const rz = (deg.z * Math.PI) / 180;
  const cx = Math.cos(rx * 0.5), sxq = Math.sin(rx * 0.5);
  const cy = Math.cos(ry * 0.5), syq = Math.sin(ry * 0.5);
  const cz = Math.cos(rz * 0.5), szq = Math.sin(rz * 0.5);
  return {
    x: sxq * cy * cz + cx * syq * szq,
    y: cx * syq * cz - sxq * cy * szq,
    z: cx * cy * szq + sxq * syq * cz,
    w: cx * cy * cz - sxq * syq * szq,
  };
}

function packInteractionGroups(membership: number, filter: number): number {
  return ((membership & 0xffff) << 16) | (filter & 0xffff);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  if (edge0 < edge1) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }
  const t = clamp((edge0 - x) / (edge0 - edge1), 0, 1);
  return t * t * (3 - 2 * t);
}

function regionWeight3D(p: Vec3, center: Vec3, size: Vec3, feather = 0.6): number {
  const hx = Math.max(0.1, size.x * 0.5);
  const hy = Math.max(0.1, size.y * 0.5);
  const hz = Math.max(0.1, size.z * 0.5);
  const dx = Math.abs(p.x - center.x);
  const dy = Math.abs(p.y - center.y);
  const dz = Math.abs(p.z - center.z);
  if (dx >= hx || dy >= hy || dz >= hz) return 0;
  const fx = Math.min(feather, hx * 0.45);
  const fy = Math.min(feather, hy * 0.45);
  const fz = Math.min(feather, hz * 0.45);
  return (
    smoothstep(hx, hx - fx, dx) *
    smoothstep(hy, hy - fy, dy) *
    smoothstep(hz, hz - fz, dz)
  );
}

export interface RapierBodyTransform {
  position: Vec3;
  quaternion: { x: number; y: number; z: number; w: number };
  linvel: Vec3;
  angvel: Vec3;
}

export interface LiveContactPoint {
  point: Vec3;
  normal: Vec3;
  a: string;
  b: string;
}

export class RapierPhysicsWorld3D {
  private readonly R: typeof RAPIER;
  readonly world: RAPIER.World;
  readonly eventQueue: RAPIER.EventQueue;
  private readonly bodyMap = new Map<string, RAPIER.RigidBody>();
  private readonly colliderToObjId = new Map<number, string>();
  private readonly assetGeomMap = new Map<string, ExtractedColliderGeometry>();
  private readonly lastCollisionContacts: Array<{ a: string; b: string }> = [];
  private readonly liveContactPoints: LiveContactPoint[] = [];
  private floorBody: RAPIER.RigidBody;
  time = 0;

  constructor(R: typeof RAPIER, gravity: Vec3 = { x: 0, y: -9.81, z: 0 }) {
    this.R = R;
    this.world = new R.World({ x: gravity.x, y: gravity.y, z: gravity.z });
    this.eventQueue = new R.EventQueue(true);

    // Infinite/large lab floor collider at y = 0
    const floorDesc = R.RigidBodyDesc.fixed().setTranslation(0, -0.25, 0);
    this.floorBody = this.world.createRigidBody(floorDesc);
    const floorCol = R.ColliderDesc.cuboid(25, 0.25, 25)
      .setFriction(0.6)
      .setRestitution(0.35);
    this.world.createCollider(floorCol, this.floorBody);
  }

  /** Register extracted vertex/hull geometry for an imported 3D asset ID. */
  registerAssetGeometry(assetId: string, geom: ExtractedColliderGeometry): void {
    this.assetGeomMap.set(assetId, geom);
  }

  /** Resolve effective body type preserving backward compatibility with `isStatic`. */
  private resolveBodyType(obj: PhysicalObject): BodyType {
    if (!obj.physics.enabled || obj.geometry === "wedge" || obj.geometry === "plane") {
      return "static";
    }
    if (obj.physics.bodyType) return obj.physics.bodyType;
    return obj.physics.isStatic ? "static" : "dynamic";
  }

  /** Synchronizes/rebuilds Rapier bodies from an ExperimentScene snapshot. */
  syncFromScene(scene: ExperimentScene): void {
    for (const body of this.bodyMap.values()) {
      this.world.removeRigidBody(body);
    }
    this.bodyMap.clear();
    this.colliderToObjId.clear();
    this.floorBody.setTranslation({ x: 0, y: scene.floorY - 0.25, z: 0 }, true);

    // We apply spatially queried forces per body so disable built-in global gravity
    this.world.gravity = { x: 0, y: 0, z: 0 };

    for (const obj of scene.objects) {
      if (!obj.visible) continue;
      this.addObject(obj);
    }
    this.time = 0;
  }

  private buildColliderDesc(
    obj: PhysicalObject,
    cfg: ColliderConfig | null,
    bodyType: BodyType,
    sx: number,
    sy: number,
    sz: number
  ): RAPIER.ColliderDesc {
    const R = this.R;
    const assetGeom = obj.asset ? this.assetGeomMap.get(obj.asset.assetId) : undefined;
    let colDesc: RAPIER.ColliderDesc | null = null;

    const shape = cfg?.shape ?? "auto";
    if (shape === "sphere") {
      const r = Math.max(0.05, (cfg?.radius ?? obj.dimensions.radius ?? obj.dimensions.width * 0.5) * Math.max(sx, sy, sz));
      colDesc = R.ColliderDesc.ball(r);
    } else if (shape === "box") {
      const bw = cfg?.size?.x ?? obj.dimensions.width;
      const bh = cfg?.size?.y ?? obj.dimensions.height;
      const bd = cfg?.size?.z ?? obj.dimensions.depth;
      colDesc = R.ColliderDesc.cuboid(
        Math.max(0.05, bw * 0.5 * sx),
        Math.max(0.05, bh * 0.5 * sy),
        Math.max(0.05, bd * 0.5 * sz)
      );
    } else if (shape === "capsule") {
      const r = Math.max(0.05, (cfg?.radius ?? Math.min(obj.dimensions.width, obj.dimensions.depth) * 0.5) * Math.max(sx, sz));
      const hh = Math.max(0.05, (cfg?.halfHeight ?? Math.max(0.05, (obj.dimensions.height * 0.5) - r)) * sy);
      colDesc = R.ColliderDesc.capsule(hh, r);
    } else if (shape === "cylinder") {
      const r = Math.max(0.05, (cfg?.radius ?? Math.max(obj.dimensions.width, obj.dimensions.depth) * 0.5) * Math.max(sx, sz));
      const hh = Math.max(0.05, (cfg?.halfHeight ?? obj.dimensions.height * 0.5) * sy);
      colDesc = R.ColliderDesc.cylinder(hh, r);
    } else if (shape === "convex_hull" && assetGeom && assetGeom.hullPoints.length >= 12) {
      const pts = new Float32Array(assetGeom.hullPoints.length);
      for (let i = 0; i < assetGeom.hullPoints.length; i += 3) {
        pts[i] = assetGeom.hullPoints[i] * sx;
        pts[i + 1] = assetGeom.hullPoints[i + 1] * sy;
        pts[i + 2] = assetGeom.hullPoints[i + 2] * sz;
      }
      colDesc = R.ColliderDesc.convexHull(pts);
    } else if (shape === "trimesh" && assetGeom && assetGeom.vertices.length >= 9 && assetGeom.indices.length >= 3) {
      // Safety rule: never attach raw trimesh to dynamic bodies; fall back to convex hull / box!
      if (bodyType === "static") {
        const verts = new Float32Array(assetGeom.vertices.length);
        for (let i = 0; i < assetGeom.vertices.length; i += 3) {
          verts[i] = assetGeom.vertices[i] * sx;
          verts[i + 1] = assetGeom.vertices[i + 1] * sy;
          verts[i + 2] = assetGeom.vertices[i + 2] * sz;
        }
        colDesc = R.ColliderDesc.trimesh(verts, assetGeom.indices);
      } else if (assetGeom.hullPoints.length >= 12) {
        const pts = new Float32Array(assetGeom.hullPoints.length);
        for (let i = 0; i < assetGeom.hullPoints.length; i += 3) {
          pts[i] = assetGeom.hullPoints[i] * sx;
          pts[i + 1] = assetGeom.hullPoints[i + 1] * sy;
          pts[i + 2] = assetGeom.hullPoints[i + 2] * sz;
        }
        colDesc = R.ColliderDesc.convexHull(pts);
      }
    }

    // Fallback: auto primitive geometry matching PhysicalObject.geometry
    if (!colDesc) {
      if (obj.geometry === "sphere" || obj.geometry === "charge") {
        const r = Math.max(0.08, (obj.dimensions.radius ?? obj.dimensions.width * 0.5) * Math.max(sx, sy, sz));
        colDesc = R.ColliderDesc.ball(r);
      } else if (obj.geometry === "cylinder") {
        colDesc = R.ColliderDesc.cylinder(Math.max(0.05, obj.dimensions.height * 0.5 * sy), Math.max(0.05, obj.dimensions.width * 0.5 * sx));
      } else if (obj.geometry === "cone") {
        colDesc = R.ColliderDesc.cone(Math.max(0.05, obj.dimensions.height * 0.5 * sy), Math.max(0.05, obj.dimensions.width * 0.5 * sx));
      } else if (obj.geometry === "capsule") {
        const r = Math.max(0.05, obj.dimensions.width * 0.35 * Math.max(sx, sz));
        const hh = Math.max(0.05, obj.dimensions.height * 0.35 * sy);
        colDesc = R.ColliderDesc.capsule(hh, r);
      } else if (obj.geometry === "torus") {
        colDesc = R.ColliderDesc.ball(Math.max(0.1, (obj.dimensions.radius ?? obj.dimensions.width * 0.5) * Math.max(sx, sy, sz)));
      } else if (obj.geometry === "wedge") {
        const w = obj.dimensions.width * sx;
        const angle = clamp(obj.dimensions.angleDeg ?? 30, 5, 75) * (Math.PI / 180);
        const h = Math.min(5.2, Math.tan(angle) * w);
        const d = Math.max(0.8, obj.dimensions.depth * sz) * 0.5;
        const hw = w * 0.5;
        const hh = h * 0.5;
        const verts = new Float32Array([
          -hw, -hh, -d,
           hw, -hh, -d,
          -hw,  hh, -d,
          -hw, -hh,  d,
           hw, -hh,  d,
          -hw,  hh,  d,
        ]);
        colDesc = R.ColliderDesc.convexHull(verts) ?? R.ColliderDesc.cuboid(hw, hh, d);
      } else {
        colDesc = R.ColliderDesc.cuboid(
          Math.max(0.05, obj.dimensions.width * 0.5 * sx),
          Math.max(0.05, obj.dimensions.height * 0.5 * sy),
          Math.max(0.05, obj.dimensions.depth * 0.5 * sz)
        );
      }
    }

    if (cfg) {
      colDesc.setTranslation(cfg.offset.x * sx, cfg.offset.y * sy, cfg.offset.z * sz);
      colDesc.setRotation(eulerDegToQuat(cfg.rotationDeg));
      colDesc.setCollisionGroups(packInteractionGroups(cfg.collisionGroup, cfg.collisionMask));
      colDesc.setSolverGroups(packInteractionGroups(cfg.solverGroup, cfg.solverMask));
      if (cfg.isSensor) colDesc.setSensor(true);
    }

    return colDesc
      .setFriction(clamp(obj.material.frictionKinetic, 0, 2))
      .setRestitution(clamp(obj.material.restitution, 0, 1))
      .setActiveEvents(R.ActiveEvents.COLLISION_EVENTS);
  }

  private addObject(obj: PhysicalObject): void {
    const R = this.R;
    const bodyType = this.resolveBodyType(obj);
    const sx = clamp(obj.transform.scale.x, 0.1, 25);
    const sy = clamp(obj.transform.scale.y, 0.1, 25);
    const sz = clamp(obj.transform.scale.z, 0.1, 25);

    let desc: RAPIER.RigidBodyDesc;
    if (bodyType === "static") {
      desc = R.RigidBodyDesc.fixed();
    } else if (bodyType === "kinematic_position") {
      desc = R.RigidBodyDesc.kinematicPositionBased();
    } else if (bodyType === "kinematic_velocity") {
      desc = R.RigidBodyDesc.kinematicVelocityBased();
    } else {
      const m = Math.max(0.05, obj.physics.mass);
      desc = R.RigidBodyDesc.dynamic()
        .setLinearDamping(clamp(obj.physics.linearDamping ?? 0.01, 0, 20))
        .setAngularDamping(clamp(obj.physics.angularDamping ?? 0.04, 0, 20))
        .setGravityScale(clamp(obj.physics.gravityScale ?? 1, -5, 5));

      if (obj.physics.centerOfMass) {
        const I = Math.max(0.02, (m * (sx * sx + sy * sy + sz * sz)) / 6);
        desc.setAdditionalMassProperties(
          m,
          obj.physics.centerOfMass,
          { x: I, y: I, z: I },
          { x: 0, y: 0, z: 0, w: 1 }
        );
      } else {
        desc.setAdditionalMass(m);
      }
    }

    desc.setTranslation(
      obj.transform.position.x,
      obj.transform.position.y,
      obj.transform.position.z
    );
    desc.setRotation(eulerDegToQuat(obj.transform.rotationDeg));

    if (bodyType !== "static") {
      desc.setLinvel(
        obj.physics.initialVelocity.x,
        obj.physics.initialVelocity.y,
        obj.physics.initialVelocity.z
      );
      if (obj.physics.angularVelocity) {
        desc.setAngvel(obj.physics.angularVelocity);
      }
    }

    if (bodyType === "dynamic") {
      if (obj.physics.canSleep === false) desc.setCanSleep(false);
    }

    const body = this.world.createRigidBody(desc);

    if (bodyType === "dynamic") {
      if (obj.physics.freezeTranslation) {
        const ft = obj.physics.freezeTranslation;
        body.setEnabledTranslations(!ft.x, !ft.y, !ft.z, true);
      }
      if (obj.physics.freezeRotation) {
        const fr = obj.physics.freezeRotation;
        body.setEnabledRotations(!fr.x, !fr.y, !fr.z, true);
      }
    }

    const configs = obj.colliders && obj.colliders.length > 0 ? obj.colliders : [null];
    for (const cfg of configs) {
      const colDesc = this.buildColliderDesc(obj, cfg, bodyType, sx, sy, sz);
      const collider = this.world.createCollider(colDesc, body);
      this.colliderToObjId.set(collider.handle, obj.id);
    }

    this.bodyMap.set(obj.id, body);
  }

  /** Direct transform update when user drags an object via gizmo/inspector. */
  setBodyTransform(id: string, pos: Vec3, rotOrZDeg: number | Vec3 = 0): void {
    const body = this.bodyMap.get(id);
    if (!body) return;
    body.setTranslation(pos, true);
    const deg: Vec3 = typeof rotOrZDeg === "number" ? { x: 0, y: 0, z: rotOrZDeg } : rotOrZDeg;
    body.setRotation(eulerDegToQuat(deg), true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    body.wakeUp();
  }

  applyImpulse(id: string, impulse: Vec3): void {
    const body = this.bodyMap.get(id);
    if (!body || !body.isDynamic()) return;
    body.applyImpulse(impulse, true);
  }

  applyTorqueImpulse(id: string, torqueImpulse: Vec3): void {
    const body = this.bodyMap.get(id);
    if (!body || !body.isDynamic()) return;
    body.applyTorqueImpulse(torqueImpulse, true);
  }

  setBodyVelocity(id: string, linvel: Vec3, angvel?: Vec3): void {
    const body = this.bodyMap.get(id);
    if (!body || body.isFixed()) return;
    body.setLinvel(linvel, true);
    if (angvel) body.setAngvel(angvel, true);
  }

  wakeUp(id: string): void {
    this.bodyMap.get(id)?.wakeUp();
  }

  /** Steps Rapier world by fixed dt, applying 3D environment regions, fields, springs, and continuous forces. */
  step(scene: ExperimentScene, dt: number): Record<string, ForceBreakdown> {
    const h = clamp(dt, 0.001, 0.033);
    this.world.timestep = h;
    const forces: Record<string, ForceBreakdown> = {};

    for (const obj of scene.objects) {
      const body = this.bodyMap.get(obj.id);
      if (!body || body.isFixed() || !body.isDynamic()) continue;

      body.resetForces(false);
      body.resetTorques(false);
      const t = body.translation();
      const v = body.linvel();
      const pos: Vec3 = { x: t.x, y: t.y, z: t.z };
      const vel: Vec3 = { x: v.x, y: v.y, z: v.z };
      const m = Math.max(0.05, obj.physics.mass);
      const gScale = clamp(obj.physics.gravityScale ?? 1, -5, 5);

      let gAcc: Vec3 = { x: 0, y: 0, z: 0 };
      let eField: Vec3 = { x: 0, y: 0, z: 0 };
      let bField: Vec3 = { x: 0, y: 0, z: 0 };
      const activeFields: string[] = [];

      for (const field of scene.fields) {
        if (!field.enabled) continue;
        const w = field.isGlobal ? 1 : regionWeight3D(pos, field.center, field.size, 0.5);
        if (w <= 0.001) continue;
        activeFields.push(field.name);
        if (field.kind === "gravity") {
          gAcc = {
            x: gAcc.x + field.vector.x * w * gScale,
            y: gAcc.y + field.vector.y * w * gScale,
            z: gAcc.z + field.vector.z * w * gScale,
          };
        } else if (field.kind === "electric") {
          eField = { x: eField.x + field.vector.x * w, y: eField.y + field.vector.y * w, z: eField.z + field.vector.z * w };
        } else if (field.kind === "magnetic") {
          bField = { x: bField.x + field.vector.x * w, y: bField.y + field.vector.y * w, z: bField.z + field.vector.z * w };
        }
      }

      const fg: Vec3 = { x: gAcc.x * m, y: gAcc.y * m, z: gAcc.z * m };
      const lorentz = computeLorentzForce(obj.physics.charge, vel, eField, bField);

      let vacBlend = 0;
      let ambientTemp = 293.15;
      const activeEnvs: string[] = [];
      let fd: Vec3 = { x: 0, y: 0, z: 0 };
      let fb: Vec3 = { x: 0, y: 0, z: 0 };
      let subFrac = 0;

      const r = obj.dimensions.radius ?? obj.dimensions.width * 0.5;
      const sx = clamp(obj.transform.scale.x, 0.1, 25);
      const sy = clamp(obj.transform.scale.y, 0.1, 25);
      const sz = clamp(obj.transform.scale.z, 0.1, 25);
      const area =
        obj.geometry === "sphere"
          ? Math.PI * r * r * sx * sz
          : obj.dimensions.width * sx * obj.dimensions.depth * sz;
      const vol = Math.max(1e-5, m / Math.max(20, obj.material.density));

      for (const env of scene.environments) {
        if (!env.visible) continue;
        const w = regionWeight3D(pos, env.center, env.size, env.kind === "wind" ? 0.75 : 0.4);
        if (w <= 0.001) continue;
        activeEnvs.push(env.name);
        ambientTemp = env.properties.temperature;
        if (env.kind === "vacuum") vacBlend = Math.max(vacBlend, w);
      }

      const mediumScale = 1 - vacBlend;
      if (mediumScale > 0.001) {
        for (const env of scene.environments) {
          if (!env.visible || env.kind === "vacuum") continue;
          const w = regionWeight3D(pos, env.center, env.size, env.kind === "wind" ? 0.75 : 0.4);
          if (w <= 0.001) continue;
          const eff = w * mediumScale;
          if (env.properties.dragEnabled && env.properties.density > 0) {
            const rvx = vel.x - env.properties.windVelocity.x;
            const rvy = vel.y - env.properties.windVelocity.y;
            const rvz = vel.z - env.properties.windVelocity.z;
            const sp = Math.hypot(rvx, rvy, rvz);
            const rawC =
              0.5 * env.properties.density * obj.material.dragCoefficient * area * eff * sp +
              (env.kind === "water" ? 2.5 : 0.04) * eff;
            const cEff = rawC / (1 + (rawC * h) / m);
            fd = { x: fd.x - rvx * cEff, y: fd.y - rvy * cEff, z: fd.z - rvz * cEff };
          }
          if (env.properties.buoyancyEnabled && env.properties.density > 0) {
            const halfH = (obj.dimensions.radius ?? obj.dimensions.height * 0.5) * sy;
            const ovY = Math.max(
              0,
              Math.min(pos.y + halfH, env.center.y + env.size.y * 0.5) -
                Math.max(pos.y - halfH, env.center.y - env.size.y * 0.5)
            );
            const fSub = env.kind === "water" ? clamp(ovY / Math.max(0.01, halfH * 2), 0, 1) : eff;
            if (env.kind === "water") subFrac = Math.max(subFrac, fSub);
            fb = {
              x: fb.x - gAcc.x * env.properties.density * vol * fSub * mediumScale,
              y: fb.y - gAcc.y * env.properties.density * vol * fSub * mediumScale,
              z: fb.z - gAcc.z * env.properties.density * vol * fSub * mediumScale,
            };
          }
        }
      }

      // Spring constraints
      let fs: Vec3 = { x: 0, y: 0, z: 0 };
      for (const cst of scene.constraints) {
        if (cst.targetObjectId !== obj.id) continue;
        const dx = pos.x - cst.anchor.x;
        const dy = pos.y - cst.anchor.y;
        const dz = pos.z - cst.anchor.z;
        const dist = Math.max(1e-4, Math.hypot(dx, dy, dz));
        const nx = dx / dist;
        const ny = dy / dist;
        const nz = dz / dist;
        const vDot = vel.x * nx + vel.y * ny + vel.z * nz;
        const fMag = clamp(-cst.stiffness * (dist - cst.restLength) - cst.damping * vDot, -1500, 1500);
        fs = { x: fs.x + nx * fMag, y: fs.y + ny * fMag, z: fs.z + nz * fMag };
      }

      const cf = obj.physics.continuousForce;
      const net: Vec3 = {
        x: fg.x + fd.x + fb.x + lorentz.x + fs.x + (cf?.x ?? 0),
        y: fg.y + fd.y + fb.y + lorentz.y + fs.y + (cf?.y ?? 0),
        z: fg.z + fd.z + fb.z + lorentz.z + fs.z + (cf?.z ?? 0),
      };
      body.addForce(net, true);
      if (obj.physics.continuousTorque) {
        const ct = obj.physics.continuousTorque;
        if (Math.abs(ct.x) + Math.abs(ct.y) + Math.abs(ct.z) > 1e-6) {
          body.addTorque(ct, true);
        }
      }

      const ke = 0.5 * m * (vel.x * vel.x + vel.y * vel.y + vel.z * vel.z);
      const pe = m * Math.abs(gAcc.y) * Math.max(0, pos.y - scene.floorY);

      forces[obj.id] = {
        gravity: fg,
        drag: fd,
        buoyancy: fb,
        electric: { x: eField.x * obj.physics.charge, y: eField.y * obj.physics.charge, z: eField.z * obj.physics.charge },
        magnetic: { x: lorentz.x - eField.x * obj.physics.charge, y: lorentz.y - eField.y * obj.physics.charge, z: lorentz.z - eField.z * obj.physics.charge },
        spring: fs,
        normal: { x: 0, y: 0, z: 0 },
        friction: { x: 0, y: 0, z: 0 },
        net,
        activeEnvironments: activeEnvs,
        activeFields,
        ambientTemperatureK: ambientTemp,
        kineticEnergy: ke,
        potentialEnergy: pe,
        submergedFraction: subFrac,
        onIncline: false,
        isStaticHeld: false,
      };
    }

    this.world.step(this.eventQueue);
    this.time += h;

    // Drain collision events and collect real contact points/normals
    this.lastCollisionContacts.length = 0;
    this.liveContactPoints.length = 0;
    this.eventQueue.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const a = this.colliderToObjId.get(h1);
      const b = this.colliderToObjId.get(h2);
      if (a && b) this.lastCollisionContacts.push({ a, b });
      const col1 = this.world.getCollider(h1);
      const col2 = this.world.getCollider(h2);
      if (col1 && col2 && this.liveContactPoints.length < 32) {
        this.world.contactPair(col1, col2, (manifold) => {
          const n = manifold.normal();
          const pt = manifold.localContactPoint1(0);
          if (pt) {
            const tr = col1.translation();
            this.liveContactPoints.push({
              point: { x: tr.x + pt.x, y: tr.y + pt.y, z: tr.z + pt.z },
              normal: { x: n.x, y: n.y, z: n.z },
              a: a ?? "floor",
              b: b ?? "floor",
            });
          }
        });
      }
    });

    // Write back body states into scene objects
    for (const obj of scene.objects) {
      const body = this.bodyMap.get(obj.id);
      if (!body || body.isFixed()) continue;
      const tr = body.translation();
      const lv = body.linvel();
      const av = body.angvel();
      obj.physics.position = { x: tr.x, y: tr.y, z: tr.z };
      obj.physics.velocity = { x: lv.x, y: lv.y, z: lv.z };
      obj.physics.angularVelocity = { x: av.x, y: av.y, z: av.z };
      obj.physics.angularVelocityZ = av.z;
      const fNet = forces[obj.id]?.net;
      if (fNet) {
        const m = Math.max(0.05, obj.physics.mass);
        obj.physics.acceleration = { x: fNet.x / m, y: fNet.y / m, z: fNet.z / m };
      }
    }

    return forces;
  }

  getBodyTransform(id: string): RapierBodyTransform | null {
    const b = this.bodyMap.get(id);
    if (!b) return null;
    const t = b.translation();
    const q = b.rotation();
    const lv = b.linvel();
    const av = b.angvel();
    return {
      position: { x: t.x, y: t.y, z: t.z },
      quaternion: { x: q.x, y: q.y, z: q.z, w: q.w },
      linvel: { x: lv.x, y: lv.y, z: lv.z },
      angvel: { x: av.x, y: av.y, z: av.z },
    };
  }

  getRecentCollisions(): Array<{ a: string; b: string }> {
    return this.lastCollisionContacts;
  }

  getLiveContactPoints(): LiveContactPoint[] {
    return this.liveContactPoints;
  }

  dispose(): void {
    this.eventQueue.free();
    this.world.free();
    this.bodyMap.clear();
    this.colliderToObjId.clear();
  }
}
