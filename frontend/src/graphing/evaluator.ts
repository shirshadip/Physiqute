/**
 * Safe AST mathematical parser, classifier, evaluator, and calculus toolbox
 * powered by mathjs (Apache-2.0). Never uses JavaScript eval() or Function().
 */

import { derivative, parse, type EvalFunction, type MathNode } from "mathjs";
import type { ExpressionKind, GraphDataTable, SliderParam } from "./types";

const RESERVED_SYMBOLS = new Set([
  "x",
  "y",
  "z",
  "t",
  "u",
  "v",
  "r",
  "theta",
  "θ",
  "e",
  "pi",
  "π",
  "i",
  "tau",
  "phi",
  "sin",
  "cos",
  "tan",
  "asin",
  "acos",
  "atan",
  "atan2",
  "sinh",
  "cosh",
  "tanh",
  "sqrt",
  "cbrt",
  "abs",
  "exp",
  "log",
  "log10",
  "log2",
  "ln",
  "floor",
  "ceil",
  "round",
  "sign",
  "min",
  "max",
  "mod",
  "pow",
]);

export function normalizeExprText(raw: string): string {
  return raw
    .trim()
    .replaceAll("θ", "theta")
    .replaceAll("π", "pi")
    .replaceAll("×", "*")
    .replaceAll("−", "-")
    .replaceAll("≤", "<=")
    .replaceAll("≥", ">=")
    .replace(/\bln\(/g, "log(");
}

export interface CompiledExpression {
  raw: string;
  normalized: string;
  kind: ExpressionKind;
  error: string | null;
  freeVars: string[];
  latex: string;
  inequalityOp?: "<" | "<=" | ">" | ">=";
  /** Single scalar evaluator f(scope) */
  evalScalar?: (scope: Record<string, number>) => number;
  /** Tuple evaluator for parametric curves or vector fields */
  evalTuple?: EvalFunction[];
}

function extractFreeVars(node: MathNode): string[] {
  const vars = new Set<string>();
  node.traverse((n) => {
    if (n.type === "SymbolNode") {
      const sym = (n as unknown as { name: string }).name;
      if (!RESERVED_SYMBOLS.has(sym)) vars.add(sym);
    }
  });
  return Array.from(vars).sort();
}

function safeEval(fn: EvalFunction, scope: Record<string, number>): number {
  try {
    const val = fn.evaluate(scope);
    if (typeof val === "number") return Number.isFinite(val) ? val : NaN;
    if (typeof val === "boolean") return val ? 1 : 0;
    return NaN;
  } catch {
    return NaN;
  }
}

function splitTopLevelCommas(inner: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let buf = "";
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    if (ch === "," && depth === 0) {
      parts.push(buf.trim());
      buf = "";
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) parts.push(buf.trim());
  return parts;
}

export function compileExpression(raw: string): CompiledExpression {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { raw, normalized: "", kind: "invalid", error: null, freeVars: [], latex: "" };
  }

  const normalized = normalizeExprText(trimmed);

  try {
    // 1. Vector field syntax: F(x,y) = (fx, fy) or F(x,y,z) = (fx, fy, fz) or bare (fx, fy)
    const vfMatch = normalized.match(/^(?:[A-Za-z]\s*\(\s*x\s*,\s*y(?:\s*,\s*z)?\s*\)\s*=\s*)?[\(\[](.+)[\)\]]$/);
    if (vfMatch) {
      const parts = splitTopLevelCommas(vfMatch[1]);
      if (parts.length === 2 || parts.length === 3) {
        const nodes = parts.map((p) => parse(p));
        const fns = nodes.map((n) => n.compile());
        const freeVars = Array.from(new Set(nodes.flatMap(extractFreeVars))).sort();
        const usesT = parts.some((p) => /\bt\b/.test(p));
        const usesXY = parts.some((p) => /\b[xy]\b/.test(p));
        const isParametric = usesT && !usesXY;
        const kind: ExpressionKind = isParametric
          ? parts.length === 3
            ? "parametric_3d"
            : "parametric_2d"
          : parts.length === 3
            ? "vector_field_3d"
            : "vector_field_2d";
        return {
          raw,
          normalized,
          kind,
          error: null,
          freeVars,
          latex: `\\left(${nodes.map((n) => n.toTex()).join(",\\;")}\\right)`,
          evalTuple: fns,
        };
      }
    }

    // 2. Inequality 2D: y > f(x), y <= f(x), etc.
    const ineqMatch = normalized.match(/^y\s*(<=|>=|<|>)\s*(.+)$/);
    if (ineqMatch) {
      const op = ineqMatch[1] as "<" | "<=" | ">" | ">=";
      const rhsNode = parse(ineqMatch[2]);
      const fn = rhsNode.compile();
      return {
        raw,
        normalized,
        kind: "inequality_2d",
        error: null,
        freeVars: extractFreeVars(rhsNode),
        inequalityOp: op,
        latex: `y ${op === "<=" ? "\\le" : op === ">=" ? "\\ge" : op} ${rhsNode.toTex()}`,
        evalScalar: (scope) => safeEval(fn, scope),
      };
    }

    // 3. Equation with "="
    const eqIdx = normalized.indexOf("=");
    if (eqIdx !== -1 && normalized[eqIdx - 1] !== "<" && normalized[eqIdx - 1] !== ">" && normalized[eqIdx + 1] !== "=") {
      const lhs = normalized.slice(0, eqIdx).trim();
      const rhs = normalized.slice(eqIdx + 1).trim();
      if (!lhs || !rhs) {
        return { raw, normalized, kind: "invalid", error: "Incomplete equation around '='.", freeVars: [], latex: "" };
      }

      // Polar: r = f(theta)
      if (lhs === "r") {
        const rhsNode = parse(rhs);
        const fn = rhsNode.compile();
        return {
          raw,
          normalized,
          kind: "polar_2d",
          error: null,
          freeVars: extractFreeVars(rhsNode),
          latex: `r = ${rhsNode.toTex()}`,
          evalScalar: (scope) => safeEval(fn, scope),
        };
      }

      // Explicit 2D: y = f(x)
      if (lhs === "y") {
        const rhsNode = parse(rhs);
        const fn = rhsNode.compile();
        return {
          raw,
          normalized,
          kind: "explicit_2d",
          error: null,
          freeVars: extractFreeVars(rhsNode),
          latex: `y = ${rhsNode.toTex()}`,
          evalScalar: (scope) => safeEval(fn, scope),
        };
      }

      // Explicit 3D surface: z = f(x, y)
      if (lhs === "z") {
        const rhsNode = parse(rhs);
        const fn = rhsNode.compile();
        return {
          raw,
          normalized,
          kind: "surface_3d",
          error: null,
          freeVars: extractFreeVars(rhsNode),
          latex: `z = ${rhsNode.toTex()}`,
          evalScalar: (scope) => safeEval(fn, scope),
        };
      }

      // Implicit 2D or 3D: lhs - (rhs) = 0
      const diffExpr = `(${lhs}) - (${rhs})`;
      const lhsNode = parse(lhs);
      const rhsNode = parse(rhs);
      const diffNode = parse(diffExpr);
      const fn = diffNode.compile();
      const usesZ = /\bz\b/.test(lhs) || /\bz\b/.test(rhs);
      return {
        raw,
        normalized,
        kind: usesZ ? "implicit_3d" : "implicit_2d",
        error: null,
        freeVars: extractFreeVars(diffNode),
        latex: `${lhsNode.toTex()} = ${rhsNode.toTex()}`,
        evalScalar: (scope) => safeEval(fn, scope),
      };
    }

    // 4. Bare expression: infer 3D surface if uses y, otherwise 2D explicit f(x)
    const node = parse(normalized);
    const fn = node.compile();
    const usesY = /\by\b/.test(normalized);
    const usesZ = /\bz\b/.test(normalized);
    const kind: ExpressionKind = usesZ ? "implicit_3d" : usesY ? "surface_3d" : "explicit_2d";
    return {
      raw,
      normalized,
      kind,
      error: null,
      freeVars: extractFreeVars(node),
      latex: node.toTex(),
      evalScalar: (scope) => safeEval(fn, scope),
    };
  } catch (err) {
    return {
      raw,
      normalized,
      kind: "invalid",
      error: err instanceof Error ? err.message : "Could not parse expression.",
      freeVars: [],
      latex: "",
    };
  }
}

