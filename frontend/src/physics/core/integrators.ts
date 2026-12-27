/**
 * Zero-allocation numerical integrators over flat Float64Arrays.
 * Clean-room design inspired by symplectic educational architecture in
 * particlesimulator (MIT, Pouyan Jahangiri), extended with explicit Euler
 * and classical RK4 for accuracy/energy-drift comparison tests.
 */

import type { IntegratorKind } from "./types";

/** Writes acceleration a(pos, vel, t) into `out` (length === dim). */
export type AccelFn = (
  pos: Readonly<Float64Array>,
  vel: Readonly<Float64Array>,
  t: number,
  out: Float64Array
) => void;

export interface Integrator {
  readonly kind: IntegratorKind;
  readonly order: number;
  readonly symplectic: boolean;
  step(
    pos: Float64Array,
    vel: Float64Array,
    t: number,
    dt: number,
    accel: AccelFn
  ): void;
}

/** Explicit (forward) Euler — 1st order, non-symplectic. Educational contrast only. */
export function explicitEuler(dim: number): Integrator {
  const a = new Float64Array(dim);
  return {
    kind: "explicit_euler",
    order: 1,
    symplectic: false,
    step(pos, vel, t, dt, accel) {
      accel(pos, vel, t, a);
      for (let i = 0; i < dim; i++) {
        pos[i] += vel[i] * dt;
        vel[i] += a[i] * dt;
      }
    },
  };
}

/** Semi-implicit (symplectic) Euler — 1st order, energy-bounded. Good default for interactive sims. */
export function semiImplicitEuler(dim: number): Integrator {
  const a = new Float64Array(dim);
  return {
    kind: "semi_implicit_euler",
    order: 1,
    symplectic: true,
    step(pos, vel, t, dt, accel) {
      accel(pos, vel, t, a);
      for (let i = 0; i < dim; i++) {
        vel[i] += a[i] * dt;
        pos[i] += vel[i] * dt;
      }
    },
  };
}

/**
 * Velocity Verlet — 2nd order, symplectic. Best for conservative mechanical
 * systems (pendulums, oscillators, orbits, molecular dynamics).
 */
export function velocityVerlet(dim: number): Integrator {
  const a0 = new Float64Array(dim);
  const a1 = new Float64Array(dim);
  const vHalf = new Float64Array(dim);
  return {
    kind: "velocity_verlet",
    order: 2,
    symplectic: true,
    step(pos, vel, t, dt, accel) {
      accel(pos, vel, t, a0);
      const halfDt = 0.5 * dt;
      const halfDtSq = 0.5 * dt * dt;
      for (let i = 0; i < dim; i++) {
        pos[i] += vel[i] * dt + a0[i] * halfDtSq;
        vHalf[i] = vel[i] + a0[i] * halfDt;
      }
      accel(pos, vHalf, t + dt, a1);
      for (let i = 0; i < dim; i++) {
        vel[i] += (a0[i] + a1[i]) * halfDt;
      }
    },
  };
}

/**
 * Classical 4th-order Runge-Kutta (RK4) — high per-step accuracy for smooth
 * non-stiff ODEs (projectiles, damped trajectories), though non-symplectic.
 */
export function rk4(dim: number): Integrator {
  const k1x = new Float64Array(dim);
  const k1v = new Float64Array(dim);
  const k2x = new Float64Array(dim);
  const k2v = new Float64Array(dim);
  const k3x = new Float64Array(dim);
  const k3v = new Float64Array(dim);
  const k4x = new Float64Array(dim);
  const k4v = new Float64Array(dim);
  const tmpX = new Float64Array(dim);
  const tmpV = new Float64Array(dim);

  return {
    kind: "rk4",
    order: 4,
    symplectic: false,
    step(pos, vel, t, dt, accel) {
      const h2 = dt * 0.5;
      const h6 = dt / 6;

      accel(pos, vel, t, k1v);
      for (let i = 0; i < dim; i++) {
        k1x[i] = vel[i];
        tmpX[i] = pos[i] + k1x[i] * h2;
        tmpV[i] = vel[i] + k1v[i] * h2;
      }

      accel(tmpX, tmpV, t + h2, k2v);
      for (let i = 0; i < dim; i++) {
        k2x[i] = tmpV[i];
        tmpX[i] = pos[i] + k2x[i] * h2;
        tmpV[i] = vel[i] + k2v[i] * h2;
      }

      accel(tmpX, tmpV, t + h2, k3v);
      for (let i = 0; i < dim; i++) {
        k3x[i] = tmpV[i];
        tmpX[i] = pos[i] + k3x[i] * dt;
        tmpV[i] = vel[i] + k3v[i] * dt;
      }

      accel(tmpX, tmpV, t + dt, k4v);
      for (let i = 0; i < dim; i++) {
        k4x[i] = tmpV[i];
        pos[i] += h6 * (k1x[i] + 2 * k2x[i] + 2 * k3x[i] + k4x[i]);
        vel[i] += h6 * (k1v[i] + 2 * k2v[i] + 2 * k3v[i] + k4v[i]);
      }
    },
  };
}

export function createIntegrator(kind: IntegratorKind, dim: number): Integrator {
  switch (kind) {
    case "explicit_euler":
      return explicitEuler(dim);
    case "semi_implicit_euler":
      return semiImplicitEuler(dim);
    case "velocity_verlet":
      return velocityVerlet(dim);
    case "rk4":
      return rk4(dim);
  }
}
