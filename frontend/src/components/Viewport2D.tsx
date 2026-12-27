"use client";

import React, { useEffect, useRef, useState } from "react";
import { getHalfExtents, getWedgeGeometry } from "@/lib/engine-2d";
import type {
  ExperimentScene,
  ForceBreakdown,
  SelectedEntity,
  TrailPoint,
  Vec3,
} from "@/lib/scene-types";

export interface OverlayFlags {
  grid: boolean;
  vectors: boolean;
  fields: boolean;
  regions: boolean;
  trails: boolean;
  labels: boolean;
  colliders?: boolean;
  com?: boolean;
}

interface Viewport2DProps {
  sceneRef: React.MutableRefObject<ExperimentScene>;
  forcesRef: React.MutableRefObject<Record<string, ForceBreakdown>>;
  trailsRef: React.MutableRefObject<Record<string, TrailPoint[]>>;
  timeRef: React.MutableRefObject<number>;
  selected: SelectedEntity | null;
  overlays: OverlayFlags;
  darkMode: boolean;
  onSelect: (entity: SelectedEntity | null) => void;
  onMoveObject: (id: string, x: number, y: number) => void;
  onMoveEnvironment: (id: string, x: number, y: number) => void;
  onMoveAnchor: (constraintId: string, x: number, y: number) => void;
  onDragObjectChange: (objectId: string | null) => void;
}

function safe(v: number, fallback = 0): number {
  return Number.isFinite(v) ? v : fallback;
}

function lerpVec(prev: Vec3, next: Vec3, alpha: number): Vec3 {
  return {
    x: safe(prev.x) + (safe(next.x) - safe(prev.x)) * alpha,
    y: safe(prev.y) + (safe(next.y) - safe(prev.y)) * alpha,
    z: 0,
  };
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  vx: number,
  vy: number,
  scale: number,
  color: string,
  label: string,
  showLabel: boolean,
  dashed = false
) {
  const dx = safe(vx) * scale;
  const dy = -safe(vy) * scale;
  const len = Math.hypot(dx, dy);
  if (len < 6) return;
  const clamped = Math.min(115, len);
  const k = clamped / len;
  const cdx = dx * k;
  const cdy = dy * k;
  const x2 = x1 + cdx;
  const y2 = y1 + cdy;
  const ux = cdx / clamped;
  const uy = cdy / clamped;
  const head = 8;
  const px = -uy * 4.2;
  const py = ux * 4.2;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.2;
  ctx.lineCap = "round";
  if (dashed) ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2 - ux * head, y2 - uy * head);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - ux * head + px, y2 - uy * head + py);
  ctx.lineTo(x2 - ux * head - px, y2 - uy * head - py);
  ctx.closePath();
  ctx.fill();

  if (showLabel) {
    ctx.font = "600 10.5px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x2 + ux * 12, y2 + uy * 12);
  }
  ctx.restore();
}

const BASE_PPM = 64; // 100% zoom
const MIN_RENDER_PPM = 2; // safe floor for 0% so division never hits 0/Infinity

function computeAutoFitCamera(
  w: number,
  h: number,
  scene: ExperimentScene
): { cx: number; cy: number; ppm: number; pct: number } {
  let minX = -6.8;
  let maxX = 6.8;
  let minY = scene.floorY;
  let maxY = 7.4;

  for (const obj of scene.objects) {
    if (!obj.visible) continue;
    const ext = getHalfExtents(obj);
    minX = Math.min(minX, obj.physics.position.x - ext.hx - 0.6);
    maxX = Math.max(maxX, obj.physics.position.x + ext.hx + 0.6);
    minY = Math.min(minY, obj.physics.position.y - ext.hy - 0.4);
    maxY = Math.max(maxY, obj.physics.position.y + ext.hy + 0.6);
  }
  for (const env of scene.environments) {
    if (!env.visible) continue;
    minX = Math.min(minX, env.center.x - env.size.x * 0.5 - 0.4);
    maxX = Math.max(maxX, env.center.x + env.size.x * 0.5 + 0.4);
    minY = Math.min(minY, env.center.y - env.size.y * 0.5 - 0.3);
    maxY = Math.max(maxY, env.center.y + env.size.y * 0.5 + 0.4);
  }

  const worldW = Math.max(4, maxX - minX);
  const worldH = Math.max(4, maxY - minY);
  const usableW = Math.max(120, w - 24);
  const usableH = Math.max(120, h - 68); // reserve bottom zoom bar + top breathing room
  const fitPpm = Math.min(usableW / worldW, usableH / worldH);
  // Desktop caps initial view neatly around 100%; mobile naturally fits down to ~35–55%
  const clampedPct = Math.max(15, Math.min(100, Math.round((fitPpm / BASE_PPM) * 100)));
  const ppm = Math.max(MIN_RENDER_PPM, (clampedPct / 100) * BASE_PPM);
  return {
    cx: (minX + maxX) * 0.5,
    cy: (minY + maxY) * 0.5 - (24 / ppm), // nudge up slightly so bottom zoom bar doesn't cover floor
    ppm,
    pct: clampedPct,
  };
}

