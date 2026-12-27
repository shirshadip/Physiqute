"use client";

import React, { useEffect, useRef } from "react";
import { SphFluid2D } from "@/physics";

interface SphViewportProps {
  sphRef: React.MutableRefObject<SphFluid2D>;
  playing: boolean;
  darkMode: boolean;
}

export function SphViewport({ sphRef, playing, darkMode }: SphViewportProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef<{ active: boolean; wx: number; wy: number }>({
    active: false,
    wx: 0,
    wy: 0,
  });
  const playingRef = useRef(playing);
  const darkRef = useRef(darkMode);

  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);
  useEffect(() => {
    darkRef.current = darkMode;
  }, [darkMode]);

  const toWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    const sph = sphRef.current;
    if (!canvas) return { wx: 0, wy: 0 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const spanX = sph.config.maxX - sph.config.minX + 1.2;
    const spanY = sph.config.maxY - sph.config.minY + 1.0;
    const ppm = Math.min(rect.width / spanX, rect.height / spanY);
    const cx = (sph.config.minX + sph.config.maxX) * 0.5;
    const cy = (sph.config.minY + sph.config.maxY) * 0.5;
    return {
      wx: cx + (sx - rect.width * 0.5) / ppm,
      wy: cy - (sy - rect.height * 0.5) / ppm,
    };
  };

  useEffect(() => {
    let rafId = 0;
    let last = performance.now();

    const draw = (now: number) => {
      const canvas = canvasRef.current;
      const wrap = wrapRef.current;
      const sph = sphRef.current;
      if (!canvas || !wrap) {
        rafId = requestAnimationFrame(draw);
        return;
      }

      const dt = Math.min(0.033, Math.max(0.001, (now - last) / 1000));
      last = now;

      if (playingRef.current) {
        if (pointerRef.current.active) {
          sph.applyImpulse(pointerRef.current.wx, pointerRef.current.wy, 0.95, 22, dt);
        }
        sph.step(1 / 120);
        sph.step(1 / 120);
      }

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.floor(wrap.clientWidth));
      const h = Math.max(1, Math.floor(wrap.clientHeight));
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        rafId = requestAnimationFrame(draw);
        return;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const isDark = darkRef.current;
      ctx.fillStyle = isDark ? "#111113" : "#f9fbff";
      ctx.fillRect(0, 0, w, h);

      const spanX = sph.config.maxX - sph.config.minX + 1.2;
      const spanY = sph.config.maxY - sph.config.minY + 1.0;
      const ppm = Math.min(w / spanX, h / spanY);
      const cx = (sph.config.minX + sph.config.maxX) * 0.5;
      const cy = (sph.config.minY + sph.config.maxY) * 0.5;
      const toSX = (wx: number) => w * 0.5 + (wx - cx) * ppm;
      const toSY = (wy: number) => h * 0.5 - (wy - cy) * ppm;

      // Tank walls
      const x1 = toSX(sph.config.minX - 0.08);
      const x2 = toSX(sph.config.maxX + 0.08);
      const y1 = toSY(sph.config.maxY + 0.08);
      const y2 = toSY(sph.config.minY - 0.08);
      ctx.strokeStyle = isDark ? "#334155" : "#94a3b8";
      ctx.lineWidth = 3;
      ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);

      // Draw particles colored by speed/density
      const radiusPx = Math.max(3.5, sph.config.smoothingRadius * 0.24 * ppm);
      for (let i = 0; i < sph.count; i++) {
        const px = toSX(sph.pos[i * 2]);
        const py = toSY(sph.pos[i * 2 + 1]);
        const speed = Math.hypot(sph.vel[i * 2], sph.vel[i * 2 + 1]);
        const t = Math.min(1, speed / 7.5);
        // Deep cyan -> bright sky -> white foam crest
        const r = Math.round(14 + t * 185);
        const g = Math.round(165 + t * 75);
        const b = Math.round(233 + t * 22);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.beginPath();
        ctx.arc(px, py, radiusPx, 0, Math.PI * 2);
        ctx.fill();
      }

      // Pointer repulsion ring
      if (pointerRef.current.active) {
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(
          toSX(pointerRef.current.wx),
          toSY(pointerRef.current.wy),
          0.95 * ppm,
          0,
          Math.PI * 2
        );
        ctx.stroke();
        ctx.setLineDash([]);
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [sphRef]);

  return (
    <div ref={wrapRef} className="relative w-full h-full select-none overflow-hidden bg-[var(--canvas-bg)]">
      <canvas
        ref={canvasRef}
        className="w-full h-full block cursor-pointer touch-none"
        onPointerDown={(e) => {
          const { wx, wy } = toWorld(e.clientX, e.clientY);
          pointerRef.current = { active: true, wx, wy };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!pointerRef.current.active) return;
          const { wx, wy } = toWorld(e.clientX, e.clientY);
          pointerRef.current.wx = wx;
          pointerRef.current.wy = wy;
        }}
        onPointerUp={() => {
          pointerRef.current.active = false;
        }}
        onPointerCancel={() => {
          pointerRef.current.active = false;
        }}
        aria-label="Interactive 2D SPH fluid particle simulation"
      />
      <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-md bg-[var(--panel)]/85 border border-[var(--border)] backdrop-blur-sm text-[11px] font-mono text-cyan-300">
        SPH 2D Fluid · O(N) SpatialGrid · Click/Drag to splash
      </div>
      <div className="hidden sm:block absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-md bg-[var(--panel)]/85 border border-[var(--border)] backdrop-blur-sm text-[10px] font-mono text-[var(--fg-muted)]">
        Lagrangian particle approximation (NOT turbulent CFD) · Closed-tank mass conserved
      </div>
    </div>
  );
}
