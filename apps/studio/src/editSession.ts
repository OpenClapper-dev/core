// What a window edits under a file's edit lock, and the rule that an old state never goes over a newer one (#775,
// docs/features/sketch.md, "The lock, editing and watching"). A lock holds 60 s without a renewal. A window that was cut
// off for longer (a laptop asleep, no network) gets it again with the same token, but somebody may have edited in between:
// the server says whether the lock was held all along (`renewed`), and where it was not, the files are read again before
// anything is saved. What the window had not saved by then, or when the lock is somebody else's, is handed to `unsaved`.
// No Preact here, so the rules are tested (editSession.test.ts); lock.ts is the window's side.
import type { FileRec } from "./api.ts";

export interface Change { body?: object; refs?: { kind: string; to: string; data?: Record<string, unknown> | null }[] }
export interface Held { by: string | null; until: string }
/** One file edited under the lock: the locked one, or one inside it (a shot's progression). */
export interface Doc {
  /** What a save would send now. */
  mine: () => Change | null;
  /** Shows the file as the server has it. */
  fresh: (f: FileRec) => void;
}
/** What was changed here and is not stored. `saved`: what this window last saved or read, in the same form. */
export interface Unsaved { id: string; change: Change; saved: Change | null }
interface Server {
  /** Takes or renews the lock. `renewed`: it was this window's all along. */
  lock: (takeOver: boolean) => Promise<{ ok: boolean; renewed: boolean; lock: Held }>;
  read: (id: string) => Promise<FileRec>;
  put: (id: string, change: Change) => Promise<FileRec>;
  /** Whether an error is the server's answer that somebody else holds the lock. */
  refuses: (e: unknown) => boolean;
  /** Whether the page is going away: nothing can be asked first any more. */
  leaving: () => boolean;
  now: () => number;
}
interface Window {
  /** Whether this window edits; when it does not, who holds the lock. */
  editing: (on: boolean, lock: Held | null) => void;
  /** Changes that were not saved; `by`: who edits now, null when nobody does and the file was changed meanwhile. */
  unsaved: (what: Unsaved[], by: string | null) => void;
  failed: (e: unknown) => void;
}
interface Entry extends Doc { /** The file as the server had it when this window last read or saved it. */ server: string | null; /** What `mine` was then. */ saved: string | null; /** Raised when what the window shows is replaced: a save asked for before that does not go out. */ turn: number }

/** So long after a renewal was asked for the lock is surely still this window's: of the Worker's 60 s, less what a save may take to arrive. */
export const SURE_MS = 40_000;
const stored = (f: Pick<FileRec, "body" | "refs">) => JSON.stringify([f.body ?? {}, (f.refs ?? []).map((r) => [r.kind, r.to, r.data ?? null])]);
const text = (c: Change | null) => (c ? JSON.stringify(c) : null);

export class EditSession {
  held = false;
  closed = false;
  private at = 0; private savedAt = 0;
  /** Who had it at the last answer that was no. */
  private by: string | null = null;
  /** The lock was not this window's all the time: nothing is saved until the files were read. `start`: it has just begun to edit. */
  private gap = false; private start = false;
  private docs = new Map<string, Entry>();
  private line: Promise<unknown> = Promise.resolve();
  private server: Server; private window: Window;
  constructor(server: Server, window: Window) { this.server = server; this.window = window; }

  /** One after the other: a renewal never looks at a file while this window's own save of it is under way. */
  private inTurn<T>(run: () => Promise<T>): Promise<T> { const out = (this.server.leaving() ? Promise.resolve() : this.line).then(run); this.line = out.catch(() => {}); return out; }

  /** Adds a file; `from`: as the store has it, when it is opened while the window edits already. The answer takes it out again. */
  attach(id: string, doc: Doc, from?: FileRec): () => void {
    const e: Entry = { ...doc, server: null, saved: null, turn: 0 };
    this.docs.set(id, e);
    if (from) this.noted(from);
    return () => { if (this.docs.get(id) === e) this.docs.delete(id); };
  }
  /** The window shows the file as this says it is stored (the store read it again, a checkpoint was restored). */
  noted(f: FileRec) { const e = this.docs.get(f.id); if (e) this.is(e, f); }

