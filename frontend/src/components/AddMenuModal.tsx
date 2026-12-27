"use client";

import React, { useMemo, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

export interface AddMenuItem {
  id: string;
  group: string;
  label: string;
  description: string;
  color?: string;
  icon?: React.ReactNode;
  onAdd: () => void;
}

interface AddMenuModalProps {
  title: string;
  items: AddMenuItem[];
  onClose: () => void;
}

/** Blender-inspired Shift+A searchable quick-add palette. */
export function AddMenuModal({ title, items, onClose }: AddMenuModalProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        it.label.toLowerCase().includes(q) ||
        it.group.toLowerCase().includes(q) ||
        it.description.toLowerCase().includes(q)
    );
  }, [items, query]);

  const safeIdx = filtered.length === 0 ? 0 : Math.min(activeIndex, filtered.length - 1);

  const grouped = useMemo(() => {
    const map = new Map<string, Array<{ item: AddMenuItem; flatIdx: number }>>();
    filtered.forEach((item, flatIdx) => {
      const list = map.get(item.group) ?? [];
      list.push({ item, flatIdx });
      map.set(item.group, list);
    });
    return Array.from(map.entries());
  }, [filtered]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 pt-16 sm:pt-24 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl border border-[var(--border)] bg-[var(--panel)] shadow-2xl overflow-hidden flex flex-col max-h-[70dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-3 py-2.5 border-b border-[var(--border)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Plus className="w-4 h-4 text-[var(--accent)]" />
            <span>{title}</span>
            <kbd className="px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--panel-alt)] font-mono text-[10px] text-[var(--fg-muted)] font-normal">
              Shift+A
            </kbd>
          </div>
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close add menu">
            <X className="w-4 h-4" />
          </Button>
        </div>

        <div className="p-2.5 border-b border-[var(--border)] relative">
          <Search className="w-3.5 h-3.5 text-[var(--fg-muted)] absolute left-5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIndex((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIndex((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter" && filtered[safeIdx]) {
                e.preventDefault();
                filtered[safeIdx].onAdd();
                onClose();
              }
            }}
            placeholder="Search objects, environments, fields…"
            className="pl-8 h-8 text-xs"
          />
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-2.5">
          {grouped.length === 0 ? (
            <div className="py-6 text-center text-xs text-[var(--fg-muted)]">
              No matching items for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            grouped.map(([group, entries]) => (
              <div key={group}>
                <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                  {group}
                </div>
                <div className="space-y-0.5">
                  {entries.map(({ item, flatIdx }) => (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(flatIdx)}
                      onClick={() => {
                        item.onAdd();
                        onClose();
                      }}
                      className={`w-full text-left px-2.5 py-2 rounded-lg flex items-start gap-2.5 cursor-pointer transition-colors ${
                        flatIdx === safeIdx
                          ? "bg-[var(--accent-soft)] text-[var(--fg)] ring-1 ring-[var(--accent)]/40"
                          : "hover:bg-[var(--panel-alt)]"
                      }`}
                    >
                      {item.icon && (
                        <span className="mt-0.5 shrink-0" style={item.color ? { color: item.color } : undefined}>
                          {item.icon}
                        </span>
                      )}
                      <span className="min-w-0 leading-tight">
                        <span className="block text-xs font-semibold">{item.label}</span>
                        <span className="block text-[10.5px] text-[var(--fg-muted)]">{item.description}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
