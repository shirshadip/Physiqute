/** Lightweight bounded Undo/Redo history manager for ExperimentScene snapshots. */
export class HistoryStack<T> {
  private past: T[] = [];
  private future: T[] = [];

  constructor(private readonly maxEntries = 30) {}

  push(snapshot: T): void {
    this.past.push(snapshot);
    if (this.past.length > this.maxEntries) this.past.shift();
    this.future = [];
  }

  undo(current: T): T | null {
    if (this.past.length === 0) return null;
    const prev = this.past.pop()!;
    this.future.push(current);
    return prev;
  }

  redo(current: T): T | null {
    if (this.future.length === 0) return null;
    const next = this.future.pop()!;
    this.past.push(current);
    return next;
  }

  clear(): void {
    this.past = [];
    this.future = [];
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }
}
