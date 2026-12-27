import { describe, expect, test } from "bun:test";
import {
  deleteAssetBlob,
  detectAssetFormat,
  getAssetBlob,
  listStoredAssets,
  MAX_ASSET_FILE_BYTES,
  putAssetBlob,
  validateAssetFile,
  validateGltfJsonSafety,
} from "../src/lib/assetStore";
import {
  areaFromM2,
  estimateMassFromDensity,
  fromMeters,
  toMeters,
  volumeFromM3,
} from "../src/lib/assetUnits";
import {
  analyzeMeshGeometry,
  defaultColliderConfig,
  generateCompoundBoxColliders,
  recommendCollider,
  sampleHullPoints,
} from "../src/lib/geometryAnalysis";
import { exportSceneJson, validateImportedScene } from "../src/lib/persistence";
import { buildPresetScenes, createBlankScene } from "../src/lib/presets";
import type { AssetRef, PhysicalObject } from "../src/lib/scene-types";
import { ensureRapierInit, RapierPhysicsWorld3D } from "../src/physics";

// Watertight unit cube centered at origin (-0.5..0.5), outward winding
function makeUnitCube() {
  const vertices = new Float32Array([
    -0.5, -0.5,  0.5,  0.5, -0.5,  0.5,  0.5,  0.5,  0.5, -0.5,  0.5,  0.5, // front
    -0.5, -0.5, -0.5, -0.5,  0.5, -0.5,  0.5,  0.5, -0.5,  0.5, -0.5, -0.5, // back
  ]);
  const indices = new Uint32Array([
    0, 1, 2,  0, 2, 3, // front
    4, 5, 6,  4, 6, 7, // back
    3, 2, 6,  3, 6, 5, // top
    0, 4, 7,  0, 7, 1, // bottom
    1, 7, 6,  1, 6, 2, // right
    0, 3, 5,  0, 5, 4, // left
  ]);
  return { vertices, indices };
}

describe("3D Asset Unit Conversions & Mass Estimation", () => {
  test("converts lengths, areas, and volumes accurately across SI and Imperial", () => {
    expect(toMeters(100, "cm")).toBeCloseTo(1, 6);
    expect(toMeters(1000, "mm")).toBeCloseTo(1, 6);
    expect(toMeters(1, "km")).toBeCloseTo(1000, 6);
    expect(fromMeters(0.0254, "in")).toBeCloseTo(1, 5);
    expect(fromMeters(0.3048, "ft")).toBeCloseTo(1, 5);
    expect(areaFromM2(1, "cm")).toBeCloseTo(10000, 3);
    expect(volumeFromM3(1, "cm")).toBeCloseTo(1e6, 1);
  });

  test("calculates m = ρV for closed meshes and estimates clearly for open meshes", () => {
    const calc = estimateMassFromDensity(2700, 0.01, { x: 1, y: 1, z: 1 });
    expect(calc.source).toBe("calculated");
    expect(calc.massKg).toBeCloseTo(27, 3);

    const est = estimateMassFromDensity(1000, null, { x: 1, y: 1, z: 1 });
    expect(est.source).toBe("estimated");
    expect(est.massKg).toBeCloseTo(600, 2);
  });
});

