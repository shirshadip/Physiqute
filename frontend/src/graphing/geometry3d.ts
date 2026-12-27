/**
 * Pure TypeScript 3D mathematical geometry generators (zero React imports).
 * Supports explicit surfaces z = f(x, y), parametric 3D curves (x(t), y(t), z(t)),
 * implicit 3D isosurfaces F(x, y, z) = 0 via Marching Tetrahedra, and 3D vector fields.
 */

export interface MeshBuffers {
  positions: Float32Array;
  colors: Float32Array;
  indices?: Uint32Array;
  hasInvalid: boolean;
}

export interface VectorArrowSample {
  ox: number;
  oy: number;
  oz: number;
  dx: number;
  dy: number;
  dz: number;
  mag: number;
}

function paletteColor(t: number, palette: "viridis" | "prism" | "thermal" | "solid"): [number, number, number] {
  const u = Math.max(0, Math.min(1, t));
  if (palette === "thermal") {
    return [u, Math.max(0, 1 - Math.abs(u - 0.5) * 2), 1 - u];
  }
  if (palette === "prism") {
    const r = Math.min(1, Math.max(0, 1.5 - Math.abs(4 * u - 3)));
    const g = Math.min(1, Math.max(0, 1.5 - Math.abs(4 * u - 2)));
    const b = Math.min(1, Math.max(0, 1.5 - Math.abs(4 * u - 1)));
    return [r, g, b];
  }
  // Viridis-inspired clean scientific ramp
  const r = 0.267 + u * (0.993 - 0.267) * u;
  const g = 0.005 + Math.sin(u * Math.PI * 0.65) * 0.9;
  const b = 0.329 + Math.sin(u * Math.PI) * 0.5 - u * 0.19;
  return [Math.max(0, Math.min(1, r)), Math.max(0, Math.min(1, g)), Math.max(0, Math.min(1, b))];
}

/** Builds indexed 3D surface mesh buffers for z = f(x, y) over [-range, range]². */
export function buildSurface3D(
  evalZ: (x: number, y: number) => number,
  range: number,
  resolution: number,
  palette: "viridis" | "prism" | "thermal" | "solid" = "viridis"
): MeshBuffers {
  const res = Math.max(8, Math.min(96, Math.round(resolution)));
  const count = (res + 1) * (res + 1);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const valid = new Uint8Array(count);

  let zMin = Infinity;
  let zMax = -Infinity;
  const zVals = new Float32Array(count);

  const step = (range * 2) / res;
  for (let iy = 0; iy <= res; iy++) {
    const mathY = -range + iy * step;
    for (let ix = 0; ix <= res; ix++) {
      const mathX = -range + ix * step;
      const idx = iy * (res + 1) + ix;
      const z = evalZ(mathX, mathY);
      if (Number.isFinite(z) && Math.abs(z) < range * 6) {
        valid[idx] = 1;
        zVals[idx] = z;
        if (z < zMin) zMin = z;
        if (z > zMax) zMax = z;
      } else {
        zVals[idx] = 0;
      }
      // Map math (x, y, z-up) -> Three.js (x, z-as-Y-up, -y)
      positions[idx * 3] = mathX;
      positions[idx * 3 + 1] = zVals[idx];
      positions[idx * 3 + 2] = -mathY;
    }
  }

  const zSpan = Math.max(1e-4, zMax - zMin);
  for (let i = 0; i < count; i++) {
    const t = Number.isFinite(zMin) ? (zVals[i] - zMin) / zSpan : 0.5;
    const [r, g, b] = paletteColor(t, palette);
    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }

  const idxList: number[] = [];
  for (let iy = 0; iy < res; iy++) {
    for (let ix = 0; ix < res; ix++) {
      const a = iy * (res + 1) + ix;
      const b = a + 1;
      const c = a + (res + 1);
      const d = c + 1;
      if (valid[a] && valid[b] && valid[c]) idxList.push(a, b, c);
      if (valid[b] && valid[d] && valid[c]) idxList.push(b, d, c);
    }
  }

  return {
    positions,
    colors,
    indices: new Uint32Array(idxList),
    hasInvalid: false,
  };
}

/** Samples a 3D parametric curve (x(t), y(t), z(t)) mapped to Three.js Y-up coordinates. */
export function buildParametricCurve3D(
  evalPoint: (t: number) => [number, number, number],
  tMin: number,
  tMax: number,
  segments = 240
): Float32Array {
  const pts: number[] = [];
  const step = (tMax - tMin) / Math.max(8, segments);
  for (let i = 0; i <= segments; i++) {
    const t = tMin + i * step;
    const [x, y, z] = evalPoint(t);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      pts.push(x, z, -y);
    }
  }
  return new Float32Array(pts);
}

// 6 tetrahedra decomposing a unit cube (0..7)
const CUBE_TETS: ReadonlyArray<[number, number, number, number]> = [
  [0, 5, 1, 6],
  [0, 1, 2, 6],
  [0, 2, 3, 6],
  [0, 3, 7, 6],
  [0, 7, 4, 6],
  [0, 4, 5, 6],
];

