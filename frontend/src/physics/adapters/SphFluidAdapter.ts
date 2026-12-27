/**
 * Interactive 2D SPH (Smoothed Particle Hydrodynamics) Fluid Solver.
 *
 * Scientific honesty notice:
 *   This is a real Lagrangian particle approximation using density/pressure/near-pressure
 *   kernels and XSPH-like viscosity over an O(N) counting-sort spatial grid — suitable
 *   for interactive free-surface classroom demonstrations, NOT engineering-grade turbulent CFD.
 *
 * Clean-room synthesis of:
 *   - Counting-sort SpatialGrid pattern (fluid-particles, MIT)
 *   - Near-pressure anti-clumping & acceleration clamp (party, MIT)
 *   - Symplectic semi-implicit integration (particlesimulator, MIT)
 */

import { SpatialGrid2D } from "../core/spatialGrid";

export interface SphFluidConfig {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  smoothingRadius: number;
  restDensity: number;
  pressureMultiplier: number;
  nearPressureMultiplier: number;
  viscosity: number;
  gravityY: number;
  maxAccel: number;
  boundaryDamping: number;
}

export const DEFAULT_SPH_CONFIG: SphFluidConfig = {
  minX: -4.2,
  maxX: 4.2,
  minY: 0.08,
  maxY: 6.4,
  smoothingRadius: 0.42,
  restDensity: 12.0,
  pressureMultiplier: 18.0,
  nearPressureMultiplier: 14.0,
  viscosity: 0.22,
  gravityY: -9.81,
  maxAccel: 65.0,
  boundaryDamping: 0.45,
};

export class SphFluid2D {
  readonly count: number;
  readonly pos: Float32Array;
  readonly vel: Float32Array;
  readonly density: Float32Array;
  readonly nearDensity: Float32Array;
  readonly pressure: Float32Array;
  readonly acc: Float32Array;
  readonly config: SphFluidConfig;
  private readonly grid: SpatialGrid2D;

  private readonly poly6Factor: number;
  private readonly spikyGradFactor: number;
  private readonly nearSpikyGradFactor: number;
  readonly initialMass: number;
  readonly massPerParticle = 1.0;

  constructor(count: number, config: Partial<SphFluidConfig> = {}) {
    this.count = Math.max(1, count);
    this.config = { ...DEFAULT_SPH_CONFIG, ...config };

    this.pos = new Float32Array(this.count * 2);
    this.vel = new Float32Array(this.count * 2);
    this.density = new Float32Array(this.count);
    this.nearDensity = new Float32Array(this.count);
    this.pressure = new Float32Array(this.count);
    this.acc = new Float32Array(this.count * 2);

    const h = this.config.smoothingRadius;
    this.poly6Factor = 4 / (Math.PI * Math.pow(h, 8));
    this.spikyGradFactor = -30 / (Math.PI * Math.pow(h, 5));
    this.nearSpikyGradFactor = -24 / (Math.PI * Math.pow(h, 5));

    this.grid = new SpatialGrid2D(
      this.config.minX,
      this.config.minY,
      this.config.maxX,
      this.config.maxY,
      h
    );

    this.initialMass = this.count * this.massPerParticle;
    this.resetDamBreak();
  }

  /** Initializes a crisp dam-break column on the left side of the tank. */
  resetDamBreak(): void {
    const cols = Math.ceil(Math.sqrt(this.count * 0.72));
    const spacing = this.config.smoothingRadius * 0.56;
    const x0 = this.config.minX + 0.35;
    const y0 = this.config.minY + 0.25;

    for (let i = 0; i < this.count; i++) {
      const c = i % cols;
      const r = Math.floor(i / cols);
      // Tiny deterministic jitter avoids exact grid lock without random instability
      const jx = ((i * 73) % 11 - 5) * 0.004;
      this.pos[i * 2] = Math.min(this.config.maxX - 0.15, x0 + c * spacing + jx);
      this.pos[i * 2 + 1] = Math.min(this.config.maxY - 0.15, y0 + r * spacing);
      this.vel[i * 2] = 0;
      this.vel[i * 2 + 1] = 0;
    }
    this.computeDensity();
  }

  /** Pushes particles radially away from a pointer/object impulse point. */
  applyImpulse(wx: number, wy: number, radius: number, strength: number, dt: number): void {
    const r2 = radius * radius;
    for (let i = 0; i < this.count; i++) {
      const dx = this.pos[i * 2] - wx;
      const dy = this.pos[i * 2 + 1] - wy;
      const d2 = dx * dx + dy * dy;
      if (d2 > 1e-6 && d2 < r2) {
        const d = Math.sqrt(d2);
        const falloff = 1 - d / radius;
        this.vel[i * 2] += (dx / d) * strength * falloff * dt;
        this.vel[i * 2 + 1] += (dy / d) * strength * falloff * dt;
      }
    }
  }

  private computeDensity(): void {
    const { smoothingRadius: h, restDensity, pressureMultiplier } = this.config;
    const h2 = h * h;
    this.grid.build(this.pos, this.count);

    for (let i = 0; i < this.count; i++) {
      const xi = this.pos[i * 2];
      const yi = this.pos[i * 2 + 1];
      let rho = 0;
      let nearRho = 0;

      this.grid.forEachNeighbor(xi, yi, (j) => {
        const dx = xi - this.pos[j * 2];
        const dy = yi - this.pos[j * 2 + 1];
        const d2 = dx * dx + dy * dy;
        if (d2 < h2) {
          const diff = h2 - d2;
          rho += this.massPerParticle * this.poly6Factor * diff * diff * diff;
          const q = 1 - Math.sqrt(d2) / h;
          nearRho += this.massPerParticle * q * q * q;
        }
      });

      this.density[i] = Math.max(0.01, rho);
      this.nearDensity[i] = Math.max(0.01, nearRho);
      // Tait-inspired gentle clamped pressure prevents negative tensile collapse
      this.pressure[i] = Math.max(0, (this.density[i] - restDensity) * pressureMultiplier);
    }
  }

