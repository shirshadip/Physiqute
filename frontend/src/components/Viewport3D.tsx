"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  Grid,
  OrbitControls,
  OrthographicCamera,
  PerspectiveCamera,
  TransformControls,
} from "@react-three/drei";
import * as THREE from "three";
import {
  DEFAULT_SPH_3D_CONFIG,
  ensureRapierInit,
  RapierPhysicsWorld3D,
  SphFluid3D,
} from "@/physics";
import type {
  ExperimentScene,
  ForceBreakdown,
  PhysicalObject,
  SelectedEntity,
} from "@/lib/scene-types";
import type { OverlayFlags } from "./Viewport2D";

type GizmoMode = "translate" | "rotate" | "scale";
type CameraPreset = "iso" | "front" | "back" | "left" | "right" | "top" | "bottom" | "focus";

interface Viewport3DProps {
  uiScene: ExperimentScene;
  sceneRef: React.MutableRefObject<ExperimentScene>;
  forcesRef: React.MutableRefObject<Record<string, ForceBreakdown>>;
  timeRef: React.MutableRefObject<number>;
  sceneVersion: number;
  selected: SelectedEntity | null;
  overlays: OverlayFlags;
  playing: boolean;
  speed: number;
  darkMode: boolean;
  sph3dActive: boolean;
  sph3dCount: number;
  sph3dRef: React.MutableRefObject<SphFluid3D>;
  onSelect: (entity: SelectedEntity | null) => void;
  onTransformCommit: (id: string, kind: "object" | "environment", pos: { x: number; y: number; z: number }) => void;
  onStepSync?: (forces: Record<string, ForceBreakdown>, collisions: number) => void;
}

function buildWedgeGeometry(width: number, angleDeg: number, depth: number): THREE.BufferGeometry {
  const rad = (Math.max(5, Math.min(75, angleDeg)) * Math.PI) / 180;
  const h = Math.min(5.2, Math.tan(rad) * width);
  const hw = width * 0.5;
  const hh = h * 0.5;
  const hd = Math.max(0.8, depth) * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(-hw, hh);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: hd * 2, bevelEnabled: false });
  geo.translate(0, 0, -hd);
  geo.computeVertexNormals();
  return geo;
}

function ObjectMesh({
  obj,
  isSelected,
  onClick,
  registerRef,
}: {
  obj: PhysicalObject;
  isSelected: boolean;
  onClick: () => void;
  registerRef: (id: string, mesh: THREE.Mesh | null) => void;
}) {
  const wedgeGeo = useMemo(() => {
    if (obj.geometry !== "wedge") return null;
    return buildWedgeGeometry(obj.dimensions.width, obj.dimensions.angleDeg ?? 30, obj.dimensions.depth);
  }, [obj.geometry, obj.dimensions.width, obj.dimensions.angleDeg, obj.dimensions.depth]);

  useEffect(() => {
    return () => {
      wedgeGeo?.dispose();
    };
  }, [wedgeGeo]);

  if (!obj.visible) return null;

  const sx = Math.max(0.1, obj.transform.scale.x);
  const sy = Math.max(0.1, obj.transform.scale.y);
  const sz = Math.max(0.1, obj.transform.scale.z);
  const r = obj.dimensions.radius ?? obj.dimensions.width * 0.5;

  return (
    <mesh
      ref={(el) => registerRef(obj.id, el)}
      position={[obj.physics.position.x, obj.physics.position.y, obj.physics.position.z]}
      scale={obj.geometry === "wedge" ? [1, 1, 1] : [sx, sy, sz]}
      castShadow
      receiveShadow
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {obj.geometry === "sphere" || obj.geometry === "charge" ? (
        <sphereGeometry args={[r, 28, 20]} />
      ) : obj.geometry === "cylinder" ? (
        <cylinderGeometry args={[obj.dimensions.width * 0.5, obj.dimensions.width * 0.5, obj.dimensions.height, 24]} />
      ) : obj.geometry === "cone" ? (
        <coneGeometry args={[obj.dimensions.width * 0.5, obj.dimensions.height, 24]} />
      ) : obj.geometry === "torus" ? (
        <torusGeometry args={[r * 0.72, r * 0.24, 16, 32]} />
      ) : obj.geometry === "wedge" && wedgeGeo ? (
        <primitive object={wedgeGeo} attach="geometry" />
      ) : (
        <boxGeometry args={[obj.dimensions.width, obj.dimensions.height, obj.dimensions.depth]} />
      )}
      <meshStandardMaterial
        color={obj.material.color}
        roughness={obj.material.preset === "Steel" ? 0.28 : obj.material.preset === "Glass" ? 0.1 : 0.62}
        metalness={obj.material.preset === "Steel" ? 0.78 : 0.08}
        emissive={isSelected ? "#38bdf8" : obj.geometry === "charge" ? "#eab308" : "#000000"}
        emissiveIntensity={isSelected ? 0.35 : obj.geometry === "charge" ? 0.25 : 0}
      />
    </mesh>
  );
}

