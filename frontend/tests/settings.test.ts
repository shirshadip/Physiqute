import { describe, expect, test } from "bun:test";
import { syncSlidersForExpressions } from "../src/graphing/evaluator";
import {
  DEFAULT_SHORTCUT_BINDINGS,
  findShortcutConflicts,
  formatEventToBinding,
  matchesShortcut,
} from "../src/lib/settings";

function fakeKeyEvent(overrides: Partial<KeyboardEvent>): KeyboardEvent {
  return {
    key: "",
    code: "",
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...overrides,
  } as KeyboardEvent;
}

describe("Keyboard Shortcut Engine", () => {
  test("formats KeyboardEvents to canonical binding strings", () => {
    expect(formatEventToBinding(fakeKeyEvent({ key: " ", code: "Space" }))).toBe("Space");
    expect(formatEventToBinding(fakeKeyEvent({ key: "r", code: "KeyR" }))).toBe("R");
    expect(formatEventToBinding(fakeKeyEvent({ key: "z", code: "KeyZ", ctrlKey: true }))).toBe("Ctrl+Z");
    expect(formatEventToBinding(fakeKeyEvent({ key: "Z", code: "KeyZ", metaKey: true, shiftKey: true }))).toBe("Ctrl+Shift+Z");
    expect(formatEventToBinding(fakeKeyEvent({ key: "Enter", code: "Enter", ctrlKey: true }))).toBe("Ctrl+Enter");
    expect(formatEventToBinding(fakeKeyEvent({ key: "?", code: "Slash", shiftKey: true }))).toBe("?");
    expect(formatEventToBinding(fakeKeyEvent({ key: "Control", code: "ControlLeft" }))).toBeNull();
    expect(formatEventToBinding(fakeKeyEvent({ key: "Shift", code: "ShiftLeft" }))).toBeNull();
  });

  test("matches canonical bindings across Ctrl/Cmd, CapsLock, and layout codes", () => {
    expect(matchesShortcut(fakeKeyEvent({ key: " ", code: "Space" }), "Space")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "R", code: "KeyR" }), "R")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "r", code: "KeyR" }), "R")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "z", code: "KeyZ", ctrlKey: true }), "Ctrl+Z")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "z", code: "KeyZ", metaKey: true }), "Ctrl+Z")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "Z", code: "KeyZ", ctrlKey: true, shiftKey: true }), "Ctrl+Shift+Z")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "z", code: "KeyZ", ctrlKey: true, shiftKey: true }), "Ctrl+Z")).toBe(false);
    expect(matchesShortcut(fakeKeyEvent({ key: "?", code: "Slash", shiftKey: true }), "?")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: ".", code: "Period" }), ".")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "1", code: "Digit1" }), "1")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "Delete", code: "Delete" }), "Delete")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "Escape", code: "Escape" }), "Escape")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "a", code: "KeyA", ctrlKey: true }), "Ctrl+A")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "c", code: "KeyC", ctrlKey: true }), "Ctrl+C")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "x", code: "KeyX", ctrlKey: true }), "Ctrl+X")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "v", code: "KeyV", ctrlKey: true }), "Ctrl+V")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "D", code: "KeyD", shiftKey: true }), "Shift+D")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "A", code: "KeyA", shiftKey: true }), "Shift+A")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "]", code: "BracketRight" }), "]")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "[", code: "BracketLeft" }), "[")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "f", code: "KeyF" }), "F")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "h", code: "KeyH" }), "H")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "h", code: "KeyH", altKey: true }), "Alt+H")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "x", code: "KeyX" }), "X")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "y", code: "KeyY" }), "Y")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "z", code: "KeyZ" }), "Z")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "l", code: "KeyL" }), "L")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "End", code: "End" }), "End")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "m", code: "KeyM", ctrlKey: true }), "Ctrl+M")).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: "i", code: "KeyI", ctrlKey: true }), "Ctrl+I")).toBe(true);
  });

  test("default bindings have zero conflicts and conflict detection catches duplicates", () => {
    const clean = findShortcutConflicts(DEFAULT_SHORTCUT_BINDINGS);
    for (const id of Object.keys(clean) as Array<keyof typeof clean>) {
      expect(clean[id]).toEqual([]);
    }

    const dup = findShortcutConflicts({
      ...DEFAULT_SHORTCUT_BINDINGS,
      gizmoMove: "R",
    });
    expect(dup.gizmoMove).toContain("reset");
    expect(dup.reset).toContain("gizmoMove");
  });

  test("syncSlidersForExpressions removes orphaned animated sliders on expression deletion", () => {
    const initial = [
      { name: "a", value: 2.5, min: -5, max: 5, step: 0.1, playing: true, loop: true, reverse: false, speed: 1 },
      { name: "b", value: 1.2, min: -5, max: 5, step: 0.1, playing: true, loop: true, reverse: false, speed: 1 },
    ];
    // Removing expression containing "b" deletes slider "b" while preserving animated "a"
    const afterDelete = syncSlidersForExpressions([{ raw: "y = a * sin(x)" }], initial);
    expect(afterDelete.map((s) => s.name)).toEqual(["a"]);
    expect(afterDelete[0].value).toBe(2.5);
    expect(afterDelete[0].playing).toBe(true);

    // Deleting all expressions deletes all sliders (stopping all animations)
    expect(syncSlidersForExpressions([], initial)).toEqual([]);

    // Adding a new parameter "k" creates a slider for it while dropping removed "b"
    const afterEdit = syncSlidersForExpressions([{ raw: "y = a * sin(k * x)" }], initial);
    expect(afterEdit.map((s) => s.name)).toEqual(["a", "k"]);
  });
});
