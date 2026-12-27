/**
 * Browser-side 3D Asset Loader supporting GLB, GLTF, OBJ, STL, FBX, and PLY
 * powered by Three.js official MIT-licensed loaders.
 *
 * - Never executes embedded scripts or fetches untrusted external HTTP URLs.
 * - Caches parsed scene prototypes & geometry extracts in memory.
 * - Stores raw binary files in IndexedDB via assetStore.ts so reloads preserve assets & textures.
 */

import * as THREE from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { PLYLoader } from "three/examples/jsm/loaders/PLYLoader.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import {
  getAssetBlob,
  putAssetBlob,
  validateAssetFile,
  validateGltfJsonSafety,
  type StoredAssetBlob,
} from "./assetStore";
import {
  analyzeMeshGeometry,
  recommendCollider,
  sampleHullPoints,
  type GeometryAnalysisReport,
} from "./geometryAnalysis";
import type {
  AssetRef,
  ColliderConfig,
  LengthUnit,
  MaterialProps,
  SupportedAssetFormat,
} from "./scene-types";
import { toMeters } from "./assetUnits";

export interface ExtractedColliderGeometry {
  /** Merged local-space vertices in meters (centered if normalized) */
  vertices: Float32Array;
  /** Merged triangle indices */
  indices: Uint32Array;
  /** Downsampled point cloud (<= 900 pts) for safe Rapier convexHull generation */
  hullPoints: Float32Array;
}

export interface LoadedAssetEntry {
  assetRef: AssetRef;
  prototype: THREE.Group;
  colliderGeom: ExtractedColliderGeometry;
  report: GeometryAnalysisReport;
  recommendedCollider: ColliderConfig;
  warning?: string;
}

const assetCache = new Map<string, LoadedAssetEntry>();
const geometryCache = new Map<string, ExtractedColliderGeometry>();

export function getCachedAssetGeometry(assetId: string): ExtractedColliderGeometry | undefined {
  return geometryCache.get(assetId);
}

export function getCachedAssetPrototype(assetId: string): THREE.Group | undefined {
  return assetCache.get(assetId)?.prototype;
}

function buildObjectUrlMap(companionFiles?: Array<{ name: string; data: ArrayBuffer }>): {
  map: Map<string, string>;
  revoke: () => void;
} {
  const map = new Map<string, string>();
  const urls: string[] = [];
  if (companionFiles) {
    for (const f of companionFiles) {
      const url = URL.createObjectURL(new Blob([f.data]));
      urls.push(url);
      map.set(f.name.toLowerCase(), url);
      const base = f.name.split(/[/\\]/).pop()?.toLowerCase();
      if (base) map.set(base, url);
    }
  }
  return {
    map,
    revoke: () => {
      for (const u of urls) URL.revokeObjectURL(u);
    },
  };
}

function makeSafeLoadingManager(companionMap: Map<string, string>): THREE.LoadingManager {
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => {
    const lower = url.trim().toLowerCase();
    if (lower.startsWith("data:") || lower.startsWith("blob:")) return url;
    const base = url.split(/[/\\]/).pop()?.toLowerCase() ?? lower;
    const local = companionMap.get(lower) ?? companionMap.get(base);
    if (local) return local;
    // Block external network fetches from imported files
    if (lower.startsWith("http://") || lower.startsWith("https://")) {
      return "data:application/octet-stream,";
    }
    return url;
  });
  return manager;
}

