// A progression or a timeline as a window edits it (docs/features/timeline.md): changed at once, saved a moment later,
// with the history for undo and redo and, once it rests, its picture. A timeline is saved under its own lock, a
// progression under its shot's; whoever does not hold it follows the file.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { SavedState } from "@openclapper/design";
import { History, type Steps } from "@openclapper/draw";
import { hasClips, tracksOf, tracksRefs, type TracksBody } from "@openclapper/model";
import * as api from "../api";
import type { FileRec } from "../api";
import { isBehind } from "../composition/follow";
import { registerRedraw } from "../composition/pictures";
import * as store from "../files";
import { toastError } from "../hosts";
import type { Change } from "../editSession";
import type { EditLock } from "../lock";
import { renderTracks } from "./render";
import { looksOf, seenOn, worldOf, type World } from "./shown";
import { placeRoot } from "../place";

const changeOf = (b: TracksBody): Change => ({ body: b, refs: tracksRefs(b) as { kind: string; to: string }[] });
const SAVE_AFTER_MS = 600, PICTURE_AFTER_MS = 2000;
/** The longer side of the picture and of its thumbnail, in px. */
const LONG = { render: 1920, thumbnail: 400 } as const;

/** Draws and stores the picture of a progression or a timeline and its thumbnail. */
async function storeStage(id: string, page: Document, b: TracksBody, world: World, holder: string) { for (const part of ["render", "thumbnail"] as const) await api.putRender(id, part, await renderTracks(page, b, world, LONG[part]), holder); }
// A composition on its stage changed while nobody edits it (#616): its pictures are drawn anew.
for (const type of ["progression", "timeline"]) registerRedraw(type, async (f, files, page) => { const b = tracksOf(f.body); if (hasClips(b)) await storeStage(f.id, page, b, worldOf([...files.values()], files), ""); });

export interface TracksDoc {
  body: TracksBody;
  /** The newest body, also between two draws. */
  now: () => TracksBody;
  /** A change; what comes between `steps.begin` and `end` is one step of the history. */
  change: (fn: (b: TracksBody) => TracksBody) => void;
  /** A change that is a step of its own. */
  command: (fn: (b: TracksBody) => TracksBody) => void;
  steps: Steps;
  undo: { can: boolean; run: () => void }; redo: { can: boolean; run: () => void };
  saved: SavedState;
  /** Saves what waits, its picture too; settles once everything has. */
  flush: () => Promise<unknown>;
  /** The document as someone else has it now (its live room, or on starting to edit). */
  show: (body: unknown) => void;
  /** What a save sends. */
  mine: () => Change;
  /** The document it is edited in: its picture is drawn there. */
  page: { current: Document | null };
}

