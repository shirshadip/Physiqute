/**
 * Interactive 3D SPH (Smoothed Particle Hydrodynamics) Fluid Solver.
 * Uses SpatialGrid3D counting sort (~O(N)) + 3D Poly6/Spiky kernels +
 * near-pressure anti-clumping + symplectic semi-implicit Euler.
 *
 * Scientific honesty notice:
 *   This is a real-time Lagrangian particle approximation suitable for
 *   interactive 3D classroom dam-break and fluid-region demonstrations,
 *   NOT engineering-grade turbulent/compressible CFD.
 */

import { SpatialGrid3D } from "../core/spatialGrid3d";

export interface SphFluid3DConfig {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  smoothingRadius: number;
  restDensity: number;
  pressureMultiplier: number;
  nearPressureMultiplier: number;
  viscosity: number;
  gravityY: number;
  maxAccel: number;
  boundaryDamping: number;
}

export const DEFAULT_SPH_3D_CONFIG: SphFluid3DConfig = {
  minX: -2.4,
  maxX: 2.4,
  minY: 0.12,
  maxY: 4.5,
  minZ: -2.0,
  maxZ: 2.0,
  smoothingRadius: 0.56,
  restDensity: 6.5,
  pressureMultiplier: 18.0,
  nearPressureMultiplier: 12.0,
  viscosity: 0.25,
  gravityY: -9.81,
  maxAccel: 60.0,
  boundaryDamping: 0.42,
};

export class SphFluid3D {
  readonly count: number;
  readonly pos: Float32Array;
  readonly vel: Float32Array;
  readonly density: Float32Array;
  readonly nearDensity: Float32Array;
  readonly pressure: Float32Array;
  readonly acc: Float32Array;
  readonly config: SphFluid3DConfig;
  readonly massPerParticle = 1.0;
  readonly initialMass: number;
  private readonly grid: SpatialGrid3D;

  private readonly poly6Factor: number;
  private readonly spikyGradFactor: number;

  constructor(count: number, config: Partial<SphFluid3DConfig> = {}) {
    this.count = Math.max(1, count);
    this.config = { ...DEFAULT_SPH_3D_CONFIG, ...config };

    this.pos = new Float32Array(this.count * 3);
    this.vel = new Float32Array(this.count * 3);
    this.density = new Float32Array(this.count);
    this.nearDensity = new Float32Array(this.count);
    this.pressure = new Float32Array(this.count);
    this.acc = new Float32Array(this.count * 3);

    const h = this.config.smoothingRadius;
    // Standard 3D SPH smoothing kernel normalization factors
    this.poly6Factor = 315 / (64 * Math.PI * Math.pow(h, 9));
    this.spikyGradFactor = -45 / (Math.PI * Math.pow(h, 6));

    this.grid = new SpatialGrid3D(
      this.config.minX,
      this.config.minY,
      this.config.minZ,
      this.config.maxX,
      this.config.maxY,
      this.config.maxZ,
      h
    );

    this.initialMass = this.count * this.massPerParticle;
    this.resetDamBreak();
  }

  resetDamBreak(): void {
    const spacing = this.config.smoothingRadius * 0.6;
    const sideX = Math.max(2, Math.floor((this.config.maxX - this.config.minX) * 0.48 / spacing));
    const sideZ = Math.max(2, Math.floor((this.config.maxZ - this.config.minZ) * 0.75 / spacing));
    const x0 = this.config.minX + 0.28;
    const y0 = this.config.minY + 0.25;
    const z0 = this.config.minZ + 0.45;

    for (let i = 0; i < this.count; i++) {
      const ix = i % sideX;
      const iz = Math.floor(i / sideX) % sideZ;
      const iy = Math.floor(i / (sideX * sideZ));
      const jx = (((i * 73) % 11) - 5) * 0.005;
      const jz = (((i * 41) % 11) - 5) * 0.005;
      const o = i * 3;
      this.pos[o] = Math.min(this.config.maxX - 0.12, x0 + ix * spacing + jx);
      this.pos[o + 1] = Math.min(this.config.maxY - 0.12, y0 + iy * spacing);
      this.pos[o + 2] = Math.min(this.config.maxZ - 0.12, z0 + iz * spacing + jz);
      this.vel[o] = 0;
      this.vel[o + 1] = 0;
      this.vel[o + 2] = 0;
    }
    this.computeDensity();
  }

