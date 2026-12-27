/**
 * Pure TypeScript mesh geometry analyzer & collider generator.
 * Zero React/DOM dependencies so it runs identically in browsers and Bun tests.
 */

import type { BodyType, ColliderConfig, Vec3 } from "./scene-types";

export interface RawMeshGeometryData {
  /** Flat XYZ vertex positions (length multiple of 3) */
  vertices: Float32Array;
  /** Triangle indices (length multiple of 3). If absent, vertices are treated as triangle soup. */
  indices?: Uint32Array;
}

export interface GeometryAnalysisReport {
  vertexCount: number;
  triangleCount: number;
  degenerateTriangles: number;
  invalidVertices: number;
  boundingMin: Vec3;
  boundingMax: Vec3;
  boundingSize: Vec3;
  boundingCenter: Vec3;
  boundingRadius: number;
  surfaceArea: number;
  enclosedVolume: number | null;
  isManifoldApprox: boolean;
  volumeNote: string;
  complexity: "low" | "medium" | "high" | "very_high";
  warnings: string[];
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

export function analyzeMeshGeometry(data: RawMeshGeometryData): GeometryAnalysisReport {
  const verts = data.vertices;
  const idx = data.indices;
  const vertCount = Math.floor(verts.length / 3);
  const triCount = idx ? Math.floor(idx.length / 3) : Math.floor(vertCount / 3);

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let invalidVertices = 0;

  for (let i = 0; i < vertCount; i++) {
    const x = verts[i * 3];
    const y = verts[i * 3 + 1];
    const z = verts[i * 3 + 2];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      invalidVertices++;
      continue;
    }
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }

  if (!Number.isFinite(minX)) {
    minX = minY = minZ = 0;
    maxX = maxY = maxZ = 0;
  }

  const size: Vec3 = {
    x: Math.max(0, maxX - minX),
    y: Math.max(0, maxY - minY),
    z: Math.max(0, maxZ - minZ),
  };
  const center: Vec3 = {
    x: (minX + maxX) * 0.5,
    y: (minY + maxY) * 0.5,
    z: (minZ + maxZ) * 0.5,
  };

