import { describe, expect, test } from "bun:test";
import {
  CONSTANTS,
  DimensionMismatchError,
  SphFluid2D,
  SpatialGrid2D,
  computeConservationReport,
  convertUnit,
  cross,
  dot,
  explicitEuler,
  quatFromAxisAngle,
  rk4,
  rotateByQuat,
  semiImplicitEuler,
  toSI,
  velocityVerlet,
} from "../src/physics";
import { buildPresetScenes } from "../src/lib/presets";
import { computeObjectForces, stepSceneFixed } from "../src/lib/engine-2d";
import { cloneScene } from "../src/lib/scene-types";

describe("Vector & Quaternion Math", () => {
  test("dot and cross products follow right-hand rule", () => {
    const i = { x: 1, y: 0, z: 0 };
    const j = { x: 0, y: 1, z: 0 };
    const k = cross(i, j);
    expect(k.x).toBeCloseTo(0, 10);
    expect(k.y).toBeCloseTo(0, 10);
    expect(k.z).toBeCloseTo(1, 10);
    expect(dot(i, j)).toBeCloseTo(0, 10);
  });

  test("quaternion rotation by 90 deg around Z maps +X to +Y", () => {
    const q = quatFromAxisAngle({ x: 0, y: 0, z: 1 }, Math.PI / 2);
    const out = rotateByQuat({ x: 1, y: 0, z: 0 }, q);
    expect(out.x).toBeCloseTo(0, 6);
    expect(out.y).toBeCloseTo(1, 6);
    expect(out.z).toBeCloseTo(0, 6);
  });
});

describe("Dimensional Analysis & SI Unit Conversions", () => {
  test("converts length, mass, force, pressure, angle, and magnetic field", () => {
    expect(convertUnit(100, "cm", "m")).toBeCloseTo(1, 10);
    expect(convertUnit(180, "deg", "rad")).toBeCloseTo(Math.PI, 10);
    expect(convertUnit(2500, "g", "kg")).toBeCloseTo(2.5, 10);
    expect(convertUnit(1, "atm", "Pa")).toBeCloseTo(CONSTANTS.pAtm, 5);
    expect(convertUnit(1, "T", "G")).toBeCloseTo(10000, 6);
    expect(toSI(36, "km/h")).toBeCloseTo(10, 6);
  });

  test("handles offset temperatures explicitly (K, degC, degF)", () => {
    expect(convertUnit(0, "degC", "K")).toBeCloseTo(273.15, 6);
    expect(convertUnit(100, "degC", "degF")).toBeCloseTo(212, 6);
    expect(convertUnit(32, "degF", "degC")).toBeCloseTo(0, 6);
  });

  test("throws DimensionMismatchError for incompatible units", () => {
    expect(() => convertUnit(5, "kg", "N")).toThrow(DimensionMismatchError);
    expect(() => convertUnit(1, "m", "s")).toThrow(DimensionMismatchError);
  });
});

