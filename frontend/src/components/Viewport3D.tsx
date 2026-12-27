"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  applyMaterialOverrides,
  cloneAssetForInstance,
  disposeObject3D,
  loadStoredAsset,
} from "@/lib/assetLoader";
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
  Vec3,
} from "@/lib/scene-types";
import { ErrorBoundary } from "./ErrorBoundary";
import type { LivePhysicsAction } from "./InspectorPanel";
import type { OverlayFlags } from "./Viewport2D";

function isInSceneGraph(node: THREE.Object3D | null, root: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = node;
  while (cur) {
    if (cur === root) return true;
    cur = cur.parent;
  }
  return false;
}

type GizmoMode = "translate" | "rotate" | "scale";
export type AxisLock = "all" | "x" | "y" | "z" | "yz" | "xz" | "xy";
export type TransformSpace = "world" | "local";
type CameraPreset = "iso" | "front" | "back" | "left" | "right" | "top" | "bottom" | "focus";

function axisFlags(lock: AxisLock): { showX: boolean; showY: boolean; showZ: boolean } {
  return {
    showX: lock === "all" || lock === "x" || lock === "xz" || lock === "xy",
    showY: lock === "all" || lock === "y" || lock === "yz" || lock === "xy",
    showZ: lock === "all" || lock === "z" || lock === "yz" || lock === "xz",
  };
}

