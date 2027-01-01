// A script held in a window (docs/features/script.md): its elements, the caret, the history, and saving it a moment after
// the last key. What is typed is on the page at once (surface.ts); everything around it (the scenes, the counts) follows a
// moment later, so its cost is no part of a key press.
import { useEffect, useRef, useState } from "preact/hooks";
import type { SavedState } from "@openclapper/design";
import { History } from "@openclapper/draw";
import { caret, emptyScript, scriptRefs, type Edited, type ScriptBody, type Span } from "@openclapper/model";
import type { FileRec } from "../api";
import * as api from "../api";
import * as store from "../files";
import { toastError } from "../hosts";
import type { EditLock } from "../lock";
import { keepScript } from "./rescue";
import type { ScriptSurface } from "./surface";
import { placeRoot } from "../place";

/** Saved this long after the last change, and while one goes on writing at least this often. */
const SAVE_AFTER_MS = 1200, SAVE_AT_LEAST_MS = 8000;
/** What stands around the text follows a key by this much; while one goes on typing, at least this often. */
const AROUND_MS = 160, AROUND_AT_LEAST_MS = 1000;
/** A script with more elements than this goes to whoever watches once a second instead of with every key: it is sent whole. */
const LARGE = 1200, LARGE_SEND_MS = 1000;

export const bodyOf = (f: { body?: Record<string, unknown> }): ScriptBody => { const b = f.body as Partial<ScriptBody> | undefined; return b?.elements?.length ? (b as ScriptBody) : emptyScript(); };
interface State { body: ScriptBody; sel: Span }
export type ScriptDoc = ReturnType<typeof useScriptDoc>;

export function useScriptDoc(f: FileRec, text: ScriptBody, projectId: string, lockRef: { current: EditLock | null }) {
  const [body, setBody] = useState(text), [saved, setSaved] = useState<SavedState>("saved");
  const now = useRef<State>({ body, sel: caret(0, 0) }), surface = useRef<ScriptSurface | null>(null);
  const hist = useRef<History<State> | null>(null), history = (hist.current ??= new History<State>(300, 700));
  const [, tick] = useState(0);
  const kind = useRef(""), under = useRef<Promise<unknown>>(Promise.resolve()), waits = useRef<{ save?: ReturnType<typeof setTimeout>; since?: number; around?: ReturnType<typeof setTimeout>; aroundSince?: number; send?: ReturnType<typeof setTimeout> }>({});
  useEffect(() => () => { clearTimeout(waits.current.around); clearTimeout(waits.current.send); }, []);

  const around = (atOnce = false) => { 
    const w = waits.current, at = performance.now(), go = () => { w.aroundSince = undefined; setBody(now.current.body); };
    clearTimeout(w.around);
    if (atOnce) go(); else w.around = setTimeout(go, Math.max(0, Math.min(AROUND_MS, (w.aroundSince ??= at) + AROUND_AT_LEAST_MS - at)));
  };
  /** Shows a body that comes from elsewhere: the server's, or that of the window that edits. */
  const show = (b: ScriptBody) => { now.current = { body: b, sel: now.current.sel }; surface.current?.show(b.elements); around(true); };
  const fresh = (x: { body?: Record<string, unknown> }) => { history.clear(); show(bodyOf(x)); };

  const save = (): Promise<unknown> => {
    clearTimeout(waits.current.save); waits.current.save = undefined; waits.current.since = undefined;
    // The page goes away: nothing before it is waited for, and what is too long for that last request, or may meet newer work, stays in this browser.
    const last = api.goingAway(), l = lockRef.current;
    // After a pause in which somebody else may have edited, what they saved since this window held the lock last stays.
    if (last && l?.held() && (!l.sure() || !api.lastSaveFits(JSON.stringify(now.current.body)))) keepScript(localStorage, f.id, now.current.body, l.sure() ? undefined : l.lastHeld());
    return (under.current = (last ? Promise.resolve() : under.current).then(async () => {
      const lock = lockRef.current;
      if (!lock?.held()) return;
      setSaved("saving");
      try {
        await lock.save();
        setSaved(waits.current.save ? "changed" : "saved");
        void store.loadFiles(placeRoot(projectId), [f.id]);
      } catch (e) { setSaved("unsaved"); toastError(e); }
    }));
  };
  /** What a save sends. */
  const mine = () => { const b = now.current.body; return { body: b, refs: scriptRefs(b) as { kind: string; to: string }[] }; };
  const flush = (): Promise<unknown> => (waits.current.save ? save() : under.current);
  const send = () => {
    const go = () => { waits.current.send = undefined; lockRef.current?.send(() => ({ body: now.current.body as unknown as Record<string, unknown> })); };
    if (now.current.body.elements.length <= LARGE) go(); else waits.current.send ??= setTimeout(go, LARGE_SEND_MS);
  };

  const put = (to: State, focus = true) => {
    now.current = to;
    surface.current?.show(to.body.elements);
    if (focus) surface.current?.select(to.sel);
    setSaved("changed");
    const at = Date.now(), since = (waits.current.since ??= at);
    clearTimeout(waits.current.save);
    waits.current.save = setTimeout(() => void save(), Math.max(0, Math.min(SAVE_AFTER_MS, since + SAVE_AT_LEAST_MS - at)));
    send(); around();
  };
  /** A change of the elements. Keys that follow each other in one kind ("type", "delete") are one step of the history. */
  const apply = (d: Edited, how = "", focus = true) => {
    if (!lockRef.current?.held() || (d.elements === now.current.body.elements && !how)) return;
    if (!how || how !== kind.current) history.end();
    kind.current = how;
    history.record({ ...now.current, sel: surface.current?.selection ?? now.current.sel });
    if (!how) history.end();
    put({ body: { ...now.current.body, elements: d.elements }, sel: d.sel }, focus);
    tick((n) => n + 1);
  };
  /** A change of the whole body (the title page, a roll back). `stored`: the server has it already. */
  const change = (b: ScriptBody, stored = false) => {
    if (!lockRef.current?.held()) return;
    history.end(); history.record(now.current); history.end();
    put({ body: b, sel: stored ? caret(0, 0) : now.current.sel }, false);
    if (stored) { clearTimeout(waits.current.save); waits.current.save = undefined; waits.current.since = undefined; setSaved("saved"); }
    around(true);
  };
  const jump = (dir: "undo" | "redo") => {
    if (!lockRef.current?.held()) return;
    const to = history[dir]({ ...now.current, sel: surface.current?.selection ?? now.current.sel });
    kind.current = "";
    if (to) { put(to); around(true); }
  };
  return {
    /** The body as the parts around the text show it; `now` has it to the last key. */
    body, now, surface, saved, apply, change, show, fresh, flush, save, mine,
    /** What stands around the text follows at once: for a change nobody typed (a tag). */
    settle: () => around(true),
    undo: { can: history.canUndo, run: () => jump("undo") }, redo: { can: history.canRedo, run: () => jump("redo") },
  };
}