function extractCombinedGeometry(root: THREE.Object3D): {
  colliderGeom: ExtractedColliderGeometry;
  meshCount: number;
  materialCount: number;
  textureCount: number;
} {
  root.updateMatrixWorld(true);
  const positions: number[] = [];
  const indices: number[] = [];
  const matSet = new Set<THREE.Material>();
  const texSet = new Set<THREE.Texture>();
  let meshCount = 0;
  let vertOffset = 0;

  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    meshCount++;
    const geom = node.geometry as THREE.BufferGeometry;
    const posAttr = geom.getAttribute("position");
    if (!posAttr) return;

    const m = node.matrixWorld;
    const v = new THREE.Vector3();
    for (let i = 0; i < posAttr.count; i++) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(m);
      positions.push(v.x, v.y, v.z);
    }

    const idxAttr = geom.getIndex();
    if (idxAttr) {
      for (let i = 0; i < idxAttr.count; i++) {
        indices.push(vertOffset + idxAttr.getX(i));
      }
    } else {
      for (let i = 0; i < posAttr.count; i++) {
        indices.push(vertOffset + i);
      }
    }
    vertOffset += posAttr.count;

    const mats = Array.isArray(node.material) ? node.material : [node.material];
    for (const mat of mats) {
      if (!mat) continue;
      matSet.add(mat);
      const std = mat as THREE.MeshStandardMaterial;
      if (std.map) texSet.add(std.map);
      if (std.normalMap) texSet.add(std.normalMap);
      if (std.roughnessMap) texSet.add(std.roughnessMap);
      if (std.metalnessMap) texSet.add(std.metalnessMap);
      if (std.emissiveMap) texSet.add(std.emissiveMap);
    }
  });

  const vertices = new Float32Array(positions);
  const idxArr = new Uint32Array(indices);
  return {
    colliderGeom: {
      vertices,
      indices: idxArr,
      hullPoints: sampleHullPoints(vertices, 900),
    },
    meshCount,
    materialCount: matSet.size,
    textureCount: texSet.size,
  };
}

function centerAndNormalizeRoot(root: THREE.Group, unitScale: number): void {
  if (Math.abs(unitScale - 1) > 1e-6) {
    root.scale.multiplyScalar(unitScale);
    root.updateMatrixWorld(true);
  }
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) return;
  const center = new THREE.Vector3();
  box.getCenter(center);
  // Shift geometry children so object origin sits cleanly at bounding center
  const inner = new THREE.Group();
  inner.name = "__normalized_root__";
  while (root.children.length > 0) {
    inner.add(root.children[0]);
  }
  inner.position.set(-center.x, -center.y, -center.z);
  root.add(inner);
  root.updateMatrixWorld(true);

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
}