/** `lock`: whose holder may save; `send`: tells the live room. Without a file there is nothing to edit. */
export function useTracksDoc(f: FileRec | undefined, projectId: string, world: World, lock: { current: EditLock | null }, editing: boolean, send?: (b: TracksBody) => void): TracksDoc {
  const [st, set] = useState({ id: f?.id, body: tracksOf(f?.body) });
  const latest = useRef(st), /** The one that was shown before, as it was left. */ left = useRef(st), hist = useRef(new History<TracksBody>()), [, tick] = useState(0);
  // Another progression of the shot was opened: it starts with its own history.
  if (latest.current.id !== f?.id) { left.current = latest.current; latest.current = { id: f?.id, body: tracksOf(f?.body) }; hist.current = new History<TracksBody>(); }
  const body = latest.current.body, history = hist.current;
  const [saved, setSaved] = useState<SavedState>("saved");
  const page = useRef<Document | null>(null), seen = useRef(world), waits = useRef<{ save?: ReturnType<typeof setTimeout>; picture?: ReturnType<typeof setTimeout> }>({}), under = useRef<Promise<unknown>>(Promise.resolve()), busy = useRef(0);
  seen.current = world;
  const put = (id: string | undefined, b: TracksBody) => { latest.current = { id, body: b }; set(latest.current); };
  const failed = (e: unknown) => { if (e instanceof api.ApiError && e.status === 423) lock.current?.lost(); else toastError(e); };
  /** One save or picture after the other, of the file as it is when its turn was asked for. */
  const inTurn = (fn: () => Promise<void>) => { busy.current++; return (under.current = (api.goingAway() ? Promise.resolve() : under.current).then(fn).finally(() => { busy.current--; })); };
  const save = (of = latest.current) => {
    clearTimeout(waits.current.save); waits.current.save = undefined;
    const { id, body: b } = of, l = lock.current;
    return inTurn(async () => {
      if (!id || !l?.held()) return;
      setSaved("saving");
      try {
        await l.save(id, changeOf(b));
        setSaved(waits.current.save ? "changed" : "saved");
        const inside = seen.current.files.get(id)?.internal_of;
        await store.loadFiles(placeRoot(projectId), [id, ...(inside ? [inside] : [])]);
      } catch (e) { setSaved("unsaved"); toastError(e); }
    });
  };
  const picture = (of = latest.current) => {
    clearTimeout(waits.current.picture); waits.current.picture = undefined;
    const { id, body: b } = of, l = lock.current;
    return inTurn(async () => {
      if (!id || !l?.held() || !hasClips(b)) return;
      try {
        await storeStage(id, page.current ?? document, b, seen.current, l.holder);
        await store.loadFiles(placeRoot(projectId), [id]);
      } catch (e) { failed(e); }
    });
  };
  const soon = (what: "save" | "picture", ms: number, fn: () => unknown) => { clearTimeout(waits.current[what]); waits.current[what] = setTimeout(fn, ms); };
  const flush = (of = latest.current) => { if (waits.current.save) void save(of); if (waits.current.picture) void picture(of); return under.current; };
  const lastOf = (id: string | undefined) => (latest.current.id === id || left.current.id !== id ? latest.current : left.current);
  // Before another one is shown, or the window closes: what waits goes out for the file it belongs to.
  useEffect(() => { const id = f?.id; return () => { void flush(lastOf(id)); }; }, [f?.id]);
  // A progression is saved under its shot's lock, which looks at it too; until what waits for it has gone out.
  useEffect(() => {
    if (!f?.internal_of) return;
    const id = f.id;
    const end = lock.current?.attach({ mine: () => changeOf(lastOf(id).body), fresh: (x) => { if (latest.current.id === id) shown.current(x.body); else if (left.current.id === id) left.current = { id, body: tracksOf(x.body) }; } }, f);
    return () => { void under.current.then(end, end); };
  }, [f?.id]);
  // Changed elsewhere (the server's answer to a save included), while nothing of this window's waits.
  useEffect(() => { if (f && !waits.current.save && !busy.current && latest.current.id === f.id) { put(f.id, tracksOf(f.body)); lock.current?.noted(f); } }, [f?.updated_at]);

  const write = (b: TracksBody) => {
    put(f?.id, b); setSaved("changed");
    soon("save", SAVE_AFTER_MS, () => save()); soon("picture", PICTURE_AFTER_MS, () => picture());
    send?.(b);
  };
  const can = () => !!f && !!lock.current?.held();
  const change = (fn: (b: TracksBody) => TracksBody) => { const was = latest.current.body, b = can() ? fn(was) : was; if (b !== was) { history.record(was); write(b); tick((n) => n + 1); } };
  const jump = (to: TracksBody | undefined) => { if (to && can()) { write(to); tick((n) => n + 1); } };
  const steps: Steps = { begin: () => history.begin(), end: () => history.end(), cancel: () => jump(history.cancel()) };

  // What its files look like changed (a sketch was saved elsewhere, a shot's progression), or its picture was left behind
  // while nobody edited: it is drawn again.
  const looks = useMemo(() => looksOf(body, world), [body, world]);
  const drawn = useRef<{ id?: string; looks: string } | null>(null);
  useEffect(() => {
    const was = drawn.current, other = was?.id === f?.id && was?.looks !== looks;
    drawn.current = { id: f?.id, looks };
    if (!editing || !f || !hasClips(latest.current.body)) return;
    const newer = (at: string | null | undefined) => !!at && !!f.rendered_at && at > f.rendered_at;
    if (!f.rendered_at || other || newer(f.updated_at) || isBehind(f, world.files) || seenOn(latest.current.body, world).some((x) => newer(x.updated_at))) soon("picture", PICTURE_AFTER_MS, () => picture());
  }, [editing, looks, f?.id]);

  const show = (b: unknown) => { if (f) { clearTimeout(waits.current.save); waits.current.save = undefined; history.clear(); put(f.id, tracksOf(b)); setSaved("saved"); } };
  const shown = useRef(show);
  shown.current = show;
  return {
    body, now: () => latest.current.body, change, command: (fn) => { steps.begin(); change(fn); steps.end(); }, steps,
    undo: { can: history.canUndo, run: () => jump(can() ? history.undo(latest.current.body) : undefined) }, redo: { can: history.canRedo, run: () => jump(can() ? history.redo(latest.current.body) : undefined) },
    saved, flush: () => flush(), page, show, mine: () => changeOf(latest.current.body),
  };
}