function Sph3DMesh({
  sph3dRef,
  particleCount,
  playing,
  speed,
}: {
  sph3dRef: React.MutableRefObject<SphFluid3D>;
  particleCount: number;
  playing: boolean;
  speed: number;
}) {
  const instRef = useRef<THREE.InstancedMesh | null>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);

  useFrame((_state, delta) => {
    const sph = sph3dRef.current;
    if (playing) {
      const dt = Math.min(0.025, delta) * speed;
      const steps = Math.max(1, Math.min(3, Math.ceil(dt / (1 / 90))));
      for (let s = 0; s < steps; s++) sph.step(dt / steps);
    }
    const inst = instRef.current;
    if (!inst) return;
    for (let i = 0; i < sph.count; i++) {
      const o = i * 3;
      dummy.position.set(sph.pos[o], sph.pos[o + 1], sph.pos[o + 2]);
      dummy.scale.setScalar(0.16);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      const sp = Math.hypot(sph.vel[o], sph.vel[o + 1], sph.vel[o + 2]);
      const t = Math.min(1, sp / 6.5);
      color.setRGB(0.05 + t * 0.72, 0.65 + t * 0.3, 0.92 + t * 0.08);
      inst.setColorAt(i, color);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  });

  const cfg = DEFAULT_SPH_3D_CONFIG;
  const cx = (cfg.minX + cfg.maxX) * 0.5;
  const cy = (cfg.minY + cfg.maxY) * 0.5;
  const cz = (cfg.minZ + cfg.maxZ) * 0.5;

  return (
    <group>
      {/* Glass tank bounds */}
      <mesh position={[cx, cy, cz]}>
        <boxGeometry args={[cfg.maxX - cfg.minX + 0.16, cfg.maxY - cfg.minY + 0.16, cfg.maxZ - cfg.minZ + 0.16]} />
        <meshBasicMaterial color="#38bdf8" wireframe transparent opacity={0.4} />
      </mesh>
      <instancedMesh ref={instRef} args={[undefined, undefined, particleCount]} castShadow>
        <sphereGeometry args={[1, 10, 8]} />
        <meshStandardMaterial roughness={0.18} metalness={0.05} />
      </instancedMesh>
    </group>
  );
}