  let maxRadSq = 0;
  for (let i = 0; i < vertCount; i++) {
    const dx = verts[i * 3] - center.x;
    const dy = verts[i * 3 + 1] - center.y;
    const dz = verts[i * 3 + 2] - center.z;
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(dz)) continue;
    const r2 = dx * dx + dy * dy + dz * dz;
    if (r2 > maxRadSq) maxRadSq = r2;
  }

  let area = 0;
  let signedVolume = 0;
  let degenerateTriangles = 0;
  const edgeCounts = idx && triCount <= 25000 ? new Map<string, number>() : null;

  for (let t = 0; t < triCount; t++) {
    const ia = idx ? idx[t * 3] : t * 3;
    const ib = idx ? idx[t * 3 + 1] : t * 3 + 1;
    const ic = idx ? idx[t * 3 + 2] : t * 3 + 2;
    if (ia >= vertCount || ib >= vertCount || ic >= vertCount) {
      degenerateTriangles++;
      continue;
    }

    const ax = verts[ia * 3], ay = verts[ia * 3 + 1], az = verts[ia * 3 + 2];
    const bx = verts[ib * 3], by = verts[ib * 3 + 1], bz = verts[ib * 3 + 2];
    const cx = verts[ic * 3], cy = verts[ic * 3 + 1], cz = verts[ic * 3 + 2];

    if (
      !Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(az) ||
      !Number.isFinite(bx) || !Number.isFinite(by) || !Number.isFinite(bz) ||
      !Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(cz)
    ) {
      degenerateTriangles++;
      continue;
    }

    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const acx = cx - ax, acy = cy - ay, acz = cz - az;
    const crx = aby * acz - abz * acy;
    const cry = abz * acx - abx * acz;
    const crz = abx * acy - aby * acx;
    const triArea = 0.5 * Math.hypot(crx, cry, crz);
    if (triArea < 1e-10) {
      degenerateTriangles++;
      continue;
    }
    area += triArea;

    // Signed tetrahedron volume relative to bounding center improves numerical stability
    const tax = ax - center.x, tay = ay - center.y, taz = az - center.z;
    const tbx = bx - center.x, tby = by - center.y, tbz = bz - center.z;
    const tcx = cx - center.x, tcy = cy - center.y, tcz = cz - center.z;
    const cbcx = tby * tcz - tbz * tcy;
    const cbcy = tbz * tcx - tbx * tcz;
    const cbcz = tbx * tcy - tby * tcx;
    signedVolume += (tax * cbcx + tay * cbcy + taz * cbcz) / 6;

    if (edgeCounts) {
      const k1 = edgeKey(ia, ib);
      const k2 = edgeKey(ib, ic);
      const k3 = edgeKey(ic, ia);
      edgeCounts.set(k1, (edgeCounts.get(k1) ?? 0) + 1);
      edgeCounts.set(k2, (edgeCounts.get(k2) ?? 0) + 1);
      edgeCounts.set(k3, (edgeCounts.get(k3) ?? 0) + 1);
    }
  }

  let isManifoldApprox = false;
  let openEdges = 0;
  let nonManifoldEdges = 0;
  if (edgeCounts && edgeCounts.size > 0) {
    for (const c of edgeCounts.values()) {
      if (c === 1) openEdges++;
      else if (c > 2) nonManifoldEdges++;
    }
    isManifoldApprox = openEdges === 0 && nonManifoldEdges === 0 && triCount >= 4;
  } else {
    isManifoldApprox = triCount >= 4 && Math.abs(signedVolume) > 1e-7 && degenerateTriangles < triCount * 0.25;
  }

  const warnings: string[] = [];
  if (invalidVertices > 0) warnings.push(`${invalidVertices} invalid/NaN vertices ignored.`);
  if (degenerateTriangles > 0) warnings.push(`${degenerateTriangles} degenerate triangles skipped.`);
  if (openEdges > 0) warnings.push(`Mesh appears open (${openEdges} boundary edges); enclosed volume is unavailable.`);
  if (nonManifoldEdges > 0) warnings.push(`Detected ${nonManifoldEdges} non-manifold edges.`);

  const complexity: GeometryAnalysisReport["complexity"] =
    triCount >= 150000 ? "very_high" : triCount >= 50000 ? "high" : triCount >= 10000 ? "medium" : "low";
  if (complexity === "high") warnings.push("High triangle count — prefer convex hull or primitive colliders.");
  if (complexity === "very_high") warnings.push("Very high complexity — mesh may slow rendering; avoid trimesh colliders.");

  const absVol = Math.abs(signedVolume);
  const validVol = isManifoldApprox && openEdges === 0 && absVol > 1e-8;

  return {
    vertexCount: vertCount,
    triangleCount: triCount,
    degenerateTriangles,
    invalidVertices,
    boundingMin: { x: minX, y: minY, z: minZ },
    boundingMax: { x: maxX, y: maxY, z: maxZ },
    boundingSize: size,
    boundingCenter: center,
    boundingRadius: Math.sqrt(maxRadSq),
    surfaceArea: area,
    enclosedVolume: validVol ? absVol : null,
    isManifoldApprox,
    volumeNote: validVol
      ? "Calculated via signed tetrahedral divergence integral (watertight check passed)."
      : openEdges > 0
        ? "Mesh is open/non-watertight; volume cannot be calculated reliably."
        : triCount > 25000
          ? "Volume skipped or unverified (edge manifold check capped at 25k tris for speed)."
          : "Mesh does not enclose a valid non-zero volume.",
    complexity,
    warnings,
  };
}

/** Deterministic uniform stride downsampling for fast Rapier convex hull generation. */
export function sampleHullPoints(vertices: Float32Array, maxPoints = 900): Float32Array {
  const totalVerts = Math.floor(vertices.length / 3);
  if (totalVerts <= maxPoints) {
    const out: number[] = [];
    for (let i = 0; i < totalVerts; i++) {
      const x = vertices[i * 3], y = vertices[i * 3 + 1], z = vertices[i * 3 + 2];
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) out.push(x, y, z);
    }
    return new Float32Array(out);
  }
  const stride = totalVerts / maxPoints;
  const out: number[] = [];
  for (let s = 0; s < maxPoints; s++) {
    const i = Math.min(totalVerts - 1, Math.floor(s * stride));
    const x = vertices[i * 3], y = vertices[i * 3 + 1], z = vertices[i * 3 + 2];
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) out.push(x, y, z);
  }
  return new Float32Array(out);
}

