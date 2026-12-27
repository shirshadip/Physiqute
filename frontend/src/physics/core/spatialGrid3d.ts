/**
 * Bounded 3D uniform spatial grid using counting sort (~O(N) build & 3×3×3 neighbor query).
 * Zero per-frame allocations — designed for interactive 3D SPH particles.
 */
export class SpatialGrid3D {
  cols = 1;
  rows = 1;
  slices = 1;
  cellSize = 1;
  cellStart = new Int32Array(2);
  items = new Int32Array(0);
  private cellOf = new Int32Array(0);
  private cursor = new Int32Array(2);

  constructor(
    public minX: number,
    public minY: number,
    public minZ: number,
    public maxX: number,
    public maxY: number,
    public maxZ: number,
    cellSize: number
  ) {
    this.configure(minX, minY, minZ, maxX, maxY, maxZ, cellSize);
  }

  configure(
    minX: number,
    minY: number,
    minZ: number,
    maxX: number,
    maxY: number,
    maxZ: number,
    cellSize: number
  ): void {
    this.minX = minX;
    this.minY = minY;
    this.minZ = minZ;
    this.maxX = maxX;
    this.maxY = maxY;
    this.maxZ = maxZ;
    this.cellSize = Math.max(1e-3, cellSize);
    this.cols = Math.max(1, Math.ceil((maxX - minX) / this.cellSize));
    this.rows = Math.max(1, Math.ceil((maxY - minY) / this.cellSize));
    this.slices = Math.max(1, Math.ceil((maxZ - minZ) / this.cellSize));
    const total = this.cols * this.rows * this.slices;
    if (this.cellStart.length !== total + 1) {
      this.cellStart = new Int32Array(total + 1);
      this.cursor = new Int32Array(total);
    }
  }

  private clamp(v: number, max: number): number {
    return v < 0 ? 0 : v >= max ? max - 1 : v;
  }

  cellIndex(x: number, y: number, z: number): number {
    const cx = this.clamp(Math.floor((x - this.minX) / this.cellSize), this.cols);
    const cy = this.clamp(Math.floor((y - this.minY) / this.cellSize), this.rows);
    const cz = this.clamp(Math.floor((z - this.minZ) / this.cellSize), this.slices);
    return (cz * this.rows + cy) * this.cols + cx;
  }

  /** Buckets `count` particles from interleaved (x, y, z) Float32Array. */
  build(posXYZ: Float32Array, count: number): void {
    if (this.items.length < count) {
      this.items = new Int32Array(count);
      this.cellOf = new Int32Array(count);
    }
    const start = this.cellStart;
    start.fill(0);

    for (let i = 0; i < count; i++) {
      const o = i * 3;
      const c = this.cellIndex(posXYZ[o], posXYZ[o + 1], posXYZ[o + 2]);
      this.cellOf[i] = c;
      start[c + 1]++;
    }

    for (let c = 1; c < start.length; c++) start[c] += start[c - 1];
    for (let c = 0; c < this.cursor.length; c++) this.cursor[c] = start[c];

    for (let i = 0; i < count; i++) {
      const c = this.cellOf[i];
      this.items[this.cursor[c]++] = i;
    }
  }

  /** Calls `visitor(neighborIndex)` for every particle in the 3×3×3 cell block. */
  forEachNeighbor(
    x: number,
    y: number,
    z: number,
    visitor: (idx: number) => void
  ): void {
    const cx = this.clamp(Math.floor((x - this.minX) / this.cellSize), this.cols);
    const cy = this.clamp(Math.floor((y - this.minY) / this.cellSize), this.rows);
    const cz = this.clamp(Math.floor((z - this.minZ) / this.cellSize), this.slices);
    const x0 = cx > 0 ? cx - 1 : 0;
    const x1 = cx + 1 < this.cols ? cx + 1 : this.cols - 1;
    const y0 = cy > 0 ? cy - 1 : 0;
    const y1 = cy + 1 < this.rows ? cy + 1 : this.rows - 1;
    const z0 = cz > 0 ? cz - 1 : 0;
    const z1 = cz + 1 < this.slices ? cz + 1 : this.slices - 1;

    for (let sz = z0; sz <= z1; sz++) {
      const zOff = sz * this.rows;
      for (let ry = y0; ry <= y1; ry++) {
        const yOff = (zOff + ry) * this.cols;
        for (let rx = x0; rx <= x1; rx++) {
          const cell = yOff + rx;
          const begin = this.cellStart[cell];
          const end = this.cellStart[cell + 1];
          for (let k = begin; k < end; k++) {
            visitor(this.items[k]);
          }
        }
      }
    }
  }
}
