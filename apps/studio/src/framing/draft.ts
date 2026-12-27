import type { SavedState } from "@openclapper/design";
import type { PhotoFrame } from "@openclapper/model";

/** What is edited of a photo: its own frames, and whether the one it was taken with is hidden. */
export interface FramesDoc { frames: PhotoFrame[]; takenHidden: boolean }

/** The history a draft keeps (the drawing module's `History`). */
interface Past { canUndo: boolean; canRedo: boolean; record(before: FramesDoc): void; begin(): void; end(): void; cancel(): FramesDoc | undefined; undo(now: FramesDoc): FramesDoc | undefined; redo(now: FramesDoc): FramesDoc | undefined; clear(): void }
interface Doors {
  history: Past;
  /** Stores a document; it settles once the store has read what the server has now. */
  save: (d: FramesDoc) => Promise<unknown>;
  /** The server said no: what it had before is back. */
  refused: (e: unknown) => void;
  /** Something changed: whoever shows it draws again. */
  told: () => void;
}

export const SAVE_AFTER_MS = 700, RETRY_MS = 5000;
const same = (a: FramesDoc, b: FramesDoc) => JSON.stringify(a) === JSON.stringify(b);
/** Refused for good, against not reached: the second is tried again. */
const isRefusal = (e: unknown) => { const s = (e as { status?: number } | null)?.status; return typeof s === "number" && s >= 400 && s < 500; };

/**
 * The frames of one photo while they are edited: a change counts at once and is saved a moment after the last one.
 * Photos have no edit lock. What somebody else stored meanwhile is taken over as soon as nothing is on its way from
 * here; the history then starts afresh, since a step back would undo the other's change too.
 */
export class FramesDraft {
  doc: FramesDoc;
  state: SavedState = "saved";
  private stored: FramesDoc;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private saving = 0;
  private under: Promise<unknown> = Promise.resolve();
  private doors: Doors;
  constructor(stored: FramesDoc, doors: Doors) { this.doc = this.stored = stored; this.doors = doors; }

  get canUndo() { return this.doors.history.canUndo; }
  get canRedo() { return this.doors.history.canRedo; }

  /** What the store has: taken over unless something from here is newer. Answers whether it changed what is shown. */
  adopt(stored: FramesDoc): boolean {
    this.stored = stored;
    if (this.timer || this.saving || same(stored, this.doc)) return false;
    this.doc = stored; this.doors.history.clear();
    return true;
  }
  change(fn: (d: FramesDoc) => FramesDoc) {
    const next = fn(this.doc);
    if (same(next, this.doc)) return;
    this.doors.history.record(this.doc);
    this.show(next);
  }
  /** One step of the history from `begin` to `end`; `cancel` takes it back. */
  readonly steps = { begin: () => this.doors.history.begin(), end: () => { this.doors.history.end(); this.doors.told(); }, cancel: () => this.show(this.doors.history.cancel()) };
  undo() { this.show(this.doors.history.undo(this.doc)); }
  redo() { this.show(this.doors.history.redo(this.doc)); }
  /** Saves what waits now, since the page is going away; settles once every save has. */
  async flush(): Promise<void> {
    if (this.timer) this.under = Promise.all([this.under, this.store()]);
    await this.under;
  }

  private show(to: FramesDoc | undefined) {
    if (!to) return;
    this.doc = to; this.state = "changed";
    this.wait(SAVE_AFTER_MS);
    this.doors.told();
  }
  private wait(ms: number) { if (this.timer) clearTimeout(this.timer); this.timer = setTimeout(() => { this.under = Promise.all([this.under, this.store()]); }, ms); }
  private async store() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null; this.saving++; this.state = "saving";
    this.doors.told();
    let failed: unknown = null;
    try { await this.doors.save(this.doc); } catch (e) { failed = e ?? new Error("not saved"); }
    this.saving--;
    if (failed && isRefusal(failed)) {
      if (this.timer) { clearTimeout(this.timer); this.timer = null; }
      this.doc = this.stored; this.state = "saved"; this.doors.history.clear();
      this.doors.refused(failed);
    } else if (failed) { this.state = "unsaved"; if (!this.timer) this.wait(RETRY_MS); }
    else this.state = this.timer ? "changed" : this.saving ? "saving" : "saved";
    this.doors.told();
  }
}
