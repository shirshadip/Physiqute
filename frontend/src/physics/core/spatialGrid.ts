/**
 * Bounded uniform spatial grid using counting sort (~O(N) build & 3×3 neighbor query).
 * Clean-room adaptation of the counting-sort grid pattern studied in
 * fluid-particles (MIT, PSCactux), modified for bounded non-toroidal lab domains
 * with clamped cell indices and zero per-frame allocations.
 */
export class SpatialGrid2D {
  cols = 1;
  rows = 1;
  cellSize = 1;
  cellStart = new Int32Array(2);
  items = new Int32Array(0);
  private cellOf = new Int32Array(0);
  private cursor = new Int32Array(2);

  constructor(
    public minX: number,
    public minY: number,
    public maxX: number,
    public maxY: number,
    cellSize: number
  ) {
    this.configure(minX, minY, maxX, maxY, cellSize);
  }

  configure(minX: number, minY: number, maxX: number, maxY: number, cellSize: number): void {
    this.minX = minX;
    this.minY = minY;
    this.maxX = maxX;
    this.maxY = maxY;
    this.cellSize = Math.max(1e-3, cellSize);
    this.cols = Math.max(1, Math.ceil((maxX - minX) / this.cellSize));
    this.rows = Math.max(1, Math.ceil((maxY - minY) / this.cellSize));
    const total = this.cols * this.rows;
    if (this.cellStart.length !== total + 1) {
      this.cellStart = new Int32Array(total + 1);
      this.cursor = new Int32Array(total);
    }
  }

  private clampCol(cx: number): number {
    return cx < 0 ? 0 : cx >= this.cols ? this.cols - 1 : cx;
  }

  private clampRow(cy: number): number {
    return cy < 0 ? 0 : cy >= this.rows ? this.rows - 1 : cy;
  }

  cellIndex(x: number, y: number): number {
    const cx = this.clampCol(Math.floor((x - this.minX) / this.cellSize));
    const cy = this.clampRow(Math.floor((y - this.minY) / this.cellSize));
    return cy * this.cols + cx;
  }

  /** Buckets `count` particles from interleaved (x, y) Float32Array. */
  build(posXY: Float32Array, count: number): void {
    if (this.items.length < count) {
      this.items = new Int32Array(count);
      this.cellOf = new Int32Array(count);
    }
    const start = this.cellStart;
    start.fill(0);

    for (let i = 0; i < count; i++) {
      const c = this.cellIndex(posXY[i * 2], posXY[i * 2 + 1]);
      this.cellOf[i] = c;
      start[c + 1]++;
    }

    for (let c = 1; c < start.length; c++) {
      start[c] += start[c - 1];
    }

    for (let c = 0; c < this.cursor.length; c++) {
      this.cursor[c] = start[c];
    }

    for (let i = 0; i < count; i++) {
      const c = this.cellOf[i];
      this.items[this.cursor[c]++] = i;
    }
  }

  /** Calls `visitor(neighborIndex)` for every particle in the 3×3 neighborhood cells. */
  forEachNeighbor(x: number, y: number, visitor: (idx: number) => void): void {
    const cx = this.clampCol(Math.floor((x - this.minX) / this.cellSize));
    const cy = this.clampRow(Math.floor((y - this.minY) / this.cellSize));
    const r0 = cy > 0 ? cy - 1 : 0;
    const r1 = cy + 1 < this.rows ? cy + 1 : this.rows - 1;
    const c0 = cx > 0 ? cx - 1 : 0;
    const c1 = cx + 1 < this.cols ? cx + 1 : this.cols - 1;

    for (let r = r0; r <= r1; r++) {
      const rowOffset = r * this.cols;
      for (let c = c0; c <= c1; c++) {
        const cell = rowOffset + c;
        const begin = this.cellStart[cell];
        const end = this.cellStart[cell + 1];
        for (let k = begin; k < end; k++) {
          visitor(this.items[k]);
        }
      }
    }
  }
}
