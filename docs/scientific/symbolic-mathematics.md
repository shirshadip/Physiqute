# Symbolic Mathematics

## Role of SymPy

In Physiqute, **SymPy** provides the educational and verification bridge between textbook equations and numerical simulation:

1. **Symbolic Equations of Motion:** Build forces, free-body balances, and differential equations symbolically.
2. **Closed-Form Analytical Solutions:** When a problem admits an exact solution (e.g., inclined plane with constant friction, simple harmonic oscillator), compute it directly and cross-check the numerical ODE solver.
3. **Step-by-Step Derivations:** Emit structured derivation steps as LaTeX strings for rendering with **KaTeX** in the Equation & Mathematics Panel.
4. **Live Variable Substitution:** Return both the symbolic form (`a = g (sin θ - μ cos θ)`) and the substituted numeric evaluation (`a = 9.81 × (0.5 - 0.2 × 0.866) = 3.206 m/s²`).
5. **Symbolic-to-Numerical Compilation:** Compile validated SymPy expressions to fast NumPy callables (`lambdify(..., modules="numpy")`) for numerical integration.

---

## Safe Expression Parsing (Zero Arbitrary Code Execution)

User-supplied or AI-generated mathematical expressions are **never** evaluated using Python's `eval`, `exec`, or unrestricted `sympy.sympify`.

Instead, `engine/symbolic/safe_parser.py` enforces:
1. **Strict character & length cap** (e.g., max 256 characters per expression).
2. **Allowlisted AST parsing** using Python's `ast.parse(..., mode="eval")` or a dedicated math grammar (Lark / SymPy restricted parser):
   - Allowed operations: `+`, `-`, `*`, `/`, `**` (bounded exponent magnitude), unary `+`/`-`.
   - Allowed functions: `sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `sqrt`, `exp`, `log`, `abs`.
   - Allowed constants: `pi`, `e`.
   - Allowed symbols: strictly the declared `parameters[].id`, `t`, and state variables of the experiment.
3. **Forbidden nodes:** Attribute access (`.`), subscripts (`[]`), imports, lambdas, comprehensions, calls outside allowlist, and excessive AST depth.
4. **Complexity timeout:** Limit symbolic simplification time so pathological expressions cannot hang a worker process.

---

## Derivation Output Contract

```json
{
  "symbolicReport": {
    "equations": [
      {
        "id": "eq_normal",
        "title": "Normal Force Balance",
        "latexSymbolic": "N = m g \\cos\\theta",
        "latexSubstituted": "N = 2.0 \\cdot 9.81 \\cdot \\cos(30^\\circ)",
        "resultValue": 16.9914,
        "resultUnit": "N"
      },
      {
        "id": "eq_accel",
        "title": "Net Acceleration Along Plane",
        "latexSymbolic": "a = g(\\sin\\theta - \\mu_k \\cos\\theta)",
        "latexSubstituted": "a = 9.81(\\sin 30^\\circ - 0.2\\cos 30^\\circ)",
        "resultValue": 3.2059,
        "resultUnit": "m/s^2"
      }
    ],
    "steps": [
      { "order": 1, "label": "Resolve weight into components parallel and perpendicular to the plane", "latex": "W_{\\parallel} = mg\\sin\\theta,\\; W_{\\perp} = mg\\cos\\theta" },
      { "order": 2, "label": "Apply equilibrium perpendicular to the plane", "latex": "N = mg\\cos\\theta" },
      { "order": 3, "label": "Compute kinetic friction opposing motion", "latex": "f_k = \\mu_k N = \\mu_k mg\\cos\\theta" },
      { "order": 4, "label": "Apply Newton's second law along the plane", "latex": "ma = mg\\sin\\theta - f_k \\Rightarrow a = g(\\sin\\theta - \\mu_k\\cos\\theta)" }
    ]
  }
}
```
