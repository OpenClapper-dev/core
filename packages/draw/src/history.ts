// Undo and redo of a document held in a window (#558): the one history of the canvas and of a flow. It keeps whole
// documents, as they were before a step. Pure, for tests: the clock can be given.

/** What the module tells its surface about a step: everything changed between `begin` and `end` is one, `cancel` takes it back. */
export interface Steps { begin: () => void; end: () => void; cancel: () => void }

export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  /** The redo steps from before an open step: a drag taken back brings them back too. */
  private saved: T[] = [];
  private open: "fresh" | "changed" | null = null;
  private at = -Infinity;
  private limit: number;
  private merge: number;
  private now: () => number;
  /** `merge`: changes that follow each other within this many ms are one step (a slider, a held key). */
  constructor(limit = 100, merge = 600, now: () => number = () => Date.now()) { this.limit = limit; this.merge = merge; this.now = now; }

  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }

  /** Before every change: `before` is the document without it. */
  record(before: T) {
    const now = this.now(), goesOn = this.open ? this.open === "changed" : now - this.at <= this.merge;
    if (!goesOn) { this.past = [...this.past, before].slice(-this.limit); this.future = []; }
    if (this.open) this.open = "changed";
    this.at = now;
  }
  /** A step begins (a drag, a command): what follows is one step however long it takes, and not part of the one before. */
  begin() { this.open = "fresh"; this.saved = this.future; }
  /** It is over; the next change is a step of its own. */
  end() { this.open = null; this.at = -Infinity; }
  /** It is taken back: the document as it was, or undefined when nothing had changed. */
  cancel(): T | undefined {
    const changed = this.open === "changed";
    this.end();
    if (!changed) return undefined;
    this.future = this.saved;
    return this.past.pop();
  }
  /** One step back from `now`: the document to show, or undefined when there is none. */
  undo(now: T): T | undefined {
    const to = this.past.pop();
    if (to === undefined) return undefined;
    this.future.push(now); this.end();
    return to;
  }
  redo(now: T): T | undefined {
    const to = this.future.pop();
    if (to === undefined) return undefined;
    this.past.push(now); this.end();
    return to;
  }
  /** Another document, or someone else changed it: nothing to go back to. */
  clear() { this.past = []; this.future = []; this.end(); }
}
