"use client";

import React, { useMemo } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import { vecMag, type ForceBreakdown, type PhysicalObject } from "@/lib/scene-types";

function MathFormula({ latex }: { latex: string }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(latex, {
        throwOnError: false,
        displayMode: false,
        strict: false,
      });
    } catch {
      return latex;
    }
  }, [latex]);
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

interface EquationPanelProps {
  obj: PhysicalObject;
  force: ForceBreakdown;
}

export function EquationPanel({ obj, force }: EquationPanelProps) {
  const m = Math.max(0.05, obj.physics.mass);
  const gMag = vecMag(force.gravity);
  const gEff = gMag / m;
  const dMag = vecMag(force.drag);
  const bMag = vecMag(force.buoyancy);
  const emX = force.electric.x + force.magnetic.x;
  const emY = force.electric.y + force.magnetic.y;
  const emMag = Math.hypot(emX, emY);
  const netMag = vecMag(force.net);
  const aMag = netMag / m;
  const vMag = vecMag(obj.physics.velocity);

  const cards = [
    {
      title: "Newton's Second Law",
      symbolic: "F_{\\text{net}} = m a \\implies a = \\frac{F_{\\text{net}}}{m}",
      substituted: `a = \\frac{${netMag.toFixed(2)}\\,\\text{N}}{${m.toFixed(2)}\\,\\text{kg}} = ${aMag.toFixed(3)}\\,\\text{m/s}^2`,
      note: "Authoritative sum of all active forces.",
    },
    {
      title: "Weight (Gravity Field)",
      symbolic: "F_g = m g",
      substituted: `F_g = (${m.toFixed(2)}\\,\\text{kg})(${gEff.toFixed(2)}\\,\\text{m/s}^2) = ${gMag.toFixed(2)}\\,\\text{N}`,
      note: "Active when overlapping a gravity field.",
    },
    {
      title: "Aerodynamic / Fluid Drag",
      symbolic: "F_d = \\tfrac{1}{2}\\rho C_d A |v_{\\text{rel}}|^2",
      substituted: `C_d = ${obj.material.dragCoefficient.toFixed(2)},\\; |v|=${vMag.toFixed(2)}\\,\\text{m/s},\\; |F_d|=${dMag.toFixed(2)}\\,\\text{N}`,
      note: "Simplified quadratic drag with implicit damping (not CFD).",
    },
    {
      title: "Archimedes Buoyancy",
      symbolic: "F_b = -\\rho_f V f_{\\text{sub}} g",
      substituted: `f_{\\text{sub}}=${(force.submergedFraction * 100).toFixed(0)}\\%,\\; |F_b|=${bMag.toFixed(2)}\\,\\text{N}`,
      note: "Density-derived volume opposing gravity vector.",
    },
    ...(Math.abs(obj.physics.charge) > 1e-4 || emMag > 0.01
      ? [
          {
            title: "Lorentz Force",
            symbolic: "F_{em} = q(\\vec{E} + \\vec{v} \\times \\vec{B})",
            substituted: `q=${obj.physics.charge.toFixed(2)}\\,\\text{C},\\; |F_{em}|=${emMag.toFixed(2)}\\,\\text{N}`,
            note: "Electrostatic + magnetic deflection force.",
          },
        ]
      : []),
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
      {cards.map((c) => (
        <div
          key={c.title}
          className="p-2.5 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)] flex flex-col gap-1 min-w-0"
        >
          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
            {c.title}
          </div>
          <div className="text-[12.5px] text-[var(--fg)] overflow-x-auto">
            <MathFormula latex={c.symbolic} />
          </div>
          <div className="text-[11.5px] text-[var(--accent)] overflow-x-auto tabular-nums">
            <MathFormula latex={c.substituted} />
          </div>
          <div className="text-[10px] text-[var(--fg-muted)] leading-snug">{c.note}</div>
        </div>
      ))}
    </div>
  );
}