describe("Mesh Geometry Analyzer & Collider Generator", () => {
  test("computes exact bounding box, surface area, and volume for a watertight unit cube", () => {
    const cube = makeUnitCube();
    const report = analyzeMeshGeometry(cube);
    expect(report.vertexCount).toBe(8);
    expect(report.triangleCount).toBe(12);
    expect(report.boundingSize.x).toBeCloseTo(1, 5);
    expect(report.boundingSize.y).toBeCloseTo(1, 5);
    expect(report.boundingSize.z).toBeCloseTo(1, 5);
    expect(report.surfaceArea).toBeCloseTo(6, 4);
    expect(report.enclosedVolume).toBeCloseTo(1, 4);
    expect(report.isManifoldApprox).toBe(true);
    expect(report.complexity).toBe("low");
  });

  test("detects open non-watertight shells and refuses invalid enclosed volume", () => {
    const quad = {
      vertices: new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]),
      indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
    };
    const report = analyzeMeshGeometry(quad);
    expect(report.isManifoldApprox).toBe(false);
    expect(report.enclosedVolume).toBeNull();
    expect(report.warnings.some((w) => w.includes("open"))).toBe(true);
  });

  test("downsamples hull points deterministically and generates compound box colliders", () => {
    const big = new Float32Array(3000 * 3);
    for (let i = 0; i < 3000; i++) {
      big[i * 3] = Math.cos(i * 0.1);
      big[i * 3 + 1] = (i % 10) * 0.2;
      big[i * 3 + 2] = Math.sin(i * 0.1);
    }
    const sampled = sampleHullPoints(big, 500);
    expect(sampled.length).toBe(500 * 3);

    const cube = makeUnitCube();
    const boxes = generateCompoundBoxColliders(cube.vertices, 2);
    expect(boxes.length).toBe(8);
  });

  test("recommends convex hull for dynamic bodies and trimesh for static bodies", () => {
    const report = analyzeMeshGeometry(makeUnitCube());
    expect(recommendCollider("dynamic", report).collider.shape).toBe("convex_hull");
    expect(recommendCollider("static", report).collider.shape).toBe("trimesh");
  });
});

describe("Asset File Validation & Security", () => {
  test("validates all 6 supported formats and rejects dangerous or oversized inputs", () => {
    for (const ext of ["glb", "gltf", "obj", "stl", "fbx", "ply"]) {
      expect(detectAssetFormat(`model.${ext}`)).toBe(ext);
      expect(validateAssetFile({ name: `model.${ext}`, size: 1024 }).ok).toBe(true);
    }
    expect(validateAssetFile({ name: "script.js", size: 100 }).ok).toBe(false);
    expect(validateAssetFile({ name: "empty.glb", size: 0 }).ok).toBe(false);
    expect(validateAssetFile({ name: "huge.glb", size: MAX_ASSET_FILE_BYTES + 1 }).ok).toBe(false);
  });

  test("blocks external HTTP/script URIs inside GLTF JSON while allowing data URIs", () => {
    expect(validateGltfJsonSafety(JSON.stringify({ buffers: [{ uri: "data:application/octet-stream;base64,AA==" }] })).ok).toBe(true);
    expect(validateGltfJsonSafety(JSON.stringify({ images: [{ uri: "https://evil.example/a.png" }] })).ok).toBe(false);
    expect(validateGltfJsonSafety(JSON.stringify({ buffers: [{ uri: "javascript:alert(1)" }] })).ok).toBe(false);
  });

  test("round-trips binary assets through fallback asset store", async () => {
    const data = new Uint8Array([1, 2, 3, 4]).buffer;
    const id = `test_asset_${Date.now()}`;
    await putAssetBlob({
      assetId: id,
      fileName: "cube.glb",
      format: "glb",
      sizeBytes: 4,
      uploadedAt: new Date().toISOString(),
      data,
    });
    const loaded = await getAssetBlob(id);
    expect(loaded?.fileName).toBe("cube.glb");
    const list = await listStoredAssets();
    expect(list.some((x) => x.assetId === id)).toBe(true);
    await deleteAssetBlob(id);
    expect(await getAssetBlob(id)).toBeNull();
  });
});