function SceneContent({
  uiScene,
  sceneRef,
  forcesRef,
  timeRef,
  sceneVersion,
  selected,
  overlays,
  playing,
  speed,
  darkMode,
  sph3dActive,
  sph3dCount,
  sph3dRef,
  gizmoMode,
  camPreset,
  onSelect,
  onTransformCommit,
  onRapierReady,
}: {
  uiScene: ExperimentScene;
  sceneRef: React.MutableRefObject<ExperimentScene>;
  forcesRef: React.MutableRefObject<Record<string, ForceBreakdown>>;
  timeRef: React.MutableRefObject<number>;
  sceneVersion: number;
  selected: SelectedEntity | null;
  overlays: OverlayFlags;
  playing: boolean;
  speed: number;
  darkMode: boolean;
  sph3dActive: boolean;
  sph3dCount: number;
  sph3dRef: React.MutableRefObject<SphFluid3D>;
  gizmoMode: GizmoMode;
  camPreset: { preset: CameraPreset; seq: number } | null;
  onSelect: (entity: SelectedEntity | null) => void;
  onTransformCommit: (id: string, kind: "object" | "environment", pos: { x: number; y: number; z: number }) => void;
  onRapierReady: (ready: boolean) => void;
}) {
  const rapierRef = useRef<RapierPhysicsWorld3D | null>(null);
  const meshMapRef = useRef<Map<string, THREE.Mesh>>(new Map());
  const envMeshMapRef = useRef<Map<string, THREE.Mesh>>(new Map());
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const orbitRef = useRef<any>(null);
  const [draggingGizmo, setDraggingGizmo] = useState(false);
  const [targetObj3D, setTargetObj3D] = useState<THREE.Mesh | null>(null);
  const { camera } = useThree();

  // Resolve selected mesh after commit (no ref reads during render)
  useEffect(() => {
    const id = window.setTimeout(() => {
      if (!selected) {
        setTargetObj3D(null);
      } else if (selected.kind === "object") {
        setTargetObj3D(meshMapRef.current.get(selected.id) ?? null);
      } else if (selected.kind === "environment") {
        setTargetObj3D(envMeshMapRef.current.get(selected.id) ?? null);
      } else {
        setTargetObj3D(null);
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, [selected, sceneVersion]);

  // Initialize Rapier 3D WASM
  useEffect(() => {
    let alive = true;
    ensureRapierInit().then((R) => {
      if (!alive) return;
      const world = new RapierPhysicsWorld3D(R);
      world.syncFromScene(sceneRef.current);
      rapierRef.current = world;
      onRapierReady(true);
    });
    return () => {
      alive = false;
      rapierRef.current?.dispose();
      rapierRef.current = null;
    };
  }, [sceneRef, onRapierReady]);

  // Re-sync Rapier whenever preset/sceneVersion changes
  useEffect(() => {
    if (rapierRef.current) {
      rapierRef.current.syncFromScene(sceneRef.current);
    }
  }, [sceneVersion, sceneRef]);

  // Apply Blender-style camera presets
  useEffect(() => {
    if (!camPreset) return;
    const dist = 12;
    const target = new THREE.Vector3(0, 2.8, 0);
    if (camPreset.preset === "focus" && selected?.kind === "object") {
      const o = sceneRef.current.objects.find((x) => x.id === selected.id);
      if (o) target.set(o.physics.position.x, o.physics.position.y, o.physics.position.z);
    }
    const offsets: Record<CameraPreset, [number, number, number]> = {
      iso: [7.5, 6.2, 10.5],
      front: [0, 0.5, dist],
      back: [0, 0.5, -dist],
      left: [-dist, 0.5, 0],
      right: [dist, 0.5, 0],
      top: [0, dist, 0.01],
      bottom: [0, -dist, 0.01],
      focus: [5, 4, 7],
    };
    const off = offsets[camPreset.preset];
    camera.position.set(target.x + off[0], target.y + off[1], target.z + off[2]);
    if (orbitRef.current) {
      orbitRef.current.target.copy(target);
      orbitRef.current.update();
    }
  }, [camPreset, camera, selected, sceneRef]);

  // Sync Rapier physics -> Three.js meshes directly inside useFrame (ZERO React re-renders!)
  useFrame((_state, delta) => {
    const rw = rapierRef.current;
    const scene = sceneRef.current;
    if (!rw || sph3dActive) return;

    if (playing && !draggingGizmo) {
      const dt = Math.min(0.033, delta) * speed;
      const forces = rw.step(scene, dt);
      forcesRef.current = forces;
      timeRef.current += dt;
    }

    for (const obj of scene.objects) {
      const mesh = meshMapRef.current.get(obj.id);
      if (!mesh) continue;
      if (draggingGizmo && selected?.kind === "object" && selected.id === obj.id) continue;
      const tr = rw.getBodyTransform(obj.id);
      if (tr) {
        mesh.position.set(tr.position.x, tr.position.y, tr.position.z);
        mesh.quaternion.set(tr.quaternion.x, tr.quaternion.y, tr.quaternion.z, tr.quaternion.w);
      } else {
        mesh.position.set(obj.physics.position.x, obj.physics.position.y, obj.physics.position.z);
      }
    }
  });

  const scene = uiScene;

  return (
    <>
      <color attach="background" args={[darkMode ? "#0a101d" : "#eef3fa"]} />
      <ambientLight intensity={darkMode ? 0.55 : 0.78} />
      <directionalLight
        position={[8, 14, 9]}
        intensity={1.35}
        castShadow
        shadow-mapSize={[1024, 1024]}
      />
      <directionalLight position={[-6, 6, -5]} intensity={0.45} color="#7dd3fc" />

      {/* Floor plane receiving shadows */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, scene.floorY, 0]}
        receiveShadow
        onClick={() => onSelect(null)}
      >
        <planeGeometry args={[50, 50]} />
        <meshStandardMaterial
          color={darkMode ? "#0f172a" : "#dbe4f0"}
          roughness={0.88}
          metalness={0.05}
        />
      </mesh>

      {overlays.grid && (
        <Grid
          position={[0, scene.floorY + 0.005, 0]}
          args={[30, 30]}
          cellSize={1}
          cellThickness={0.5}
          cellColor={darkMode ? "#1e293b" : "#cbd5e1"}
          sectionSize={5}
          sectionThickness={1}
          sectionColor={darkMode ? "#334155" : "#94a3b8"}
          fadeDistance={36}
          infiniteGrid
        />
      )}

      {/* World Origin RGB Axes (X red, Y green, Z blue) */}
      <axesHelper args={[3.2]} />

      {sph3dActive ? (
        <Sph3DMesh sph3dRef={sph3dRef} particleCount={sph3dCount} playing={playing} speed={speed} />
      ) : (
        <>
          {/* Physical Objects */}
          {scene.objects.map((obj) => (
            <ObjectMesh
              key={`${sceneVersion}-${obj.id}`}
              obj={obj}
              isSelected={selected?.kind === "object" && selected.id === obj.id}
              onClick={() => onSelect({ kind: "object", id: obj.id })}
              registerRef={(id, m) => {
                if (m) meshMapRef.current.set(id, m);
                else meshMapRef.current.delete(id);
              }}
            />
          ))}

          {/* Translucent Environment Regions */}
          {overlays.regions &&
            scene.environments.map((env) => {
              if (!env.visible) return null;
              const isSel = selected?.kind === "environment" && selected.id === env.id;
              return (
                <mesh
                  key={`${sceneVersion}-${env.id}`}
                  ref={(el) => {
                    if (el) envMeshMapRef.current.set(env.id, el);
                    else envMeshMapRef.current.delete(env.id);
                  }}
                  position={[env.center.x, env.center.y, env.center.z]}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect({ kind: "environment", id: env.id });
                  }}
                >
                  <boxGeometry args={[env.size.x, env.size.y, Math.max(1.8, env.size.z * 0.65)]} />
                  <meshStandardMaterial
                    color={env.properties.color}
                    transparent
                    opacity={Math.min(0.28, env.properties.opacity + (isSel ? 0.1 : 0))}
                    depthWrite={false}
                    wireframe={env.kind === "vacuum"}
                  />
                </mesh>
              );
            })}

          {/* Spring lines */}
          {scene.constraints.map((cst) => {
            if (!cst.visible) return null;
            const obj = scene.objects.find((o) => o.id === cst.targetObjectId);
            if (!obj) return null;
            return (
              <mesh key={cst.id} position={[cst.anchor.x, cst.anchor.y, cst.anchor.z]}>
                <sphereGeometry args={[0.14, 14, 12]} />
                <meshStandardMaterial color="#a855f7" emissive="#a855f7" emissiveIntensity={0.4} />
              </mesh>
            );
          })}
        </>
      )}

      {/* Transform Gizmo for selected entity */}
      {!sph3dActive && targetObj3D && selected && (
        <TransformControls
          object={targetObj3D}
          mode={gizmoMode}
          onMouseDown={() => setDraggingGizmo(true)}
          onMouseUp={() => {
            setDraggingGizmo(false);
            const p = targetObj3D.position;
            if (selected.kind === "object") {
              rapierRef.current?.setBodyTransform(selected.id, { x: p.x, y: p.y, z: p.z });
              onTransformCommit(selected.id, "object", { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) });
            } else if (selected.kind === "environment") {
              onTransformCommit(selected.id, "environment", { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) });
            }
          }}
        />
      )}

      <OrbitControls
        ref={orbitRef}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        enabled={!draggingGizmo}
        target={[0, 2.8, 0]}
      />
    </>
  );
}

