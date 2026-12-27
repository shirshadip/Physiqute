import { describe, expect, test } from "bun:test";
import {
  CONSTANTS,
  SphFluid3D,
  SpatialGrid3D,
  computeLorentzForce,
  ensureRapierInit,
  pointChargeElectricField,
  pointMassGravityAccel,
  RapierPhysicsWorld3D,
} from "../src/physics";
import { buildPresetScenes } from "../src/lib/presets";
import { HistoryStack } from "../src/lib/history";
import {
  exportSceneJson,
  telemetryToCsv,
  validateImportedScene,
} from "../src/lib/persistence";
import { cloneScene } from "../src/lib/scene-types";

describe("3D Fields & Lorentz Force", () => {
  test("point-mass gravity follows inverse-square law toward source", () => {
    const a = pointMassGravityAccel(
      { x: 10, y: 0, z: 0 },
      { position: { x: 0, y: 0, z: 0 }, strength: 1e12, softening: 0 }
    );
    expect(a.x).toBeCloseTo((-CONSTANTS.G * 1e12) / 100, 8);
    expect(a.y).toBeCloseTo(0, 10);
  });

  test("point-charge electric field repels positive test charge", () => {
    const e = pointChargeElectricField(
      { x: 2, y: 0, z: 0 },
      { position: { x: 0, y: 0, z: 0 }, strength: 1e-6, softening: 0 }
    );
    expect(e.x).toBeGreaterThan(0);
    expect(e.x).toBeCloseTo((CONSTANTS.kCoulomb * 1e-6) / 4, 2);
  });

  test("Lorentz force computes q*(E + v x B) accurately in 3D", () => {
    const f = computeLorentzForce(
      2,
      { x: 3, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
      { x: 0, y: 0, z: 4 }
    );
    // v x B = (3,0,0) x (0,0,4) = (0, -12, 0) -> E + vxB = (0,-11,0) -> *2 = (0,-22,0)
    expect(f.x).toBeCloseTo(0, 8);
    expect(f.y).toBeCloseTo(-22, 8);
    expect(f.z).toBeCloseTo(0, 8);
  });
});

describe("3D SpatialGrid3D & SphFluid3D", () => {
  test("SpatialGrid3D matches brute-force neighbor search in 3D", () => {
    const n = 60;
    const h = 0.6;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = ((i * 29) % 100) * 0.03;
      pos[i * 3 + 1] = ((i * 47) % 100) * 0.03;
      pos[i * 3 + 2] = ((i * 61) % 100) * 0.03;
    }
    const grid = new SpatialGrid3D(0, 0, 0, 3, 3, 3, h);
    grid.build(pos, n);

    for (let i = 0; i < n; i++) {
      const xi = pos[i * 3];
      const yi = pos[i * 3 + 1];
      const zi = pos[i * 3 + 2];
      const brute = new Set<number>();
      for (let j = 0; j < n; j++) {
        if (Math.hypot(xi - pos[j * 3], yi - pos[j * 3 + 1], zi - pos[j * 3 + 2]) <= h) {
          brute.add(j);
        }
      }
      const found = new Set<number>();
      grid.forEachNeighbor(xi, yi, zi, (j) => {
        if (Math.hypot(xi - pos[j * 3], yi - pos[j * 3 + 1], zi - pos[j * 3 + 2]) <= h) {
          found.add(j);
        }
      });
      expect(found.size).toBe(brute.size);
    }
  });

  test("SphFluid3D dam-break stays finite, bounded, and conserves total mass", () => {
    const sph = new SphFluid3D(160);
    const m0 = sph.getTotalMass();
    for (let i = 0; i < 120; i++) sph.step(1 / 90);
    const stats = sph.checkStability();
    expect(stats.allFinite).toBe(true);
    expect(stats.outOfBoundsCount).toBe(0);
    expect(sph.getTotalMass()).toBe(m0);
  });
});

describe("Rapier 3D WASM Adapter End-to-End", () => {
  test("sphere falls under Earth gravity, hits floor, and resets cleanly", async () => {
    const R = await ensureRapierInit();
    const scene = cloneScene(buildPresetScenes()[0]);
    scene.environments = []; // vacuum for clean free-fall check
    scene.objects = [scene.objects[0]];
    const ball = scene.objects[0];
    ball.transform.position = { x: 0, y: 4.0, z: 0 };
    ball.physics.position = { x: 0, y: 4.0, z: 0 };
    ball.physics.initialVelocity = { x: 0, y: 0, z: 0 };
    ball.material.restitution = 0.5;

    const rw = new RapierPhysicsWorld3D(R);
    rw.syncFromScene(scene);

    // Step 0.5 s in vacuum: y should drop by ~0.5 * 9.81 * 0.25 = 1.226 m -> y ≈ 2.77 m
    for (let i = 0; i < 30; i++) rw.step(scene, 1 / 60);
    const trMid = rw.getBodyTransform(ball.id)!;
    expect(trMid.position.y).toBeLessThan(3.0);
    expect(trMid.position.y).toBeGreaterThan(2.5);

    // Step 2 more seconds: should collide with floor and stay >= radius
    for (let i = 0; i < 120; i++) rw.step(scene, 1 / 60);
    const trEnd = rw.getBodyTransform(ball.id)!;
    expect(trEnd.position.y).toBeGreaterThanOrEqual(0.32);
    expect(Number.isFinite(trEnd.position.y)).toBe(true);

    // Reset via syncFromScene
    rw.syncFromScene(scene);
    const trReset = rw.getBodyTransform(ball.id)!;
    expect(trReset.position.y).toBeCloseTo(4.0, 2);
    rw.dispose();
  });
});

describe("Scene Serialization, CSV Export & Undo/Redo", () => {
  test("round-trips valid experiment JSON and rejects malformed data", () => {
    const original = buildPresetScenes()[0];
    const json = exportSceneJson(original);
    const parsed = JSON.parse(json);
    const restored = validateImportedScene(parsed);
    expect(restored.id).toBe(original.id);
    expect(restored.objects.length).toBe(original.objects.length);
    expect(restored.environments.length).toBe(original.environments.length);

    expect(() => validateImportedScene({ bad: true })).toThrow();
    expect(() => validateImportedScene(null)).toThrow();
  });

  test("exports telemetry samples to valid CSV", () => {
    const csv = telemetryToCsv([
      { t: 0, x: 1, y: 2, z: 0, speed: 3, accel: 9.81, ke: 4, pe: 10, totalE: 14, momentumX: 1, momentumY: 2 },
    ]);
    expect(csv.split("\n").length).toBe(2);
    expect(csv).toContain("time_s,pos_x_m,pos_y_m");
  });

  test("HistoryStack handles undo and redo deterministically", () => {
    const h = new HistoryStack<number>(10);
    h.push(1);
    h.push(2);
    expect(h.undo(3)).toBe(2);
    expect(h.undo(2)).toBe(1);
    expect(h.redo(1)).toBe(2);
  });
});