/** Symbolic derivative d/dx using mathjs (safe AST differentiation). */
export function computeSymbolicDerivative(raw: string, variable = "x"): {
  text: string;
  latex: string;
} | null {
  try {
    const norm = normalizeExprText(raw);
    const rhs = norm.includes("=") ? norm.split("=").slice(1).join("=").trim() : norm;
    const d = derivative(rhs, variable);
    return { text: d.toString(), latex: d.toTex() };
  } catch {
    return null;
  }
}

/** Central-difference numerical derivative fallback f'(x). */
export function numericalDerivative(
  fn: (x: number) => number,
  x: number,
  h = 1e-5
): number {
  const fPlus = fn(x + h);
  const fMinus = fn(x - h);
  if (!Number.isFinite(fPlus) || !Number.isFinite(fMinus)) return NaN;
  return (fPlus - fMinus) / (2 * h);
}

/** Composite Simpson's rule numerical integral ∫_a^b f(x) dx. */
export function simpsonIntegral(
  fn: (x: number) => number,
  a: number,
  b: number,
  segments = 200
): number {
  if (a === b) return 0;
  const n = segments % 2 === 0 ? segments : segments + 1;
  const h = (b - a) / n;
  let sum = fn(a) + fn(b);
  for (let i = 1; i < n; i++) {
    const x = a + i * h;
    const fx = fn(x);
    if (!Number.isFinite(fx)) return NaN;
    sum += (i % 2 === 0 ? 2 : 4) * fx;
  }
  return (sum * h) / 3;
}

