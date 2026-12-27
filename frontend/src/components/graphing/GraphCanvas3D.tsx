"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { Canvas } from "@react-three/fiber";
import { Grid, Line, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { CompiledExpression } from "@/graphing/evaluator";
import {
  buildImplicitSurface3D,
  buildParametricCurve3D,
  buildSurface3D,
  sampleVectorField3D,
} from "@/graphing/geometry3d";
import type { GraphExpression, GraphSettings } from "@/graphing/types";

interface GraphCanvas3DProps {
  expressions: GraphExpression[];
  compiledMap: Record<string, CompiledExpression>;
  scope: Record<string, number>;
  settings: GraphSettings;
  darkMode: boolean;
}

function SurfaceMeshItem({
  expr,
  compiled,
  scope,
  range,
  palette,
}: {
  expr: GraphExpression;
  compiled: CompiledExpression;
  scope: Record<string, number>;
  range: number;
  palette: GraphSettings["surfacePalette"];
}) {
  const geo = useMemo(() => {
    const buffers =
      compiled.kind === "surface_3d" && compiled.evalScalar
        ? buildSurface3D(
            (x, y) => compiled.evalScalar!({ ...scope, x, y }),
            range,
            Math.min(64, Math.max(16, expr.resolution)),
            palette
          )
        : compiled.kind === "implicit_3d" && compiled.evalScalar
          ? buildImplicitSurface3D(
              (x, y, z) => compiled.evalScalar!({ ...scope, x, y, z }),
              range,
              Math.min(22, Math.max(10, expr.resolution))
            )
          : null;

    if (!buffers || buffers.positions.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(buffers.positions, 3));
    if (palette !== "solid") {
      g.setAttribute("color", new THREE.BufferAttribute(buffers.colors, 3));
    }
    if (buffers.indices) g.setIndex(new THREE.BufferAttribute(buffers.indices, 1));
    g.computeVertexNormals();
    return g;
  }, [compiled, scope, range, expr.resolution, palette]);

  useEffect(() => {
    return () => {
      geo?.dispose();
    };
  }, [geo]);

  if (!geo) return null;

  return (
    <mesh geometry={geo}>
      <meshStandardMaterial
        color={palette === "solid" ? expr.color : "#ffffff"}
        vertexColors={palette !== "solid"}
        side={THREE.DoubleSide}
        wireframe={expr.wireframe}
        transparent={expr.opacity < 0.99}
        opacity={expr.opacity}
        roughness={0.42}
        metalness={0.08}
      />
    </mesh>
  );
}

function ParametricCurveItem({
  expr,
  compiled,
  scope,
}: {
  expr: GraphExpression;
  compiled: CompiledExpression;
  scope: Record<string, number>;
}) {
  const points = useMemo(() => {
    if (!compiled.evalTuple || compiled.evalTuple.length < 3) return [];
    const [fx, fy, fz] = compiled.evalTuple;
    const arr = buildParametricCurve3D(
      (t) => [
        Number(fx.evaluate({ ...scope, t })),
        Number(fy.evaluate({ ...scope, t })),
        Number(fz.evaluate({ ...scope, t })),
      ],
      expr.domainMin,
      expr.domainMax,
      Math.max(80, Math.min(360, expr.resolution))
    );
    const out: Array<[number, number, number]> = [];
    for (let i = 0; i < arr.length; i += 3) out.push([arr[i], arr[i + 1], arr[i + 2]]);
    return out;
  }, [compiled, scope, expr.domainMin, expr.domainMax, expr.resolution]);

  if (points.length < 2) return null;
  return <Line points={points} color={expr.color} lineWidth={Math.max(1.5, expr.lineWidth)} />;
}

function VectorField3DItem({
  expr,
  compiled,
  scope,
  range,
}: {
  expr: GraphExpression;
  compiled: CompiledExpression;
  scope: Record<string, number>;
  range: number;
}) {
  const instRef = useRef<THREE.InstancedMesh | null>(null);
  const samples = useMemo(() => {
    if (!compiled.evalTuple || compiled.evalTuple.length < 3) return [];
    const [fx, fy, fz] = compiled.evalTuple;
    return sampleVectorField3D(
      (x, y, z) => {
        try {
          return [
            Number(fx.evaluate({ ...scope, x, y, z })),
            Number(fy.evaluate({ ...scope, x, y, z })),
            Number(fz.evaluate({ ...scope, x, y, z })),
          ];
        } catch {
          return [0, 0, 0];
        }
      },
      range * 0.85,
      Math.min(6, Math.max(3, Math.round(expr.resolution)))
    );
  }, [compiled, scope, range, expr.resolution]);

  useEffect(() => {
    const inst = instRef.current;
    if (!inst) return;
    const dummy = new THREE.Object3D();
    const up = new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3();
    samples.forEach((s, i) => {
      dir.set(s.dx, s.dy, s.dz).normalize();
      dummy.position.set(s.ox, s.oy, s.oz);
      dummy.quaternion.setFromUnitVectors(up, dir);
      const len = Math.min(1.1, Math.max(0.35, 0.25 + s.mag * 0.14));
      dummy.scale.set(0.08, len, 0.08);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
  }, [samples]);

  if (samples.length === 0) return null;

  return (
    <instancedMesh ref={instRef} args={[undefined, undefined, samples.length]}>
      <coneGeometry args={[1, 1, 6]} />
      <meshStandardMaterial color={expr.color} transparent opacity={expr.opacity} />
    </instancedMesh>
  );
}

export function GraphCanvas3D({
  expressions,
  compiledMap,
  scope,
  settings,
  darkMode,
}: GraphCanvas3DProps) {
  return (
    <div className="relative w-full h-full bg-[var(--canvas-bg)] overflow-hidden">
      <Canvas camera={{ position: [9, 7.5, 10], fov: 45, near: 0.1, far: 250 }} dpr={[1, 2]}>
        <color attach="background" args={[darkMode ? "#111113" : "#f1f5f9"]} />
        <ambientLight intensity={darkMode ? 0.65 : 0.85} />
        <directionalLight position={[10, 14, 8]} intensity={1.15} />
        <directionalLight position={[-8, -6, -8]} intensity={0.45} color="#7dd3fc" />

        {settings.showGrid && (
          <Grid
            args={[settings.range3D * 4, settings.range3D * 4]}
            cellSize={1}
            cellThickness={0.5}
            cellColor={darkMode ? "#27272a" : "#cbd5e1"}
            sectionSize={5}
            sectionThickness={1}
            sectionColor={darkMode ? "#3f3f46" : "#94a3b8"}
            fadeDistance={42}
            infiniteGrid
          />
        )}
        {settings.showAxes && <axesHelper args={[settings.range3D * 1.15]} />}

        {expressions.map((expr) => {
          if (!expr.visible) return null;
          const c = compiledMap[expr.id];
          if (!c || c.error) return null;
          if (c.kind === "surface_3d" || c.kind === "implicit_3d") {
            return (
              <SurfaceMeshItem
                key={expr.id}
                expr={expr}
                compiled={c}
                scope={scope}
                range={settings.range3D}
                palette={settings.surfacePalette}
              />
            );
          }
          if (c.kind === "parametric_3d") {
            return <ParametricCurveItem key={expr.id} expr={expr} compiled={c} scope={scope} />;
          }
          if (c.kind === "vector_field_3d") {
            return (
              <VectorField3DItem
                key={expr.id}
                expr={expr}
                compiled={c}
                scope={scope}
                range={settings.range3D}
              />
            );
          }
          return null;
        })}

        <OrbitControls makeDefault enableDamping dampingFactor={0.08} />
      </Canvas>
      <div className="hidden sm:block absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-md bg-[var(--panel)]/85 border border-[var(--border)] backdrop-blur-sm text-[10px] font-mono text-[var(--fg-muted)]">
        3D Graphing Engine (Three.js + R3F) · Drag to orbit · Scroll to zoom
      </div>
    </div>
  );
}
