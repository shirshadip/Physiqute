"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  findRoots2D,
  linearRegression,
  numericalDerivative,
  type CompiledExpression,
} from "@/graphing/evaluator";
import type {
  GraphDataTable,
  GraphExpression,
  GraphSettings,
  Viewport2DConfig,
} from "@/graphing/types";

interface GraphCanvas2DProps {
  expressions: GraphExpression[];
  compiledMap: Record<string, CompiledExpression>;
  scope: Record<string, number>;
  tables: GraphDataTable[];
  settings: GraphSettings;
  darkMode: boolean;
  onViewportChange: (vp: Viewport2DConfig) => void;
}

export function GraphCanvas2D({
  expressions,
  compiledMap,
  scope,
  tables,
  settings,
  darkMode,
  onViewportChange,
}: GraphCanvas2DProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [cursorWorld, setCursorWorld] = useState<{ x: number; y: number } | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; vp: Viewport2DConfig } | null>(null);
  const pinchRef = useRef<{ dist: number; vp: Viewport2DConfig } | null>(null);

  const vp = settings.viewport2D;

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.floor(wrap.clientWidth));
    const h = Math.max(1, Math.floor(wrap.clientHeight));
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const xSpan = Math.max(1e-4, vp.xMax - vp.xMin);
    const ySpan = Math.max(1e-4, vp.yMax - vp.yMin);
    const toSX = (x: number) => ((x - vp.xMin) / xSpan) * w;
    const toSY = (y: number) => (1 - (y - vp.yMin) / ySpan) * h;

    // Background
    ctx.fillStyle = darkMode ? "#090f1c" : "#ffffff";
    ctx.fillRect(0, 0, w, h);

    const niceStep = (span: number) => {
      const raw = span / 8;
      const pow = Math.pow(10, Math.floor(Math.log10(raw)));
      const n = raw / pow;
      if (n < 1.5) return pow;
      if (n < 3.5) return 2 * pow;
      if (n < 7.5) return 5 * pow;
      return 10 * pow;
    };

    const stepX = niceStep(xSpan);
    const stepY = niceStep(ySpan);

    // 1. Grid lines
    if (settings.showGrid) {
      ctx.strokeStyle = darkMode ? "#1b2740" : "#e5eaf2";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = Math.ceil(vp.xMin / stepX) * stepX; x <= vp.xMax; x += stepX) {
        const sx = toSX(x);
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, h);
      }
      for (let y = Math.ceil(vp.yMin / stepY) * stepY; y <= vp.yMax; y += stepY) {
        const sy = toSY(y);
        ctx.moveTo(0, sy);
        ctx.lineTo(w, sy);
      }
      ctx.stroke();
    }

    // 2. Axes + ticks
    if (settings.showAxes) {
      const x0 = toSX(0);
      const y0 = toSY(0);
      ctx.strokeStyle = darkMode ? "#64748b" : "#475569";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      if (y0 >= 0 && y0 <= h) {
        ctx.moveTo(0, y0);
        ctx.lineTo(w, y0);
      }
      if (x0 >= 0 && x0 <= w) {
        ctx.moveTo(x0, 0);
        ctx.lineTo(x0, h);
      }
      ctx.stroke();

      if (settings.showLabels) {
        ctx.fillStyle = darkMode ? "#94a3b8" : "#475569";
        ctx.font = "10.5px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        for (let x = Math.ceil(vp.xMin / stepX) * stepX; x <= vp.xMax; x += stepX) {
          if (Math.abs(x) < stepX * 0.1) continue;
          const labelY = Math.min(h - 14, Math.max(4, y0 + 5));
          ctx.fillText(Number(x.toFixed(2)).toString(), toSX(x), labelY);
        }
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        for (let y = Math.ceil(vp.yMin / stepY) * stepY; y <= vp.yMax; y += stepY) {
          if (Math.abs(y) < stepY * 0.1) continue;
          const labelX = Math.min(w - 4, Math.max(28, x0 - 6));
          ctx.fillText(Number(y.toFixed(2)).toString(), labelX, toSY(y));
        }
      }
    }

    // 3. Plot Expressions
    for (const expr of expressions) {
      if (!expr.visible) continue;
      const c = compiledMap[expr.id];
      if (!c || c.error) continue;

      ctx.save();
      ctx.strokeStyle = expr.color;
      ctx.fillStyle = expr.color;
      ctx.lineWidth = expr.lineWidth;
      ctx.globalAlpha = expr.opacity;
      if (expr.dashed) ctx.setLineDash([6, 4]);

      // Inequality shaded region y > f(x)
      if (c.kind === "inequality_2d" && c.evalScalar) {
        const evalFn = c.evalScalar;
        const isGreater = c.inequalityOp === ">" || c.inequalityOp === ">=";
        ctx.save();
        ctx.globalAlpha = Math.min(0.28, expr.opacity);
        ctx.beginPath();
        const segs = Math.min(300, Math.max(120, Math.floor(w / 3)));
        for (let i = 0; i <= segs; i++) {
          const x = vp.xMin + (i / segs) * xSpan;
          const y = evalFn({ ...scope, x });
          if (!Number.isFinite(y)) continue;
          const sx = toSX(x);
          const sy = toSY(y);
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.lineTo(w, isGreater ? 0 : h);
        ctx.lineTo(0, isGreater ? 0 : h);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Explicit y = f(x)
      if ((c.kind === "explicit_2d" || c.kind === "inequality_2d") && c.evalScalar) {
        const evalFn = c.evalScalar;
        const segs = Math.max(220, Math.min(600, Math.floor(w * 0.85)));
        ctx.beginPath();
        let penDown = false;
        let prevY = 0;
        for (let i = 0; i <= segs; i++) {
          const x = vp.xMin + (i / segs) * xSpan;
          const y = evalFn({ ...scope, x });
          if (!Number.isFinite(y) || Math.abs(y) > ySpan * 40) {
            penDown = false;
            continue;
          }
          const sx = toSX(x);
          const sy = toSY(y);
          if (penDown && Math.abs(y - prevY) > ySpan * 1.4) penDown = false;
          if (!penDown) {
            ctx.moveTo(sx, sy);
            penDown = true;
          } else {
            ctx.lineTo(sx, sy);
          }
          prevY = y;
        }
        ctx.stroke();

        // Integral shading
        if (
          c.kind === "explicit_2d" &&
          settings.shadeIntegral &&
          settings.shadeIntegral.exprId === expr.id
        ) {
          const a = Math.min(settings.shadeIntegral.a, settings.shadeIntegral.b);
          const b = Math.max(settings.shadeIntegral.a, settings.shadeIntegral.b);
          ctx.save();
          ctx.globalAlpha = 0.22;
          ctx.beginPath();
          ctx.moveTo(toSX(a), toSY(0));
          for (let i = 0; i <= 100; i++) {
            const x = a + (i / 100) * (b - a);
            const y = evalFn({ ...scope, x });
            if (Number.isFinite(y)) ctx.lineTo(toSX(x), toSY(y));
          }
          ctx.lineTo(toSX(b), toSY(0));
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // Tangent line overlay
        if (c.kind === "explicit_2d" && settings.showTangentAt !== null) {
          const x0 = settings.showTangentAt;
          const fSingle = (x: number) => evalFn({ ...scope, x });
          const y0 = fSingle(x0);
          const m = numericalDerivative(fSingle, x0);
          if (Number.isFinite(y0) && Number.isFinite(m)) {
            ctx.save();
            ctx.setLineDash([4, 4]);
            ctx.lineWidth = 1.5;
            ctx.globalAlpha = 0.85;
            ctx.beginPath();
            ctx.moveTo(toSX(vp.xMin), toSY(y0 + m * (vp.xMin - x0)));
            ctx.lineTo(toSX(vp.xMax), toSY(y0 + m * (vp.xMax - x0)));
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.beginPath();
            ctx.arc(toSX(x0), toSY(y0), 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }

        // Root dots on x-axis
        if (c.kind === "explicit_2d") {
          const roots = findRoots2D((x) => evalFn({ ...scope, x }), vp.xMin, vp.xMax, 220);
          ctx.save();
          ctx.setLineDash([]);
          ctx.fillStyle = darkMode ? "#f8fafc" : "#0f172a";
          for (const rx of roots) {
            ctx.beginPath();
            ctx.arc(toSX(rx), toSY(0), 3.3, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }

      // Polar r = f(theta)
      if (c.kind === "polar_2d" && c.evalScalar) {
        const evalFn = c.evalScalar;
        const steps = Math.max(180, expr.resolution);
        ctx.beginPath();
        let down = false;
        for (let i = 0; i <= steps; i++) {
          const theta = expr.domainMin + (i / steps) * (expr.domainMax - expr.domainMin);
          const r = evalFn({ ...scope, theta });
          if (!Number.isFinite(r)) {
            down = false;
            continue;
          }
          const sx = toSX(r * Math.cos(theta));
          const sy = toSY(r * Math.sin(theta));
          if (!down) {
            ctx.moveTo(sx, sy);
            down = true;
          } else {
            ctx.lineTo(sx, sy);
          }
        }
        ctx.stroke();
      }

      // Parametric 2D (x(t), y(t))
      if (c.kind === "parametric_2d" && c.evalTuple && c.evalTuple.length >= 2) {
        const [fx, fy] = c.evalTuple;
        const steps = Math.max(120, expr.resolution);
        ctx.beginPath();
        let down = false;
        for (let i = 0; i <= steps; i++) {
          const t = expr.domainMin + (i / steps) * (expr.domainMax - expr.domainMin);
          try {
            const x = Number(fx.evaluate({ ...scope, t }));
            const y = Number(fy.evaluate({ ...scope, t }));
            if (!Number.isFinite(x) || !Number.isFinite(y)) {
              down = false;
              continue;
            }
            const sx = toSX(x);
            const sy = toSY(y);
            if (!down) {
              ctx.moveTo(sx, sy);
              down = true;
            } else {
              ctx.lineTo(sx, sy);
            }
          } catch {
            down = false;
          }
        }
        ctx.stroke();
      }

      // Implicit 2D F(x,y) = 0 via fast marching squares sign-change segments
      if (c.kind === "implicit_2d" && c.evalScalar) {
        const evalFn = c.evalScalar;
        const cols = 64;
        const rows = 46;
        const dx = xSpan / cols;
        const dy = ySpan / rows;
        const grid = new Float32Array((cols + 1) * (rows + 1));
        for (let j = 0; j <= rows; j++) {
          const y = vp.yMin + j * dy;
          for (let i = 0; i <= cols; i++) {
            const x = vp.xMin + i * dx;
            const v = evalFn({ ...scope, x, y });
            grid[j * (cols + 1) + i] = Number.isFinite(v) ? v : NaN;
          }
        }
        ctx.beginPath();
        const edgePts: Array<[number, number]> = [];
        for (let j = 0; j < rows; j++) {
          for (let i = 0; i < cols; i++) {
            const v0 = grid[j * (cols + 1) + i];
            const v1 = grid[j * (cols + 1) + i + 1];
            const v2 = grid[(j + 1) * (cols + 1) + i + 1];
            const v3 = grid[(j + 1) * (cols + 1) + i];
            if (![v0, v1, v2, v3].every(Number.isFinite)) continue;
            edgePts.length = 0;
            const x0 = vp.xMin + i * dx;
            const y0 = vp.yMin + j * dy;
            if (v0 * v1 < 0) edgePts.push([x0 + dx * (Math.abs(v0) / (Math.abs(v0) + Math.abs(v1))), y0]);
            if (v1 * v2 < 0) edgePts.push([x0 + dx, y0 + dy * (Math.abs(v1) / (Math.abs(v1) + Math.abs(v2)))]);
            if (v2 * v3 < 0) edgePts.push([x0 + dx * (Math.abs(v3) / (Math.abs(v3) + Math.abs(v2))), y0 + dy]);
            if (v3 * v0 < 0) edgePts.push([x0, y0 + dy * (Math.abs(v0) / (Math.abs(v0) + Math.abs(v3)))]);
            if (edgePts.length >= 2) {
              ctx.moveTo(toSX(edgePts[0][0]), toSY(edgePts[0][1]));
              ctx.lineTo(toSX(edgePts[1][0]), toSY(edgePts[1][1]));
            }
          }
        }
        ctx.stroke();
      }

      // 2D Vector Field
      if (c.kind === "vector_field_2d" && c.evalTuple && c.evalTuple.length >= 2) {
        const [fxFn, fyFn] = c.evalTuple;
        const density = Math.max(6, Math.min(18, expr.resolution));
        const dx = xSpan / density;
        const dy = ySpan / density;
        ctx.lineWidth = 1.4;
        for (let j = 0; j <= density; j++) {
          for (let i = 0; i <= density; i++) {
            const x = vp.xMin + i * dx;
            const y = vp.yMin + j * dy;
            try {
              const vx = Number(fxFn.evaluate({ ...scope, x, y }));
              const vy = Number(fyFn.evaluate({ ...scope, x, y }));
              const mag = Math.hypot(vx, vy);
              if (!Number.isFinite(mag) || mag < 1e-4) continue;
              const len = Math.min(24, Math.max(8, 12 + mag * 2.2));
              const sx = toSX(x);
              const sy = toSY(y);
              const ux = vx / mag;
              const uy = -vy / mag;
              const x2 = sx + ux * len;
              const y2 = sy + uy * len;
              ctx.beginPath();
              ctx.moveTo(sx, sy);
              ctx.lineTo(x2, y2);
              ctx.stroke();
              const px = -uy * 3;
              const py = ux * 3;
              ctx.beginPath();
              ctx.moveTo(x2, y2);
              ctx.lineTo(x2 - ux * 5.5 + px, y2 - uy * 5.5 + py);
              ctx.lineTo(x2 - ux * 5.5 - px, y2 - uy * 5.5 - py);
              ctx.closePath();
              ctx.fill();
            } catch {
              // skip invalid point
            }
          }
        }
      }

      ctx.restore();
    }

    // 4. Data Tables & Regression
    for (const tbl of tables) {
      if (!tbl.visible) continue;
      ctx.save();
      ctx.strokeStyle = tbl.color;
      ctx.fillStyle = tbl.color;
      if (tbl.showLine && tbl.points.length > 1) {
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        tbl.points.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(toSX(p.x), toSY(p.y));
          else ctx.lineTo(toSX(p.x), toSY(p.y));
        });
        ctx.stroke();
      }
      if (tbl.showRegression) {
        const reg = linearRegression(tbl);
        if (reg) {
          ctx.setLineDash([5, 4]);
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(toSX(vp.xMin), toSY(reg.slope * vp.xMin + reg.intercept));
          ctx.lineTo(toSX(vp.xMax), toSY(reg.slope * vp.xMax + reg.intercept));
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      for (const p of tbl.points) {
        ctx.beginPath();
        ctx.arc(toSX(p.x), toSY(p.y), 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 5. Crosshair
    if (cursorWorld) {
      ctx.save();
      ctx.strokeStyle = darkMode ? "rgba(148,163,184,0.35)" : "rgba(71,85,105,0.35)";
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      const sx = toSX(cursorWorld.x);
      const sy = toSY(cursorWorld.y);
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, h);
      ctx.moveTo(0, sy);
      ctx.lineTo(w, sy);
      ctx.stroke();
      ctx.restore();
    }
  }, [expressions, compiledMap, scope, tables, settings, darkMode, vp, cursorWorld]);

  const zoomBy = (factor: number) => {
    const cx = (vp.xMin + vp.xMax) * 0.5;
    const cy = (vp.yMin + vp.yMax) * 0.5;
    const hw = ((vp.xMax - vp.xMin) * 0.5) * factor;
    const hh = ((vp.yMax - vp.yMin) * 0.5) * factor;
    onViewportChange({ xMin: cx - hw, xMax: cx + hw, yMin: cy - hh, yMax: cy + hh });
  };

  return (
    <div ref={wrapRef} className="relative w-full h-full overflow-hidden touch-none select-none">
      <canvas
        ref={canvasRef}
        className="w-full h-full block cursor-crosshair touch-none"
        onPointerDown={(e) => {
          dragRef.current = { startX: e.clientX, startY: e.clientY, vp: { ...vp } };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const canvas = canvasRef.current;
          if (!canvas) return;
          const rect = canvas.getBoundingClientRect();
          const wx = vp.xMin + ((e.clientX - rect.left) / Math.max(1, rect.width)) * (vp.xMax - vp.xMin);
          const wy = vp.yMax - ((e.clientY - rect.top) / Math.max(1, rect.height)) * (vp.yMax - vp.yMin);
          setCursorWorld({ x: wx, y: wy });

          if (dragRef.current) {
            const dx = ((e.clientX - dragRef.current.startX) / Math.max(1, rect.width)) * (dragRef.current.vp.xMax - dragRef.current.vp.xMin);
            const dy = ((e.clientY - dragRef.current.startY) / Math.max(1, rect.height)) * (dragRef.current.vp.yMax - dragRef.current.vp.yMin);
            onViewportChange({
              xMin: dragRef.current.vp.xMin - dx,
              xMax: dragRef.current.vp.xMax - dx,
              yMin: dragRef.current.vp.yMin + dy,
              yMax: dragRef.current.vp.yMax + dy,
            });
          }
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
        onPointerLeave={() => {
          dragRef.current = null;
          setCursorWorld(null);
        }}
        onWheel={(e) => {
          e.preventDefault();
          zoomBy(e.deltaY > 0 ? 1.12 : 0.89);
        }}
        onTouchStart={(e) => {
          if (e.touches.length === 2) {
            dragRef.current = null;
            const d = Math.hypot(
              e.touches[0].clientX - e.touches[1].clientX,
              e.touches[0].clientY - e.touches[1].clientY
            );
            pinchRef.current = { dist: Math.max(1, d), vp: { ...vp } };
          }
        }}
        onTouchMove={(e) => {
          if (e.touches.length === 2 && pinchRef.current) {
            const d = Math.hypot(
              e.touches[0].clientX - e.touches[1].clientX,
              e.touches[0].clientY - e.touches[1].clientY
            );
            const ratio = pinchRef.current.dist / Math.max(1, d);
            const { xMin, xMax, yMin, yMax } = pinchRef.current.vp;
            const cx = (xMin + xMax) * 0.5;
            const cy = (yMin + yMax) * 0.5;
            const hw = ((xMax - xMin) * 0.5) * ratio;
            const hh = ((yMax - yMin) * 0.5) * ratio;
            onViewportChange({ xMin: cx - hw, xMax: cx + hw, yMin: cy - hh, yMax: cy + hh });
          }
        }}
        onTouchEnd={() => {
          pinchRef.current = null;
        }}
        aria-label="2D mathematical graphing canvas"
      />

      {/* Coordinate HUD */}
      {cursorWorld && (
        <div className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-md bg-[var(--panel)]/85 border border-[var(--border)] backdrop-blur-sm font-mono text-[10.5px] tabular-nums">
          ({cursorWorld.x.toFixed(2)}, {cursorWorld.y.toFixed(2)})
        </div>
      )}

      {/* Floating Zoom Controls */}
      <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1 bg-[var(--panel)]/85 border border-[var(--border)] rounded-md p-0.5 backdrop-blur-sm text-xs font-mono">
        <button type="button" onClick={() => zoomBy(0.8)} className="w-7 h-7 rounded hover:bg-[var(--panel-alt)] cursor-pointer">+</button>
        <button type="button" onClick={() => zoomBy(1.25)} className="w-7 h-7 rounded hover:bg-[var(--panel-alt)] cursor-pointer">−</button>
        <button
          type="button"
          onClick={() => onViewportChange({ xMin: -8, xMax: 8, yMin: -5, yMax: 5 })}
          className="px-2 h-7 rounded text-[10.5px] hover:bg-[var(--panel-alt)] cursor-pointer"
        >
          Reset
        </button>
      </div>
    </div>
  );
}
