"use client";

import React, { useState } from "react";
import { telemetryToCsv, triggerFileDownload, type TelemetrySample } from "@/lib/persistence";

interface TelemetryGraphsProps {
  samples: TelemetrySample[];
  objectName: string;
}

type SeriesKey = "pos" | "speed" | "accel" | "energy" | "momentum";

const SERIES_META: Record<
  SeriesKey,
  { label: string; unit: string; lines: Array<{ key: keyof TelemetrySample; name: string; color: string }> }
> = {
  pos: {
    label: "Position y(t)",
    unit: "m",
    lines: [
      { key: "y", name: "y", color: "#22c55e" },
      { key: "x", name: "x", color: "#ef4444" },
    ],
  },
  speed: {
    label: "Speed |v|(t)",
    unit: "m/s",
    lines: [{ key: "speed", name: "|v|", color: "#38bdf8" }],
  },
  accel: {
    label: "Acceleration |a|(t)",
    unit: "m/s²",
    lines: [{ key: "accel", name: "|a|", color: "#f97316" }],
  },
  energy: {
    label: "Energy E(t)",
    unit: "J",
    lines: [
      { key: "ke", name: "KE", color: "#38bdf8" },
      { key: "pe", name: "PE", color: "#a855f7" },
      { key: "totalE", name: "Total", color: "#22c55e" },
    ],
  },
  momentum: {
    label: "Momentum p(t)",
    unit: "kg·m/s",
    lines: [
      { key: "momentumX", name: "px", color: "#ef4444" },
      { key: "momentumY", name: "py", color: "#22d3ee" },
    ],
  },
};

export function TelemetryGraphs({ samples, objectName }: TelemetryGraphsProps) {
  const [series, setSeries] = useState<SeriesKey>("energy");
  const meta = SERIES_META[series];

  const W = 540;
  const H = 88;
  const padL = 42;
  const padR = 12;
  const padT = 8;
  const padB = 18;

  const tMin = samples.length > 0 ? samples[0].t : 0;
  const tMax = samples.length > 1 ? Math.max(tMin + 0.1, samples[samples.length - 1].t) : 1;

  let vMin = Infinity;
  let vMax = -Infinity;
  for (const s of samples) {
    for (const line of meta.lines) {
      const val = s[line.key];
      if (Number.isFinite(val)) {
        if (val < vMin) vMin = val;
        if (val > vMax) vMax = val;
      }
    }
  }
  if (!Number.isFinite(vMin) || !Number.isFinite(vMax)) {
    vMin = 0;
    vMax = 1;
  } else if (Math.abs(vMax - vMin) < 0.05) {
    vMin -= 0.5;
    vMax += 0.5;
  }

  const xOf = (t: number) => padL + ((t - tMin) / (tMax - tMin)) * (W - padL - padR);
  const yOf = (v: number) => padT + (1 - (v - vMin) / (vMax - vMin)) * (H - padT - padB);

  return (
    <div className="flex flex-col gap-1.5 h-full">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1 flex-wrap">
          {(Object.keys(SERIES_META) as SeriesKey[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setSeries(k)}
              className={`px-2 py-0.5 rounded text-[10.5px] font-medium border cursor-pointer ${
                series === k
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "border-[var(--border)] bg-[var(--panel-alt)] text-[var(--fg-muted)]"
              }`}
            >
              {SERIES_META[k].label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-[10.5px]">
          <div className="flex items-center gap-2 font-mono">
            {meta.lines.map((l) => (
              <span key={l.name} className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full" style={{ background: l.color }} />
                {l.name}
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              const csv = telemetryToCsv(samples);
              triggerFileDownload(csv, `physiqute_${objectName.replace(/\W+/g, "_")}.csv`, "text/csv;charset=utf-8");
            }}
            disabled={samples.length === 0}
            className="px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--panel-alt)] hover:border-[var(--accent)] text-[10.5px] font-medium cursor-pointer disabled:opacity-40"
          >
            Export CSV
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-[78px] rounded-md border border-[var(--border)] bg-[var(--canvas-bg)] overflow-hidden">
        {samples.length < 2 ? (
          <div className="w-full h-full flex items-center justify-center text-[11px] text-[var(--fg-muted)]">
            Press Run to collect real-time simulation measurements…
          </div>
        ) : (
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-full block" preserveAspectRatio="none">
            <line x1={padL} y1={padT} x2={padL} y2={H - padB} stroke="var(--border)" strokeWidth="1" />
            <line x1={padL} y1={H - padB} x2={W - padR} y2={H - padB} stroke="var(--border)" strokeWidth="1" />
            <text x={padL - 5} y={padT + 8} textAnchor="end" fontSize="8.5" fill="var(--fg-muted)" fontFamily="monospace">
              {vMax.toFixed(1)}
            </text>
            <text x={padL - 5} y={H - padB} textAnchor="end" fontSize="8.5" fill="var(--fg-muted)" fontFamily="monospace">
              {vMin.toFixed(1)}
            </text>
            <text x={padL} y={H - 5} fontSize="8.5" fill="var(--fg-muted)" fontFamily="monospace">
              {tMin.toFixed(1)}s
            </text>
            <text x={W - padR} y={H - 5} textAnchor="end" fontSize="8.5" fill="var(--fg-muted)" fontFamily="monospace">
              {tMax.toFixed(1)}s ({meta.unit})
            </text>
            {meta.lines.map((line) => {
              const d = samples
                .map((s, idx) => `${idx === 0 ? "M" : "L"} ${xOf(s.t).toFixed(1)} ${yOf(s[line.key]).toFixed(1)}`)
                .join(" ");
              return <path key={line.name} d={d} fill="none" stroke={line.color} strokeWidth="1.9" />;
            })}
          </svg>
        )}
      </div>
    </div>
  );
}