describe("Numerical Integrators & Analytical Validation", () => {
  test("Free fall matches v = u + gt and s = ut + 0.5*g*t^2", () => {
    const g = CONSTANTS.gTextbook;
    const u = 3.5;
    const tEnd = 2.0;
    const dt = 0.01;
    const pos = new Float64Array([0]);
    const vel = new Float64Array([u]);
    const solver = velocityVerlet(1);
    for (let i = 0; i < Math.round(tEnd / dt); i++) {
      solver.step(pos, vel, i * dt, dt, (_p, _v, _t, out) => {
        out[0] = -g;
      });
    }
    const expectedV = u - g * tEnd;
    const expectedS = u * tEnd - 0.5 * g * tEnd * tEnd;
    expect(vel[0]).toBeCloseTo(expectedV, 6);
    expect(pos[0]).toBeCloseTo(expectedS, 6);
  });

  test("Ideal projectile motion range matches v0^2 * sin(2*theta) / g (RK4)", () => {
    const v0 = 20;
    const theta = Math.PI / 4; // 45 deg -> max range
    const g = CONSTANTS.gTextbook;
    const expectedRange = (v0 * v0 * Math.sin(2 * theta)) / g;
    const tFlight = (2 * v0 * Math.sin(theta)) / g;

    const pos = new Float64Array([0, 0]);
    const vel = new Float64Array([v0 * Math.cos(theta), v0 * Math.sin(theta)]);
    const dt = 0.01;
    const solver = rk4(2);
    let t = 0;
    while (t + dt <= tFlight) {
      solver.step(pos, vel, t, dt, (_p, _v, _time, out) => {
        out[0] = 0;
        out[1] = -g;
      });
      t += dt;
    }
    solver.step(pos, vel, t, tFlight - t, (_p, _v, _time, out) => {
      out[0] = 0;
      out[1] = -g;
    });
    expect(pos[0]).toBeCloseTo(expectedRange, 4);
    expect(pos[1]).toBeCloseTo(0, 4);
  });

  test("Simple pendulum small-angle period & symplectic energy preservation", () => {
    const L = 1.0;
    const g = CONSTANTS.gTextbook;
    const expectedT = 2 * Math.PI * Math.sqrt(L / g);
    const theta0 = 0.08; // small angle rad
    const dt = 0.005;
    const accel = (p: Readonly<Float64Array>, _v: Readonly<Float64Array>, _t: number, out: Float64Array) => {
      out[0] = -(g / L) * Math.sin(p[0]);
    };

    const e0 = 0.5 * 0 + g * L * (1 - Math.cos(theta0));
    const pV = new Float64Array([theta0]);
    const vV = new Float64Array([0]);
    const pE = new Float64Array([theta0]);
    const vE = new Float64Array([0]);
    const verlet = velocityVerlet(1);
    const euler = explicitEuler(1);

    let prevSign = Math.sign(vV[0]);
    let crossings = 0;
    let tSecondCrossing = 0;
    for (let step = 1; step <= 4000; step++) {
      verlet.step(pV, vV, step * dt, dt, accel);
      euler.step(pE, vE, step * dt, dt, accel);
      if (crossings < 1 && step > 10 && prevSign > 0 && vV[0] <= 0) {
        crossings++;
        tSecondCrossing = step * dt;
      }
      prevSign = Math.sign(vV[0]);
    }
    const eVerlet = 0.5 * L * L * vV[0] * vV[0] + g * L * (1 - Math.cos(pV[0]));
    const eEuler = 0.5 * L * L * vE[0] * vE[0] + g * L * (1 - Math.cos(pE[0]));
    expect(Math.abs(tSecondCrossing - expectedT)).toBeLessThan(0.02);
    expect(Math.abs(eVerlet - e0) / e0).toBeLessThan(1e-3);
    expect(Math.abs(eEuler - e0)).toBeGreaterThan(Math.abs(eVerlet - e0) * 10);
  });

  test("Semi-implicit Euler keeps harmonic oscillator bounded", () => {
    const pos = new Float64Array([1]);
    const vel = new Float64Array([0]);
    const solver = semiImplicitEuler(1);
    for (let i = 0; i < 2000; i++) {
      solver.step(pos, vel, i * 0.01, 0.01, (p, _v, _t, out) => {
        out[0] = -4 * p[0];
      });
    }
    expect(Math.abs(pos[0])).toBeLessThan(1.05);
  });
});

