"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Keyboard, Settings, X } from "lucide-react";
import {
  DEFAULT_APP_SETTINGS,
  getEffectiveShortcuts,
  loadAppSettings,
  subscribeAppSettings,
  type AppSettings,
} from "@/lib/settings";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";

export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);

  useEffect(() => {
    const id = window.setTimeout(() => setSettings(loadAppSettings()), 0);
    const unsub = subscribeAppSettings(setSettings);
    return () => {
      window.clearTimeout(id);
      unsub();
    };
  }, []);

  const shortcuts = getEffectiveShortcuts(settings.shortcuts);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-[var(--border)] bg-[var(--panel)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Keyboard className="w-4 h-4 text-[var(--accent)] shrink-0" />
            <h2 className="text-sm font-bold truncate">Keyboard Shortcuts</h2>
            <Badge variant={settings.keyboardShortcutsEnabled ? "success" : "warning"}>
              {settings.keyboardShortcutsEnabled ? "Enabled" : "Disabled"}
            </Badge>
          </div>
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close shortcuts">
            <X className="w-4 h-4" />
          </Button>
        </div>

        <div className="p-4 max-h-[65vh] overflow-y-auto divide-y divide-[var(--border)]">
          {shortcuts.map((sc) => (
            <div key={sc.id} className="py-2 flex items-center justify-between gap-3 text-xs">
              <div className="min-w-0">
                <div className="text-[var(--fg)] font-medium">{sc.action}</div>
                <div className="text-[10px] text-[var(--fg-muted)]">{sc.scope}</div>
              </div>
              <kbd className="px-2 py-1 rounded border border-[var(--border)] bg-[var(--panel-alt)] font-mono text-[10.5px] text-[var(--accent)] shrink-0">
                {sc.keys}
              </kbd>
            </div>
          ))}
        </div>

        <div className="px-4 py-2.5 border-t border-[var(--border)] bg-[var(--panel-alt)]/50 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-[var(--fg-muted)]">
            {settings.keyboardShortcutsEnabled
              ? "Paused while typing in text fields."
              : "Enable shortcuts in Settings."}
          </span>
          <Link
            href="/settings#shortcuts"
            onClick={onClose}
            className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:underline shrink-0"
          >
            <Settings className="w-3.5 h-3.5" />
            Customize in Settings →
          </Link>
        </div>
      </div>
    </div>
  );
}
