/**
 * Standard SI physical constants (CODATA 2018/2022 exact/recommended values).
 * All internal calculations in Physiqute use coherent SI units.
 */
export const CONSTANTS = {
  /** Standard gravitational acceleration at Earth's surface (m/s²) */
  g0: 9.80665,
  /** Classroom rounded Earth gravity used in textbook comparisons (m/s²) */
  gTextbook: 9.81,
  /** Newtonian constant of gravitation (m³·kg⁻¹·s⁻²) */
  G: 6.6743e-11,
  /** Speed of light in vacuum (m/s, exact) */
  c: 299792458,
  /** Vacuum electric permittivity ε₀ (F/m) */
  epsilon0: 8.8541878128e-12,
  /** Vacuum magnetic permeability μ₀ (H/m) */
  mu0: 1.25663706212e-6,
  /** Coulomb's constant k_e = 1 / (4πε₀) (N·m²·C⁻²) */
  kCoulomb: 8.9875517923e9,
  /** Boltzmann constant k_B (J/K, exact) */
  kB: 1.380649e-23,
  /** Molar gas constant R (J/(mol·K)) */
  R: 8.314462618,
  /** Standard sea-level dry air density at 15 °C, 1 atm (kg/m³) */
  rhoAir: 1.225,
  /** Standard liquid water density at ~20 °C (kg/m³) */
  rhoWater: 998.2,
  /** Standard atmospheric pressure (Pa, exact) */
  pAtm: 101325,
} as const;
