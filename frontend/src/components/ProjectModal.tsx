"use client";

import React, { useRef, useState } from "react";
import {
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
  onClose: () => void;
}

export function ProjectModal({ currentScene, onLoadScene, onClose }: ProjectModalProps) {
  const [projects, setProjects] = useState<SavedProjectRecord[]>(() => listSavedProjects());
  const [name, setName] = useState(currentScene.name);
  const [status, setStatus] = useState("");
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-xl border border-[var(--border)] bg-[var(--panel)] shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold">Projects &amp; Experiment Files</h2>
            <p className="text-[11px] text-[var(--fg-muted)]">
              Versioned declarative JSON · Local storage (backend-ready)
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
          <div className="space-y-2">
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
                className="px-3 py-1.5 rounded-md bg-[var(--accent)] text-slate-950 font-semibold cursor-pointer hover:opacity-90"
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
            <div className="max-h-56 overflow-y-auto space-y-1.5">
              {projects.length === 0 ? (
                <div className="p-3 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)] text-[var(--fg-muted)]">
                  No saved experiments yet. Click <strong>Save</strong> or <strong>Import JSON</strong>.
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