export function Viewport2D({
  sceneRef,
  forcesRef,
  trailsRef,
  timeRef,
  selected,
  overlays,
  darkMode,
  onSelect,
  onMoveObject,
  onMoveEnvironment,
  onMoveAnchor,
  onDragObjectChange,
}: Viewport2DProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [zoomPct, setZoomPct] = useState(100);

  const camRef = useRef({ cx: 0, cy: 3.3, ppm: BASE_PPM });
  const userAdjustedCamRef = useRef(false);
  const selectedRef = useRef(selected);
  const overlaysRef = useRef(overlays);
  const darkRef = useRef(darkMode);
  const smoothedForcesRef = useRef<Record<string, Record<string, Vec3>>>({});

  // Auto-fit entire scene on first load & resize (especially narrow mobile viewports)
  useEffect(() => {
    const applyFit = () => {
      const wrap = wrapRef.current;
      if (!wrap || userAdjustedCamRef.current) return;
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      if (w < 10 || h < 10) return;
      const fitted = computeAutoFitCamera(w, h, sceneRef.current);
      camRef.current = { cx: fitted.cx, cy: fitted.cy, ppm: fitted.ppm };
      setZoomPct(fitted.pct);
    };
    const id = window.setTimeout(applyFit, 0);
    const ro = new ResizeObserver(applyFit);
    if (wrapRef.current) ro.observe(wrapRef.current);
    return () => {
      window.clearTimeout(id);
      ro.disconnect();
    };
  }, [sceneRef]);

  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);
  useEffect(() => {
    overlaysRef.current = overlays;
  }, [overlays]);
  useEffect(() => {
    darkRef.current = darkMode;
  }, [darkMode]);

  const dragRef = useRef<
    | null
    | {
        mode: "pan" | "object" | "environment" | "anchor";
        id?: string;
        startClientX: number;
        startClientY: number;
        startWX: number;
        startWY: number;
        origX: number;
        origY: number;
      }
  >(null);

  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { wx: 0, wy: 0 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const c = camRef.current;
    return {
      wx: c.cx + (sx - rect.width / 2) / c.ppm,
      wy: c.cy - (sy - rect.height / 2) / c.ppm,
    };
  };

  // Dedicated 60–120 FPS HiDPI canvas draw loop — ZERO React re-renders!
  useEffect(() => {
    let rafId = 0;

    const resizeIfNeeded = (canvas: HTMLCanvasElement, wrap: HTMLDivElement) => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.floor(wrap.clientWidth));
      const h = Math.max(1, Math.floor(wrap.clientHeight));
      const targetW = Math.floor(w * dpr);
      const targetH = Math.floor(h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      return { w, h, dpr };
    };

    const draw = () => {
      const canvas = canvasRef.current;
      const wrap = wrapRef.current;
      if (!canvas || !wrap) {
        rafId = requestAnimationFrame(draw);
        return;
      }
      const { w, h, dpr } = resizeIfNeeded(canvas, wrap);
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        rafId = requestAnimationFrame(draw);
        return;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const scene = sceneRef.current;
      const forces = forcesRef.current;
      const trails = trailsRef.current;
      const ov = overlaysRef.current;
      const sel = selectedRef.current;
      const isDark = darkRef.current;
      const cam = camRef.current;
      const simT = timeRef.current;

      const toSX = (wx: number) => w / 2 + (safe(wx) - cam.cx) * cam.ppm;
      const toSY = (wy: number) => h / 2 - (safe(wy) - cam.cy) * cam.ppm;

      // Palette
      const bg = isDark ? "#111113" : "#f9fbff";
      const gridMajor = isDark ? "#2f2f35" : "#dde5f0";
      const gridMinor = isDark ? "#1d1d21" : "#eef2f8";
      const fgText = isDark ? "#f4f4f5" : "#111827";

      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // 1. Grid & SI Axes
      if (ov.grid) {
        const minWX = Math.floor(cam.cx - w / (2 * cam.ppm)) - 1;
        const maxWX = Math.ceil(cam.cx + w / (2 * cam.ppm)) + 1;
        const minWY = Math.floor(cam.cy - h / (2 * cam.ppm)) - 1;
        const maxWY = Math.ceil(cam.cy + h / (2 * cam.ppm)) + 1;

        ctx.lineWidth = 0.7;
        ctx.strokeStyle = gridMinor;
        ctx.beginPath();
        for (let x = minWX; x <= maxWX; x++) {
          const sx = toSX(x + 0.5);
          ctx.moveTo(sx, 0);
          ctx.lineTo(sx, h);
        }
        for (let y = minWY; y <= maxWY; y++) {
          const sy = toSY(y + 0.5);
          ctx.moveTo(0, sy);
          ctx.lineTo(w, sy);
        }
        ctx.stroke();

        ctx.lineWidth = 1;
        ctx.strokeStyle = gridMajor;
        ctx.beginPath();
        for (let x = minWX; x <= maxWX; x++) {
          if (x === 0) continue;
          const sx = toSX(x);
          ctx.moveTo(sx, 0);
          ctx.lineTo(sx, h);
        }
        for (let y = minWY; y <= maxWY; y++) {
          if (y === scene.floorY) continue;
          const sy = toSY(y);
          ctx.moveTo(0, sy);
          ctx.lineTo(w, sy);
        }
        ctx.stroke();

        // Y-axis (green)
        ctx.strokeStyle = "rgba(34,197,94,0.45)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(toSX(0), 0);
        ctx.lineTo(toSX(0), h);
        ctx.stroke();

        // Floor / X-axis (red)
        ctx.strokeStyle = "rgba(239,68,68,0.75)";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(0, toSY(scene.floorY));
        ctx.lineTo(w, toSY(scene.floorY));
        ctx.stroke();
      }

      // 2. Environment Regions (back-to-front by priority)
      if (ov.regions) {
        const sortedEnvs = [...scene.environments].sort((a, b) => a.priority - b.priority);
        for (const env of sortedEnvs) {
          if (!env.visible) continue;
          const isSel = sel?.kind === "environment" && sel.id === env.id;
          const sx = toSX(env.center.x - env.size.x / 2);
          const sy = toSY(env.center.y + env.size.y / 2);
          const rw = env.size.x * cam.ppm;
          const rh = env.size.y * cam.ppm;

          ctx.save();
          ctx.fillStyle = env.properties.color;
          ctx.globalAlpha = env.properties.opacity;
          ctx.beginPath();
          ctx.roundRect(sx, sy, rw, rh, env.kind === "water" ? 4 : 8);
          ctx.fill();

          // Soft feathered dashed edge indicates non-solid region
          ctx.globalAlpha = isSel ? 0.95 : 0.55;
          ctx.strokeStyle = isSel ? (isDark ? "#ffffff" : "#0f172a") : env.properties.color;
          ctx.lineWidth = isSel ? 2.2 : 1.2;
          if (env.kind === "vacuum" || env.kind === "air" || env.kind === "wind") {
            ctx.setLineDash(env.kind === "vacuum" ? [7, 5] : [5, 5]);
          }
          ctx.stroke();
          ctx.setLineDash([]);

          // Water smooth surface wave line
          if (env.kind === "water") {
            ctx.globalAlpha = 0.9;
            ctx.strokeStyle = "#38bdf8";
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            for (let i = 0; i <= 32; i++) {
              const t = i / 32;
              const wx = sx + t * rw;
              const wy = sy + Math.sin(t * Math.PI * 6 + simT * 3.0) * 1.8;
              if (i === 0) ctx.moveTo(wx, wy);
              else ctx.lineTo(wx, wy);
            }
            ctx.stroke();
          }

          // Smooth continuous wind streamlines (visual only — NOT CFD!)
          if (env.kind === "wind" && ov.fields) {
            const wxV = env.properties.windVelocity.x;
            const wyV = env.properties.windVelocity.y;
            const wSpeed = Math.hypot(wxV, wyV);
            if (wSpeed > 0.2) {
              const ux = wxV / wSpeed;
              const uy = -wyV / wSpeed;
              const rows = 5;
              const cols = 4;
              ctx.globalAlpha = 0.55;
              ctx.strokeStyle = env.properties.color;
              ctx.fillStyle = env.properties.color;
              ctx.lineWidth = 1.6;
              ctx.lineCap = "round";
              const drift = simT * Math.min(3.5, Math.max(0.7, wSpeed * 0.28));
              for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                  const u = (((c / cols + drift * Math.sign(wxV || 1)) % 1) + 1) % 1;
                  const v = (r + 0.5) / rows;
                  const px = sx + u * rw;
                  const py = sy + v * rh;
                  // Fade cleanly near edges so streamlines appear/disappear softly
                  const edgeFade = Math.sin(u * Math.PI);
                  ctx.globalAlpha = 0.65 * edgeFade;
                  const seg = 30;
                  ctx.beginPath();
                  ctx.moveTo(px - ux * seg * 0.5, py - uy * seg * 0.5);
                  ctx.lineTo(px + ux * seg * 0.5, py + uy * seg * 0.5);
                  ctx.stroke();
                  ctx.beginPath();
                  ctx.arc(px + ux * seg * 0.5, py + uy * seg * 0.5, 1.9, 0, Math.PI * 2);
                  ctx.fill();
                }
              }
            }
          }

          // Smooth rising thermal wisps
          if (env.kind === "thermal" && ov.fields) {
            ctx.globalAlpha = 0.45;
            ctx.strokeStyle = "#f97316";
            ctx.lineWidth = 1.5;
            for (let i = 0; i < 4; i++) {
              const hx = sx + ((i + 0.5) / 4) * rw;
              const lift = (simT * 26 + i * 17) % Math.max(40, rh - 24);
              const hy = sy + rh - 14 - lift;
              ctx.beginPath();
              ctx.moveTo(hx, hy);
              ctx.quadraticCurveTo(hx - 6, hy - 12, hx, hy - 24);
              ctx.quadraticCurveTo(hx + 6, hy - 36, hx, hy - 48);
              ctx.stroke();
            }
          }

          // Region label
          if (ov.labels) {
            ctx.globalAlpha = 0.9;
            ctx.fillStyle = env.properties.color;
            ctx.font = "600 10.5px ui-monospace, SFMono-Regular, Menlo, monospace";
            ctx.textAlign = "left";
            ctx.textBaseline = "top";
            const suffix =
              env.kind === "air" || env.kind === "water"
                ? ` (ρ=${env.properties.density})`
                : env.kind === "wind"
                  ? ` (v=${env.properties.windVelocity.x.toFixed(1)}, ${env.properties.windVelocity.y.toFixed(1)} m/s)`
                  : env.kind === "thermal"
                    ? ` (${env.properties.temperature.toFixed(0)} K)`
                    : env.kind === "vacuum"
                      ? " (Zero drag)"
                      : "";
            ctx.fillText(`${env.name}${suffix}`, sx + 8, sy + 6);
          }

          ctx.restore();
        }
      }

      // 3. Physical Fields
      if (ov.fields) {
        for (const field of scene.fields) {
          if (!field.visible || !field.enabled) continue;
          const isSel = sel?.kind === "field" && sel.id === field.id;
          const sx = toSX(field.center.x - field.size.x / 2);
          const sy = toSY(field.center.y + field.size.y / 2);
          const fw = field.size.x * cam.ppm;
          const fh = field.size.y * cam.ppm;

          ctx.save();
          if (!field.isGlobal) {
            ctx.strokeStyle = field.color;
            ctx.globalAlpha = isSel ? 0.95 : 0.5;
            ctx.lineWidth = isSel ? 2 : 1;
            ctx.setLineDash([3, 4]);
            ctx.strokeRect(sx, sy, fw, fh);
            ctx.setLineDash([]);
          }

          const cols = field.isGlobal ? 6 : 4;
          const rows = 3;

          if (field.kind === "magnetic") {
            ctx.globalAlpha = 0.55;
            ctx.strokeStyle = field.color;
            ctx.fillStyle = field.color;
            ctx.lineWidth = 1.25;
            for (let r = 0; r < rows; r++) {
              for (let c = 0; c < cols; c++) {
                const x = sx + ((c + 0.5) / cols) * fw;
                const y = sy + ((r + 0.5) / rows) * fh;
                ctx.beginPath();
                ctx.arc(x, y, 7, 0, Math.PI * 2);
                ctx.stroke();
                if (field.vector.z >= 0) {
                  ctx.beginPath();
                  ctx.arc(x, y, 2.1, 0, Math.PI * 2);
                  ctx.fill();
                } else {
                  ctx.beginPath();
                  ctx.moveTo(x - 3.5, y - 3.5);
                  ctx.lineTo(x + 3.5, y + 3.5);
                  ctx.moveTo(x + 3.5, y - 3.5);
                  ctx.lineTo(x - 3.5, y + 3.5);
                  ctx.stroke();
                }
              }
            }
          } else {
            const mag = Math.hypot(field.vector.x, field.vector.y);
            if (mag > 0.05) {
              const ux = field.vector.x / mag;
              const uy = -field.vector.y / mag;
              const len = 22;
              ctx.globalAlpha = 0.28;
              ctx.strokeStyle = field.color;
              ctx.fillStyle = field.color;
              ctx.lineWidth = 1.4;
              for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                  const x = sx + ((c + 0.5) / cols) * fw;
                  const y = sy + ((r + 0.5) / rows) * fh;
                  const x2 = x + ux * len;
                  const y2 = y + uy * len;
                  const px = -uy * 3;
                  const py = ux * 3;
                  ctx.beginPath();
                  ctx.moveTo(x, y);
                  ctx.lineTo(x2, y2);
                  ctx.stroke();
                  ctx.beginPath();
                  ctx.moveTo(x2, y2);
                  ctx.lineTo(x2 - ux * 6 + px, y2 - uy * 6 + py);
                  ctx.lineTo(x2 - ux * 6 - px, y2 - uy * 6 - py);
                  ctx.closePath();
                  ctx.fill();
                }
              }
            }
          }
          ctx.restore();
        }
      }

      // 4. Motion Trails (smooth anti-aliased fading strokes)
      if (ov.trails) {
        for (const obj of scene.objects) {
          const pts = trails[obj.id];
          if (!pts || pts.length < 2) continue;
          ctx.save();
          ctx.strokeStyle = obj.material.color;
          ctx.lineWidth = 2;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.globalAlpha = 0.55;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(toSX(pts[0].x), toSY(pts[0].y));
          for (let i = 1; i < pts.length; i++) {
            ctx.lineTo(toSX(pts[i].x), toSY(pts[i].y));
          }
          ctx.stroke();
          ctx.restore();
        }
      }

      // 5. Spring Constraints
      for (const cst of scene.constraints) {
        if (!cst.visible) continue;
        const target = scene.objects.find((o) => o.id === cst.targetObjectId);
        if (!target) continue;
        const ax = toSX(cst.anchor.x);
        const ay = toSY(cst.anchor.y);
        const bx = toSX(target.physics.position.x);
        const by = toSY(target.physics.position.y);
        const dx = bx - ax;
        const dy = by - ay;
        const len = Math.max(10, Math.hypot(dx, dy));
        const nx = -dy / len;
        const ny = dx / len;
        const coils = 12;

        ctx.save();
        ctx.strokeStyle = "#a855f7";
        ctx.lineWidth = 2.4;
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        for (let i = 1; i < coils; i++) {
          const t = i / coils;
          const amp = i % 2 === 0 ? 11 : -11;
          ctx.lineTo(ax + dx * t + nx * amp, ay + dy * t + ny * amp);
        }
        ctx.lineTo(bx, by);
        ctx.stroke();

        ctx.fillStyle = "#a855f7";
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(ax, ay, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // 6. Physical Objects + Smooth Force Vectors
      for (const obj of scene.objects) {
        if (!obj.visible) continue;
        const isSel = sel?.kind === "object" && sel.id === obj.id;

        if (obj.geometry === "wedge") {
          const wg = getWedgeGeometry(obj);
          ctx.save();
          ctx.fillStyle = obj.material.color;
          ctx.globalAlpha = 0.9;
          ctx.beginPath();
          ctx.moveTo(toSX(wg.xL), toSY(wg.yBot));
          ctx.lineTo(toSX(wg.xR), toSY(wg.yBot));
          ctx.lineTo(toSX(wg.xL), toSY(wg.yTop));
          ctx.closePath();
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.strokeStyle = isSel ? "#38bdf8" : "#94a3b8";
          ctx.lineWidth = isSel ? 2.6 : 1.8;
          ctx.stroke();
          if (ov.labels) {
            ctx.fillStyle = "#38bdf8";
            ctx.font = "600 11px ui-monospace, SFMono-Regular, Menlo, monospace";
            ctx.fillText(`θ=${wg.angleDeg.toFixed(0)}°`, toSX(wg.xR) - 44, toSY(wg.yBot) - 10);
          }
          ctx.restore();
          continue;
        }

        const ext = getHalfExtents(obj);
        const sx = toSX(obj.physics.position.x);
        const sy = toSY(obj.physics.position.y);
        const rPx = ext.r * cam.ppm;
        const wPx = ext.hx * 2 * cam.ppm;
        const hPx = ext.hy * 2 * cam.ppm;
        const rotRad = (-safe(obj.physics.rotationDeg.z) * Math.PI) / 180;

        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(rotRad);
        ctx.fillStyle = obj.material.color;
        ctx.strokeStyle = isSel ? (isDark ? "#ffffff" : "#0f172a") : "rgba(255,255,255,0.45)";
        ctx.lineWidth = isSel ? 2.5 : 1.4;

        if (obj.geometry === "sphere" || obj.geometry === "charge") {
          ctx.beginPath();
          ctx.arc(0, 0, rPx, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          if (obj.geometry === "sphere") {
            ctx.fillStyle = "rgba(255,255,255,0.32)";
            ctx.beginPath();
            ctx.arc(-rPx * 0.28, -rPx * 0.28, rPx * 0.22, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillStyle = "#0f172a";
            ctx.font = "800 14px sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(obj.physics.charge >= 0 ? "+" : "−", 0, 1);
          }
        } else if (obj.geometry === "cube" || obj.geometry === "plane") {
          ctx.beginPath();
          ctx.roundRect(-wPx / 2, -hPx / 2, wPx, hPx, obj.geometry === "cube" ? 5 : 2);
          ctx.fill();
          ctx.stroke();
        } else if (obj.geometry === "cylinder") {
          ctx.beginPath();
          ctx.roundRect(-wPx / 2, -hPx / 2, wPx, hPx, wPx * 0.22);
          ctx.fill();
          ctx.stroke();
        } else if (obj.geometry === "cone") {
          ctx.beginPath();
          ctx.moveTo(0, -hPx / 2);
          ctx.lineTo(-wPx / 2, hPx / 2);
          ctx.lineTo(wPx / 2, hPx / 2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else if (obj.geometry === "torus") {
          ctx.strokeStyle = isSel ? "#ffffff" : obj.material.color;
          ctx.lineWidth = Math.max(6, rPx * 0.34);
          ctx.beginPath();
          ctx.arc(0, 0, rPx * 0.82, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.globalAlpha = 0.5;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.roundRect(-wPx / 2, -hPx / 2, wPx, hPx, 6);
          ctx.fill();
          ctx.stroke();
        }

        // Mini Blender-style X/Y gizmo on selected object
        if (isSel) {
          ctx.setLineDash([]);
          ctx.globalAlpha = 1;
          ctx.strokeStyle = "#ef4444";
          ctx.fillStyle = "#ef4444";
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(36, 0);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(43, 0);
          ctx.lineTo(35, -4);
          ctx.lineTo(35, 4);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = "#22c55e";
          ctx.fillStyle = "#22c55e";
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(0, -36);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, -43);
          ctx.lineTo(-4, -35);
          ctx.lineTo(4, -35);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();

        if (ov.labels) {
          ctx.save();
          ctx.fillStyle = isSel ? (isDark ? "#ffffff" : "#0f172a") : fgText;
          ctx.font = "600 10.5px ui-monospace, SFMono-Regular, Menlo, monospace";
          ctx.textAlign = "center";
          ctx.textBaseline = "bottom";
          ctx.fillText(
            `${obj.name} (${obj.physics.mass.toFixed(1)}kg)`,
            sx,
            sy - Math.max(rPx, hPx / 2) - 7
          );
          ctx.restore();
        }

        // Smooth exponentially filtered force arrows (eliminates visual arrow twitching!)
        if (ov.vectors && !obj.physics.isStatic) {
          const fb = forces[obj.id];
          if (fb) {
            const store =
              smoothedForcesRef.current[obj.id] ||
              (smoothedForcesRef.current[obj.id] = {});
            const smooth = (key: string, target: Vec3) => {
              const prev = store[key] || target;
              const next = lerpVec(prev, target, 0.25);
              store[key] = next;
              return next;
            };
            const fg = smooth("g", fb.gravity);
            const fd = smooth("d", fb.drag);
            const fbu = smooth("b", fb.buoyancy);
            const fe = smooth("e", fb.electric);
            const fm = smooth("m", fb.magnetic);
            const fs = smooth("s", fb.spring);
            const fn = smooth("n", fb.normal);
            const ff = smooth("f", fb.friction);
            const fnet = smooth("net", fb.net);

            drawArrow(ctx, sx, sy, fg.x, fg.y, 3.1, "#ef4444", "mg", ov.labels);
            drawArrow(ctx, sx, sy, fd.x, fd.y, 4.2, "#22d3ee", "Fd", ov.labels);
            drawArrow(ctx, sx, sy, fbu.x, fbu.y, 3.1, "#22c55e", "Fb", ov.labels);
            drawArrow(ctx, sx, sy, fe.x, fe.y, 14, "#eab308", "Fe", ov.labels);
            drawArrow(ctx, sx, sy, fm.x, fm.y, 14, "#c084fc", "Fm", ov.labels);
            drawArrow(ctx, sx, sy, fs.x, fs.y, 3.1, "#a855f7", "Fs", ov.labels);
            drawArrow(ctx, sx, sy, fn.x, fn.y, 3.1, "#10b981", "N", ov.labels);
            drawArrow(ctx, sx, sy, ff.x, ff.y, 3.1, "#f97316", "f", ov.labels);
            if (isSel) {
              drawArrow(ctx, sx, sy, fnet.x, fnet.y, 3.1, isDark ? "#ffffff" : "#0f172a", "Fnet", ov.labels, true);
            }
          }
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [sceneRef, forcesRef, trailsRef, timeRef]);

  // Hit-testing & Pointer Drag Handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { wx, wy } = screenToWorld(e.clientX, e.clientY);
    const scene = sceneRef.current;

    // 1. Check spring anchors first
    for (const cst of scene.constraints) {
      if (!cst.visible) continue;
      if (Math.hypot(wx - cst.anchor.x, wy - cst.anchor.y) <= 0.35) {
        dragRef.current = {
          mode: "anchor",
          id: cst.id,
          startClientX: e.clientX,
          startClientY: e.clientY,
          startWX: wx,
          startWY: wy,
          origX: cst.anchor.x,
          origY: cst.anchor.y,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
    }

    // 2. Check physical objects (top-most first)
    for (let i = scene.objects.length - 1; i >= 0; i--) {
      const obj = scene.objects[i];
      if (!obj.visible) continue;
      let hit = false;
      if (obj.geometry === "wedge") {
        const wg = getWedgeGeometry(obj);
        if (wx >= wg.xL && wx <= wg.xR && wy >= wg.yBot && wy <= wg.yTop) {
          const maxY = wg.yTop + ((wx - wg.xL) * (wg.yBot - wg.yTop)) / wg.w;
          hit = wy <= maxY + 0.15;
        }
      } else {
        const ext = getHalfExtents(obj);
        hit =
          Math.abs(wx - obj.physics.position.x) <= Math.max(0.32, ext.hx) &&
          Math.abs(wy - obj.physics.position.y) <= Math.max(0.32, ext.hy);
      }
      if (hit) {
        onSelect({ kind: "object", id: obj.id });
        if (!obj.locked) {
          onDragObjectChange(obj.id);
          dragRef.current = {
            mode: "object",
            id: obj.id,
            startClientX: e.clientX,
            startClientY: e.clientY,
            startWX: wx,
            startWY: wy,
            origX: obj.physics.position.x,
            origY: obj.physics.position.y,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
        }
        return;
      }
    }

    // 3. Check environment regions (highest priority first)
    if (overlaysRef.current.regions) {
      const envs = [...scene.environments].sort((a, b) => b.priority - a.priority);
      for (const env of envs) {
        if (!env.visible) continue;
        if (
          Math.abs(wx - env.center.x) <= env.size.x / 2 &&
          Math.abs(wy - env.center.y) <= env.size.y / 2
        ) {
          onSelect({ kind: "environment", id: env.id });
          if (!env.locked) {
            dragRef.current = {
              mode: "environment",
              id: env.id,
              startClientX: e.clientX,
              startClientY: e.clientY,
              startWX: wx,
              startWY: wy,
              origX: env.center.x,
              origY: env.center.y,
            };
            e.currentTarget.setPointerCapture(e.pointerId);
          }
          return;
        }
      }
    }

    // 4. Otherwise pan camera
    onSelect(null);
    dragRef.current = {
      mode: "pan",
      startClientX: e.clientX,
      startClientY: e.clientY,
      startWX: wx,
      startWY: wy,
      origX: camRef.current.cx,
      origY: camRef.current.cy,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (drag.mode === "pan") {
      userAdjustedCamRef.current = true;
      const dx = e.clientX - drag.startClientX;
      const dy = e.clientY - drag.startClientY;
      camRef.current.cx = drag.origX - dx / camRef.current.ppm;
      camRef.current.cy = drag.origY + dy / camRef.current.ppm;
      return;
    }
    const { wx, wy } = screenToWorld(e.clientX, e.clientY);
    const nx = +(drag.origX + (wx - drag.startWX)).toFixed(2);
    const ny = +Math.max(0.25, drag.origY + (wy - drag.startWY)).toFixed(2);
    if (drag.mode === "object" && drag.id) onMoveObject(drag.id, nx, ny);
    else if (drag.mode === "environment" && drag.id) onMoveEnvironment(drag.id, nx, ny);
    else if (drag.mode === "anchor" && drag.id) onMoveAnchor(drag.id, nx, ny);
  };

  const endDrag = () => {
    if (dragRef.current?.mode === "object") onDragObjectChange(null);
    dragRef.current = null;
  };

  const applyZoomPct = (rawPct: number) => {
    userAdjustedCamRef.current = true;
    const pct = Math.max(0, Math.min(200, Math.round(rawPct)));
    camRef.current.ppm = Math.max(MIN_RENDER_PPM, (pct / 100) * BASE_PPM);
    setZoomPct(pct);
  };

  const fitSceneNow = () => {
    userAdjustedCamRef.current = false;
    const wrap = wrapRef.current;
    if (!wrap) {
      camRef.current = { cx: 0, cy: 3.3, ppm: BASE_PPM };
      setZoomPct(100);
      return;
    }
    const fitted = computeAutoFitCamera(wrap.clientWidth, wrap.clientHeight, sceneRef.current);
    camRef.current = { cx: fitted.cx, cy: fitted.cy, ppm: fitted.ppm };
    setZoomPct(fitted.pct);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 10 : -10;
    applyZoomPct(zoomPct + delta);
  };

  return (
    <div ref={wrapRef} className="relative w-full h-full select-none overflow-hidden bg-[var(--canvas-bg)]">
      <canvas
        ref={canvasRef}
        className="w-full h-full block cursor-crosshair touch-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onWheel={handleWheel}
        aria-label="Interactive 60fps 2D physics canvas"
      />

      {/* Zoom bar (0% – 200%) */}
      <div className="absolute bottom-2.5 left-2 right-2 sm:right-auto flex items-center gap-1.5 bg-[var(--panel)]/92 border border-[var(--border)] rounded-md px-1.5 py-1 backdrop-blur-sm text-[11px] font-mono tabular-nums">
        <button
          type="button"
          onClick={() => applyZoomPct(zoomPct - 10)}
          className="w-6 h-6 shrink-0 hover:bg-[var(--panel-alt)] rounded cursor-pointer font-bold"
          aria-label="Zoom out 10%"
        >
          −
        </button>
        <input
          type="range"
          min={0}
          max={200}
          step={1}
          value={zoomPct}
          onChange={(e) => applyZoomPct(Number(e.target.value))}
          className="flex-1 min-w-[60px] sm:w-28 lab-slider"
          aria-label="2D viewport zoom percentage (0 to 200%)"
        />
        <span className="w-9 shrink-0 text-center font-bold text-[var(--fg)]">{zoomPct}%</span>
        <button
          type="button"
          onClick={() => applyZoomPct(zoomPct + 10)}
          className="w-6 h-6 shrink-0 hover:bg-[var(--panel-alt)] rounded cursor-pointer font-bold"
          aria-label="Zoom in 10%"
        >
          +
        </button>
        <button
          type="button"
          onClick={fitSceneNow}
          className="px-1.5 h-6 shrink-0 hover:bg-[var(--panel-alt)] rounded text-[10px] font-bold text-[var(--accent)] cursor-pointer"
          title="Fit full scene to viewport"
        >
          Fit
        </button>
      </div>

      <div className="hidden sm:block absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-md bg-[var(--panel)]/85 border border-[var(--border)] backdrop-blur-sm text-[10px] font-mono text-[var(--fg-muted)]">
        60fps Canvas · 2D XY Slice (z = 0) of 3D World · Visual streamlines (not CFD)
      </div>
    </div>
  );
}
