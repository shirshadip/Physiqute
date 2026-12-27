"use client";

import React, { useRef, useState } from "react";
import {
  clearWorkspaceDraft,
  deleteProjectLocal,
  duplicateProjectLocal,
  exportSceneJson,
  listSavedProjects,
  saveProjectLocal,
  triggerFileDownload,
  validateImportedScene,
  type SavedProjectRecord,
} from "@/lib/persistence";
import type { ExperimentScene } from "@/lib/scene-types";

interface ProjectModalProps {
  currentScene: ExperimentScene;
  onLoadScene: (scene: ExperimentScene) => void;
  onCreateBlank?: () => void;
  onResetProject?: () => void;
  onClose: () => void;
}

export function ProjectModal({
  currentScene,
  onLoadScene,
  onCreateBlank,
  onResetProject,
  onClose,
}: ProjectModalProps) {
  const [projects, setProjects] = useState<SavedProjectRecord[]>(() => listSavedProjects());
  const [name, setName] = useState(currentScene.name);
  const [status, setStatus] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const refresh = () => setProjects(listSavedProjects());

  const handleSave = () => {
    const rec = saveProjectLocal(currentScene, name);
    refresh();
    setStatus(`Saved "${rec.name}" locally (schema v${rec.schemaVersion}).`);
  };

  const handleDuplicate = () => {
    const rec = duplicateProjectLocal(currentScene);
    refresh();
    setStatus(`Created duplicate "${rec.name}".`);
  };

  const handleExport = () => {
    const json = exportSceneJson(currentScene);
    triggerFileDownload(json, `${(name || "experiment").replace(/\W+/g, "_")}.physiqute.json`, "application/json");
    setStatus("Exported validated JSON experiment file.");
  };

  const handleImport = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const validated = validateImportedScene(parsed);
        saveProjectLocal(validated);
        refresh();
        onLoadScene(validated);
        onClose();
      } catch (err) {
        setStatus(`Import failed: ${err instanceof Error ? err.message : "Invalid JSON"}`);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-[var(--border)] bg-[var(--panel)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold">Projects &amp; Experiment Files</h2>
            <p className="text-[11px] text-[var(--fg-muted)]">
              Auto-saved in browser · Versioned declarative JSON
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-md border border-[var(--border)] hover:bg-[var(--panel-alt)] cursor-pointer text-sm"
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        <div className="p-4 space-y-4 text-xs">
          {/* Quick Start / Reset Project Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {onCreateBlank && (
              <button
                type="button"
                onClick={() => {
                  onCreateBlank();
                  onClose();
                }}
                className="px-3 py-2 rounded-lg border border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)] font-bold hover:opacity-90 cursor-pointer text-left"
              >
                + New Blank Project
                <span className="block text-[10px] font-normal text-[var(--fg-muted)] mt-0.5">
                  Start empty with gravity only
                </span>
              </button>
            )}
            {onResetProject && (
              <button
                type="button"
                onClick={() => {
                  if (!confirmReset) {
                    setConfirmReset(true);
                    setStatus("Click Reset Project again to clear auto-saved changes and restore default.");
                    return;
                  }
                  clearWorkspaceDraft();
                  onResetProject();
                  onClose();
                }}
                className={`px-3 py-2 rounded-lg border font-bold cursor-pointer text-left transition-colors ${
                  confirmReset
                    ? "border-red-500 bg-red-500/25 text-red-200"
                    : "border-red-500/35 bg-red-500/10 text-red-400 hover:bg-red-500/20"
                }`}
              >
                {confirmReset ? "Confirm Reset Project?" : "↺ Reset Project"}
                <span className="block text-[10px] font-normal opacity-80 mt-0.5">
                  {confirmReset ? "Clears browser draft & history" : "Discard browser auto-save"}
                </span>
              </button>
            )}
          </div>

          <div className="space-y-2 pt-2 border-t border-[var(--border)]">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
              Current Experiment Name
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="flex-1 px-2.5 py-1.5 rounded-md border border-[var(--border)] bg-[var(--bg)] text-[var(--fg)]"
              />
              <button
                type="button"
                onClick={handleSave}
                className="px-3 py-1.5 rounded-md bg-[var(--accent)] text-neutral-950 font-bold cursor-pointer hover:opacity-90"
              >
                Save
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={handleDuplicate} className="px-2.5 py-1 rounded border border-[var(--border)] bg-[var(--panel-alt)] hover:border-[var(--accent)] cursor-pointer">
                Duplicate
              </button>
              <button type="button" onClick={handleExport} className="px-2.5 py-1 rounded border border-[var(--border)] bg-[var(--panel-alt)] hover:border-[var(--accent)] cursor-pointer">
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="px-2.5 py-1 rounded border border-[var(--border)] bg-[var(--panel-alt)] hover:border-[var(--accent)] cursor-pointer"
              >
                Import JSON
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleImport(file);
                }}
              />
            </div>
            {status && <div className="text-[11px] font-mono text-[var(--accent)]">{status}</div>}
          </div>

          <div className="space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
              Saved Projects ({projects.length})
            </div>
            <div className="max-h-52 overflow-y-auto space-y-1.5">
              {projects.length === 0 ? (
                <div className="p-3 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)] text-[var(--fg-muted)]">
                  No named snapshots yet. Your live workspace still auto-saves in the browser automatically.
                </div>
              ) : (
                projects.map((p) => (
                  <div
                    key={p.id}
                    className="p-2.5 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{p.name}</div>
                      <div className="text-[10px] font-mono text-[var(--fg-muted)]">
                        {p.scene.objects.length} obj · {p.scene.environments.length} env · v{p.schemaVersion}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onLoadScene(p.scene);
                          onClose();
                        }}
                        className="px-2.5 py-1 rounded bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent)]/40 font-semibold cursor-pointer"
                      >
                        Load
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          deleteProjectLocal(p.id);
                          refresh();
                        }}
                        className="px-2 py-1 rounded border border-[var(--border)] text-red-400 hover:bg-red-500/10 cursor-pointer"
                      >
                        Del
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
