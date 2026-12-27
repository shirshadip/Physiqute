# Units and Dimensional Analysis

## Core Rule

**All internal scientific computation runs in coherent SI base units.** Never mix degrees and radians, grams and kilograms, or centimeters and meters inside a solver kernel.

---

## Standard Internal SI Units

| Quantity | Internal Unit | Display Examples |
| :--- | :--- | :--- |
| Length / Position | `m` | `cm`, `mm`, `km`, `ft`, `in` |
| Mass | `kg` | `g`, `mg`, `lb` |
| Time | `s` | `ms`, `min`, `h` |
| Angle | `rad` | `deg` (converted immediately at ingest) |
| Velocity | `m/s` | `km/h`, `cm/s` |
| Acceleration | `m/s^2` | `g` (standard gravity `9.80665 m/s^2`) |
| Force | `N` | `kN`, `dyn`, `lbf` |
| Energy / Work | `J` | `kJ`, `eV`, `cal` |
| Power | `W` | `kW`, `hp` |
| Temperature | `K` | `degC`, `degF` (offset units handled explicitly) |
| Electric Charge | `C` | `uC`, `nC`, `mC` |
| Voltage / Resistance / Capacitance | `V`, `ohm`, `F` | `mV`, `kohm`, `uF` |
| Dimensionless | `1` (scalar) | `%` (divided by 100) |

---

## Pint Integration Pipeline

1. **Ingest (`apps/api` + `services/engine`):**
   - Lightweight unit allowlist validation in `apps/api` catches obvious typos fast.
   - **Authoritative conversion** happens in `services/engine` using **Pint** (`UnitRegistry`), configured with a single shared instance per worker.
2. **Dimensional Compatibility Check:**
   - Every schema field declares its expected dimensionality (e.g., `[mass]`, `[length] / [time] ** 2`, `[force]`).
   - Passing `"kg"` for a force field raises a typed `INVALID_UNITS` validation error with the exact JSON path.
3. **Equation Dimensional Analysis (Symbolic):**
   - For user-supplied or derived symbolic equations, check left-hand side vs. right-hand side dimensionality before solving.
4. **Output Presentation:**
   - Simulation outputs carry explicit unit tags (`"unit": "m/s^2"`).
   - Frontend may format display units (e.g., show angle as `30°` or distance in `cm`) without re-running the server simulation.

---

## Pitfalls Prevented

- **Offset temperature bugs:** Pint enforces explicit conversion for `degC`/`degF` relative to `K` (never blindly multiplying).
- **Trig degree/radian bugs:** Angle values convert strictly to `rad` before any `sin`/`cos`/`tan` call.
- **Silent unit drift:** Output JSON always pairs every physical value or array with its unit string.