  /** Take the lock, or renew it. Whether this window edits afterwards. */
  take(takeOver = false): Promise<boolean> { return this.inTurn(() => this.ask(takeOver)); }
  /** Whether the lock is this window's for certain, without asking. */
  sure(): boolean { return this.held && !this.gap && this.server.now() - this.at < SURE_MS; }
  /** When nobody else can have edited for the last time: a renewal, or a save of this window's. */
  lastHeld(): number { return Math.max(this.at, this.savedAt); }
  /**
   * Saves a file: what it is when its turn comes, or `change`. Asks for the lock first when that may have run out. Null:
   * nothing was saved, because the window shows a newer state now or does not edit any more; the changes went to `unsaved`.
   */
  save(id: string, change?: Change): Promise<FileRec | null> {
    const e = this.docs.get(id), turn = e?.turn;
    return this.inTurn(async () => {
      if (!this.held) return null;
      if (!this.sure() && (this.server.leaving() || !(await this.ask()))) return null;
      if (e?.turn !== turn) return null;
      const c = change ?? e?.mine();
      if (!c) return null;
      try {
        const f = await this.server.put(id, c);
        this.savedAt = this.server.now();
        if (e) { e.server = stored(f); e.saved = text(c); }
        return f;
      } catch (x) { if (!this.server.refuses(x)) throw x; await this.refused(); return null; }
    });
  }
  /** Something else than a save was refused because of the lock (a picture). */
  lost() { void this.inTurn(() => this.refused()); }
  /** Another window of this person took the lock. */
  taken(lock: Held) { if (this.held) void this.end(lock); }

  private unsaved(): Unsaved[] {
    return [...this.docs].flatMap(([id, e]) => { const change = e.mine(); return change && e.saved !== null && text(change) !== e.saved ? [{ id, change, saved: JSON.parse(e.saved) as Change }] : []; });
  }
  private async ask(takeOver = false): Promise<boolean> {
    const was = this.held;
    // A window that is closing asks for its last save; one that has closed takes no lock any more.
    if (this.closed && !was) return false;
    const at = this.server.now(), r = await this.server.lock(takeOver);
    // Closed, or taken by another window, while it was asked for.
    if (was ? !this.held : this.closed) return false;
    this.by = r.ok ? null : r.lock.by;
    if (!r.ok) { if (was) await this.end(r.lock); else this.window.editing(false, r.lock); return false; }
    this.at = at; this.held = true;
    if (!was) this.start = true;
    if (!was || !r.renewed) this.gap = true;
    this.window.editing(true, null);
    if (this.gap) await this.catchUp();
    return this.held;
  }
  /** Reads the files: one that was changed meanwhile, and each when the window begins to edit, is shown as it is stored. */
  private async catchUp() {
    const ids = [...this.docs.keys()], now = await Promise.all(ids.map((id) => this.server.read(id)));
    if (!this.held) return;
    const lost = this.start ? [] : this.unsaved(), told: Unsaved[] = [];
    for (const f of now) {
      const e = this.docs.get(f.id);
      if (!e || (!this.start && stored(f) === e.server)) continue;
      told.push(...lost.filter((x) => x.id === f.id));
      this.show(e, f);
    }
    this.gap = this.start = false;
    if (told.length) this.window.unsaved(told, null);
  }
  private show(e: Entry, f: FileRec) { e.turn++; e.fresh(f); this.is(e, f); }
  private is(e: Entry, f: FileRec) { e.server = stored(f); e.saved = text(e.mine()); }
  /** This window only watches from now on; the answer is what it had not saved. */
  private drop(lock: Held | null): Unsaved[] {
    const lost = this.unsaved();
    this.held = this.gap = this.start = false;
    for (const e of this.docs.values()) e.turn++;
    this.window.editing(false, lock);
    return lost;
  }
  /** What is stored takes the place of what this window had; that was handed over before. */
  private async showStored() {
    try { await Promise.all([...this.docs].map(async ([id, e]) => { const f = await this.server.read(id); if (!this.held && !this.closed) this.show(e, f); })); } catch (x) { this.window.failed(x); }
  }
  private end(lock: Held): Promise<void> {
    const lost = this.drop(lock);
    if (lost.length) this.window.unsaved(lost, lock.by);
    return this.showStored();
  }
  /** The server says that somebody else edits. Asked once more, it says who; or the lock is free again, and this window goes on from what is stored. */
  private async refused() {
    if (!this.held) return;
    const lost = this.drop(null);
    this.by = null;
    try { await this.ask(); } catch (x) { this.window.failed(x); }
    if (lost.length) this.window.unsaved(lost, this.held ? null : this.by);
    if (!this.held) await this.showStored();
  }
}
