"use client";

import React from "react";
import { MATERIAL_PRESETS } from "@/lib/presets";
import type {
  EnvironmentRegion,
  ExperimentScene,
  PhysicalField,
  PhysicalObject,
  SelectedEntity,
} from "@/lib/scene-types";
import { TrashIcon } from "./Icons";

interface InspectorPanelProps {
  scene: ExperimentScene;
  selected: SelectedEntity | null;
  onUpdateObject: (id: string, patch: (obj: PhysicalObject) => PhysicalObject) => void;
  onUpdateEnvironment: (id: string, patch: (env: EnvironmentRegion) => EnvironmentRegion) => void;
  onUpdateField: (id: string, patch: (f: PhysicalField) => PhysicalField) => void;
  onDeleteSelected: () => void;
}

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (val: number) => void;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-[var(--fg-muted)]">{label}</span>
        <span className="font-mono tabular-nums font-semibold text-[var(--fg)] shrink-0">
          {value.toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0)}
          {unit ? ` ${unit}` : ""}
        </span>
      </div>
      <input
        type="range"
        className="lab-slider"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </div>
  );
}

export function InspectorPanel({
  scene,
  selected,
  onUpdateObject,
  onUpdateEnvironment,
  onUpdateField,
  onDeleteSelected,
}: InspectorPanelProps) {
  if (!selected) {
    return (
      <div className="p-4 text-xs text-[var(--fg-muted)] space-y-3">
        <div className="p-3 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
          <div className="font-semibold text-[var(--fg)] mb-1">No entity selected</div>
          <p className="leading-relaxed">
            Click any <strong>object</strong>, <strong>environment region</strong> (air, water, wind, vacuum, thermal), or <strong>physical field</strong> in the viewport or outliner to edit its transform, material, or physics.
          </p>
        </div>
        <div className="space-y-1 text-[11px] font-mono">
          <div className="flex justify-between"><span>Objects:</span><span className="text-[var(--fg)]">{scene.objects.length}</span></div>
          <div className="flex justify-between"><span>Environments:</span><span className="text-[var(--fg)]">{scene.environments.length}</span></div>
          <div className="flex justify-between"><span>Fields:</span><span className="text-[var(--fg)]">{scene.fields.length}</span></div>
          <div className="flex justify-between"><span>Constraints:</span><span className="text-[var(--fg)]">{scene.constraints.length}</span></div>
          <div className="flex justify-between"><span>Schema:</span><span className="text-[var(--accent)]">v{scene.schemaVersion}</span></div>
        </div>
      </div>
    );
  }

  if (selected.kind === "object") {
    const obj = scene.objects.find((o) => o.id === selected.id);
    if (!obj) return null;

    return (
      <div className="p-3 space-y-4 text-xs">
        <div className="flex items-start justify-between gap-2 pb-2 border-b border-[var(--border)]">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-[var(--accent)] font-bold">
              Object · {obj.geometry}
            </div>
            <div className="font-semibold truncate text-sm">{obj.name}</div>
          </div>
          <button
            type="button"
            onClick={onDeleteSelected}
            className="p-1.5 rounded border border-[var(--border)] text-red-400 hover:bg-red-500/10 cursor-pointer"
            title="Delete object"
          >
            <TrashIcon />
          </button>
        </div>

        {/* Transform (3D-first XY slice) */}
        <section className="space-y-2.5">
          <h3 className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
            Transform (3D World SI)
          </h3>
          <SliderRow
            label="Position X"
            value={obj.transform.position.x}
            min={-7}
            max={7}
            step={0.1}
            unit="m"
            onChange={(x) =>
              onUpdateObject(obj.id, (o) => ({
                ...o,
                transform: { ...o.transform, position: { ...o.transform.position, x } },
                physics: { ...o.physics, position: { ...o.physics.position, x } },
              }))
            }
          />
          <SliderRow
            label="Position Y"
            value={obj.transform.position.y}
            min={0.3}
            max={7.5}
            step={0.1}
            unit="m"
            onChange={(y) =>
              onUpdateObject(obj.id, (o) => ({
                ...o,
                transform: { ...o.transform, position: { ...o.transform.position, y } },
                physics: { ...o.physics, position: { ...o.physics.position, y } },
              }))
            }
          />
          <div className="flex justify-between text-[11px] px-2 py-1 rounded bg-[var(--panel-alt)] border border-[var(--border)] font-mono">
            <span className="text-[var(--fg-muted)]">Position Z (2D slice)</span>
            <span>0.00 m</span>
          </div>
          {obj.geometry === "wedge" && (
            <SliderRow
              label="Incline Angle (θ)"
              value={obj.dimensions.angleDeg ?? 30}
              min={5}
              max={70}
              step={1}
              unit="°"
              onChange={(angleDeg) =>
                onUpdateObject(obj.id, (o) => ({
                  ...o,
                  dimensions: { ...o.dimensions, angleDeg },
                }))
              }
            />
          )}
        </section>

        {/* Material */}
        <section className="space-y-2.5 pt-2 border-t border-[var(--border)]">
          <h3 className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
            Material
          </h3>
          <div className="grid grid-cols-3 gap-1">
            {Object.keys(MATERIAL_PRESETS).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() =>
                  onUpdateObject(obj.id, (o) => ({
                    ...o,
                    material: { ...MATERIAL_PRESETS[preset] },
                  }))
                }
                className={`py-1 px-1 rounded text-[10.5px] font-medium border cursor-pointer ${
                  obj.material.preset === preset
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "border-[var(--border)] bg-[var(--panel-alt)] text-[var(--fg-muted)]"
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
          <SliderRow
            label="Kinetic Friction (μₖ)"
            value={obj.material.frictionKinetic}
            min={0}
            max={1}
            step={0.05}
            onChange={(frictionKinetic) =>
              onUpdateObject(obj.id, (o) => ({
                ...o,
                material: { ...o.material, frictionKinetic },
              }))
            }
          />
          <SliderRow
            label="Drag Coeff (C_d)"
            value={obj.material.dragCoefficient}
            min={0.05}
            max={2.0}
            step={0.05}
            onChange={(dragCoefficient) =>
              onUpdateObject(obj.id, (o) => ({
                ...o,
                material: { ...o.material, dragCoefficient },
              }))
            }
          />
          <SliderRow
            label="Restitution (Bounce)"
            value={obj.material.restitution}
            min={0}
            max={1}
            step={0.05}
            onChange={(restitution) =>
              onUpdateObject(obj.id, (o) => ({
                ...o,
                material: { ...o.material, restitution },
              }))
            }
          />
        </section>

        {/* Physics */}
        <section className="space-y-2.5 pt-2 border-t border-[var(--border)]">
          <div className="flex items-center justify-between">
            <h3 className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
              Physics Properties
            </h3>
            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={obj.physics.isStatic}
                onChange={(e) =>
                  onUpdateObject(obj.id, (o) => ({
                    ...o,
                    physics: { ...o.physics, isStatic: e.target.checked },
                  }))
                }
              />
              Static
            </label>
          </div>
          <SliderRow
            label="Mass (m)"
            value={obj.physics.mass}
            min={0.1}
            max={15}
            step={0.1}
            unit="kg"
            onChange={(mass) =>
              onUpdateObject(obj.id, (o) => ({
                ...o,
                physics: { ...o.physics, mass },
              }))
            }
          />
          <SliderRow
            label="Initial vₓ"
            value={obj.physics.initialVelocity.x}
            min={-12}
            max={12}
            step={0.2}
            unit="m/s"
            onChange={(x) =>
              onUpdateObject(obj.id, (o) => ({
                ...o,
                physics: {
                  ...o.physics,
                  initialVelocity: { ...o.physics.initialVelocity, x },
                  velocity: { ...o.physics.velocity, x },
                },
              }))
            }
          />
          <SliderRow
            label="Initial vᵧ"
            value={obj.physics.initialVelocity.y}
            min={-12}
            max={12}
            step={0.2}
            unit="m/s"
            onChange={(y) =>
              onUpdateObject(obj.id, (o) => ({
                ...o,
                physics: {
                  ...o.physics,
                  initialVelocity: { ...o.physics.initialVelocity, y },
                  velocity: { ...o.physics.velocity, y },
                },
              }))
            }
          />
          <SliderRow
            label="Electric Charge (q)"
            value={obj.physics.charge}
            min={-2}
            max={2}
            step={0.05}
            unit="C"
            onChange={(charge) =>
              onUpdateObject(obj.id, (o) => ({
                ...o,
                physics: { ...o.physics, charge },
              }))
            }
          />
        </section>
      </div>
    );
  }

  if (selected.kind === "environment") {
    const env = scene.environments.find((e) => e.id === selected.id);
    if (!env) return null;

    return (
      <div className="p-3 space-y-4 text-xs">
        <div className="flex items-start justify-between gap-2 pb-2 border-b border-[var(--border)]">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider font-bold" style={{ color: env.properties.color }}>
              Environment Region · {env.kind}
            </div>
            <div className="font-semibold truncate text-sm">{env.name}</div>
          </div>
          <button
            type="button"
            onClick={onDeleteSelected}
            className="p-1.5 rounded border border-[var(--border)] text-red-400 hover:bg-red-500/10 cursor-pointer"
            title="Delete region"
          >
            <TrashIcon />
          </button>
        </div>

        <section className="space-y-2.5">
          <h3 className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
            Region Bounds
          </h3>
          <SliderRow
            label="Width"
            value={env.size.x}
            min={2}
            max={16}
            step={0.2}
            unit="m"
            onChange={(x) =>
              onUpdateEnvironment(env.id, (r) => ({ ...r, size: { ...r.size, x } }))
            }
          />
          <SliderRow
            label="Height"
            value={env.size.y}
            min={1.5}
            max={9}
            step={0.2}
            unit="m"
            onChange={(y) =>
              onUpdateEnvironment(env.id, (r) => ({ ...r, size: { ...r.size, y } }))
            }
          />
        </section>

        <section className="space-y-2.5 pt-2 border-t border-[var(--border)]">
          <h3 className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
            Medium Properties
          </h3>
          <SliderRow
            label="Density (ρ)"
            value={env.properties.density}
            min={0}
            max={1600}
            step={env.kind === "air" ? 0.1 : 10}
            unit="kg/m³"
            onChange={(density) =>
              onUpdateEnvironment(env.id, (r) => ({
                ...r,
                properties: { ...r.properties, density },
              }))
            }
          />
          <SliderRow
            label="Temperature (T)"
            value={env.properties.temperature}
            min={0}
            max={600}
            step={5}
            unit="K"
            onChange={(temperature) =>
              onUpdateEnvironment(env.id, (r) => ({
                ...r,
                properties: { ...r.properties, temperature },
              }))
            }
          />
          <SliderRow
            label="Wind vₓ"
            value={env.properties.windVelocity.x}
            min={-20}
            max={20}
            step={0.5}
            unit="m/s"
            onChange={(x) =>
              onUpdateEnvironment(env.id, (r) => ({
                ...r,
                properties: {
                  ...r.properties,
                  windVelocity: { ...r.properties.windVelocity, x },
                },
              }))
            }
          />
          <SliderRow
            label="Wind vᵧ"
            value={env.properties.windVelocity.y}
            min={-10}
            max={10}
            step={0.5}
            unit="m/s"
            onChange={(y) =>
              onUpdateEnvironment(env.id, (r) => ({
                ...r,
                properties: {
                  ...r.properties,
                  windVelocity: { ...r.properties.windVelocity, y },
                },
              }))
            }
          />
          <div className="flex flex-wrap gap-3 pt-1">
            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={env.properties.dragEnabled}
                onChange={(e) =>
                  onUpdateEnvironment(env.id, (r) => ({
                    ...r,
                    properties: { ...r.properties, dragEnabled: e.target.checked },
                  }))
                }
              />
              Drag
            </label>
            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={env.properties.buoyancyEnabled}
                onChange={(e) =>
                  onUpdateEnvironment(env.id, (r) => ({
                    ...r,
                    properties: { ...r.properties, buoyancyEnabled: e.target.checked },
                  }))
                }
              />
              Buoyancy
            </label>
          </div>
          {env.kind === "wind" && (
            <p className="text-[10px] text-[var(--fg-muted)] bg-[var(--panel-alt)] border border-[var(--border)] rounded p-2">
              Note: Airflow lines visualize the wind vector using a simplified drag model — turbulent CFD is planned as a separate future solver.
            </p>
          )}
        </section>
      </div>
    );
  }

  if (selected.kind === "field") {
    const field = scene.fields.find((f) => f.id === selected.id);
    if (!field) return null;

    return (
      <div className="p-3 space-y-4 text-xs">
        <div className="flex items-start justify-between gap-2 pb-2 border-b border-[var(--border)]">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider font-bold" style={{ color: field.color }}>
              Physical Field · {field.kind}
            </div>
            <div className="font-semibold truncate text-sm">{field.name}</div>
          </div>
          <button
            type="button"
            onClick={onDeleteSelected}
            className="p-1.5 rounded border border-[var(--border)] text-red-400 hover:bg-red-500/10 cursor-pointer"
            title="Delete field"
          >
            <TrashIcon />
          </button>
        </div>

        <label className="flex items-center gap-2 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={field.enabled}
            onChange={(e) =>
              onUpdateField(field.id, (f) => ({ ...f, enabled: e.target.checked }))
            }
          />
          Field Enabled
        </label>

        <label className="flex items-center gap-2 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={field.isGlobal}
            onChange={(e) =>
              onUpdateField(field.id, (f) => ({ ...f, isGlobal: e.target.checked }))
            }
          />
          Global (entire world)
        </label>

        {field.kind !== "magnetic" ? (
          <>
            <SliderRow
              label={`Strength X (${field.strengthLabel})`}
              value={field.vector.x}
              min={-20}
              max={20}
              step={0.2}
              onChange={(x) =>
                onUpdateField(field.id, (f) => ({ ...f, vector: { ...f.vector, x } }))
              }
            />
            <SliderRow
              label={`Strength Y (${field.strengthLabel})`}
              value={field.vector.y}
              min={-25}
              max={25}
              step={0.1}
              onChange={(y) =>
                onUpdateField(field.id, (f) => ({ ...f, vector: { ...f.vector, y } }))
              }
            />
          </>
        ) : (
          <SliderRow
            label="Bz (out/into XY plane, T)"
            value={field.vector.z}
            min={-5}
            max={5}
            step={0.1}
            unit="T"
            onChange={(z) =>
              onUpdateField(field.id, (f) => ({ ...f, vector: { ...f.vector, z } }))
            }
          />
        )}
      </div>
    );
  }

  return null;
}