const CUBE_CORNERS: ReadonlyArray<[number, number, number]> = [
  [0, 0, 0],
  [1, 0, 0],
  [1, 1, 0],
  [0, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [1, 1, 1],
  [0, 1, 1],
];

/**
 * Lightweight Marching Tetrahedra isosurface extractor for F(x, y, z) = 0.
 * Handles spheres, hyperboloids, ellipsoids, gyroids cleanly without lookup tables.
 */
export function buildImplicitSurface3D(
  evalF: (x: number, y: number, z: number) => number,
  range: number,
  resolution = 18
): MeshBuffers {
  const res = Math.max(8, Math.min(30, Math.round(resolution)));
  const step = (range * 2) / res;
  const tris: number[] = [];
  const cols: number[] = [];

  const interp = (
    p1: [number, number, number],
    v1: number,
    p2: [number, number, number],
    v2: number
  ): [number, number, number] => {
    const denom = v2 - v1;
    const t = Math.abs(denom) < 1e-8 ? 0.5 : Math.max(0, Math.min(1, -v1 / denom));
    return [
      p1[0] + t * (p2[0] - p1[0]),
      p1[1] + t * (p2[1] - p1[1]),
      p1[2] + t * (p2[2] - p1[2]),
    ];
  };

  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number]
  ) => {
    for (const p of [a, b, c]) {
      // Map math (x,y,z-up) -> Three (x,z,-y)
      tris.push(p[0], p[2], -p[1]);
      const h = (p[2] + range) / (range * 2);
      const [cr, cg, cb] = paletteColor(h, "viridis");
      cols.push(cr, cg, cb);
    }
  };

  const gridN = res + 1;
  const field = new Float32Array(gridN * gridN * gridN);
  for (let iz = 0; iz < gridN; iz++) {
    const z = -range + iz * step;
    for (let iy = 0; iy < gridN; iy++) {
      const y = -range + iy * step;
      for (let ix = 0; ix < gridN; ix++) {
        const x = -range + ix * step;
        const val = evalF(x, y, z);
        field[(iz * gridN + iy) * gridN + ix] = Number.isFinite(val) ? val : 1e6;
      }
    }
  }

  for (let iz = 0; iz < res; iz++) {
    for (let iy = 0; iy < res; iy++) {
      for (let ix = 0; ix < res; ix++) {
        const cp: Array<[number, number, number]> = [];
        const cv: number[] = [];
        for (let k = 0; k < 8; k++) {
          const [ox, oy, oz] = CUBE_CORNERS[k];
          cp.push([-range + (ix + ox) * step, -range + (iy + oy) * step, -range + (iz + oz) * step]);
          cv.push(field[((iz + oz) * gridN + (iy + oy)) * gridN + (ix + ox)]);
        }

        for (const tet of CUBE_TETS) {
          const inside: number[] = [];
          const outside: number[] = [];
          for (const idx of tet) {
            if (cv[idx] < 0) inside.push(idx);
            else outside.push(idx);
          }
          if (inside.length === 0 || inside.length === 4) continue;

          if (inside.length === 1 || inside.length === 3) {
            const solo = inside.length === 1 ? inside[0] : outside[0];
            const rest = inside.length === 1 ? outside : inside;
            const p0 = interp(cp[solo], cv[solo], cp[rest[0]], cv[rest[0]]);
            const p1 = interp(cp[solo], cv[solo], cp[rest[1]], cv[rest[1]]);
            const p2 = interp(cp[solo], cv[solo], cp[rest[2]], cv[rest[2]]);
            pushTri(p0, p1, p2);
          } else {
            // 2 inside, 2 outside -> quad (2 triangles)
            const [a, b] = inside;
            const [c, d] = outside;
            const p0 = interp(cp[a], cv[a], cp[c], cv[c]);
            const p1 = interp(cp[a], cv[a], cp[d], cv[d]);
            const p2 = interp(cp[b], cv[b], cp[c], cv[c]);
            const p3 = interp(cp[b], cv[b], cp[d], cv[d]);
            pushTri(p0, p1, p2);
            pushTri(p2, p1, p3);
          }
        }
      }
    }
  }

  return {
    positions: new Float32Array(tris),
    colors: new Float32Array(cols),
    hasInvalid: false,
  };
}

/** Samples a 3D vector field over a regular grid for arrow visualization. */
export function sampleVectorField3D(
  evalVec: (x: number, y: number, z: number) => [number, number, number],
  range: number,
  density = 4
): VectorArrowSample[] {
  const n = Math.max(2, Math.min(7, density));
  const step = (range * 2) / n;
  const out: VectorArrowSample[] = [];
  for (let iz = 0; iz <= n; iz++) {
    const mz = -range + iz * step;
    for (let iy = 0; iy <= n; iy++) {
      const my = -range + iy * step;
      for (let ix = 0; ix <= n; ix++) {
        const mx = -range + ix * step;
        const [fx, fy, fz] = evalVec(mx, my, mz);
        const mag = Math.hypot(fx, fy, fz);
        if (Number.isFinite(mag) && mag > 1e-4) {
          out.push({ ox: mx, oy: mz, oz: -my, dx: fx, dy: fz, dz: -fy, mag });
        }
      }
    }
  }
  return out;
}
