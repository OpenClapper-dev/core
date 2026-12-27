// Letting a file's edit lock go when its window closes (docs/features/sketch.md, "The lock, editing and watching"),
// so the same person can open the file again at once. A lock can be on its way to a window that is already gone: asked
// for as the window opened, answered after it closed. Nobody renews or lets go of such a lock, so the file reads
// "Editing in another window of yours" for its 60 s. So every lock is let go after what was under way has ended, and
// the next window waits for that; across a reload the tokens of the page before are kept in the tab and let go first.
const KEY = "openclapper.locks-left";
/** Nobody waits longer than this for a window that closes, in ms. */
const PATIENCE = 6000;

type Release = (id: string, holder: string) => Promise<unknown>;
type Kept = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const quiet = (p: Promise<unknown>) => p.then(() => undefined, () => undefined);

/** A page says that it goes away (`pagehide`) only once it has loaded: a lock asked for before that could be left behind silently. Not longer than this, though, in ms. */
const LOADING = 1500;
export const pageShown = (win: Window): Promise<unknown> => win.document.readyState === "complete" ? Promise.resolve()
  : new Promise<void>((r) => { win.addEventListener("load", () => win.setTimeout(r), { once: true }); win.setTimeout(r, LOADING); });

export class LocksLeft {
  private going = new Map<string, Promise<void>>();
  private release: Release; private store: Kept; private patience: number; private shown: () => Promise<unknown>;
  constructor(release: Release, store: Kept, { patience = PATIENCE, shown = () => Promise.resolve() }: { patience?: number; shown?: () => Promise<unknown> } = {}) { this.release = release; this.store = store; this.patience = patience; this.shown = shown; }

  /** The window closes, the page stays: the lock goes once `first` (a lock asked for, the last save) has ended. */
  close(id: string, holder: string, first: () => Promise<unknown>): Promise<void> {
    const all: Promise<void> = Promise.all([this.going.get(id), quiet(first()).then(() => quiet(this.release(id, holder)))]).then(() => { if (this.going.get(id) === all) this.going.delete(id); });
    this.going.set(id, all);
    return all;
  }
  /** The page goes away: nothing can be waited for, so the token is also left for the page that comes after it in this tab. */
  leave(id: string, holder: string) {
    void quiet(this.release(id, holder));
    this.write([...this.read(), [id, holder]]);
  }
  /** Before a window asks for a file's lock: whatever this tab still had of it is gone afterwards. */
  async free(id: string): Promise<void> {
    const left = this.read(), mine = left.filter(([f]) => f === id);
    if (mine.length) this.write(left.filter(([f]) => f !== id));
    const all = Promise.all([this.shown(), this.going.get(id), ...mine.map(([, h]) => quiet(this.release(id, h)))]);
    await Promise.race([all, new Promise((r) => setTimeout(r, this.patience))]);
  }
  /** Once the lock of a window that has just closed is let go, however long its last save takes: whoever takes the page away waits for this. */
  gone(id: string): Promise<void> { return this.going.get(id) ?? Promise.resolve(); }
  /** The page came back as it was (the browser had kept it): its tokens are in use again. */
  back() { this.write([]); }

  private read(): [string, string][] { try { const v = JSON.parse(this.store.getItem(KEY) ?? "[]") as unknown; return Array.isArray(v) ? (v as [string, string][]) : []; } catch { return []; } }
  private write(v: [string, string][]) { try { if (v.length) this.store.setItem(KEY, JSON.stringify(v)); else this.store.removeItem(KEY); } catch { /* no storage: the lock runs out by itself */ } }
}