  /** Advances the fluid by one fixed substep dt (recommended 1/120 s). */
  step(dt: number): void {
    const clampedDt = Math.min(0.02, Math.max(0, dt));
    if (clampedDt <= 0) return;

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
      boundaryDamping,
    } = this.config;
    const h2 = h * h;

    this.computeDensity();

    // Compute pressure, near-pressure, viscosity, and gravity accelerations
    for (let i = 0; i < this.count; i++) {
      const xi = this.pos[i * 2];
      const yi = this.pos[i * 2 + 1];
      const vxi = this.vel[i * 2];
      const vyi = this.vel[i * 2 + 1];
      const pi = this.pressure[i];
      const rhoI = this.density[i];
      const nRhoI = this.nearDensity[i];

      let ax = 0;
      let ay = gravityY;

      this.grid.forEachNeighbor(xi, yi, (j) => {
        if (j === i) return;
        const dx = xi - this.pos[j * 2];
        const dy = yi - this.pos[j * 2 + 1];
        const d2 = dx * dx + dy * dy;
        if (d2 >= h2 || d2 < 1e-8) return;

        const d = Math.sqrt(d2);
        const invD = 1 / d;
        const nx = dx * invD;
        const ny = dy * invD;
        const q = h - d;
        const rhoJ = this.density[j];

        // Symmetric pressure force (prevents violating Newton's 3rd law)
        const pTerm = (pi + this.pressure[j]) / (2 * rhoI * rhoJ);
        const pForce = -pTerm * this.spikyGradFactor * q * q;

        // Near-pressure anti-clumping repulsion
        const nearP = (nRhoI + this.nearDensity[j]) * 0.5 * nearPressureMultiplier;
        const npForce = -(nearP / Math.max(0.5, rhoI)) * this.nearSpikyGradFactor * (q * q * 0.08);

        const push = Math.min(maxAccel * 0.8, Math.max(0, pForce + npForce));
        ax += nx * push;
        ay += ny * push;

        // Viscous velocity blending
        const wVisc = (q / h) * viscosity;
        ax += (this.vel[j * 2] - vxi) * wVisc / Math.max(0.25, rhoJ) * 6;
        ay += (this.vel[j * 2 + 1] - vyi) * wVisc / Math.max(0.25, rhoJ) * 6;
      });

      const aMag = Math.hypot(ax, ay);
      if (aMag > maxAccel) {
        const s = maxAccel / aMag;
        ax *= s;
        ay *= s;
      }
      this.acc[i * 2] = Number.isFinite(ax) ? ax : 0;
      this.acc[i * 2 + 1] = Number.isFinite(ay) ? ay : 0;
    }

    // Symplectic semi-implicit Euler + bounded tank walls
    for (let i = 0; i < this.count; i++) {
      let vx = this.vel[i * 2] + this.acc[i * 2] * clampedDt;
      let vy = this.vel[i * 2 + 1] + this.acc[i * 2 + 1] * clampedDt;

      // Mild global damping for calm free surface
      vx *= 0.998;
      vy *= 0.998;

      const vMag = Math.hypot(vx, vy);
      if (vMag > 20) {
        const s = 20 / vMag;
        vx *= s;
        vy *= s;
      }

      let x = this.pos[i * 2] + vx * clampedDt;
      let y = this.pos[i * 2 + 1] + vy * clampedDt;

      if (x < minX) {
        x = minX;
        vx = Math.abs(vx) * boundaryDamping;
      } else if (x > maxX) {
        x = maxX;
        vx = -Math.abs(vx) * boundaryDamping;
      }
      if (y < minY) {
        y = minY;
        vy = Math.abs(vy) * boundaryDamping;
      } else if (y > maxY) {
        y = maxY;
        vy = -Math.abs(vy) * boundaryDamping;
      }

      this.pos[i * 2] = x;
      this.pos[i * 2 + 1] = y;
      this.vel[i * 2] = vx;
      this.vel[i * 2 + 1] = vy;
    }
  }

  /** Total particle mass (strictly conserved in closed SPH tank). */
  getTotalMass(): number {
    return this.count * this.massPerParticle;
  }

  /** Kinetic energy of the fluid system. */
  getKineticEnergy(): number {
    let ke = 0;
    for (let i = 0; i < this.count; i++) {
      const vx = this.vel[i * 2];
      const vy = this.vel[i * 2 + 1];
      ke += 0.5 * this.massPerParticle * (vx * vx + vy * vy);
    }
    return ke;
  }

  /** Checks that every particle stays finite and inside tank bounds. */
  checkStability(): { allFinite: boolean; outOfBoundsCount: number; avgDensity: number } {
    let allFinite = true;
    let outOfBoundsCount = 0;
    let sumRho = 0;
    for (let i = 0; i < this.count; i++) {
      const x = this.pos[i * 2];
      const y = this.pos[i * 2 + 1];
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(this.vel[i * 2]) || !Number.isFinite(this.vel[i * 2 + 1])) {
        allFinite = false;
      }
      if (x < this.config.minX - 1e-3 || x > this.config.maxX + 1e-3 || y < this.config.minY - 1e-3 || y > this.config.maxY + 1e-3) {
        outOfBoundsCount++;
      }
      sumRho += this.density[i];
    }
    return { allFinite, outOfBoundsCount, avgDensity: sumRho / this.count };
  }
}