  private computeDensity(): void {
    const { smoothingRadius: h, restDensity, pressureMultiplier } = this.config;
    const h2 = h * h;
    this.grid.build(this.pos, this.count);

    for (let i = 0; i < this.count; i++) {
      const oi = i * 3;
      const xi = this.pos[oi];
      const yi = this.pos[oi + 1];
      const zi = this.pos[oi + 2];
      let rho = 0;
      let nearRho = 0;

      this.grid.forEachNeighbor(xi, yi, zi, (j) => {
        const oj = j * 3;
        const dx = xi - this.pos[oj];
        const dy = yi - this.pos[oj + 1];
        const dz = zi - this.pos[oj + 2];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < h2) {
          const diff = h2 - d2;
          rho += this.massPerParticle * this.poly6Factor * diff * diff * diff;
          const q = 1 - Math.sqrt(d2) / h;
          nearRho += this.massPerParticle * q * q * q;
        }
      });

      this.density[i] = Math.max(0.01, rho);
      this.nearDensity[i] = Math.max(0.01, nearRho);
      this.pressure[i] = Math.max(0, (this.density[i] - restDensity) * pressureMultiplier);
    }
  }

  step(dt: number): void {
    const hStep = Math.min(0.016, Math.max(0, dt));
    if (hStep <= 0) return;

    const {
      smoothingRadius: h,
      nearPressureMultiplier,
      viscosity,
      gravityY,
      maxAccel,
      minX,
      maxX,
      minY,
      maxY,
      minZ,
      maxZ,
      boundaryDamping,
    } = this.config;
    const h2 = h * h;

    this.computeDensity();

    for (let i = 0; i < this.count; i++) {
      const oi = i * 3;
      const xi = this.pos[oi];
      const yi = this.pos[oi + 1];
      const zi = this.pos[oi + 2];
      const vxi = this.vel[oi];
      const vyi = this.vel[oi + 1];
      const vzi = this.vel[oi + 2];
      const pi = this.pressure[i];
      const rhoI = this.density[i];
      const nRhoI = this.nearDensity[i];

      let ax = 0;
      let ay = gravityY;
      let az = 0;

      this.grid.forEachNeighbor(xi, yi, zi, (j) => {
        if (j === i) return;
        const oj = j * 3;
        const dx = xi - this.pos[oj];
        const dy = yi - this.pos[oj + 1];
        const dz = zi - this.pos[oj + 2];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= h2 || d2 < 1e-8) return;

        const d = Math.sqrt(d2);
        const invD = 1 / d;
        const nx = dx * invD;
        const ny = dy * invD;
        const nz = dz * invD;
        const q = h - d;
        const rhoJ = this.density[j];

        const pTerm = (pi + this.pressure[j]) / (2 * rhoI * rhoJ);
        const pForce = -pTerm * this.spikyGradFactor * q * q;
        const nearP = (nRhoI + this.nearDensity[j]) * 0.5 * nearPressureMultiplier * (q / h) * (q / h);
        const push = Math.min(maxAccel * 0.75, Math.max(0, pForce + nearP));
        ax += nx * push;
        ay += ny * push;
        az += nz * push;

        const wVisc = ((q / h) * viscosity * 5.0) / Math.max(0.25, rhoJ);
        ax += (this.vel[oj] - vxi) * wVisc;
        ay += (this.vel[oj + 1] - vyi) * wVisc;
        az += (this.vel[oj + 2] - vzi) * wVisc;
      });

      const aMag = Math.hypot(ax, ay, az);
      if (aMag > maxAccel) {
        const s = maxAccel / aMag;
        ax *= s;
        ay *= s;
        az *= s;
      }
      this.acc[oi] = Number.isFinite(ax) ? ax : 0;
      this.acc[oi + 1] = Number.isFinite(ay) ? ay : 0;
      this.acc[oi + 2] = Number.isFinite(az) ? az : 0;
    }

    for (let i = 0; i < this.count; i++) {
      const o = i * 3;
      let vx = (this.vel[o] + this.acc[o] * hStep) * 0.997;
      let vy = (this.vel[o + 1] + this.acc[o + 1] * hStep) * 0.997;
      let vz = (this.vel[o + 2] + this.acc[o + 2] * hStep) * 0.997;

      const vMag = Math.hypot(vx, vy, vz);
      if (vMag > 16) {
        const s = 16 / vMag;
        vx *= s;
        vy *= s;
        vz *= s;
      }

      let x = this.pos[o] + vx * hStep;
      let y = this.pos[o + 1] + vy * hStep;
      let z = this.pos[o + 2] + vz * hStep;

      if (x < minX) { x = minX; vx = Math.abs(vx) * boundaryDamping; }
      else if (x > maxX) { x = maxX; vx = -Math.abs(vx) * boundaryDamping; }
      if (y < minY) { y = minY; vy = Math.abs(vy) * boundaryDamping; }
      else if (y > maxY) { y = maxY; vy = -Math.abs(vy) * boundaryDamping; }
      if (z < minZ) { z = minZ; vz = Math.abs(vz) * boundaryDamping; }
      else if (z > maxZ) { z = maxZ; vz = -Math.abs(vz) * boundaryDamping; }

      this.pos[o] = x;
      this.pos[o + 1] = y;
      this.pos[o + 2] = z;
      this.vel[o] = vx;
      this.vel[o + 1] = vy;
      this.vel[o + 2] = vz;
    }
  }

  getTotalMass(): number {
    return this.count * this.massPerParticle;
  }

  checkStability(): { allFinite: boolean; outOfBoundsCount: number; avgDensity: number } {
    let allFinite = true;
    let outOfBoundsCount = 0;
    let sum = 0;
    for (let i = 0; i < this.count; i++) {
      const o = i * 3;
      const x = this.pos[o];
      const y = this.pos[o + 1];
      const z = this.pos[o + 2];
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) allFinite = false;
      if (
        x < this.config.minX - 1e-3 || x > this.config.maxX + 1e-3 ||
        y < this.config.minY - 1e-3 || y > this.config.maxY + 1e-3 ||
        z < this.config.minZ - 1e-3 || z > this.config.maxZ + 1e-3
      ) outOfBoundsCount++;
      sum += this.density[i];
    }
    return { allFinite, outOfBoundsCount, avgDensity: sum / this.count };
  }
}
