"use client";

import React, { useState } from "react";
import { AlertTriangle, Box, Plus, RotateCcw, Trash2, Zap } from "lucide-react";
import {
  areaFromM2,
  estimateMassFromDensity,
  formatLength,
  LENGTH_UNIT_OPTIONS,
  volumeFromM3,
} from "@/lib/assetUnits";
import {
  defaultColliderConfig,
  generateCompoundBoxColliders,
} from "@/lib/geometryAnalysis";
import { getCachedAssetGeometry } from "@/lib/assetLoader";
import { MATERIAL_PRESETS, nextId } from "@/lib/presets";
import type {
  BodyType,
  ColliderConfig,
  ColliderShapeKind,
  EnvironmentRegion,
  ExperimentScene,
  LengthUnit,
  PhysicalField,
  PhysicalObject,
  SelectedEntity,
  Vec3,
} from "@/lib/scene-types";
import { TrashIcon } from "./Icons";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";

export type InspectorTab =
  | "transform"
  | "object"
  | "material"
  | "physics"
  | "collision"
  | "environment"
  | "advanced";

export interface LivePhysicsAction {
  type: "impulse" | "torque" | "wake" | "reset_vel";
  objectId: string;
  vec?: Vec3;
}

interface InspectorPanelProps {
  scene: ExperimentScene;
  selected: SelectedEntity | null;
  onUpdateObject: (id: string, patch: (obj: PhysicalObject) => PhysicalObject) => void;
  onUpdateEnvironment: (id: string, patch: (env: EnvironmentRegion) => EnvironmentRegion) => void;
  onUpdateField: (id: string, patch: (f: PhysicalField) => PhysicalField) => void;
  onPhysicsAction?: (action: LivePhysicsAction) => void;
  onOpenImport?: () => void;
  onSelectEntity?: (entity: SelectedEntity) => void;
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
  const safeVal = Number.isFinite(value) ? value : 0;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-[var(--fg-muted)]">{label}</span>
        <span className="font-mono tabular-nums font-semibold text-[var(--fg)] shrink-0">
          {safeVal.toFixed(step < 0.05 ? 3 : step < 0.1 ? 2 : step < 1 ? 1 : 0)}
          {unit ? ` ${unit}` : ""}
        </span>
      </div>
      <input
        type="range"
        className="lab-slider"
        min={min}
        max={max}
        step={step}
        value={Math.max(min, Math.min(max, safeVal))}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </div>
  );
}

const TABS: ReadonlyArray<{ id: InspectorTab; label: string }> = [
  { id: "transform", label: "Trans" },
  { id: "object", label: "Obj" },
  { id: "material", label: "Mat" },
  { id: "physics", label: "Phys" },
  { id: "collision", label: "Coll" },
  { id: "environment", label: "Env" },
  { id: "advanced", label: "Adv" },
];