export function Viewport3D(props: Viewport3DProps) {
  const [camType, setCamType] = useState<"perspective" | "orthographic">("perspective");
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>("translate");
  const [camPreset, setCamPreset] = useState<{ preset: CameraPreset; seq: number } | null>(null);
  const [rapierReady, setRapierReady] = useState(false);
  const [gpuCaps, setGpuCaps] = useState<"WebGL2" | "WebGPU + WebGL2">("WebGL2");

  useEffect(() => {
    const hasGpu = typeof navigator !== "undefined" && "gpu" in navigator;
    if (hasGpu) {
      const id = window.setTimeout(() => setGpuCaps("WebGPU + WebGL2"), 0);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, []);

  const triggerPreset = (preset: CameraPreset) => {
    setCamPreset((prev) => ({ preset, seq: (prev?.seq ?? 0) + 1 }));
  };

  return (
    <div className="relative w-full h-full bg-[var(--canvas-bg)] overflow-hidden">
      <Canvas shadows dpr={[1, 2]}>
        {camType === "perspective" ? (
          <PerspectiveCamera makeDefault position={[7.5, 6.2, 10.5]} fov={46} near={0.1} far={200} />
        ) : (
          <OrthographicCamera makeDefault position={[7.5, 6.2, 10.5]} zoom={48} near={-100} far={200} />
        )}
        <SceneContent
          uiScene={props.uiScene}
          sceneRef={props.sceneRef}
          forcesRef={props.forcesRef}
          timeRef={props.timeRef}
          sceneVersion={props.sceneVersion}
          selected={props.selected}
          overlays={props.overlays}
          playing={props.playing}
          speed={props.speed}
          darkMode={props.darkMode}
          sph3dActive={props.sph3dActive}
          sph3dCount={props.sph3dCount}
          sph3dRef={props.sph3dRef}
          gizmoMode={gizmoMode}
          camPreset={camPreset}
          onSelect={props.onSelect}
          onTransformCommit={props.onTransformCommit}
          onRapierReady={setRapierReady}
        />
      </Canvas>

      {/* Top-right Blender Camera & Gizmo Bar */}
      <div className="absolute top-2.5 right-2.5 flex flex-wrap justify-end gap-1 z-10">
        {(
          [
            ["translate", "Move"],
            ["rotate", "Rot"],
            ["scale", "Scale"],
          ] as const
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            onClick={() => setGizmoMode(m)}
            className={`px-2 py-1 rounded text-[10.5px] font-medium border backdrop-blur-sm cursor-pointer ${
              gizmoMode === m
                ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]"
                : "bg-[var(--panel)]/85 border-[var(--border)] text-[var(--fg-muted)]"
            }`}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setCamType((c) => (c === "perspective" ? "orthographic" : "perspective"))}
          className="px-2 py-1 rounded text-[10.5px] font-medium border bg-[var(--panel)]/85 border-[var(--border)] text-[var(--fg)] backdrop-blur-sm cursor-pointer"
        >
          {camType === "perspective" ? "Persp" : "Ortho"}
        </button>
      </div>

      {/* Bottom-left Standard Camera Viewpoints */}
      <div className="absolute bottom-2.5 left-2.5 flex flex-wrap items-center gap-1 bg-[var(--panel)]/85 border border-[var(--border)] rounded-md p-1 backdrop-blur-sm text-[10px] font-mono">
        {(["iso", "front", "back", "left", "right", "top", "bottom", "focus"] as const).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => triggerPreset(p)}
            className="px-1.5 py-0.5 rounded uppercase hover:bg-[var(--panel-alt)] text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer"
          >
            {p}
          </button>
        ))}
      </div>

      {/* Bottom-right Engine Badge */}
      <div className="hidden sm:flex items-center gap-2 absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-md bg-[var(--panel)]/85 border border-[var(--border)] backdrop-blur-sm text-[10px] font-mono text-[var(--fg-muted)]">
        <span className={`w-1.5 h-1.5 rounded-full ${rapierReady ? "bg-emerald-400" : "bg-amber-400"}`} />
        {props.sph3dActive
          ? `3D SPH Fluid (${props.sph3dCount} particles, NOT CFD)`
          : rapierReady
            ? `Rapier 3D WASM · ${gpuCaps}`
            : "Initializing Rapier 3D…"}
      </div>
    </div>
  );
}