async function parseAssetBuffer(
  record: StoredAssetBlob,
  sourceUnit: LengthUnit,
  signal?: AbortSignal
): Promise<LoadedAssetEntry> {
  if (signal?.aborted) throw new Error("Import cancelled.");

  const { map: companionMap, revoke } = buildObjectUrlMap(record.companionFiles);
  const manager = makeSafeLoadingManager(companionMap);
  const group = new THREE.Group();
  group.name = record.fileName;
  const animations: string[] = [];

  try {
    const bufferCopy = record.data.slice(0);
    if (record.format === "glb" || record.format === "gltf") {
      if (record.format === "gltf") {
        const text = new TextDecoder().decode(bufferCopy);
        const safety = validateGltfJsonSafety(text);
        if (!safety.ok) throw new Error(safety.error);
      }
      const loader = new GLTFLoader(manager);
      const gltf = await new Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>(
        (resolve, reject) => {
          loader.parse(
            record.format === "gltf" ? new TextDecoder().decode(bufferCopy) : bufferCopy,
            "",
            (result) => resolve(result),
            (err) => reject(err instanceof Error ? err : new Error(String(err)))
          );
        }
      );
      group.add(gltf.scene);
      for (const clip of gltf.animations ?? []) animations.push(clip.name || "Animation");
    } else if (record.format === "obj") {
      const text = new TextDecoder().decode(bufferCopy);
      const loader = new OBJLoader(manager);
      const obj = loader.parse(text);
      obj.traverse((n) => {
        if (n instanceof THREE.Mesh && !n.material) {
          n.material = new THREE.MeshStandardMaterial({ color: "#94a3b8", roughness: 0.55, metalness: 0.1 });
        }
      });
      group.add(obj);
    } else if (record.format === "stl") {
      const loader = new STLLoader(manager);
      const geom = loader.parse(bufferCopy);
      geom.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({
        color: geom.hasAttribute("color") ? "#ffffff" : "#94a3b8",
        vertexColors: geom.hasAttribute("color"),
        roughness: 0.48,
        metalness: 0.2,
      });
      group.add(new THREE.Mesh(geom, mat));
    } else if (record.format === "ply") {
      const loader = new PLYLoader(manager);
      const geom = loader.parse(bufferCopy);
      geom.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({
        color: geom.hasAttribute("color") ? "#ffffff" : "#cbd5e1",
        vertexColors: geom.hasAttribute("color"),
        roughness: 0.55,
        metalness: 0.08,
      });
      group.add(new THREE.Mesh(geom, mat));
    } else if (record.format === "fbx") {
      const loader = new FBXLoader(manager);
      const fbx = loader.parse(bufferCopy, "");
      group.add(fbx);
      for (const clip of fbx.animations ?? []) animations.push(clip.name || "Animation");
    } else {
      throw new Error(`Unsupported asset format: ${record.format}`);
    }
  } finally {
    revoke();
  }

  if (signal?.aborted) {
    disposeObject3D(group);
    throw new Error("Import cancelled.");
  }

  const unitScale = toMeters(1, sourceUnit);
  centerAndNormalizeRoot(group, unitScale);

  const { colliderGeom, meshCount, materialCount, textureCount } = extractCombinedGeometry(group);
  if (meshCount === 0 || colliderGeom.vertices.length === 0) {
    disposeObject3D(group);
    throw new Error("No valid 3D mesh geometry was found in this file.");
  }

  const report = analyzeMeshGeometry({
    vertices: colliderGeom.vertices,
    indices: colliderGeom.indices,
  });

  const rec = recommendCollider("dynamic", report);

  const assetRef: AssetRef = {
    assetId: record.assetId,
    format: record.format,
    fileName: record.fileName,
    fileSizeBytes: record.sizeBytes,
    meshCount,
    triangleCount: report.triangleCount,
    vertexCount: report.vertexCount,
    materialCount,
    textureCount,
    boundingSize: report.boundingSize,
    boundingCenter: report.boundingCenter,
    boundingRadius: report.boundingRadius,
    surfaceArea: report.surfaceArea,
    enclosedVolume: report.enclosedVolume,
    volumeNote: report.volumeNote,
    isManifoldApprox: report.isManifoldApprox,
    degenerateTriangles: report.degenerateTriangles,
    complexity: report.complexity,
    animations,
    displayUnit: "m",
    sourceUnitScale: unitScale,
  };

  const entry: LoadedAssetEntry = {
    assetRef,
    prototype: group,
    colliderGeom,
    report,
    recommendedCollider: rec.collider,
    warning: [rec.warning, ...report.warnings].filter(Boolean).join(" ") || undefined,
  };

  assetCache.set(record.assetId, entry);
  geometryCache.set(record.assetId, colliderGeom);
  return entry;
}

