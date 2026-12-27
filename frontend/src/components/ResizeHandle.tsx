"use client";

import React, { useRef } from "react";
import { cn } from "@/lib/utils";

interface ResizeHandleProps {
  direction: "horizontal" | "vertical";
  onResize: (delta: number) => void;
  className?: string;
}

/** Smooth pointer-capture resize divider for Blender/VS Code-style split panes. */
export function ResizeHandle({ direction, onResize, className }: ResizeHandleProps) {
  const lastRef = useRef<number | null>(null);

  return (
    <div
      role="separator"
      aria-orientation={direction === "horizontal" ? "vertical" : "horizontal"}
      title={direction === "horizontal" ? "Drag to resize panel" : "Drag to resize viewport"}
      onPointerDown={(e) => {
        lastRef.current = direction === "horizontal" ? e.clientX : e.clientY;
        e.currentTarget.setPointerCapture(e.pointerId);
        e.preventDefault();
      }}
      onPointerMove={(e) => {
        if (lastRef.current === null) return;
        const curr = direction === "horizontal" ? e.clientX : e.clientY;
        const delta = curr - lastRef.current;
        if (delta !== 0) {
          onResize(delta);
          lastRef.current = curr;
        }
      }}
      onPointerUp={() => {
        lastRef.current = null;
      }}
      onPointerCancel={() => {
        lastRef.current = null;
      }}
      className={cn(
        "shrink-0 bg-[var(--border)] hover:bg-[var(--accent)] active:bg-[var(--accent)] transition-colors z-20 touch-none",
        direction === "horizontal"
          ? "w-1 cursor-col-resize hover:w-1.5"
          : "h-1 cursor-row-resize hover:h-1.5",
        className
      )}
    />
  );
}