export function InspectorPanel({
  scene,
  selected,
  onUpdateObject,
  onUpdateEnvironment,
  onUpdateField,
  onPhysicsAction,
  onOpenImport,
  onSelectEntity,
  onDeleteSelected,
}: InspectorPanelProps) {
  const [tab, setTab] = useState<InspectorTab>("transform");
  const [impulseStrength, setImpulseStrength] = useState(6);

  if (!selected) {
    return (
      <div className="p-4 text-xs text-[var(--fg-muted)] space-y-3">
        <div className="p-3 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
          <div className="font-semibold text-[var(--fg)] mb-1">No entity selected</div>
          <p className="leading-relaxed">
            Click any <strong>object</strong>, <strong>imported 3D model</strong>, <strong>environment region</strong>, or <strong>physical field</strong> to inspect its transform, material, physics, and colliders.
          </p>
        </div>
        <div className="space-y-1 text-[11px] font-mono">
          <div className="flex justify-between"><span>Objects:</span><span className="text-[var(--fg)]">{scene.objects.length}</span></div>
          <div className="flex justify-between"><span>Environments:</span><span className="text-[var(--fg)]">{scene.environments.length}</span></div>
          <div className="flex justify-between"><span>Fields:</span><span className="text-[var(--fg)]">{scene.fields.length}</span></div>
          <div className="flex justify-between"><span>Constraints:</span><span className="text-[var(--fg)]">{scene.constraints.length}</span></div>
          <div className="flex justify-between"><span>Schema:</span><span className="text-[var(--accent)]">v{scene.schemaVersion}</span></div>
        </div>
        {onOpenImport && (
          <Button size="sm" className="w-full" onClick={onOpenImport}>
            <Box className="w-3.5 h-3.5" /> Import 3D Asset (Ctrl+I)
          </Button>
        )}
      </div>
    );
  }

  if (selected.kind === "object") {
    const obj = scene.objects.find((o) => o.id === selected.id);
    if (!obj) return null;

    const bodyType: BodyType =
      obj.physics.bodyType ?? (obj.physics.isStatic ? "static" : "dynamic");
    const displayUnit: LengthUnit = obj.asset?.displayUnit ?? "m";
    const effSize: Vec3 = obj.asset
      ? {
          x: obj.asset.boundingSize.x * obj.transform.scale.x,
          y: obj.asset.boundingSize.y * obj.transform.scale.y,
          z: obj.asset.boundingSize.z * obj.transform.scale.z,
        }
      : {
          x: obj.dimensions.width * obj.transform.scale.x,
          y: obj.dimensions.height * obj.transform.scale.y,
          z: obj.dimensions.depth * obj.transform.scale.z,
        };
    const scaleVolFactor = obj.transform.scale.x * obj.transform.scale.y * obj.transform.scale.z;
    const scaledEnclosedVol =
      obj.asset?.enclosedVolume !== null && obj.asset?.enclosedVolume !== undefined
        ? obj.asset.enclosedVolume * scaleVolFactor
        : null;
    const colliders = obj.colliders ?? [];

    const setColliderPatch = (cid: string, patch: Partial<ColliderConfig>) => {
      onUpdateObject(obj.id, (o) => ({
        ...o,
        colliders: (o.colliders ?? []).map((c) => (c.id === cid ? { ...c, ...patch } : c)),
      }));
    };

    const handleAddCollider = (shape: ColliderShapeKind) => {
      const next = defaultColliderConfig(
        nextId("col"),
        shape,
        obj.asset ? obj.asset.boundingSize : { x: obj.dimensions.width, y: obj.dimensions.height, z: obj.dimensions.depth }
      );
      onUpdateObject(obj.id, (o) => ({
        ...o,
        colliders: [...(o.colliders ?? []), next],
        colliderWarning:
          shape === "trimesh" && bodyType !== "static"
            ? "Trimesh colliders are restricted to static bodies; Rapier falls back to Convex Hull for dynamic simulation."
            : undefined,
      }));
    };

    const handleCompoundAuto = () => {
      const geom = obj.asset ? getCachedAssetGeometry(obj.asset.assetId) : undefined;
      if (!geom) {
        handleAddCollider("box");
        return;
      }
      const boxes = generateCompoundBoxColliders(geom.vertices, 3);
      if (boxes.length > 0) {
        onUpdateObject(obj.id, (o) => ({
          ...o,
          colliders: boxes,
          colliderWarning: `Generated ${boxes.length} compound voxel box colliders (3×3×3 decomposition).`,
        }));
      }
    };

    return (
      <div className="flex flex-col text-xs min-h-0">
        {/* Object Header */}
        <div className="px-3 py-2.5 border-b border-[var(--border)] flex items-start justify-between gap-2 shrink-0">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] uppercase tracking-wider text-[var(--accent)] font-bold">
                {obj.asset ? `Asset · .${obj.asset.format}` : obj.geometry}
              </span>
              {obj.locked && <Badge variant="warning">Locked</Badge>}
            </div>
            <input
              type="text"
              value={obj.name}
              onChange={(e) => onUpdateObject(obj.id, (o) => ({ ...o, name: e.target.value }))}
              className="w-full mt-0.5 bg-transparent font-semibold text-sm truncate focus:outline-none focus:bg-[var(--panel-alt)] rounded px-1 -mx-1"
              aria-label="Object name"
            />
          </div>
          <button
            type="button"
            onClick={onDeleteSelected}
            className="p-1.5 rounded border border-[var(--border)] text-red-400 hover:bg-red-500/10 cursor-pointer shrink-0"
            title="Delete object"
          >
            <TrashIcon />
          </button>
        </div>

        {/* 7 Blender-Style Inspector Tabs */}
        <div className="px-1.5 py-1 border-b border-[var(--border)] flex items-center gap-0.5 overflow-x-auto no-scrollbar shrink-0 bg-[var(--panel-alt)]/40">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-2 py-1 rounded text-[10.5px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                tab === t.id
                  ? "bg-[var(--accent)] text-slate-950"
                  : "text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--panel-alt)]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-3 space-y-4">
          {tab === "transform" && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                  Position (SI Meters)
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateObject(obj.id, (o) => ({
                      ...o,
                      transform: { ...o.transform, position: { x: 0, y: 2.5, z: 0 } },
                      physics: { ...o.physics, position: { x: 0, y: 2.5, z: 0 } },
                    }))
                  }
                  className="text-[10px] text-[var(--accent)] hover:underline cursor-pointer"
                >
                  Reset
                </button>
              </div>
              <SliderRow
                label="Position X"
                value={obj.transform.position.x}
                min={-18}
                max={18}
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
                min={-4}
                max={18}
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
              <SliderRow
                label="Position Z"
                value={obj.transform.position.z}
                min={-18}
                max={18}
                step={0.1}
                unit="m"
                onChange={(z) =>
                  onUpdateObject(obj.id, (o) => ({
                    ...o,
                    transform: { ...o.transform, position: { ...o.transform.position, z } },
                    physics: { ...o.physics, position: { ...o.physics.position, z } },
                  }))
                }
              />

              <div className="pt-2 border-t border-[var(--border)]/70 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                    Scale (up to 25×)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateObject(obj.id, (o) => ({
                        ...o,
                        transform: { ...o.transform, scale: { x: 1, y: 1, z: 1 } },
                      }))
                    }
                    className="text-[10px] text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    Reset
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {[
                    { label: "0.5×", mult: 0.5 },
                    { label: "1.5×", mult: 1.5 },
                    { label: "2×", mult: 2 },
                    { label: "5×", mult: 5 },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() =>
                        onUpdateObject(obj.id, (o) => ({
                          ...o,
                          transform: {
                            ...o.transform,
                            scale: {
                              x: +Math.max(0.1, Math.min(25, o.transform.scale.x * p.mult)).toFixed(2),
                              y: +Math.max(0.1, Math.min(25, o.transform.scale.y * p.mult)).toFixed(2),
                              z: +Math.max(0.1, Math.min(25, o.transform.scale.z * p.mult)).toFixed(2),
                            },
                          },
                        }))
                      }
                      className="py-1 rounded border border-[var(--border)] bg-[var(--panel-alt)] hover:border-[var(--accent)] font-mono text-[10.5px] cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <SliderRow
                  label="Uniform Scale"
                  value={(obj.transform.scale.x + obj.transform.scale.y + obj.transform.scale.z) / 3}
                  min={0.1}
                  max={15}
                  step={0.1}
                  unit="×"
                  onChange={(u) =>
                    onUpdateObject(obj.id, (o) => ({
                      ...o,
                      transform: { ...o.transform, scale: { x: u, y: u, z: u } },
                    }))
                  }
                />
                <SliderRow
                  label="Scale X"
                  value={obj.transform.scale.x}
                  min={0.1}
                  max={25}
                  step={0.1}
                  unit="×"
                  onChange={(x) =>
                    onUpdateObject(obj.id, (o) => ({
                      ...o,
                      transform: { ...o.transform, scale: { ...o.transform.scale, x } },
                    }))
                  }
                />
                <SliderRow
                  label="Scale Y"
                  value={obj.transform.scale.y}
                  min={0.1}
                  max={25}
                  step={0.1}
                  unit="×"
                  onChange={(y) =>
                    onUpdateObject(obj.id, (o) => ({
                      ...o,
                      transform: { ...o.transform, scale: { ...o.transform.scale, y } },
                    }))
                  }
                />
                <SliderRow
                  label="Scale Z"
                  value={obj.transform.scale.z}
                  min={0.1}
                  max={25}
                  step={0.1}
                  unit="×"
                  onChange={(z) =>
                    onUpdateObject(obj.id, (o) => ({
                      ...o,
                      transform: { ...o.transform, scale: { ...o.transform.scale, z } },
                    }))
                  }
                />
              </div>

              <div className="pt-2 border-t border-[var(--border)]/70 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">Rotation</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateObject(obj.id, (o) => ({
                        ...o,
                        transform: { ...o.transform, rotationDeg: { x: 0, y: 0, z: 0 } },
                      }))
                    }
                    className="text-[10px] text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    Reset
                  </button>
                </div>
                <SliderRow
                  label="Rotate X"
                  value={obj.transform.rotationDeg.x}
                  min={-180}
                  max={180}
                  step={1}
                  unit="°"
                  onChange={(x) =>
                    onUpdateObject(obj.id, (o) => ({
                      ...o,
                      transform: { ...o.transform, rotationDeg: { ...o.transform.rotationDeg, x } },
                    }))
                  }
                />
                <SliderRow
                  label="Rotate Y"
                  value={obj.transform.rotationDeg.y}
                  min={-180}
                  max={180}
                  step={1}
                  unit="°"
                  onChange={(y) =>
                    onUpdateObject(obj.id, (o) => ({
                      ...o,
                      transform: { ...o.transform, rotationDeg: { ...o.transform.rotationDeg, y } },
                    }))
                  }
                />
                <SliderRow
                  label="Rotate Z"
                  value={obj.transform.rotationDeg.z}
                  min={-180}
                  max={180}
                  step={1}
                  unit="°"
                  onChange={(z) =>
                    onUpdateObject(obj.id, (o) => ({
                      ...o,
                      transform: { ...o.transform, rotationDeg: { ...o.transform.rotationDeg, z } },
                    }))
                  }
                />
              </div>

              <div className="pt-2 border-t border-[var(--border)]/70 space-y-2">
                <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)] block">
                  Parent Group
                </label>
                <select
                  value={obj.parentId ?? ""}
                  onChange={(e) =>
                    onUpdateObject(obj.id, (o) => ({ ...o, parentId: e.target.value || null }))
                  }
                  className="w-full h-8 px-2 rounded border border-[var(--border)] bg-[var(--panel-alt)] text-xs"
                >
                  <option value="">None (World Root)</option>
                  {scene.objects
                    .filter((other) => other.id !== obj.id)
                    .map((other) => (
                      <option key={other.id} value={other.id}>
                        {other.name}
                      </option>
                    ))}
                </select>
                <label className="flex items-center gap-2 text-[11px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={obj.locked}
                    onChange={(e) => onUpdateObject(obj.id, (o) => ({ ...o, locked: e.target.checked }))}
                  />
                  Lock object transforms
                </label>
              </div>
            </section>
          )}

          {tab === "object" && (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                  Display Units
                </span>
                <select
                  value={displayUnit}
                  onChange={(e) =>
                    onUpdateObject(obj.id, (o) =>
                      o.asset
                        ? { ...o, asset: { ...o.asset, displayUnit: e.target.value as LengthUnit } }
                        : o
                    )
                  }
                  disabled={!obj.asset}
                  className="h-7 px-2 rounded border border-[var(--border)] bg-[var(--panel-alt)] text-[11px]"
                >
                  {LENGTH_UNIT_OPTIONS.map((u) => (
                    <option key={u.value} value={u.value}>
                      {u.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="p-2.5 rounded-lg border border-[var(--border)] bg-[var(--panel-alt)] space-y-1.5 font-mono text-[11px]">
                <div className="flex justify-between">
                  <span className="text-[var(--fg-muted)] font-sans">Size W×H×D</span>
                  <span>
                    {formatLength(effSize.x, displayUnit, 2)} × {formatLength(effSize.y, displayUnit, 2)} × {formatLength(effSize.z, displayUnit, 2)}
                  </span>
                </div>
                {obj.asset ? (
                  <>
                    <div className="flex justify-between">
                      <span className="text-[var(--fg-muted)] font-sans">Format</span>
                      <span className="uppercase">.{obj.asset.format}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--fg-muted)] font-sans">Meshes / Mats / Tex</span>
                      <span>
                        {obj.asset.meshCount} / {obj.asset.materialCount} / {obj.asset.textureCount}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--fg-muted)] font-sans">Vertices / Triangles</span>
                      <span>
                        {obj.asset.vertexCount.toLocaleString()} / {obj.asset.triangleCount.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--fg-muted)] font-sans">Surface Area</span>
                      <span>
                        {areaFromM2(
                          obj.asset.surfaceArea * Math.pow(Math.max(0.1, (obj.transform.scale.x + obj.transform.scale.y + obj.transform.scale.z) / 3), 2),
                          displayUnit
                        ).toFixed(3)} {displayUnit}²
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--fg-muted)] font-sans">Enclosed Volume</span>
                      <span>
                        {scaledEnclosedVol !== null
                          ? `${volumeFromM3(scaledEnclosedVol, displayUnit).toFixed(4)} ${displayUnit}³`
                          : "Open / N/A"}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[var(--fg-muted)] font-sans">Complexity</span>
                      <Badge variant={obj.asset.complexity === "very_high" || obj.asset.complexity === "high" ? "warning" : "success"}>
                        {obj.asset.complexity.replace("_", " ")}
                      </Badge>
                    </div>
                    {obj.asset.animations.length > 0 && (
                      <div className="pt-1 border-t border-[var(--border)] text-[10px]">
                        Clips: {obj.asset.animations.join(", ")}
                      </div>
                    )}
                    <div className="pt-1 border-t border-[var(--border)] text-[10px] font-sans text-[var(--fg-muted)]">
                      {obj.asset.volumeNote}
                    </div>
                  </>
                ) : (
                  <div className="text-[10.5px] font-sans text-[var(--fg-muted)]">
                    Built-in primitive geometry ({obj.category}).
                  </div>
                )}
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
          )}

          {tab === "material" && (
            <section className="space-y-3">
              <div className="grid grid-cols-2 gap-1">
                {Object.keys(MATERIAL_PRESETS).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() =>
                      onUpdateObject(obj.id, (o) => ({
                        ...o,
                        material: {
                          ...MATERIAL_PRESETS[preset],
                          overrideColor: o.asset ? false : true,
                        },
                      }))
                    }
                    className={`py-1 px-1.5 rounded text-[10.5px] font-medium border cursor-pointer ${
                      obj.material.preset === preset
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "border-[var(--border)] bg-[var(--panel-alt)] text-[var(--fg-muted)]"
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2 p-2 rounded bg-[var(--panel-alt)] border border-[var(--border)]">
                <label className="flex items-center gap-2 cursor-pointer text-[11px]">
                  <input
                    type="checkbox"
                    checked={obj.asset ? Boolean(obj.material.overrideColor) : true}
                    disabled={!obj.asset}
                    onChange={(e) =>
                      onUpdateObject(obj.id, (o) => ({
                        ...o,
                        material: { ...o.material, overrideColor: e.target.checked },
                      }))
                    }
                  />
                  Base Color
                </label>
                <input
                  type="color"
                  value={obj.material.color}
                  onChange={(e) =>
                    onUpdateObject(obj.id, (o) => ({
                      ...o,
                      material: { ...o.material, color: e.target.value, overrideColor: true },
                    }))
                  }
                  className="w-7 h-6 rounded border-0 bg-transparent cursor-pointer"
                />
              </div>

              <SliderRow
                label="Density (ρ)"
                value={obj.material.density}
                min={20}
                max={20000}
                step={10}
                unit="kg/m³"
                onChange={(density) =>
                  onUpdateObject(obj.id, (o) => ({ ...o, material: { ...o.material, density } }))
                }
              />
              <SliderRow
                label="Roughness"
                value={obj.material.roughness ?? 0.55}
                min={0}
                max={1}
                step={0.02}
                onChange={(roughness) =>
                  onUpdateObject(obj.id, (o) => ({ ...o, material: { ...o.material, roughness } }))
                }
              />
              <SliderRow
                label="Metalness"
                value={obj.material.metalness ?? 0.1}
                min={0}
                max={1}
                step={0.02}
                onChange={(metalness) =>
                  onUpdateObject(obj.id, (o) => ({ ...o, material: { ...o.material, metalness } }))
                }
              />
              <SliderRow
                label="Opacity"
                value={obj.material.opacity ?? 1}
                min={0.1}
                max={1}
                step={0.05}
                onChange={(opacity) =>
                  onUpdateObject(obj.id, (o) => ({ ...o, material: { ...o.material, opacity } }))
                }
              />
              <SliderRow
                label="Friction Kinetic (μₖ)"
                value={obj.material.frictionKinetic}
                min={0}
                max={1.5}
                step={0.05}
                onChange={(frictionKinetic) =>
                  onUpdateObject(obj.id, (o) => ({ ...o, material: { ...o.material, frictionKinetic } }))
                }
              />
              <SliderRow
                label="Restitution (Bounce)"
                value={obj.material.restitution}
                min={0}
                max={1}
                step={0.05}
                onChange={(restitution) =>
                  onUpdateObject(obj.id, (o) => ({ ...o, material: { ...o.material, restitution } }))
                }
              />
              <SliderRow
                label="Drag Coeff (C_d)"
                value={obj.material.dragCoefficient}
                min={0.05}
                max={2.2}
                step={0.05}
                onChange={(dragCoefficient) =>
                  onUpdateObject(obj.id, (o) => ({ ...o, material: { ...o.material, dragCoefficient } }))
                }
              />
              <label className="flex items-center gap-2 text-[11px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(obj.material.wireframe)}
                  onChange={(e) =>
                    onUpdateObject(obj.id, (o) => ({ ...o, material: { ...o.material, wireframe: e.target.checked } }))
                  }
                />
                Render wireframe
              </label>
            </section>
          )}

          {tab === "physics" && (
            <section className="space-y-3">
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)] block mb-1">
                  Rigid Body Type
                </label>
                <select
                  value={bodyType}
                  onChange={(e) => {
                    const next = e.target.value as BodyType;
                    onUpdateObject(obj.id, (o) => ({
                      ...o,
                      physics: {
                        ...o.physics,
                        bodyType: next,
                        isStatic: next === "static",
                      },
                    }));
                  }}
                  className="w-full h-8 px-2 rounded border border-[var(--border)] bg-[var(--panel-alt)] text-xs"
                >
                  <option value="dynamic">Dynamic (Full Gravity &amp; Forces)</option>
                  <option value="static">Static (Fixed / Immovable)</option>
                  <option value="kinematic_position">Kinematic (Position-Based)</option>
                  <option value="kinematic_velocity">Kinematic (Velocity-Based)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] uppercase tracking-wider text-[var(--fg-muted)] font-bold">
                    Mass ({obj.physics.massSource ?? "user"})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const est = estimateMassFromDensity(obj.material.density, scaledEnclosedVol, effSize);
                      onUpdateObject(obj.id, (o) => ({
                        ...o,
                        physics: {
                          ...o.physics,
                          mass: est.massKg,
                          autoMassFromDensity: true,
                          massSource: est.source,
                        },
                        notes: est.note,
                      }));
                    }}
                    className="text-[10px] text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    Calc m = ρV
                  </button>
                </div>
                <SliderRow
                  label="Mass"
                  value={obj.physics.mass}
                  min={0.05}
                  max={250}
                  step={0.1}
                  unit="kg"
                  onChange={(mass) =>
                    onUpdateObject(obj.id, (o) => ({
                      ...o,
                      physics: { ...o.physics, mass, autoMassFromDensity: false, massSource: "user" },
                    }))
                  }
                />
              </div>

              <SliderRow
                label="Gravity Scale"
                value={obj.physics.gravityScale ?? 1}
                min={-3}
                max={3}
                step={0.1}
                onChange={(gravityScale) =>
                  onUpdateObject(obj.id, (o) => ({ ...o, physics: { ...o.physics, gravityScale } }))
                }
              />
              <SliderRow
                label="Linear Damping"
                value={obj.physics.linearDamping ?? 0.01}
                min={0}
                max={5}
                step={0.05}
                onChange={(linearDamping) =>
                  onUpdateObject(obj.id, (o) => ({ ...o, physics: { ...o.physics, linearDamping } }))
                }
              />
              <SliderRow
                label="Angular Damping"
                value={obj.physics.angularDamping ?? 0.04}
                min={0}
                max={5}
                step={0.05}
                onChange={(angularDamping) =>
                  onUpdateObject(obj.id, (o) => ({ ...o, physics: { ...o.physics, angularDamping } }))
                }
              />

              {/* Freeze Axes */}
              <div className="p-2 rounded border border-[var(--border)] bg-[var(--panel-alt)] space-y-1.5 text-[10.5px]">
                <div className="font-bold uppercase tracking-wider text-[var(--fg-muted)]">Freeze Translation</div>
                <div className="flex gap-3">
                  {(["x", "y", "z"] as const).map((ax) => (
                    <label key={ax} className="flex items-center gap-1 cursor-pointer uppercase font-mono">
                      <input
                        type="checkbox"
                        checked={Boolean(obj.physics.freezeTranslation?.[ax])}
                        onChange={(e) =>
                          onUpdateObject(obj.id, (o) => ({
                            ...o,
                            physics: {
                              ...o.physics,
                              freezeTranslation: {
                                x: o.physics.freezeTranslation?.x ?? false,
                                y: o.physics.freezeTranslation?.y ?? false,
                                z: o.physics.freezeTranslation?.z ?? false,
                                [ax]: e.target.checked,
                              },
                            },
                          }))
                        }
                      />
                      {ax}
                    </label>
                  ))}
                </div>
                <div className="font-bold uppercase tracking-wider text-[var(--fg-muted)] pt-1">Freeze Rotation</div>
                <div className="flex gap-3">
                  {(["x", "y", "z"] as const).map((ax) => (
                    <label key={ax} className="flex items-center gap-1 cursor-pointer uppercase font-mono">
                      <input
                        type="checkbox"
                        checked={Boolean(obj.physics.freezeRotation?.[ax])}
                        onChange={(e) =>
                          onUpdateObject(obj.id, (o) => ({
                            ...o,
                            physics: {
                              ...o.physics,
                              freezeRotation: {
                                x: o.physics.freezeRotation?.x ?? false,
                                y: o.physics.freezeRotation?.y ?? false,
                                z: o.physics.freezeRotation?.z ?? false,
                                [ax]: e.target.checked,
                              },
                            },
                          }))
                        }
                      />
                      {ax}
                    </label>
                  ))}
                </div>
              </div>

              {/* Live Forces / Impulses */}
              {bodyType === "dynamic" && onPhysicsAction && (
                <div className="pt-2 border-t border-[var(--border)] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent)] flex items-center gap-1">
                      <Zap className="w-3 h-3" /> Live Impulse &amp; Torque
                    </span>
                    <span className="font-mono text-[10px]">{impulseStrength} N·s</span>
                  </div>
                  <input
                    type="range"
                    className="lab-slider"
                    min={1}
                    max={40}
                    step={1}
                    value={impulseStrength}
                    onChange={(e) => setImpulseStrength(Number(e.target.value))}
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => onPhysicsAction({ type: "impulse", objectId: obj.id, vec: { x: 0, y: impulseStrength, z: 0 } })}
                    >
                      Jump (+Y)
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => onPhysicsAction({ type: "impulse", objectId: obj.id, vec: { x: impulseStrength, y: 0, z: 0 } })}
                    >
                      Push (+X)
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => onPhysicsAction({ type: "torque", objectId: obj.id, vec: { x: 0, y: 0, z: impulseStrength * 0.4 } })}
                    >
                      Spin (τ_z)
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => onPhysicsAction({ type: "wake", objectId: obj.id })}
                    >
                      Wake Up
                    </Button>
                  </div>
                </div>
              )}

              <SliderRow
                label="Continuous Force X"
                value={obj.physics.continuousForce?.x ?? 0}
                min={-40}
                max={40}
                step={0.5}
                unit="N"
                onChange={(x) =>
                  onUpdateObject(obj.id, (o) => ({
                    ...o,
                    physics: {
                      ...o.physics,
                      continuousForce: { x, y: o.physics.continuousForce?.y ?? 0, z: o.physics.continuousForce?.z ?? 0 },
                    },
                  }))
                }
              />
            </section>
          )}

          {tab === "collision" && (
            <section className="space-y-3">
              {obj.colliderWarning && (
                <div className="p-2 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 text-[10.5px] flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{obj.colliderWarning}</span>
                </div>
              )}

              <div className="flex flex-wrap gap-1">
                {(["box", "sphere", "capsule", "cylinder", "convex_hull", "trimesh"] as const).map((shape) => (
                  <Button
                    key={shape}
                    size="sm"
                    variant="secondary"
                    className="h-6 px-2 text-[10px]"
                    onClick={() => handleAddCollider(shape)}
                  >
                    <Plus className="w-3 h-3" /> {shape.replace("_", " ")}
                  </Button>
                ))}
              </div>
              {obj.asset && (
                <Button size="sm" variant="outline" className="w-full" onClick={handleCompoundAuto}>
                  Auto-Generate Compound Boxes (3×3×3)
                </Button>
              )}

              {colliders.length === 0 ? (
                <div className="p-2.5 rounded-lg border border-[var(--border)] bg-[var(--panel-alt)] text-[11px] text-[var(--fg-muted)]">
                  Using automatic primitive collider matching <strong>{obj.geometry}</strong>. Add custom colliders above for multi-part/compound physics.
                </div>
              ) : (
                <div className="space-y-2">
                  {colliders.map((c, idx) => (
                    <div key={c.id} className="p-2 rounded-lg border border-[var(--border)] bg-[var(--panel-alt)] space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[10.5px] uppercase text-[var(--accent)]">
                          #{idx + 1} · {c.shape.replace("_", " ")}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateObject(obj.id, (o) => ({
                              ...o,
                              colliders: (o.colliders ?? []).filter((x) => x.id !== c.id),
                            }))
                          }
                          className="text-red-400 hover:opacity-80 cursor-pointer"
                          title="Remove collider"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <SliderRow
                        label="Offset Y"
                        value={c.offset.y}
                        min={-3}
                        max={3}
                        step={0.05}
                        unit="m"
                        onChange={(y) => setColliderPatch(c.id, { offset: { ...c.offset, y } })}
                      />
                      <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono">
                        <label className="space-y-0.5">
                          <span className="text-[var(--fg-muted)]">Group mask</span>
                          <input
                            type="number"
                            min={0}
                            max={65535}
                            value={c.collisionGroup}
                            onChange={(e) => setColliderPatch(c.id, { collisionGroup: Number(e.target.value) || 0 })}
                            className="w-full h-6 px-1.5 rounded border border-[var(--border)] bg-[var(--bg)]"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[var(--fg-muted)]">Filter mask</span>
                          <input
                            type="number"
                            min={0}
                            max={65535}
                            value={c.collisionMask}
                            onChange={(e) => setColliderPatch(c.id, { collisionMask: Number(e.target.value) || 0 })}
                            className="w-full h-6 px-1.5 rounded border border-[var(--border)] bg-[var(--bg)]"
                          />
                        </label>
                      </div>
                      <label className="flex items-center gap-1.5 text-[10.5px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(c.isSensor)}
                          onChange={(e) => setColliderPatch(c.id, { isSensor: e.target.checked })}
                        />
                        Sensor only (no physical collision response)
                      </label>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {tab === "environment" && (
            <section className="space-y-2.5 text-[11px]">
              <p className="text-[var(--fg-muted)] leading-relaxed">
                Active world regions apply drag (<span className="font-mono">F_d = ½ρC_dAv²</span>), wind, buoyancy, and vacuum suppression to dynamic objects.
              </p>
              <div className="space-y-1.5">
                {scene.environments.map((env) => (
                  <button
                    key={env.id}
                    type="button"
                    onClick={() => onSelectEntity?.({ kind: "environment", id: env.id })}
                    className="w-full p-2 rounded-lg border border-[var(--border)] bg-[var(--panel-alt)] hover:border-[var(--accent)] text-left flex items-center justify-between cursor-pointer"
                  >
                    <span className="truncate font-medium">{env.name}</span>
                    <span className="font-mono text-[10px] text-[var(--fg-muted)] uppercase">{env.kind}</span>
                  </button>
                ))}
                {scene.fields.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onSelectEntity?.({ kind: "field", id: f.id })}
                    className="w-full p-2 rounded-lg border border-[var(--border)] bg-[var(--panel-alt)] hover:border-purple-400 text-left flex items-center justify-between cursor-pointer"
                  >
                    <span className="truncate font-medium">{f.name}</span>
                    <span className="font-mono text-[10px] text-purple-400 uppercase">{f.kind}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {tab === "advanced" && (
            <section className="space-y-3">
              <SliderRow
                label="Electric Charge (q)"
                value={obj.physics.charge}
                min={-10}
                max={10}
                step={0.1}
                unit="C"
                onChange={(charge) =>
                  onUpdateObject(obj.id, (o) => ({ ...o, physics: { ...o.physics, charge } }))
                }
              />
              <SliderRow
                label="Temperature (T)"
                value={obj.physics.temperature}
                min={50}
                max={1200}
                step={5}
                unit="K"
                onChange={(temperature) =>
                  onUpdateObject(obj.id, (o) => ({
                    ...o,
                    physics: { ...o.physics, temperature, currentTemp: temperature },
                  }))
                }
              />
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)] block">
                  Notes / Assumptions
                </label>
                <textarea
                  value={obj.notes ?? ""}
                  onChange={(e) => onUpdateObject(obj.id, (o) => ({ ...o, notes: e.target.value }))}
                  rows={3}
                  className="w-full p-2 rounded border border-[var(--border)] bg-[var(--bg)] text-[11px] focus:outline-none focus:border-[var(--accent)]"
                  placeholder="Document experimental assumptions…"
                />
              </div>
              <div className="text-[10px] font-mono text-[var(--fg-muted)] space-y-0.5 break-all">
                <div>Object ID: {obj.id}</div>
                {obj.asset && <div>Asset ID: {obj.asset.assetId}</div>}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {onPhysicsAction && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onPhysicsAction({ type: "reset_vel", objectId: obj.id })}
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Zero Velocity
                  </Button>
                )}
                <Button size="sm" variant="destructive" onClick={onDeleteSelected}>
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </Button>
              </div>
            </section>
          )}
        </div>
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
            <div className="text-[10px] uppercase tracking-wider text-cyan-400 font-bold">
              Environment · {env.kind}
            </div>
            <div className="font-semibold truncate text-sm">{env.name}</div>
          </div>
          <button
            type="button"
            onClick={onDeleteSelected}
            className="p-1.5 rounded border border-[var(--border)] text-red-400 hover:bg-red-500/10 cursor-pointer"
          >
            <TrashIcon />
          </button>
        </div>

        <section className="space-y-2.5">
          <h3 className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">Bounds (m)</h3>
          <SliderRow
            label="Width"
            value={env.size.x}
            min={1}
            max={50}
            step={0.5}
            unit="m"
            onChange={(x) => onUpdateEnvironment(env.id, (r) => ({ ...r, size: { ...r.size, x } }))}
          />
          <SliderRow
            label="Height"
            value={env.size.y}
            min={1}
            max={50}
            step={0.5}
            unit="m"
            onChange={(y) => onUpdateEnvironment(env.id, (r) => ({ ...r, size: { ...r.size, y } }))}
          />
          <SliderRow
            label="Center X"
            value={env.center.x}
            min={-15}
            max={15}
            step={0.2}
            unit="m"
            onChange={(x) => onUpdateEnvironment(env.id, (r) => ({ ...r, center: { ...r.center, x } }))}
          />
          <SliderRow
            label="Center Y"
            value={env.center.y}
            min={0.5}
            max={15}
            step={0.2}
            unit="m"
            onChange={(y) => onUpdateEnvironment(env.id, (r) => ({ ...r, center: { ...r.center, y } }))}
          />
        </section>

        <section className="space-y-2.5 pt-2 border-t border-[var(--border)]">
          <h3 className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">Medium Properties</h3>
          <SliderRow
            label="Density (ρ)"
            value={env.properties.density}
            min={0}
            max={2000}
            step={env.kind === "water" ? 10 : 0.1}
            unit="kg/m³"
            onChange={(density) => onUpdateEnvironment(env.id, (r) => ({ ...r, properties: { ...r.properties, density } }))}
          />
          <SliderRow
            label="Wind Vx"
            value={env.properties.windVelocity.x}
            min={-25}
            max={25}
            step={0.5}
            unit="m/s"
            onChange={(x) => onUpdateEnvironment(env.id, (r) => ({ ...r, properties: { ...r.properties, windVelocity: { ...r.properties.windVelocity, x } } }))}
          />
          <SliderRow
            label="Temperature"
            value={env.properties.temperature}
            min={50}
            max={1200}
            step={5}
            unit="K"
            onChange={(temperature) => onUpdateEnvironment(env.id, (r) => ({ ...r, properties: { ...r.properties, temperature } }))}
          />
          <div className="flex gap-3 text-[11px]">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={env.properties.dragEnabled}
                onChange={(e) => onUpdateEnvironment(env.id, (r) => ({ ...r, properties: { ...r.properties, dragEnabled: e.target.checked } }))}
              />
              Drag
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={env.properties.buoyancyEnabled}
                onChange={(e) => onUpdateEnvironment(env.id, (r) => ({ ...r, properties: { ...r.properties, buoyancyEnabled: e.target.checked } }))}
              />
              Buoyancy
            </label>
          </div>
        </section>
      </div>
    );
  }

  if (selected.kind === "field") {
    const f = scene.fields.find((x) => x.id === selected.id);
    if (!f) return null;

    return (
      <div className="p-3 space-y-4 text-xs">
        <div className="flex items-start justify-between gap-2 pb-2 border-b border-[var(--border)]">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-purple-400 font-bold">
              Field · {f.kind}
            </div>
            <div className="font-semibold truncate text-sm">{f.name}</div>
          </div>
          <button
            type="button"
            onClick={onDeleteSelected}
            className="p-1.5 rounded border border-[var(--border)] text-red-400 hover:bg-red-500/10 cursor-pointer"
          >
            <TrashIcon />
          </button>
        </div>

        <label className="flex items-center gap-2 text-[11px] cursor-pointer">
          <input
            type="checkbox"
            checked={f.enabled}
            onChange={(e) => onUpdateField(f.id, (x) => ({ ...x, enabled: e.target.checked }))}
          />
          Field active in simulation
        </label>

        <section className="space-y-2.5">
          <SliderRow
            label={f.kind === "gravity" ? "g_x" : f.kind === "electric" ? "E_x" : "B_x"}
            value={f.vector.x}
            min={-25}
            max={25}
            step={0.5}
            onChange={(x) => onUpdateField(f.id, (fl) => ({ ...fl, vector: { ...fl.vector, x } }))}
          />
          <SliderRow
            label={f.kind === "gravity" ? "g_y" : f.kind === "electric" ? "E_y" : "B_y"}
            value={f.vector.y}
            min={-25}
            max={25}
            step={0.2}
            onChange={(y) => onUpdateField(f.id, (fl) => ({ ...fl, vector: { ...fl.vector, y } }))}
          />
          <SliderRow
            label={f.kind === "gravity" ? "g_z" : f.kind === "electric" ? "E_z" : "B_z"}
            value={f.vector.z}
            min={-10}
            max={10}
            step={0.2}
            onChange={(z) => onUpdateField(f.id, (fl) => ({ ...fl, vector: { ...fl.vector, z } }))}
          />
        </section>
      </div>
    );
  }

  return null;
}