describe("Scene Physics Validation & Conservation", () => {
  test("Inclined plane acceleration matches g*(sin(30) - 0.2*cos(30))", () => {
    const scene = cloneScene(buildPresetScenes()[1]); // Inclined Plane preset
    // Let block settle on ramp for 0.4s
    for (let i = 0; i < 60; i++) stepSceneFixed(scene, 1 / 120, null);
    const block = scene.objects.find((o) => o.id === "obj_block_slide")!;
    const fb = computeObjectForces(block, scene, 1 / 120);
    const aMag = Math.hypot(fb.net.x, fb.net.y) / block.physics.mass;
    const expected = 9.81 * (Math.sin(Math.PI / 6) - 0.2 * Math.cos(Math.PI / 6));
    expect(Math.abs(aMag - expected)).toBeLessThan(0.15);
  });

  test("Buoyancy preset satisfies Archimedes qualitative outcomes (Foam floats, Wood floats, Steel sinks)", () => {
    const scene = cloneScene(buildPresetScenes()[2]);
    for (let i = 0; i < 1800; i++) stepSceneFixed(scene, 1 / 120, null);
    const foam = scene.objects.find((o) => o.id === "obj_foam_ball")!;
    const wood = scene.objects.find((o) => o.id === "obj_wood_cube")!;
    const steel = scene.objects.find((o) => o.id === "obj_steel_ball")!;
    expect(foam.physics.position.y).toBeGreaterThan(3.4); // Mostly above surface y=3.4
    expect(wood.physics.position.y).toBeGreaterThan(2.9); // Floating partially submerged
    expect(steel.physics.position.y).toBeLessThan(0.6); // Sunk on floor
  });

  test("Ideal elastic collision conserves momentum and kinetic energy", () => {
    const scene = cloneScene(buildPresetScenes()[0]);
    scene.environments = []; // vacuum
    scene.fields = []; // zero gravity
    const a = scene.objects[0];
    const b = scene.objects[1];
    a.material.restitution = 1.0;
    b.material.restitution = 1.0;
    a.physics.mass = 2;
    b.physics.mass = 2;
    a.physics.position = { x: -1, y: 3, z: 0 };
    b.physics.position = { x: 1, y: 3, z: 0 };
    a.physics.velocity = { x: 4, y: 0, z: 0 };
    b.physics.velocity = { x: -2, y: 0, z: 0 };

    const p0 = a.physics.mass * a.physics.velocity.x + b.physics.mass * b.physics.velocity.x;
    const ke0 = 0.5 * (a.physics.mass * 16 + b.physics.mass * 4);
    for (let i = 0; i < 120; i++) stepSceneFixed(scene, 1 / 120, null);
    const p1 = a.physics.mass * a.physics.velocity.x + b.physics.mass * b.physics.velocity.x;
    const ke1 = 0.5 * (a.physics.mass * a.physics.velocity.x ** 2 + b.physics.mass * b.physics.velocity.x ** 2);

    expect(p1).toBeCloseTo(p0, 3);
    expect(ke1).toBeCloseTo(ke0, 2);
  });

  test("Determinism: identical scene run twice produces identical positions", () => {
    const s1 = cloneScene(buildPresetScenes()[0]);
    const s2 = cloneScene(buildPresetScenes()[0]);
    for (let i = 0; i < 240; i++) {
      stepSceneFixed(s1, 1 / 120, null);
      stepSceneFixed(s2, 1 / 120, null);
    }
    expect(s1.objects[0].physics.position.x).toBe(s2.objects[0].physics.position.x);
    expect(s1.objects[0].physics.position.y).toBe(s2.objects[0].physics.position.y);
  });

  test("Conservation report computes momentum, charge, and energy drift", () => {
    const rep = computeConservationReport(
      [
        { mass: 2, position: { x: 1, y: 0, z: 0 }, velocity: { x: 3, y: 0, z: 0 }, charge: 0.5, potentialEnergy: 0, isStatic: false },
        { mass: 2, position: { x: -1, y: 0, z: 0 }, velocity: { x: -3, y: 0, z: 0 }, charge: -0.5, potentialEnergy: 0, isStatic: false },
      ],
      1,
      18,
      false
    );
    expect(rep.totalMomentum.x).toBeCloseTo(0, 8);
    expect(rep.netCharge).toBeCloseTo(0, 8);
    expect(rep.totalEnergy).toBeCloseTo(18, 8);
    expect(rep.energyDriftRatio).toBeCloseTo(0, 8);
  });
});

describe("SpatialGrid2D & SPH 2D Fluid Solver", () => {
  test("SpatialGrid2D finds identical neighbors within radius as O(N^2) brute force", () => {
    const count = 80;
    const h = 0.5;
    const pos = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      pos[i * 2] = ((i * 37) % 100) * 0.05;
      pos[i * 2 + 1] = ((i * 53) % 100) * 0.05;
    }
    const grid = new SpatialGrid2D(0, 0, 5, 5, h);
    grid.build(pos, count);

    for (let i = 0; i < count; i++) {
      const xi = pos[i * 2];
      const yi = pos[i * 2 + 1];
      const brute = new Set<number>();
      for (let j = 0; j < count; j++) {
        if (Math.hypot(xi - pos[j * 2], yi - pos[j * 2 + 1]) <= h) brute.add(j);
      }
      const found = new Set<number>();
      grid.forEachNeighbor(xi, yi, (j) => {
        if (Math.hypot(xi - pos[j * 2], yi - pos[j * 2 + 1]) <= h) found.add(j);
      });
      expect(found.size).toBe(brute.size);
    }
  });

  test("SPH 2D dam-break stays finite, bounded, and conserves total mass", () => {
    const sph = new SphFluid2D(200);
    const m0 = sph.getTotalMass();
    for (let i = 0; i < 360; i++) sph.step(1 / 120);
    const stats = sph.checkStability();
    expect(stats.allFinite).toBe(true);
    expect(stats.outOfBoundsCount).toBe(0);
    expect(sph.getTotalMass()).toBe(m0);
  });
});