describe("Rapier 3D Asset Colliders, Body Types & Scene Persistence", () => {
  test("simulates imported convex hull, static trimesh fallback, kinematic bodies, and impulses", async () => {
    const R = await ensureRapierInit();
    const rw = new RapierPhysicsWorld3D(R);
    const cube = makeUnitCube();
    rw.registerAssetGeometry("asset_cube", {
      vertices: cube.vertices,
      indices: cube.indices,
      hullPoints: cube.vertices,
    });

    const scene = buildPresetScenes()[0];
    const assetRef: AssetRef = {
      assetId: "asset_cube",
      format: "glb",
      fileName: "cube.glb",
      fileSizeBytes: 512,
      meshCount: 1,
      triangleCount: 12,
      vertexCount: 8,
      materialCount: 1,
      textureCount: 0,
      boundingSize: { x: 1, y: 1, z: 1 },
      boundingCenter: { x: 0, y: 0, z: 0 },
      boundingRadius: 0.866,
      surfaceArea: 6,
      enclosedVolume: 1,
      volumeNote: "Closed mesh",
      isManifoldApprox: true,
      degenerateTriangles: 0,
      complexity: "low",
      animations: [],
      displayUnit: "m",
      sourceUnitScale: 1,
    };

    const dynamicMeshObj: PhysicalObject = {
      ...scene.objects[0],
      id: "imp_dyn",
      name: "Imported Dynamic Cube",
      geometry: "custom_mesh",
      asset: assetRef,
      transform: { position: { x: 0, y: 4, z: 0 }, rotationDeg: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 } },
      physics: {
        ...scene.objects[0].physics,
        isStatic: false,
        bodyType: "dynamic",
        mass: 2,
        gravityScale: 1,
        linearDamping: 0.05,
        position: { x: 0, y: 4, z: 0 },
        initialVelocity: { x: 0, y: 0, z: 0 },
      },
      // Request trimesh on dynamic body -> must safely fall back to convex hull without throwing!
      colliders: [defaultColliderConfig("c1", "trimesh", { x: 1, y: 1, z: 1 })],
    };

    const kinematicObj: PhysicalObject = {
      ...scene.objects[0],
      id: "imp_kin",
      name: "Kinematic Platform",
      geometry: "cube",
      transform: { position: { x: 4, y: 2, z: 0 }, rotationDeg: { x: 0, y: 0, z: 0 }, scale: { x: 2, y: 0.5, z: 2 } },
      physics: {
        ...scene.objects[0].physics,
        isStatic: false,
        bodyType: "kinematic_velocity",
        position: { x: 4, y: 2, z: 0 },
        initialVelocity: { x: 1, y: 0, z: 0 },
      },
    };

    scene.objects = [dynamicMeshObj, kinematicObj];
    scene.environments = [];
    rw.syncFromScene(scene);

    rw.applyImpulse("imp_dyn", { x: 4, y: 0, z: 0 });
    for (let i = 0; i < 40; i++) rw.step(scene, 1 / 60);

    const trDyn = rw.getBodyTransform("imp_dyn");
    const trKin = rw.getBodyTransform("imp_kin");
    expect(trDyn).not.toBeNull();
    expect(trDyn!.position.y).toBeLessThan(3.8);
    expect(trDyn!.position.x).toBeGreaterThan(0.2);
    expect(trKin!.position.x).toBeGreaterThan(4.3);

    // Verify scene JSON preserves AssetRef, colliders, and bodyType on reload
    scene.assetLibraryMeta = [assetRef];
    const roundTrip = validateImportedScene(JSON.parse(exportSceneJson(scene)));
    expect(roundTrip.objects[0].asset?.assetId).toBe("asset_cube");
    expect(roundTrip.objects[0].physics.bodyType).toBe("dynamic");
    expect(roundTrip.objects[0].colliders?.length).toBe(1);
    expect(roundTrip.assetLibraryMeta?.length).toBe(1);

    // Verify blank project creates empty valid scene honoring custom gravity
    const blank = createBlankScene(-3.72);
    expect(blank.objects.length).toBe(0);
    expect(blank.environments.length).toBe(0);
    expect(blank.fields[0].vector.y).toBeCloseTo(-3.72, 2);
    expect(validateImportedScene(JSON.parse(exportSceneJson(blank))).name).toBe("Blank Project");

    rw.dispose();
  });
});