/** Import a user-selected File (+ optional sidecar files) into IndexedDB and memory cache. */
export async function importAssetFile(
  file: File,
  options: {
    sourceUnit?: LengthUnit;
    companionFiles?: File[];
    signal?: AbortSignal;
    onProgress?: (pct: number, label: string) => void;
  } = {}
): Promise<LoadedAssetEntry> {
  const check = validateAssetFile(file);
  if (!check.ok) throw new Error(check.error);

  options.onProgress?.(10, `Reading ${file.name}…`);
  const data = await file.arrayBuffer();
  if (options.signal?.aborted) throw new Error("Import cancelled.");

  const companionBuffers: Array<{ name: string; data: ArrayBuffer }> = [];
  if (options.companionFiles) {
    for (const cf of options.companionFiles) {
      if (cf === file) continue;
      companionBuffers.push({ name: cf.name, data: await cf.arrayBuffer() });
    }
  }

  options.onProgress?.(45, `Parsing .${check.format.toUpperCase()} geometry…`);
  const assetId = `asset_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const record: StoredAssetBlob = {
    assetId,
    fileName: file.name,
    format: check.format as SupportedAssetFormat,
    sizeBytes: file.size,
    uploadedAt: new Date().toISOString(),
    data,
    companionFiles: companionBuffers.length > 0 ? companionBuffers : undefined,
  };

  const entry = await parseAssetBuffer(record, options.sourceUnit ?? "m", options.signal);

  options.onProgress?.(85, "Saving asset locally for reload persistence…");
  await putAssetBlob(record);
  options.onProgress?.(100, "Ready");
  return entry;
}

/** Re-hydrates an asset from memory cache or IndexedDB (used after reload or asset reuse). */
export async function loadStoredAsset(
  assetId: string,
  sourceUnitScale = 1
): Promise<LoadedAssetEntry | null> {
  const cached = assetCache.get(assetId);
  if (cached) return cached;

  const record = await getAssetBlob(assetId);
  if (!record) return null;

  const unit: LengthUnit =
    Math.abs(sourceUnitScale - 0.01) < 1e-4
      ? "cm"
      : Math.abs(sourceUnitScale - 0.001) < 1e-5
        ? "mm"
        : Math.abs(sourceUnitScale - 1000) < 1
          ? "km"
          : Math.abs(sourceUnitScale - 0.0254) < 1e-4
            ? "in"
            : Math.abs(sourceUnitScale - 0.3048) < 1e-4
              ? "ft"
              : "m";

  return parseAssetBuffer(record, unit);
}

/**
 * Clones a cached Three.js Group with independent material instances so
 * editing color/roughness/metalness/opacity/wireframe never leaks across instances.
 */
export function cloneAssetForInstance(prototype: THREE.Group): THREE.Group {
  const clone = prototype.clone(true);
  clone.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      if (Array.isArray(node.material)) {
        node.material = node.material.map((m) => m.clone());
      } else if (node.material) {
        node.material = node.material.clone();
      }
      node.castShadow = true;
      node.receiveShadow = true;
    }
  });
  return clone;
}

/** Applies inspector Material tab PBR overrides to an instanced imported asset group. */
export function applyMaterialOverrides(
  group: THREE.Object3D,
  material: MaterialProps,
  isSelected: boolean
): void {
  const opacity = material.opacity ?? 1;
  group.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial;
      if (!std) continue;
      if (material.overrideColor && std.color) std.color.set(material.color);
      if (typeof material.roughness === "number" && "roughness" in std) {
        std.roughness = material.roughness;
      }
      if (typeof material.metalness === "number" && "metalness" in std) {
        std.metalness = material.metalness;
      }
      if (typeof material.wireframe === "boolean") {
        std.wireframe = material.wireframe;
      }
      if ("opacity" in std) {
        std.opacity = opacity;
        std.transparent = opacity < 0.99;
      }
      if (std.emissive) {
        if (isSelected) {
          std.emissive.set("#38bdf8");
          std.emissiveIntensity = 0.28;
        } else if (material.emissive && material.emissive !== "#000000") {
          std.emissive.set(material.emissive);
          std.emissiveIntensity = 0.45;
        } else {
          std.emissive.set("#000000");
          std.emissiveIntensity = 0;
        }
      }
      std.needsUpdate = true;
    }
  });
}

/** Frees GPU geometries, materials, and textures attached to a Three.js Object3D tree. */
export function disposeObject3D(root: THREE.Object3D): void {
  const disposedGeoms = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  root.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      if (node.geometry && !disposedGeoms.has(node.geometry)) {
        disposedGeoms.add(node.geometry);
        node.geometry.dispose();
      }
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      for (const m of mats) {
        if (!m || disposedMats.has(m)) continue;
        disposedMats.add(m);
        m.dispose();
      }
    }
  });
}
