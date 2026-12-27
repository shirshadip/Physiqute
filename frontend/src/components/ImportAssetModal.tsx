"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Box,
  CheckCircle2,
  Loader2,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  importAssetFile,
  loadStoredAsset,
  type LoadedAssetEntry,
} from "@/lib/assetLoader";
import {
  deleteAssetBlob,
  listStoredAssets,
  SUPPORTED_ASSET_EXTENSIONS,
  type StoredAssetBlob,
} from "@/lib/assetStore";
import { LENGTH_UNIT_OPTIONS } from "@/lib/assetUnits";
import type { LengthUnit } from "@/lib/scene-types";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";

interface ImportAssetModalProps {
  onAssetReady: (entry: LoadedAssetEntry) => void;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ImportAssetModal({ onAssetReady, onClose }: ImportAssetModalProps) {
  const [sourceUnit, setSourceUnit] = useState<LengthUnit>("m");
  const [dragActive, setDragActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [library, setLibrary] = useState<Array<Omit<StoredAssetBlob, "data">>>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const refreshLibrary = useCallback(async () => {
    try {
      const items = await listStoredAssets();
      items.sort((a, b) => (b.uploadedAt > a.uploadedAt ? 1 : -1));
      setLibrary(items);
    } catch {
      setLibrary([]);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void refreshLibrary();
    }, 0);
    return () => {
      window.clearTimeout(id);
      abortRef.current?.abort();
    };
  }, [refreshLibrary]);

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    // Primary model files vs sidecar textures/.bin files
    const modelFiles = files.filter((f) =>
      SUPPORTED_ASSET_EXTENSIONS.some((ext) => f.name.toLowerCase().endsWith(`.${ext}`))
    );
    if (modelFiles.length === 0) {
      setErrorMsg(
        `No supported 3D model selected. Allowed: ${SUPPORTED_ASSET_EXTENSIONS.map((e) => `.${e}`).join(", ")}.`
      );
      return;
    }

    setErrorMsg("");
    setSuccessMsg("");
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;
    let importedCount = 0;

    try {
      for (const model of modelFiles) {
        if (controller.signal.aborted) break;
        const entry = await importAssetFile(model, {
          sourceUnit,
          companionFiles: files,
          signal: controller.signal,
          onProgress: (pct, label) => {
            setProgress(pct);
            setProgressLabel(label);
          },
        });
        onAssetReady(entry);
        importedCount++;
      }
      await refreshLibrary();
      if (importedCount > 0) {
        setSuccessMsg(`Imported ${importedCount} 3D model${importedCount === 1 ? "" : "s"} into the scene.`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to import 3D asset.");
    } finally {
      setBusy(false);
      abortRef.current = null;
      setProgress(0);
      setProgressLabel("");
    }
  };

  const handleReuseAsset = async (meta: Omit<StoredAssetBlob, "data">) => {
    setErrorMsg("");
    setBusy(true);
    setProgressLabel(`Loading ${meta.fileName}…`);
    try {
      const entry = await loadStoredAsset(meta.assetId, 1);
      if (!entry) throw new Error("Stored binary data could not be found in browser storage.");
      onAssetReady(entry);
      setSuccessMsg(`Added instance of "${meta.fileName}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to reuse asset.");
    } finally {
      setBusy(false);
      setProgressLabel("");
    }
  };

  const handleDeleteAsset = async (assetId: string) => {
    await deleteAssetBlob(assetId);
    await refreshLibrary();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-xl border border-[var(--border)] bg-[var(--panel)] shadow-2xl overflow-hidden flex flex-col max-h-[86dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <Upload className="w-4 h-4 text-[var(--accent)]" />
            <h2 className="text-sm font-bold">Import 3D Object &amp; Asset Library</h2>
            <Badge variant="secondary">GLB · GLTF · OBJ · STL · FBX · PLY</Badge>
          </div>
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close importer">
            <X className="w-4 h-4" />
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {/* Source unit */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <div className="font-semibold">Source File Units</div>
              <div className="text-[11px] text-[var(--fg-muted)]">
                Auto-converted into SI meters for accurate Rapier 3D physics.
              </div>
            </div>
            <select
              value={sourceUnit}
              onChange={(e) => setSourceUnit(e.target.value as LengthUnit)}
              className="h-8 px-2.5 rounded-md border border-[var(--border)] bg-[var(--panel-alt)] text-[var(--fg)] text-xs"
            >
              {LENGTH_UNIT_OPTIONS.map((u) => (
                <option key={u.value} value={u.value}>
                  {u.label}
                </option>
              ))}
            </select>
          </div>

          {/* Drop Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              if (e.dataTransfer.files?.length) void handleFiles(e.dataTransfer.files);
            }}
            className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
              dragActive
                ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                : "border-[var(--border)] bg-[var(--panel-alt)]/50 hover:border-[var(--accent)]/60"
            }`}
          >
            <Upload className="w-8 h-8 mx-auto text-[var(--accent)] mb-2" />
            <div className="font-semibold text-sm">
              Drop 3D models here (multi-file supported)
            </div>
            <p className="text-[11px] text-[var(--fg-muted)] mt-1 max-w-sm mx-auto">
              First-class <strong>.glb / .gltf</strong>, plus <strong>.obj</strong>, <strong>.stl</strong>, <strong>.fbx</strong>, and <strong>.ply</strong>. Drop sidecar textures or <code>.bin</code> files together with <code>.gltf</code>. Max 50 MB per file.
            </p>
            <div className="mt-3 flex items-center justify-center gap-2 flex-wrap">
              <Button
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={busy}
              >
                <Upload className="w-3.5 h-3.5" /> Choose File(s)
              </Button>
              {busy && (
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => abortRef.current?.abort()}
                >
                  Cancel
                </Button>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".glb,.gltf,.obj,.stl,.fbx,.ply,.bin,.png,.jpg,.jpeg,.webp,.mtl"
              className="hidden"
              onChange={(e) => {
                if (e.target.files) void handleFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </div>

          {/* Progress */}
          {busy && (
            <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--panel-alt)] space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="flex items-center gap-1.5 font-medium">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />
                  {progressLabel || "Processing…"}
                </span>
                <span className="font-mono">{progress}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[var(--border)] overflow-hidden">
                <div
                  className="h-full bg-[var(--accent)] transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {/* Errors / Success */}
          {errorMsg && (
            <div className="p-2.5 rounded-lg border border-red-500/40 bg-red-500/10 text-red-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}
          {successMsg && (
            <div className="p-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {successMsg}
              </span>
              <Button size="sm" variant="secondary" onClick={onClose}>
                Done
              </Button>
            </div>
          )}

          {/* Persistent Reusable Library */}
          <div className="space-y-2 pt-2 border-t border-[var(--border)]">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                Local Asset Library ({library.length})
              </span>
              <span className="text-[10px] text-[var(--fg-muted)]">Stored in IndexedDB</span>
            </div>
            {library.length === 0 ? (
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--panel-alt)]/40 text-[var(--fg-muted)] text-[11px]">
                No custom models saved locally yet. Imported models remain available across reloads and scenes.
              </div>
            ) : (
              <div className="space-y-1.5">
                {library.map((item) => (
                  <div
                    key={item.assetId}
                    className="p-2.5 rounded-lg border border-[var(--border)] bg-[var(--panel-alt)] flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-md bg-[var(--panel)] border border-[var(--border)] flex items-center justify-center shrink-0">
                        <Box className="w-4 h-4 text-[var(--accent)]" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{item.fileName}</div>
                        <div className="text-[10px] text-[var(--fg-muted)] font-mono">
                          .{item.format.toUpperCase()} · {formatBytes(item.sizeBytes)}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => void handleReuseAsset(item)}
                      >
                        <Plus className="w-3.5 h-3.5" /> Add
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        onClick={() => void handleDeleteAsset(item.assetId)}
                        className="text-red-400 hover:bg-red-500/10"
                        title="Remove from local library"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