/** Default safe interaction bitmasks (group 1 collides with all 16 groups). */
export function defaultColliderConfig(
  id: string,
  shape: ColliderConfig["shape"],
  size?: Vec3,
  offset: Vec3 = { x: 0, y: 0, z: 0 }
): ColliderConfig {
  return {
    id,
    shape,
    offset,
    rotationDeg: { x: 0, y: 0, z: 0 },
    size: size ? { ...size } : undefined,
    radius: size ? Math.max(0.05, Math.max(size.x, size.z) * 0.5) : undefined,
    halfHeight: size ? Math.max(0.05, size.y * 0.5) : undefined,
    collisionGroup: 0b0001,
    collisionMask: 0xffff,
    solverGroup: 0b0001,
    solverMask: 0xffff,
    isSensor: false,
  };
}

/** Suggests a safe initial collider shape based on body type and mesh complexity. */
export function recommendCollider(
  bodyType: BodyType,
  report: GeometryAnalysisReport
): { collider: ColliderConfig; warning?: string } {
  const id = `col_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  if (bodyType === "static" && report.triangleCount > 0 && report.triangleCount <= 100000) {
    return {
      collider: defaultColliderConfig(id, "trimesh", report.boundingSize, { x: 0, y: 0, z: 0 }),
    };
  }
  if (report.triangleCount > 100000) {
    return {
      collider: defaultColliderConfig(id, "box", report.boundingSize, report.boundingCenter),
      warning: "Mesh exceeds 100k triangles; defaulted to Box collider for stable real-time performance.",
    };
  }
  if (report.vertexCount >= 4 && report.triangleCount >= 4) {
    return {
      collider: defaultColliderConfig(id, "convex_hull", report.boundingSize, { x: 0, y: 0, z: 0 }),
      warning:
        bodyType === "static"
          ? undefined
          : report.isManifoldApprox
            ? undefined
            : "Open/non-manifold mesh: using Convex Hull collider approximation for dynamic simulation.",
    };
  }
  return {
    collider: defaultColliderConfig(id, "box", report.boundingSize, report.boundingCenter),
  };
}

/**
 * Generates an approximate compound set of axis-aligned box colliders
 * by voxelizing mesh vertices into a coarse grid (up to 3x3x3 = 27 boxes).
 * Useful for concave dynamic bodies (chairs, L-brackets, frames) where a single box fills empty space.
 */
export function generateCompoundBoxColliders(
  vertices: Float32Array,
  gridRes = 3
): ColliderConfig[] {
  const res = Math.max(2, Math.min(4, Math.floor(gridRes)));
  const vertCount = Math.floor(vertices.length / 3);
  if (vertCount < 4) return [];

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < vertCount; i++) {
    const x = vertices[i * 3], y = vertices[i * 3 + 1], z = vertices[i * 3 + 2];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }

  const sx = Math.max(1e-4, maxX - minX);
  const sy = Math.max(1e-4, maxY - minY);
  const sz = Math.max(1e-4, maxZ - minZ);
  const cellW = sx / res;
  const cellH = sy / res;
  const cellD = sz / res;

  const occupied = new Set<string>();
  for (let i = 0; i < vertCount; i++) {
    const x = vertices[i * 3], y = vertices[i * 3 + 1], z = vertices[i * 3 + 2];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    const gx = Math.min(res - 1, Math.max(0, Math.floor(((x - minX) / sx) * res)));
    const gy = Math.min(res - 1, Math.max(0, Math.floor(((y - minY) / sy) * res)));
    const gz = Math.min(res - 1, Math.max(0, Math.floor(((z - minZ) / sz) * res)));
    occupied.add(`${gx},${gy},${gz}`);
  }

  const colliders: ColliderConfig[] = [];
  let idx = 0;
  for (const key of occupied) {
    const [gx, gy, gz] = key.split(",").map(Number);
    colliders.push(
      defaultColliderConfig(
        `col_cmp_${idx++}_${Date.now().toString(36)}`,
        "box",
        { x: +cellW.toFixed(4), y: +cellH.toFixed(4), z: +cellD.toFixed(4) },
        {
          x: +(minX + (gx + 0.5) * cellW).toFixed(4),
          y: +(minY + (gy + 0.5) * cellH).toFixed(4),
          z: +(minZ + (gz + 0.5) * cellD).toFixed(4),
        }
      )
    );
  }
  return colliders;
}