/** Finds real roots f(x) = 0 on [xMin, xMax] via sign-change scan + bisection. */
export function findRoots2D(
  fn: (x: number) => number,
  xMin: number,
  xMax: number,
  samples = 400
): number[] {
  const roots: number[] = [];
  const dx = (xMax - xMin) / samples;
  let prevX = xMin;
  let prevY = fn(prevX);

  for (let i = 1; i <= samples; i++) {
    const x = xMin + i * dx;
    const y = fn(x);
    if (Number.isFinite(prevY) && Number.isFinite(y)) {
      if (Math.abs(y) < 1e-9) {
        roots.push(x);
      } else if (prevY * y < 0) {
        let lo = prevX;
        let hi = x;
        let fLo = prevY;
        for (let iter = 0; iter < 32; iter++) {
          const mid = 0.5 * (lo + hi);
          const fMid = fn(mid);
          if (!Number.isFinite(fMid) || Math.abs(fMid) < 1e-10) {
            lo = mid;
            break;
          }
          if (fLo * fMid <= 0) hi = mid;
          else {
            lo = mid;
            fLo = fMid;
          }
        }
        const root = 0.5 * (lo + hi);
        if (roots.length === 0 || Math.abs(root - roots[roots.length - 1]) > dx * 0.5) {
          roots.push(root);
        }
      }
    }
    prevX = x;
    prevY = y;
  }
  return roots.slice(0, 16);
}

/** Finds intersection points (x, y) between two explicit 2D curves. */
export function findIntersections2D(
  f: (x: number) => number,
  g: (x: number) => number,
  xMin: number,
  xMax: number
): Array<{ x: number; y: number }> {
  const xs = findRoots2D((x) => f(x) - g(x), xMin, xMax, 400);
  return xs
    .map((x) => ({ x, y: f(x) }))
    .filter((p) => Number.isFinite(p.y));
}

/** Ordinary least-squares linear regression y = mx + b for data tables. */
export function linearRegression(table: GraphDataTable): {
  slope: number;
  intercept: number;
  rSquared: number;
} | null {
  const pts = table.points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (pts.length < 2) return null;
  const n = pts.length;
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const p of pts) {
    sx += p.x;
    sy += p.y;
    sxx += p.x * p.x;
    sxy += p.x * p.y;
  }
  const denom = n * sxx - sx * sx;
  if (Math.abs(denom) < 1e-12) return null;
  const slope = (n * sxy - sx * sy) / denom;
  const intercept = (sy - slope * sx) / n;
  const meanY = sy / n;
  let ssTot = 0, ssRes = 0;
  for (const p of pts) {
    ssTot += (p.y - meanY) ** 2;
    ssRes += (p.y - (slope * p.x + intercept)) ** 2;
  }
  const rSquared = ssTot < 1e-12 ? 1 : 1 - ssRes / ssTot;
  return { slope, intercept, rSquared };
}

/**
 * Synchronize slider list with the free variables across all active expressions:
 * - Removes orphaned sliders (and stops their animations) once no expression references them.
 * - Preserves existing slider ranges/values/playing states for variables still referenced.
 * - Adds default sliders for newly introduced free variables.
 */
export function syncSlidersForExpressions(
  expressions: Array<{ raw: string }>,
  existingSliders: SliderParam[]
): SliderParam[] {
  const needed = new Set<string>();
  for (const expr of expressions) {
    const c = compileExpression(expr.raw);
    for (const v of c.freeVars) needed.add(v);
  }

  const kept = existingSliders.filter((s) => needed.has(s.name));
  const keptNames = new Set(kept.map((s) => s.name));
  const added: SliderParam[] = [];
  for (const name of needed) {
    if (!keptNames.has(name)) {
      added.push({
        name,
        value: name === "t" ? 0 : 1,
        min: name === "t" ? 0 : -5,
        max: name === "t" ? 10 : 5,
        step: 0.1,
        playing: false,
        loop: true,
        reverse: false,
        speed: 1,
      });
    }
  }
  return added.length > 0 ? [...kept, ...added] : kept;
}
