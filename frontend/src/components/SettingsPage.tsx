"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Keyboard,
  LineChart,
  Moon,
  RotateCcw,
  Settings,
  Sliders,
  Sun,
  Trash2,
} from "lucide-react";
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_SHORTCUT_BINDINGS,
  findShortcutConflicts,
  formatEventToBinding,
  loadAppSettings,
  matchesShortcut,
  resetAppSettings,
  saveAppSettings,
  SHORTCUT_DEFINITIONS,
  type AppSettings,
  type ShortcutActionId,
} from "@/lib/settings";
import { ShortcutsModal } from "./ShortcutsModal";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { Input } from "./ui/input";
import { Separator } from "./ui/separator";
import { Switch } from "./ui/switch";

export function SettingsPage() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [savedNotice, setSavedNotice] = useState("");
  const [recordingId, setRecordingId] = useState<ShortcutActionId | null>(null);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const noticeTimerRef = useRef<number | null>(null);

  const showNotice = useCallback((msg: string, ms = 1600) => {
    setSavedNotice(msg);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setSavedNotice(""), ms);
  }, []);

  useEffect(() => {
    const loaded = loadAppSettings();
    const id = window.setTimeout(() => setSettings(loaded), 0);
    return () => {
      window.clearTimeout(id);
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", settings.theme === "dark");
  }, [settings.theme]);

  // Live key capture while recording a custom shortcut OR opening shortcuts dialog via ?
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (recordingId) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Escape") {
          setRecordingId(null);
          showNotice("Recording cancelled", 1200);
          return;
        }
        const combo = formatEventToBinding(e);
        if (!combo) return;
        setSettings((prev) => {
          const next: AppSettings = {
            ...prev,
            shortcuts: { ...prev.shortcuts, [recordingId]: combo },
          };
          saveAppSettings(next);
          return next;
        });
        setRecordingId(null);
        showNotice(`Bound to ${combo}`, 1800);
        return;
      }

      if (e.key === "Escape") {
        setShortcutsModalOpen(false);
        return;
      }

      if (
        settings.keyboardShortcutsEnabled &&
        matchesShortcut(e, settings.shortcuts.toggleShortcuts)
      ) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        e.preventDefault();
        setShortcutsModalOpen((v) => !v);
      }
    };

    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [recordingId, settings.keyboardShortcutsEnabled, settings.shortcuts.toggleShortcuts, showNotice]);

  const update = useCallback(
    (patch: Partial<AppSettings>, notice = "Saved") => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        saveAppSettings(next);
        return next;
      });
      showNotice(notice);
    },
    [showNotice]
  );

  const resetShortcut = (id: ShortcutActionId) => {
    setSettings((prev) => {
      const next: AppSettings = {
        ...prev,
        shortcuts: { ...prev.shortcuts, [id]: DEFAULT_SHORTCUT_BINDINGS[id] },
      };
      saveAppSettings(next);
      return next;
    });
    showNotice("Shortcut reset");
  };

  const resetAllShortcuts = () => {
    setRecordingId(null);
    update({ shortcuts: { ...DEFAULT_SHORTCUT_BINDINGS } }, "All shortcuts reset");
  };

  const handleClearStorage = () => {
    if (typeof window === "undefined") return;
    window.localStorage.removeItem("physiqute_saved_projects_v1");
    window.localStorage.removeItem("physiqute_autosave_scene_v1");
    window.localStorage.removeItem("physiqute_graph_projects_v1");
    window.localStorage.removeItem("physiqute_sim_telemetry_v1");
    showNotice("Cleared saved local projects & graphs", 2500);
  };

  const conflicts = useMemo(() => findShortcutConflicts(settings.shortcuts), [settings.shortcuts]);
  const hasAnyConflict = useMemo(
    () => Object.values(conflicts).some((arr) => arr.length > 0),
    [conflicts]
  );

  return (
    <div className="h-[100dvh] w-full overflow-y-auto overflow-x-hidden bg-[var(--bg)] text-[var(--fg)] flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 shrink-0 h-14 px-3 sm:px-6 flex items-center justify-between gap-2 bg-[var(--panel)] border-b border-[var(--border)]">
        <div className="flex items-center gap-2 min-w-0">
          <Link href="/" className="flex items-center gap-2 shrink-0">
            <div className="w-8 h-8 rounded-lg overflow-hidden bg-white border border-[var(--border)] shrink-0">
              <Image src="/logo.png" alt="Physiqute" width={32} height={32} className="w-full h-full object-contain" priority />
            </div>
            <span className="hidden sm:inline font-bold text-sm sm:text-base">Physiqute</span>
          </Link>
          <span className="hidden sm:inline text-[var(--border)]">/</span>
          <span className="text-xs sm:text-sm font-semibold text-[var(--accent)] flex items-center gap-1.5 truncate">
            <Settings className="w-4 h-4 shrink-0" /> Settings
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {savedNotice && <Badge variant="success" className="hidden xs:inline-flex">{savedNotice}</Badge>}
          <Link href="/graphing">
            <Button variant="secondary" size="sm">
              <LineChart className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Graphing</span>
            </Button>
          </Link>
          <Link href="/">
            <Button variant="default" size="sm">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Lab</span>
            </Button>
          </Link>
        </div>
      </header>
      <div className="prism-bar shrink-0" />

      <main className="max-w-4xl w-full mx-auto px-4 py-6 sm:py-8 space-y-5 pb-12">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Application Settings</h1>
            <p className="text-xs sm:text-sm text-[var(--fg-muted)] mt-1">
              Preferences save automatically in your browser and sync live across Physics Lab and Graphing Studio.
            </p>
          </div>
          {savedNotice && <Badge variant="success" className="xs:hidden shrink-0">{savedNotice}</Badge>}
        </div>

        {/* Appearance */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {settings.theme === "dark" ? <Moon className="w-4 h-4 text-[var(--accent)]" /> : <Sun className="w-4 h-4 text-[var(--accent)]" />}
              Appearance &amp; Defaults
            </CardTitle>
            <CardDescription>Theme, startup engine mode, and default display overlays.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="font-medium">Color Theme</div>
                <div className="text-[var(--fg-muted)]">Choose dark or light laboratory chrome.</div>
              </div>
              <div className="flex gap-1.5 shrink-0">
                <Button
                  size="sm"
                  variant={settings.theme === "dark" ? "default" : "secondary"}
                  onClick={() => update({ theme: "dark" })}
                >
                  <Moon className="w-3.5 h-3.5" /> Dark
                </Button>
                <Button
                  size="sm"
                  variant={settings.theme === "light" ? "default" : "secondary"}
                  onClick={() => update({ theme: "light" })}
                >
                  <Sun className="w-3.5 h-3.5" /> Light
                </Button>
              </div>
            </div>

            <Separator />

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="font-medium">Default Engine Mode on Startup</div>
                <div className="text-[var(--fg-muted)]">Auto opens 3D on desktop and 2D on mobile (&lt; 768 px).</div>
              </div>
              <div className="flex gap-1.5 shrink-0">
                {(["auto", "3d", "2d"] as const).map((m) => (
                  <Button
                    key={m}
                    size="sm"
                    variant={settings.defaultViewMode === m ? "default" : "secondary"}
                    onClick={() => update({ defaultViewMode: m })}
                    className="uppercase"
                  >
                    {m}
                  </Button>
                ))}
              </div>
            </div>

            <Separator />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(
                [
                  ["showGridByDefault", "Show grid by default"],
                  ["showRegionsByDefault", "Show environment regions"],
                  ["showFieldsByDefault", "Show physical fields & flow"],
                  ["showVectorsByDefault", "Show force vectors"],
                  ["showTrailsByDefault", "Show motion trails"],
                  ["showLabelsByDefault", "Show labels on objects"],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
                  <span>{label}</span>
                  <Switch
                    checked={settings[key]}
                    onCheckedChange={(v) => update({ [key]: v })}
                    aria-label={label}
                  />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Physics Simulation */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[var(--accent)]" />
              Physics &amp; Workspace
            </CardTitle>
            <CardDescription>Solver frequency, default gravity preset, and layout persistence.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="font-medium">Default Gravity (g_y, m/s²)</div>
                <div className="text-[var(--fg-muted)]">Saved for SI-coherent new experiments.</div>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <Input
                  type="number"
                  step="0.01"
                  value={settings.defaultGravity}
                  onChange={(e) => update({ defaultGravity: parseFloat(e.target.value) || -9.81 })}
                  className="w-24 font-mono"
                />
                {[
                  { label: "Earth", g: -9.81 },
                  { label: "Moon", g: -1.62 },
                  { label: "Mars", g: -3.72 },
                  { label: "0-G", g: 0 },
                ].map((p) => (
                  <Button
                    key={p.label}
                    size="sm"
                    variant={Math.abs(settings.defaultGravity - p.g) < 0.05 ? "default" : "secondary"}
                    onClick={() => update({ defaultGravity: p.g })}
                  >
                    {p.label}
                  </Button>
                ))}
              </div>
            </div>

            <Separator />

            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="font-medium">Internal Fixed Physics Rate</div>
                <div className="text-[var(--fg-muted)]">120 Hz recommended for stiffer springs and smooth contacts.</div>
              </div>
              <div className="flex gap-1.5 shrink-0">
                {([60, 120] as const).map((hz) => (
                  <Button
                    key={hz}
                    size="sm"
                    variant={settings.simulationRateHz === hz ? "default" : "secondary"}
                    onClick={() => update({ simulationRateHz: hz })}
                  >
                    {hz} Hz
                  </Button>
                ))}
              </div>
            </div>

            <Separator />

            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="font-medium">Auto-Save Workspace Panel Sizes</div>
                <div className="text-[var(--fg-muted)]">Remembers your dragged sidebar &amp; viewport split heights.</div>
              </div>
              <Switch
                checked={settings.autoSaveEnabled}
                onCheckedChange={(v) => update({ autoSaveEnabled: v })}
                aria-label="Auto-save panel sizes"
              />
            </div>
          </CardContent>
        </Card>

        {/* Interactive Keyboard Shortcuts Editor */}
        <Card id="shortcuts" className="scroll-mt-20">
          <CardHeader>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Keyboard className="w-4 h-4 text-[var(--accent)]" />
                  Keyboard Shortcuts
                  <Badge variant={settings.keyboardShortcutsEnabled ? "success" : "warning"}>
                    {settings.keyboardShortcutsEnabled ? "Active" : "Paused"}
                  </Badge>
                </CardTitle>
                <CardDescription className="mt-1">
                  Click any key badge below to rebind it. Press <kbd className="font-mono text-[10px] px-1 rounded border border-[var(--border)]">Esc</kbd> to cancel recording.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs text-[var(--fg-muted)]">Enabled</span>
                <Switch
                  checked={settings.keyboardShortcutsEnabled}
                  onCheckedChange={(v) =>
                    update(
                      { keyboardShortcutsEnabled: v },
                      v ? "Shortcuts enabled" : "Shortcuts paused"
                    )
                  }
                  aria-label="Enable keyboard shortcuts"
                />
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {hasAnyConflict && (
              <div className="p-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Duplicate bindings detected. Rebind conflicting keys highlighted in amber.</span>
              </div>
            )}

            <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--panel-alt)]/30">
              {SHORTCUT_DEFINITIONS.map((def) => {
                const binding = settings.shortcuts[def.id] || def.defaultBinding;
                const isRecording = recordingId === def.id;
                const isCustom = binding !== def.defaultBinding;
                const isConflicting = conflicts[def.id].length > 0;

                return (
                  <div
                    key={def.id}
                    className="px-3 py-2.5 flex items-center justify-between gap-3 flex-wrap sm:flex-nowrap"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-[var(--fg)] flex items-center gap-2 flex-wrap">
                        <span>{def.action}</span>
                        {isConflicting && (
                          <Badge variant="warning" className="text-[10px]">
                            Conflict
                          </Badge>
                        )}
                      </div>
                      <div className="text-[10.5px] text-[var(--fg-muted)]">{def.scope}</div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {def.locked ? (
                        <kbd className="h-7 px-2.5 inline-flex items-center rounded border border-[var(--border)] bg-[var(--panel)] font-mono text-[11px] text-[var(--fg-muted)]">
                          {binding}
                        </kbd>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setRecordingId(isRecording ? null : def.id)}
                          disabled={!settings.keyboardShortcutsEnabled}
                          className={`h-7 px-2.5 min-w-[78px] inline-flex items-center justify-center rounded border font-mono text-[11px] cursor-pointer transition-colors disabled:opacity-45 ${
                            isRecording
                              ? "border-[var(--accent)] bg-[var(--accent)] text-slate-950 font-bold animate-pulse"
                              : isConflicting
                                ? "border-amber-500/60 bg-amber-500/15 text-amber-300"
                                : "border-[var(--border)] bg-[var(--panel)] text-[var(--accent)] hover:border-[var(--accent)]"
                          }`}
                          title={isRecording ? "Press new key combination (Esc to cancel)" : "Click to rebind"}
                        >
                          {isRecording ? "Press keys…" : binding}
                        </button>
                      )}
                      {isCustom && !def.locked && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => resetShortcut(def.id)}
                          title={`Reset to ${def.defaultBinding}`}
                          aria-label={`Reset ${def.action}`}
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
              <Button variant="secondary" size="sm" onClick={() => setShortcutsModalOpen(true)}>
                <Keyboard className="w-3.5 h-3.5" /> Preview Shortcuts Dialog
              </Button>
              <Button variant="outline" size="sm" onClick={resetAllShortcuts}>
                <RotateCcw className="w-3.5 h-3.5" /> Reset Shortcuts to Defaults
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Reset & Storage */}
        <Card>
          <CardHeader>
            <CardTitle>Reset &amp; Local Storage</CardTitle>
            <CardDescription>Restore default UI/panel dimensions or clear locally saved projects.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setRecordingId(null);
                setSettings(resetAppSettings());
                showNotice("Settings, shortcuts & panel sizes reset", 2200);
              }}
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset All Settings
            </Button>
            <Button variant="destructive" onClick={handleClearStorage}>
              <Trash2 className="w-3.5 h-3.5" /> Clear Saved Projects
            </Button>
          </CardContent>
        </Card>
      </main>

      {shortcutsModalOpen && <ShortcutsModal onClose={() => setShortcutsModalOpen(false)} />}
    </div>
  );
}
