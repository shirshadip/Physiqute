import { describe, expect, test } from "bun:test";
import {
  compileExpression,
  computeSymbolicDerivative,
  findIntersections2D,
  findRoots2D,
  linearRegression,
  simpsonIntegral,
} from "../src/graphing/evaluator";
import {
  buildImplicitSurface3D,
  buildParametricCurve3D,
  buildSurface3D,
  sampleVectorField3D,
} from "../src/graphing/geometry3d";
import { validateGraphProjectJson } from "../src/graphing/persistence";
import { buildGraphPresets } from "../src/graphing/presets";

describe("Graphing Expression Parser & Safe AST Evaluator", () => {
  test("classifies explicit 2D, polar, implicit, parametric, surface 3D, and vector fields", () => {
    expect(compileExpression("y = x^2").kind).toBe("explicit_2d");
    expect(compileExpression("r = 2 * cos(3 * theta)").kind).toBe("polar_2d");
    expect(compileExpression("x^2 + y^2 = 25").kind).toBe("implicit_2d");
    expect(compileExpression("y > x^2").kind).toBe("inequality_2d");
    expect(compileExpression("z = sin(x) * cos(y)").kind).toBe("surface_3d");
    expect(compileExpression("x^2 + y^2 + z^2 = 25").kind).toBe("implicit_3d");
    expect(compileExpression("(cos(t), sin(t), t)").kind).toBe("parametric_3d");
    expect(compileExpression("F(x,y) = (-y, x)").kind).toBe("vector_field_2d");
    expect(compileExpression("F(x,y,z) = (x, y, z)").kind).toBe("vector_field_3d");
  });

  test("extracts free variables for sliders and rejects broken syntax safely", () => {
    const c = compileExpression("y = a * sin(b * x + c)");
    expect(c.error).toBeNull();
    expect(c.freeVars).toEqual(["a", "b", "c"]);

    const bad = compileExpression("y = sin(");
    expect(bad.kind).toBe("invalid");
    expect(bad.error).not.toBeNull();
  });

  test("evaluates linear, quadratic, sin, cos accurately", () => {
    const lin = compileExpression("y = 2*x + 3");
    const quad = compileExpression("y = x^2 - 4");
    const trig = compileExpression("y = sin(x) + cos(x)");
    expect(lin.evalScalar!({ x: 5 })).toBe(13);
    expect(quad.evalScalar!({ x: 2 })).toBe(0);
    expect(trig.evalScalar!({ x: 0 })).toBeCloseTo(1, 10);
  });
});

describe("2D Calculus, Roots, Intersections & Regression", () => {
  test("computes symbolic derivative d/dx via mathjs", () => {
    const d = computeSymbolicDerivative("y = x^3 + 2*x", "x");
    expect(d).not.toBeNull();
    expect(d!.text.replace(/\s+/g, "")).toContain("3*x^2");
  });

  test("computes Simpson numerical integral of sin(x) on [0, pi] ≈ 2", () => {
    const val = simpsonIntegral((x) => Math.sin(x), 0, Math.PI, 200);
    expect(val).toBeCloseTo(2, 6);
  });

  test("finds roots of x^2 - 4 at -2 and +2", () => {
    const roots = findRoots2D((x) => x * x - 4, -5, 5, 400);
    expect(roots.length).toBe(2);
    expect(roots[0]).toBeCloseTo(-2, 4);
    expect(roots[1]).toBeCloseTo(2, 4);
  });

  test("finds intersections of y = x^2 and y = 4", () => {
    const pts = findIntersections2D((x) => x * x, () => 4, -5, 5);
    expect(pts.length).toBe(2);
    expect(pts[0].x).toBeCloseTo(-2, 4);
    expect(pts[1].x).toBeCloseTo(2, 4);
  });

  test("computes linear regression y = 2x + 1 with R^2 = 1", () => {
    const reg = linearRegression({
      id: "t",
      name: "Exact line",
      visible: true,
      color: "#fff",
      showLine: false,
      showRegression: true,
      points: [
        { x: 0, y: 1 },
        { x: 1, y: 3 },
        { x: 2, y: 5 },
        { x: 3, y: 7 },
      ],
    });
    expect(reg).not.toBeNull();
    expect(reg!.slope).toBeCloseTo(2, 8);
    expect(reg!.intercept).toBeCloseTo(1, 8);
    expect(reg!.rSquared).toBeCloseTo(1, 8);
  });
});

describe("3D Surface, Implicit Isosurface, Helix & Vector Field Geometry", () => {
  test("builds valid paraboloid surface without NaNs", () => {
    const m = buildSurface3D((x, y) => x * x + y * y, 3, 20, "viridis");
    expect(m.positions.length).toBeGreaterThan(0);
    expect(m.indices!.length).toBeGreaterThan(0);
    expect(Array.from(m.positions).every(Number.isFinite)).toBe(true);
  });

  test("builds sinusoidal surface z = sin(x)*cos(y)", () => {
    const m = buildSurface3D((x, y) => Math.sin(x) * Math.cos(y), 4, 24, "prism");
    expect(Array.from(m.positions).every(Number.isFinite)).toBe(true);
  });

  test("builds parametric 3D helix", () => {
    const pts = buildParametricCurve3D((t) => [Math.cos(t), Math.sin(t), t], 0, 2 * Math.PI, 100);
    expect(pts.length).toBe(101 * 3);
    expect(Array.from(pts).every(Number.isFinite)).toBe(true);
  });

  test("extracts implicit sphere x^2 + y^2 + z^2 - 4 = 0 via Marching Tetrahedra", () => {
    const m = buildImplicitSurface3D((x, y, z) => x * x + y * y + z * z - 4, 3, 14);
    expect(m.positions.length).toBeGreaterThan(100);
    expect(Array.from(m.positions).every(Number.isFinite)).toBe(true);
  });

  test("samples 3D radial vector field F = (x, y, z)", () => {
    const vecs = sampleVectorField3D((x, y, z) => [x, y, z], 3, 4);
    expect(vecs.length).toBeGreaterThan(50);
    expect(vecs.every((v) => Number.isFinite(v.mag))).toBe(true);
  });
});

describe("Graph Project Persistence Validation", () => {
  test("validates preset serialization round-trip and rejects invalid objects", () => {
    const preset = buildGraphPresets()[0];
    const restored = validateGraphProjectJson(JSON.parse(JSON.stringify(preset)));
    expect(restored.id).toBe(preset.id);
    expect(restored.expressions.length).toBe(preset.expressions.length);
    expect(() => validateGraphProjectJson({ bad: true })).toThrow();
  });
});