function AxisGuideLines({ pos, lock }: { pos: Vec3; lock: AxisLock }) {
  const { showX, showY, showZ } = axisFlags(lock);
  const geom = useMemo(() => {
    const pts: number[] = [];
    const cols: number[] = [];
    const L = 80;
    if (lock !== "all") {
      if (showX) {
        pts.push(-L, 0, 0, L, 0, 0);
        cols.push(1, 0.25, 0.25, 1, 0.25, 0.25);
      }
      if (showY) {
        pts.push(0, -L, 0, 0, L, 0);
        cols.push(0.2, 0.9, 0.35, 0.2, 0.9, 0.35);
      }
      if (showZ) {
        pts.push(0, 0, -L, 0, 0, L);
        cols.push(0.25, 0.55, 1, 0.25, 0.55, 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
    return g;
  }, [lock, showX, showY, showZ]);

  useEffect(() => {
    return () => geom.dispose();
  }, [geom]);

  if (lock === "all") return null;
  return (
    <lineSegments position={[pos.x, pos.y, pos.z]} geometry={geom}>
      <lineBasicMaterial vertexColors transparent opacity={0.85} depthTest={false} />
    </lineSegments>
  );
}

/**
 * Hardened wrapper around drei TransformControls that attaches/detaches
 * imperatively only after verifying the target is mounted in the live scene graph.
 * Prevents "TransformControls: The attached 3D object must be a part of the scene graph."
 */
function SafeTransformControls({
  targetNode,
  sceneRoot,
  mode,
  axisLock,
  transformSpace,
  snapEnabled,
  onDragChange,
  onCommit,
}: {
  targetNode: THREE.Object3D;
  sceneRoot: THREE.Scene;
  mode: GizmoMode;
  axisLock: AxisLock;
  transformSpace: TransformSpace;
  snapEnabled: boolean;
  onDragChange: (dragging: boolean) => void;
  onCommit: (node: THREE.Object3D) => void;
}) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ctrlRef = useRef<any>(null);
  const { showX, showY, showZ } = axisFlags(axisLock);

  useEffect(() => {
    const ctrl = ctrlRef.current;
    if (!ctrl) return;
    if (!isInSceneGraph(targetNode, sceneRoot)) {
      try {
        ctrl.detach();
      } catch {
        // ignore if already detached
      }
      return;
    }
    try {
      ctrl.attach(targetNode);
    } catch {
      return;
    }
    return () => {
      try {
        ctrl.detach();
      } catch {
        // ignore cleanup race
      }
    };
  }, [targetNode, sceneRoot]);

  // Safety guard: immediately detach if target leaves scene graph mid-frame
  useFrame(() => {
    const ctrl = ctrlRef.current;
    if (!ctrl || !ctrl.object) return;
    if (!isInSceneGraph(ctrl.object as THREE.Object3D, sceneRoot)) {
      try {
        ctrl.detach();
      } catch {
        // ignore
      }
      onDragChange(false);
    }
  });

  return (
    <TransformControls
      ref={ctrlRef}
      mode={mode}
      space={transformSpace}
      showX={showX}
      showY={showY}
      showZ={showZ}
      translationSnap={snapEnabled ? 0.5 : null}
      rotationSnap={snapEnabled ? Math.PI / 12 : null}
      scaleSnap={snapEnabled ? 0.25 : null}
      onMouseDown={() => onDragChange(true)}
      onMouseUp={() => {
        onDragChange(false);
        if (isInSceneGraph(targetNode, sceneRoot)) {
          onCommit(targetNode);
        }
      }}
    />
  );
}

export interface CommittedTransform {
  position: { x: number; y: number; z: number };
  rotationDeg?: { x: number; y: number; z: number };
  scale?: { x: number; y: number; z: number };
}

export interface RapierCommandHandle {
  execute: (action: LivePhysicsAction) => void;
}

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
  gizmoMode?: GizmoMode;
  axisLock?: AxisLock;
  transformSpace?: TransformSpace;
  modalNumeric?: string;
  focusSeq?: number;
  rapierCmdRef?: React.MutableRefObject<RapierCommandHandle | null>;
  onGizmoModeChange?: (mode: GizmoMode) => void;
  onAxisLockChange?: (lock: AxisLock) => void;
  onTransformSpaceChange?: (space: TransformSpace) => void;
  onDropToFloor?: () => void;
  onToggleOverlay?: (key: keyof OverlayFlags) => void;
  onOpenImport?: () => void;
  onDropFiles?: (files: FileList) => void;
  onSelect: (entity: SelectedEntity | null) => void;
  onTransformCommit: (id: string, kind: "object" | "environment", transform: CommittedTransform) => void;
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

function ColliderWireframes({ obj }: { obj: PhysicalObject }) {
  const list = obj.colliders && obj.colliders.length > 0 ? obj.colliders : null;
  if (!list) {
    const r = obj.dimensions.radius ?? obj.dimensions.width * 0.5;
    return (
      <mesh>
        {obj.geometry === "sphere" || obj.geometry === "charge" ? (
          <sphereGeometry args={[r * 1.01, 14, 10]} />
        ) : obj.geometry === "cylinder" ? (
          <cylinderGeometry args={[obj.dimensions.width * 0.51, obj.dimensions.width * 0.51, obj.dimensions.height * 1.01, 12]} />
        ) : obj.geometry === "capsule" ? (
          <capsuleGeometry args={[obj.dimensions.width * 0.36, obj.dimensions.height * 0.72, 6, 12]} />
        ) : (
          <boxGeometry args={[obj.dimensions.width * 1.01, obj.dimensions.height * 1.01, obj.dimensions.depth * 1.01]} />
        )}
        <meshBasicMaterial color="#22c55e" wireframe transparent opacity={0.65} depthWrite={false} />
      </mesh>
    );
  }
  return (
    <group>
      {list.map((c) => {
        const rx = (c.rotationDeg.x * Math.PI) / 180;
        const ry = (c.rotationDeg.y * Math.PI) / 180;
        const rz = (c.rotationDeg.z * Math.PI) / 180;
        const bw = c.size?.x ?? obj.dimensions.width;
        const bh = c.size?.y ?? obj.dimensions.height;
        const bd = c.size?.z ?? obj.dimensions.depth;
        const r = c.radius ?? Math.max(bw, bd) * 0.5;
        const hh = c.halfHeight ?? bh * 0.5;
        return (
          <mesh
            key={c.id}
            position={[c.offset.x, c.offset.y, c.offset.z]}
            rotation={[rx, ry, rz]}
          >
            {c.shape === "sphere" ? (
              <sphereGeometry args={[r, 12, 10]} />
            ) : c.shape === "cylinder" ? (
              <cylinderGeometry args={[r, r, hh * 2, 12]} />
            ) : c.shape === "capsule" ? (
              <capsuleGeometry args={[r, hh * 2, 6, 12]} />
            ) : (
              <boxGeometry args={[bw, bh, bd]} />
            )}
            <meshBasicMaterial
              color={c.isSensor ? "#f59e0b" : c.shape === "trimesh" ? "#a855f7" : "#22c55e"}
              wireframe
              transparent
              opacity={0.75}
              depthWrite={false}
            />
          </mesh>
        );
      })}
    </group>
  );
}

function ImportedAssetObject({
  obj,
  isSelected,
  showColliders,
  showCom,
  onClick,
  onAssetGeometryReady,
  registerRef,
}: {
  obj: PhysicalObject;
  isSelected: boolean;
  showColliders: boolean;
  showCom: boolean;
  onClick: () => void;
  onAssetGeometryReady: (assetId: string) => void;
  registerRef: (id: string, node: THREE.Object3D | null) => void;
}) {
  const [instance, setInstance] = useState<THREE.Group | null>(null);
  const assetId = obj.asset?.assetId ?? "";
  const unitScale = obj.asset?.sourceUnitScale ?? 1;

  useEffect(() => {
    if (!assetId) return;
    let alive = true;
    let built: THREE.Group | null = null;
    void loadStoredAsset(assetId, unitScale).then((entry) => {
      if (!alive || !entry) return;
      built = cloneAssetForInstance(entry.prototype);
      setInstance(built);
      onAssetGeometryReady(assetId);
    });
    return () => {
      alive = false;
      if (built) disposeObject3D(built);
    };
  }, [assetId, unitScale, onAssetGeometryReady]);

  useEffect(() => {
    if (!instance) return;
    applyMaterialOverrides(instance, obj.material, isSelected);
  }, [
    instance,
    obj.material,
    isSelected,
  ]);

  if (!obj.visible) return null;

  const sx = Math.max(0.1, Math.min(25, obj.transform.scale.x));
  const sy = Math.max(0.1, Math.min(25, obj.transform.scale.y));
  const sz = Math.max(0.1, Math.min(25, obj.transform.scale.z));
  const rx = (obj.transform.rotationDeg.x * Math.PI) / 180;
  const ry = (obj.transform.rotationDeg.y * Math.PI) / 180;
  const rz = (obj.transform.rotationDeg.z * Math.PI) / 180;
  const com: Vec3 = obj.physics.centerOfMass ?? { x: 0, y: 0, z: 0 };

  return (
    <group
      ref={(el) => registerRef(obj.id, el)}
      position={[obj.physics.position.x, obj.physics.position.y, obj.physics.position.z]}
      rotation={[rx, ry, rz]}
      scale={[sx, sy, sz]}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {instance ? (
        <primitive object={instance} />
      ) : (
        <mesh>
          <boxGeometry args={[obj.dimensions.width, obj.dimensions.height, obj.dimensions.depth]} />
          <meshStandardMaterial color="#38bdf8" wireframe />
        </mesh>
      )}
      {showColliders && <ColliderWireframes obj={obj} />}
      {showCom && (
        <mesh position={[com.x, com.y, com.z]}>
          <sphereGeometry args={[0.1, 10, 8]} />
          <meshBasicMaterial color="#facc15" depthTest={false} />
        </mesh>
      )}
    </group>
  );
}

function ObjectMesh({
  obj,
  isSelected,
  showColliders,
  showCom,
  onClick,
  registerRef,
}: {
  obj: PhysicalObject;
  isSelected: boolean;
  showColliders: boolean;
  showCom: boolean;
  onClick: () => void;
  registerRef: (id: string, node: THREE.Object3D | null) => void;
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

  const sx = Math.max(0.1, Math.min(25, obj.transform.scale.x));
  const sy = Math.max(0.1, Math.min(25, obj.transform.scale.y));
  const sz = Math.max(0.1, Math.min(25, obj.transform.scale.z));
  const rx = (obj.transform.rotationDeg.x * Math.PI) / 180;
  const ry = (obj.transform.rotationDeg.y * Math.PI) / 180;
  const rz = (obj.transform.rotationDeg.z * Math.PI) / 180;
  const r = obj.dimensions.radius ?? obj.dimensions.width * 0.5;
  const opacity = obj.material.opacity ?? 1;
  const com: Vec3 = obj.physics.centerOfMass ?? { x: 0, y: 0, z: 0 };

  return (
    <group
      ref={(el) => registerRef(obj.id, el)}
      position={[obj.physics.position.x, obj.physics.position.y, obj.physics.position.z]}
      rotation={[rx, ry, rz]}
      scale={[sx, sy, sz]}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <mesh castShadow receiveShadow>
        {obj.geometry === "sphere" || obj.geometry === "charge" ? (
          <sphereGeometry args={[r, 28, 20]} />
        ) : obj.geometry === "cylinder" ? (
          <cylinderGeometry args={[obj.dimensions.width * 0.5, obj.dimensions.width * 0.5, obj.dimensions.height, 24]} />
        ) : obj.geometry === "cone" ? (
          <coneGeometry args={[obj.dimensions.width * 0.5, obj.dimensions.height, 24]} />
        ) : obj.geometry === "capsule" ? (
          <capsuleGeometry args={[obj.dimensions.width * 0.35, obj.dimensions.height * 0.7, 10, 20]} />
        ) : obj.geometry === "torus" ? (
          <torusGeometry args={[r * 0.72, r * 0.24, 16, 32]} />
        ) : obj.geometry === "wedge" && wedgeGeo ? (
          <primitive object={wedgeGeo} attach="geometry" />
        ) : (
          <boxGeometry args={[obj.dimensions.width, obj.dimensions.height, obj.dimensions.depth]} />
        )}
        <meshStandardMaterial
          color={obj.material.color}
          roughness={obj.material.roughness ?? (obj.material.preset === "Steel" ? 0.28 : obj.material.preset === "Glass" ? 0.1 : 0.62)}
          metalness={obj.material.metalness ?? (obj.material.preset === "Steel" ? 0.78 : 0.08)}
          transparent={opacity < 0.99}
          opacity={opacity}
          wireframe={Boolean(obj.material.wireframe)}
          emissive={isSelected ? "#38bdf8" : obj.geometry === "charge" ? "#eab308" : obj.material.emissive ?? "#000000"}
          emissiveIntensity={isSelected ? 0.35 : obj.geometry === "charge" ? 0.25 : 0}
        />
      </mesh>
      {showColliders && <ColliderWireframes obj={obj} />}
      {showCom && (
        <mesh position={[com.x, com.y, com.z]}>
          <sphereGeometry args={[0.09, 10, 8]} />
          <meshBasicMaterial color="#facc15" depthTest={false} />
        </mesh>
      )}
    </group>
  );
}

/** Live Velocity (cyan) and Net Force (orange) arrow overlays updated outside React state. */
function LivePhysicsVectors({
  sceneRef,
  forcesRef,
  visible,
}: {
  sceneRef: React.MutableRefObject<ExperimentScene>;
  forcesRef: React.MutableRefObject<Record<string, ForceBreakdown>>;
  visible: boolean;
}) {
  const maxLines = 64;
  const lineRef = useRef<THREE.LineSegments | null>(null);
  const velGeom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(maxLines * 6), 3));
    return g;
  }, []);
  const forceGeom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(maxLines * 6), 3));
    return g;
  }, []);
  const forceLineRef = useRef<THREE.LineSegments | null>(null);

  useEffect(() => {
    return () => {
      velGeom.dispose();
      forceGeom.dispose();
    };
  }, [velGeom, forceGeom]);

  useFrame(() => {
    if (!visible) return;
    const vAttr = velGeom.getAttribute("position") as THREE.BufferAttribute;
    const fAttr = forceGeom.getAttribute("position") as THREE.BufferAttribute;
    let vi = 0;
    let fi = 0;
    const forces = forcesRef.current;
    for (const obj of sceneRef.current.objects) {
      if (!obj.visible || obj.physics.isStatic) continue;
      const p = obj.physics.position;
      const v = obj.physics.velocity;
      const vMag = Math.hypot(v.x, v.y, v.z);
      if (vMag > 0.08 && vi < maxLines) {
        const s = Math.min(2.6, 0.35 + vMag * 0.25) / vMag;
        vAttr.setXYZ(vi * 2, p.x, p.y, p.z);
        vAttr.setXYZ(vi * 2 + 1, p.x + v.x * s, p.y + v.y * s, p.z + v.z * s);
        vi++;
      }
      const fNet = forces[obj.id]?.net;
      if (fNet && fi < maxLines) {
        const fMag = Math.hypot(fNet.x, fNet.y, fNet.z);
        if (fMag > 0.2) {
          const s = Math.min(2.8, 0.3 + Math.log1p(fMag) * 0.5) / fMag;
          fAttr.setXYZ(fi * 2, p.x, p.y, p.z);
          fAttr.setXYZ(fi * 2 + 1, p.x + fNet.x * s, p.y + fNet.y * s, p.z + fNet.z * s);
          fi++;
        }
      }
    }
    velGeom.setDrawRange(0, vi * 2);
    forceGeom.setDrawRange(0, fi * 2);
    vAttr.needsUpdate = true;
    fAttr.needsUpdate = true;
  });

  if (!visible) return null;
  return (
    <>
      <lineSegments ref={lineRef} geometry={velGeom} frustumCulled={false}>
        <lineBasicMaterial color="#38bdf8" transparent opacity={0.95} />
      </lineSegments>
      <lineSegments ref={forceLineRef} geometry={forceGeom} frustumCulled={false}>
        <lineBasicMaterial color="#f97316" transparent opacity={0.95} />
      </lineSegments>
    </>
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
  axisLock,
  transformSpace,
  snapEnabled,
  camPreset,
  focusSeq,
  rapierCmdRef,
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
  axisLock: AxisLock;
  transformSpace: TransformSpace;
  snapEnabled: boolean;
  camPreset: { preset: CameraPreset; seq: number } | null;
  focusSeq: number;
  rapierCmdRef?: React.MutableRefObject<RapierCommandHandle | null>;
  onSelect: (entity: SelectedEntity | null) => void;
  onTransformCommit: (id: string, kind: "object" | "environment", transform: CommittedTransform) => void;
  onRapierReady: (ready: boolean) => void;
}) {
  const rapierRef = useRef<RapierPhysicsWorld3D | null>(null);
  const nodeMapRef = useRef<Map<string, THREE.Object3D>>(new Map());
  const envMeshMapRef = useRef<Map<string, THREE.Mesh>>(new Map());
  const contactInstRef = useRef<THREE.InstancedMesh | null>(null);
  const dummyContact = useMemo(() => new THREE.Object3D(), []);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const orbitRef = useRef<any>(null);
  const [draggingGizmo, setDraggingGizmo] = useState(false);
  const [targetEntry, setTargetEntry] = useState<{ node: THREE.Object3D; key: string } | null>(null);
  const [assetSyncTick, setAssetSyncTick] = useState(0);
  const { camera, scene: threeScene, size } = useThree();
  const didAutoFrameRef = useRef(false);

  // Pull camera back on portrait mobile screens on initial load so the full scene is visible
  useEffect(() => {
    if (didAutoFrameRef.current || size.width < 10 || size.height < 10) return;
    didAutoFrameRef.current = true;
    const aspect = size.width / size.height;
    if (aspect < 1.05) {
      const pull = Math.min(2.15, Math.max(1.15, 1.05 / Math.max(0.42, aspect)));
      camera.position.set(7.5 * pull, 4.8 + 1.8 * pull, 10.5 * pull);
      if (orbitRef.current) {
        orbitRef.current.target.set(0, 2.8, 0);
        orbitRef.current.update();
      }
    }
  }, [camera, size.width, size.height]);

  const selectedLogicalVisible =
    !sph3dActive && selected
      ? selected.kind === "object"
        ? Boolean(uiScene.objects.find((o) => o.id === selected.id && o.visible && !o.locked))
        : selected.kind === "environment"
          ? Boolean(overlays.regions && uiScene.environments.find((e) => e.id === selected.id && e.visible))
          : false
      : false;
  const activeTargetKey =
    selectedLogicalVisible && selected ? `${sceneVersion}-${selected.kind}-${selected.id}` : "";

  const handleAssetGeometryReady = useCallback(async (assetId: string) => {
    const rw = rapierRef.current;
    const loaded = await loadStoredAsset(assetId);
    if (rw && loaded) {
      rw.registerAssetGeometry(assetId, loaded.colliderGeom);
      setAssetSyncTick((t) => t + 1);
    }
  }, []);

  // Expose live imperative Rapier actions (Apply Impulse, Torque, Wake, Zero Velocity)
  useEffect(() => {
    if (!rapierCmdRef) return;
    rapierCmdRef.current = {
      execute: (action) => {
        const rw = rapierRef.current;
        if (!rw) return;
        if (action.type === "impulse" && action.vec) {
          rw.applyImpulse(action.objectId, action.vec);
        } else if (action.type === "torque" && action.vec) {
          rw.applyTorqueImpulse(action.objectId, action.vec);
        } else if (action.type === "wake") {
          rw.wakeUp(action.objectId);
        } else if (action.type === "reset_vel") {
          rw.setBodyVelocity(action.objectId, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
        }
      },
    };
    return () => {
      rapierCmdRef.current = null;
    };
  }, [rapierCmdRef]);

  // Resolve selected Three.js Object3D strictly from live scene graph (version-keyed, zero stale refs)
  useEffect(() => {
    const id = window.setTimeout(() => {
      setDraggingGizmo(false);
      if (!activeTargetKey || !selected) {
        setTargetEntry(null);
        return;
      }
      const lookupKey = `${sceneVersion}-${selected.id}`;
      const candidate =
        selected.kind === "object"
          ? nodeMapRef.current.get(lookupKey) ?? null
          : selected.kind === "environment"
            ? envMeshMapRef.current.get(lookupKey) ?? null
            : null;
      if (candidate && isInSceneGraph(candidate, threeScene)) {
        setTargetEntry({ node: candidate, key: activeTargetKey });
      } else {
        setTargetEntry(null);
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, [activeTargetKey, selected, sceneVersion, threeScene]);

  // Initialize Rapier 3D WASM
  useEffect(() => {
    let alive = true;
    void ensureRapierInit().then(async (R) => {
      if (!alive) return;
      const world = new RapierPhysicsWorld3D(R);
      for (const obj of sceneRef.current.objects) {
        if (obj.asset) {
          const loaded = await loadStoredAsset(obj.asset.assetId, obj.asset.sourceUnitScale);
          if (loaded) world.registerAssetGeometry(obj.asset.assetId, loaded.colliderGeom);
        }
      }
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

  // Re-sync Rapier whenever preset/sceneVersion changes or new asset geometry loads
  useEffect(() => {
    if (rapierRef.current) {
      rapierRef.current.syncFromScene(sceneRef.current);
    }
  }, [sceneVersion, assetSyncTick, sceneRef]);

  // Apply Blender-style camera presets
  useEffect(() => {
    if (!camPreset) return;
    const dist = 12;
    const target = new THREE.Vector3(0, 2.8, 0);
    if (camPreset.preset === "focus" && selected?.kind === "object") {
      const o = sceneRef.current.objects.find((x) => x.id === selected.id);
      if (o) {
        target.set(o.physics.position.x, o.physics.position.y, o.physics.position.z);
        const maxScale = Math.max(1, o.transform.scale.x, o.transform.scale.y, o.transform.scale.z);
        const f = Math.min(36, 5 * Math.sqrt(maxScale));
        camera.position.set(target.x + f, target.y + f * 0.8, target.z + f * 1.4);
        if (orbitRef.current) {
          orbitRef.current.target.copy(target);
          orbitRef.current.update();
        }
        return;
      }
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

  // Dedicated Blender "F" focus shortcut trigger
  useEffect(() => {
    if (focusSeq <= 0) return;
    const target = new THREE.Vector3(0, 2.8, 0);
    let maxScale = 1;
    if (selected?.kind === "object") {
      const o = sceneRef.current.objects.find((x) => x.id === selected.id);
      if (o) {
        target.set(o.physics.position.x, o.physics.position.y, o.physics.position.z);
        maxScale = Math.max(1, o.transform.scale.x, o.transform.scale.y, o.transform.scale.z);
      }
    } else if (selected?.kind === "environment") {
      const env = sceneRef.current.environments.find((e) => e.id === selected.id);
      if (env) {
        target.set(env.center.x, env.center.y, env.center.z);
        maxScale = Math.max(1, env.size.x * 0.25, env.size.y * 0.25);
      }
    }
    const f = Math.min(36, 5 * Math.sqrt(maxScale));
    camera.position.set(target.x + f, target.y + f * 0.8, target.z + f * 1.4);
    if (orbitRef.current) {
      orbitRef.current.target.copy(target);
      orbitRef.current.update();
    }
  }, [focusSeq, camera, selected, sceneRef]);

  // Step Rapier & sync transforms directly in useFrame (ZERO React re-renders!)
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
      const node = nodeMapRef.current.get(`${sceneVersion}-${obj.id}`);
      if (!node) continue;
      if (draggingGizmo && selected?.kind === "object" && selected.id === obj.id) continue;
      const tr = rw.getBodyTransform(obj.id);
      if (tr) {
        node.position.set(tr.position.x, tr.position.y, tr.position.z);
        node.quaternion.set(tr.quaternion.x, tr.quaternion.y, tr.quaternion.z, tr.quaternion.w);
      } else {
        node.position.set(obj.physics.position.x, obj.physics.position.y, obj.physics.position.z);
      }
    }

    // Update live contact point markers
    const cInst = contactInstRef.current;
    if (cInst) {
      const pts = rw.getLiveContactPoints();
      const n = Math.min(32, pts.length);
      cInst.count = n;
      for (let i = 0; i < n; i++) {
        dummyContact.position.set(pts[i].point.x, pts[i].point.y, pts[i].point.z);
        dummyContact.scale.setScalar(0.11);
        dummyContact.updateMatrix();
        cInst.setMatrixAt(i, dummyContact.matrix);
      }
      cInst.instanceMatrix.needsUpdate = true;
    }
  });

  const scene = uiScene;

  return (
    <>
      <color attach="background" args={[darkMode ? "#111113" : "#eef3fa"]} />
      <ambientLight intensity={darkMode ? 0.58 : 0.8} />
      <directionalLight position={[8, 14, 9]} intensity={1.35} castShadow shadow-mapSize={[1024, 1024]} />
      <directionalLight position={[-6, 6, -5]} intensity={0.45} color="#7dd3fc" />

      {/* Floor plane */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, scene.floorY, 0]}
        receiveShadow
        onClick={() => onSelect(null)}
      >
        <planeGeometry args={[50, 50]} />
        <meshStandardMaterial color={darkMode ? "#18181b" : "#dbe4f0"} roughness={0.88} metalness={0.05} />
      </mesh>

      {overlays.grid && (
        <Grid
          position={[0, scene.floorY + 0.005, 0]}
          args={[30, 30]}
          cellSize={1}
          cellThickness={0.5}
          cellColor={darkMode ? "#27272a" : "#cbd5e1"}
          sectionSize={5}
          sectionThickness={1}
          sectionColor={darkMode ? "#3f3f46" : "#94a3b8"}
          fadeDistance={36}
          infiniteGrid
        />
      )}

      <axesHelper args={[3.2]} />

      {sph3dActive ? (
        <Sph3DMesh sph3dRef={sph3dRef} particleCount={sph3dCount} playing={playing} speed={speed} />
      ) : (
        <>
          {scene.objects.map((obj) =>
            obj.asset ? (
              <ImportedAssetObject
                key={`${sceneVersion}-${obj.id}`}
                obj={obj}
                isSelected={selected?.kind === "object" && selected.id === obj.id}
                showColliders={Boolean(overlays.colliders)}
                showCom={Boolean(overlays.com)}
                onClick={() => onSelect({ kind: "object", id: obj.id })}
                onAssetGeometryReady={handleAssetGeometryReady}
                registerRef={(id, n) => {
                  const k = `${sceneVersion}-${id}`;
                  if (n) nodeMapRef.current.set(k, n);
                  else nodeMapRef.current.delete(k);
                }}
              />
            ) : (
              <ObjectMesh
                key={`${sceneVersion}-${obj.id}`}
                obj={obj}
                isSelected={selected?.kind === "object" && selected.id === obj.id}
                showColliders={Boolean(overlays.colliders)}
                showCom={Boolean(overlays.com)}
                onClick={() => onSelect({ kind: "object", id: obj.id })}
                registerRef={(id, n) => {
                  const k = `${sceneVersion}-${id}`;
                  if (n) nodeMapRef.current.set(k, n);
                  else nodeMapRef.current.delete(k);
                }}
              />
            )
          )}

          <LivePhysicsVectors sceneRef={sceneRef} forcesRef={forcesRef} visible={overlays.vectors} />

          {/* Live Contact Points */}
          <instancedMesh ref={contactInstRef} args={[undefined, undefined, 32]} visible={overlays.vectors || Boolean(overlays.colliders)}>
            <sphereGeometry args={[1, 8, 6]} />
            <meshBasicMaterial color="#ec4899" depthTest={false} />
          </instancedMesh>

          {overlays.regions &&
            scene.environments.map((env) => {
              if (!env.visible) return null;
              const isSel = selected?.kind === "environment" && selected.id === env.id;
              return (
                <mesh
                  key={`${sceneVersion}-${env.id}`}
                  ref={(el) => {
                    const k = `${sceneVersion}-${env.id}`;
                    if (el) envMeshMapRef.current.set(k, el);
                    else envMeshMapRef.current.delete(k);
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

          {scene.constraints.map((cst) => {
            if (!cst.visible) return null;
            return (
              <mesh key={cst.id} position={[cst.anchor.x, cst.anchor.y, cst.anchor.z]}>
                <sphereGeometry args={[0.14, 14, 12]} />
                <meshStandardMaterial color="#a855f7" emissive="#a855f7" emissiveIntensity={0.4} />
              </mesh>
            );
          })}
        </>
      )}

      {activeTargetKey && targetEntry && targetEntry.key === activeTargetKey && selected && (
        <>
          <AxisGuideLines
            pos={
              selected.kind === "object"
                ? uiScene.objects.find((o) => o.id === selected.id)?.physics.position ?? { x: 0, y: 0, z: 0 }
                : uiScene.environments.find((e) => e.id === selected.id)?.center ?? { x: 0, y: 0, z: 0 }
            }
            lock={axisLock}
          />
          <SafeTransformControls
            key={`${targetEntry.key}-${gizmoMode}-${axisLock}-${transformSpace}`}
            targetNode={targetEntry.node}
            sceneRoot={threeScene}
            mode={gizmoMode}
            axisLock={axisLock}
            transformSpace={transformSpace}
            snapEnabled={snapEnabled}
            onDragChange={setDraggingGizmo}
          onCommit={(node) => {
            const p = node.position;
            const rot = node.rotation;
            const sc = node.scale;
            const clampScale = (v: number) => +Math.max(0.1, Math.min(25, v)).toFixed(2);
            if (selected.kind === "object") {
              const pos = { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) };
              const rotationDeg = {
                x: +((rot.x * 180) / Math.PI).toFixed(1),
                y: +((rot.y * 180) / Math.PI).toFixed(1),
                z: +((rot.z * 180) / Math.PI).toFixed(1),
              };
              const scale = { x: clampScale(sc.x), y: clampScale(sc.y), z: clampScale(sc.z) };
              rapierRef.current?.setBodyTransform(selected.id, pos, rotationDeg);
              onTransformCommit(selected.id, "object", { position: pos, rotationDeg, scale });
            } else if (selected.kind === "environment") {
              const env = sceneRef.current.environments.find((e) => e.id === selected.id);
              const scale = env
                ? {
                    x: +Math.max(0.4, Math.min(50, env.size.x * sc.x)).toFixed(2),
                    y: +Math.max(0.4, Math.min(50, env.size.y * sc.y)).toFixed(2),
                    z: +Math.max(0.4, Math.min(50, env.size.z * sc.z)).toFixed(2),
                  }
                : undefined;
              node.scale.set(1, 1, 1);
              onTransformCommit(selected.id, "environment", {
                position: { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) },
                scale,
              });
            }
          }}
          />
        </>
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
  const [localGizmo, setLocalGizmo] = useState<GizmoMode>("translate");
  const [localAxisLock, setLocalAxisLock] = useState<AxisLock>("all");
  const [localSpace, setLocalSpace] = useState<TransformSpace>("world");
  const [snapEnabled, setSnapEnabled] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const gizmoMode = props.gizmoMode ?? localGizmo;
  const setGizmoMode = props.onGizmoModeChange ?? setLocalGizmo;
  const axisLock = props.axisLock ?? localAxisLock;
  const setAxisLock = props.onAxisLockChange ?? setLocalAxisLock;
  const transformSpace = props.transformSpace ?? localSpace;
  const setTransformSpace = props.onTransformSpaceChange ?? setLocalSpace;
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
    <div
      className="flex flex-col w-full h-full bg-[var(--canvas-bg)] overflow-hidden relative"
      onDragOver={(e) => {
        if (!props.onDropFiles || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDropActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDropActive(false);
      }}
      onDrop={(e) => {
        if (!props.onDropFiles) return;
        e.preventDefault();
        setDropActive(false);
        if (e.dataTransfer.files?.length) props.onDropFiles(e.dataTransfer.files);
      }}
    >
      {/* Docked Single-Line Non-Overlapping Toolbar */}
      <div className="shrink-0 px-2 py-1.5 bg-[var(--panel)]/95 border-b border-[var(--border)] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1 shrink-0">
          {props.onOpenImport && (
            <button
              type="button"
              onClick={props.onOpenImport}
              className="px-2 py-1 rounded text-[10.5px] font-semibold border border-[var(--accent)]/60 bg-[var(--accent-soft)] text-[var(--accent)] cursor-pointer whitespace-nowrap"
              title="Import 3D model (Ctrl+I)"
            >
              + Import 3D
            </button>
          )}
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
              className={`px-2 py-1 rounded text-[10.5px] font-semibold border cursor-pointer whitespace-nowrap ${
                gizmoMode === m
                  ? "bg-[var(--accent)] border-[var(--accent)] text-slate-950"
                  : "bg-[var(--panel-alt)] border-[var(--border)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
              }`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setTransformSpace(transformSpace === "world" ? "local" : "world")}
            className={`px-2 py-1 rounded text-[10.5px] font-semibold border cursor-pointer whitespace-nowrap ${
              transformSpace === "local"
                ? "bg-purple-500/20 border-purple-400/60 text-purple-300"
                : "bg-[var(--panel-alt)] border-[var(--border)] text-[var(--fg-muted)]"
            }`}
            title="Toggle World / Local transform space (L)"
          >
            {transformSpace === "local" ? "Local" : "World"}
          </button>
          <div className="flex items-center gap-0.5 rounded border border-[var(--border)] bg-[var(--panel-alt)] p-0.5 shrink-0">
            {(
              [
                ["all", "XYZ", "text-[var(--fg)] bg-[var(--panel)]"],
                ["x", "X", "text-red-400 bg-red-500/20"],
                ["y", "Y", "text-emerald-400 bg-emerald-500/20"],
                ["z", "Z", "text-blue-400 bg-blue-500/20"],
              ] as const
            ).map(([val, label, activeCls]) => (
              <button
                key={val}
                type="button"
                onClick={() => setAxisLock(axisLock === val && val !== "all" ? "all" : val)}
                className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold cursor-pointer ${
                  axisLock === val ? activeCls : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                }`}
                title={val === "all" ? "Unlock all axes (Esc)" : `Lock to ${label} axis (${label} key, Shift+${label} = plane)`}
              >
                {label}
              </button>
            ))}
          </div>
          {props.onDropToFloor && (
            <button
              type="button"
              onClick={props.onDropToFloor}
              className="px-2 py-1 rounded text-[10.5px] font-semibold border bg-[var(--panel-alt)] border-[var(--border)] text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer whitespace-nowrap"
              title="Drop selected object onto floor (End)"
            >
              Drop
            </button>
          )}
          <button
            type="button"
            onClick={() => setSnapEnabled((v) => !v)}
            className={`px-2 py-1 rounded text-[10.5px] font-semibold border cursor-pointer whitespace-nowrap ${
              snapEnabled
                ? "bg-amber-500/20 border-amber-500/60 text-amber-300"
                : "bg-[var(--panel-alt)] border-[var(--border)] text-[var(--fg-muted)]"
            }`}
            title="Toggle Grid/Rot/Scale snapping"
          >
            Snap
          </button>
          <button
            type="button"
            onClick={() => setCamType((c) => (c === "perspective" ? "orthographic" : "perspective"))}
            className="px-2 py-1 rounded text-[10.5px] font-semibold border bg-[var(--panel-alt)] border-[var(--border)] text-[var(--fg)] cursor-pointer whitespace-nowrap"
          >
            {camType === "perspective" ? "Persp" : "Ortho"}
          </button>
        </div>

        {props.onToggleOverlay && (
          <>
            <span className="h-4 w-px bg-[var(--border)] shrink-0 mx-0.5" />
            <div className="flex items-center gap-1 shrink-0">
              {(
                [
                  ["grid", "Grid"],
                  ["colliders", "Colliders"],
                  ["com", "COM"],
                  ["regions", "Regions"],
                  ["fields", "Fields"],
                  ["vectors", "Vectors"],
                  ["trails", "Trails"],
                  ["labels", "Labels"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => props.onToggleOverlay?.(key)}
                  className={`px-2 py-1 rounded text-[10.5px] font-medium border cursor-pointer whitespace-nowrap ${
                    props.overlays[key]
                      ? "bg-[var(--accent-soft)] border-[var(--accent)]/60 text-[var(--accent)]"
                      : "bg-[var(--panel-alt)] border-[var(--border)] text-[var(--fg-muted)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Unobstructed 3D Canvas */}
      <div className="relative flex-1 min-h-0">
        {dropActive && (
          <div className="pointer-events-none absolute inset-3 z-20 rounded-xl border-2 border-dashed border-[var(--accent)] bg-[var(--accent-soft)]/70 backdrop-blur-sm flex items-center justify-center">
            <div className="px-4 py-2 rounded-lg bg-[var(--panel)] border border-[var(--accent)] text-sm font-bold text-[var(--accent)]">
              Drop GLB / GLTF / OBJ / STL / FBX / PLY to import into scene
            </div>
          </div>
        )}
        {(axisLock !== "all" || Boolean(props.modalNumeric)) && (
          <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-20 px-2.5 py-1 rounded-md border border-[var(--border)] bg-[var(--panel)]/92 backdrop-blur-sm font-mono text-[11px] flex items-center gap-2 shadow-lg">
            <span className="uppercase text-[var(--fg-muted)]">{gizmoMode}</span>
            <span
              className={
                axisLock === "x" || axisLock === "yz"
                  ? "text-red-400 font-bold"
                  : axisLock === "y" || axisLock === "xz"
                    ? "text-emerald-400 font-bold"
                    : "text-blue-400 font-bold"
              }
            >
              {axisLock === "all" ? "ALL" : axisLock.length === 1 ? `${axisLock.toUpperCase()}-AXIS` : `${axisLock.toUpperCase()}-PLANE`}
            </span>
            <span className="text-[var(--accent)] font-bold">
              {props.modalNumeric ? `${props.modalNumeric}_` : "type # + Enter"}
            </span>
            <span className="hidden sm:inline text-[10px] text-[var(--fg-muted)]">[Arrows / [ ] / Esc]</span>
          </div>
        )}
        <ErrorBoundary>
          <Canvas
            shadows
            dpr={[1, 2]}
            onCreated={({ gl }) => {
              gl.domElement.addEventListener("webglcontextlost", (e) => {
                e.preventDefault();
              });
            }}
          >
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
            axisLock={axisLock}
            transformSpace={transformSpace}
            snapEnabled={snapEnabled}
            camPreset={camPreset}
            focusSeq={props.focusSeq ?? 0}
            rapierCmdRef={props.rapierCmdRef}
            onSelect={props.onSelect}
            onTransformCommit={props.onTransformCommit}
            onRapierReady={setRapierReady}
          />
        </Canvas>
        </ErrorBoundary>
      </div>

      {/* Clean Single-Row Camera Preset Strip */}
      <div className="shrink-0 px-2 py-1 bg-[var(--panel)]/95 border-t border-[var(--border)] flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1 shrink-0 font-mono text-[10px]">
          {(["iso", "front", "back", "left", "right", "top", "bottom", "focus"] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => triggerPreset(p)}
              className="px-1.5 py-0.5 rounded uppercase hover:bg-[var(--panel-alt)] text-[var(--fg-muted)] hover:text-[var(--fg)] border border-transparent hover:border-[var(--border)] cursor-pointer whitespace-nowrap"
            >
              {p}
            </button>
          ))}
        </div>
        <div className="hidden sm:flex items-center gap-1.5 shrink-0 text-[10px] font-mono text-[var(--fg-muted)]">
          <span className={`w-1.5 h-1.5 rounded-full ${rapierReady ? "bg-emerald-400" : "bg-amber-400"}`} />
          {props.sph3dActive
            ? `3D SPH (${props.sph3dCount})`
            : rapierReady
              ? `Rapier 3D · ${gpuCaps}`
              : "Loading WASM…"}
        </div>
      </div>
    </div>
  );
}
