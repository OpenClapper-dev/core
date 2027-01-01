// The edit lock of a file as a window holds it (docs/features/sketch.md, "The lock, editing and watching"): one
// lock per file, whichever window edits it. The window takes it when it opens and on Edit, renews it while it
// edits, lets it go on Stop editing and when it closes. A window that does not hold it watches: it reads the file
// again every few seconds and says who edits; in a project set to realtime it gets every change at once through
// the file's live room instead (live.ts). Every save goes through it, so that none goes over newer work (editSession.ts).
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import * as api from "./api";
import type { FileRec } from "./api";
import type { Draft } from "@openclapper/draw";
import { EditSession, type Change, type Doc } from "./editSession";
import { saveFile } from "./files";
import { toastError } from "./hosts";
import { anyShown, main } from "./pages";
import { tellUnsaved } from "./unsaved";
import { getUser } from "./user";

const RENEW_MS = 20_000;
/** How long a lock holds without a renewal (the Worker's LOCK_MS). */
const LOCK_MS = 60_000;
const LOOK_MS = 5_000;
const SEND_MS = 150;
const MAX_SEND = 1_000_000;
/** What goes through the live room: the file's body and, for a file whose lists are references, the references. */
export interface LiveDoc { body: Record<string, unknown>; /** Its editor does not see all of it and sent it without the rest (#748): what is shown of that here stays. */ partial?: boolean; refs?: { kind: string; to: string; data?: Record<string, unknown> | null }[] }

export interface EditLock {
  /** This window's token for the lock. */
  holder: string;
  /** Whether this window edits. */
  editing: boolean;
  /** Who edits when this window does not (a name), or null. */
  by: string | null;
  /** Whether this window holds the lock right now (for changes made outside a render). */
  held: () => boolean;
  /**
   * The one way a file edited under the lock is saved: as it is when its turn comes (`mine`), or a file inside it with its
   * `change`. Null when nothing was saved: this window does not edit any more, or shows a newer state; the person was told.
   */
  save: (id?: string, change?: Change) => Promise<FileRec | null>;
  /** Whether a save that cannot ask first (the page goes away) still goes out. */
  sure: () => boolean;
  /** When this window certainly held the lock last. */
  lastHeld: () => Date;
  /** A file inside this one is edited here too (a shot's progression), `from` as the store has it; the answer ends that. */
  attach: (doc: Doc, from: FileRec) => () => void;
  /** The window shows the file as this says it is stored, without having saved or read it through the lock. */
  noted: (f: FileRec) => void;
  /** Take the lock (Edit); starts from the file as the server has it. */
  edit: () => Promise<void>;
  /** Take it from another window of this person (#556): that window becomes a viewer and offers what it had not saved. */
  takeOver: () => Promise<void>;
  /** Let it go (Stop editing); `flush` saves what is pending first. */
  stop: (flush?: () => Promise<void>) => Promise<void>;
  /** A picture was refused with 423: someone else has it now. */
  lost: () => void;
  /** The editor hands its state to the watchers (realtime projects only; at most every 150 ms, the last one always). */
  send: (doc: () => LiveDoc) => void;
  /** The stroke or box being drawn, as it grows (null when it ends), for the watchers of a drawing. */
  sendDraft: (d: Draft | null) => void;
  /** Whether the live room is connected. */
  live: boolean;
}

/**
 * Holds the lock of `file` for this window. `mine` is what a save of it sends. `onFresh` gets the file as the server has it when this window starts
 * editing and, while it watches, whenever the file changed; `leave` saves what is pending as the window closes, and
 * the lock is let go when that has ended (lockLeft.ts).
 */
export function useEditLock(file: FileRec, nameOf: (userId: string) => string, mine: () => Change | null, onFresh: (f: FileRec) => void, leave?: () => unknown, opts: { realtime?: boolean; onRemote?: (d: LiveDoc) => void; onDraft?: (d: Draft | null) => void; off?: boolean } = {}): EditLock {
  const holder = useMemo(() => `w${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`, []);
  const [editing, setEditing] = useState(false);
  // Who it is, by id: their name may be read only after the lock was.
  const [by, setBy] = useState<string | null>(null);
  // When the shown lock ends (null: not known): a viewer reads it again then, so a missed message cannot keep it stale (#556).
  const [until, setUntil] = useState<string | null>(null);
  /** The lock being asked for. */
  const asking = useRef<Promise<unknown> | null>(null);
  const seen = useRef(file.updated_at);
  const now = useRef({ file, nameOf, mine, onFresh });
  now.current = { file, nameOf, mine, onFresh };
  const leaving = useRef(leave);
  leaving.current = leave;
  const remote = useRef(opts.onRemote);
  remote.current = opts.onRemote;
  const drawing = useRef(opts.onDraft);
  drawing.current = opts.onDraft;
  const sock = useRef<WebSocket | null>(null);
  const [live, setLive] = useState(false);
  const liveRef = useRef(false);
  liveRef.current = live;
  const sending = useRef<{ at: number; timer: ReturnType<typeof setTimeout> | null; doc: (() => LiveDoc) | null; draft?: Draft | null }>({ at: 0, timer: null, doc: null });

  const session = useMemo(() => {
    const s = new EditSession({
      lock: async (takeOver) => {
        const ask = api.takeLock(file.id, holder, takeOver);
        asking.current = ask;
        // Without an answer (the page went away, the connection dropped) the server may have given it all the same.
        const answered = () => { if (asking.current === ask) asking.current = null; };
        const r = await ask.catch((e: unknown) => { if (e instanceof api.ApiError && e.status) answered(); throw e; });
        answered();
        if (r.ok && r.renewed && sock.current?.readyState === WebSocket.OPEN) sock.current.send(JSON.stringify({ type: "held" }));
        return r;
      },
      read: api.fetchFile, put: (id, change) => saveFile(id, change, holder), refuses: (e) => e instanceof api.ApiError && e.status === 423, leaving: api.goingAway, now: Date.now,
    }, {
      editing: (on, lock) => { setEditing(on); setBy(on || !lock ? null : lock.by ?? ""); setUntil(on ? null : lock?.until ?? null); },
      unsaved: (what, who) => { const me = getUser(), self = me.status === "signed-in" && me.me.user.id === who; tellUnsaved(now.current.file, what, who === null ? null : now.current.nameOf(who), self); },
      failed: toastError,
    });
    s.attach(file.id, { mine: () => now.current.mine(), fresh: (f) => { seen.current = f.updated_at; now.current.onFresh(f); } });
    return s;
  }, [file.id]);
  /** A look of a window that watches. */
  const reread = async () => {
    const f = await api.fetchFile(file.id);
    if (session.held) return;
    setBy(f.lock?.by ?? null); setUntil(f.lock?.until ?? null);
    if (f.updated_at !== seen.current) { seen.current = f.updated_at; now.current.onFresh(f); }
  };
  const take = async (takeOver = false) => { try { await session.take(takeOver); } catch (e) { toastError(e); } };
  useEffect(() => {
    // A file that is not edited under a lock (a set, a location): this window simply edits.
    if (opts.off) { session.held = true; setEditing(true); return; }
    session.closed = false;
    void api.locksLeft.free(file.id).then(() => take());
    const renew = setInterval(() => { if (session.held) void take(); }, RENEW_MS);
    // (Editors renew; a window open somewhere keeps its lock as long as it is open: "Take over" ends that, #556.)
    const look = setInterval(() => { if (!session.held && !liveRef.current && anyShown()) void reread().catch(() => {}); }, LOOK_MS);
    const gone = () => { leaving.current?.(); if (session.held || asking.current) api.locksLeft.leave(file.id, holder); };
    main.addEventListener("pagehide", gone);
    return () => {
      clearInterval(renew); clearInterval(look); main.removeEventListener("pagehide", gone);
      const last = leaving.current?.(), asked = asking.current;
      session.closed = true;
      if (session.held || asked) void api.locksLeft.close(file.id, holder, () => Promise.allSettled([last, asked]));
    };
  }, [file.id]);

  // The live room: opened again when this window starts or stops editing (its role changes), and after a drop. In every
  // project, so who edits is never stale (#426); the content itself streams only in a realtime project.
  const realtime = useRef(opts.realtime);
  realtime.current = opts.realtime;
  useEffect(() => {
    if (opts.off) return;
    let ws: WebSocket | null = null, done = false, retry: ReturnType<typeof setTimeout> | undefined;
    const open = () => {
      const s = new WebSocket(`${location.origin.replace(/^http/, "ws")}/api/files/${file.id}/live?holder=${holder}`);
      ws = s; sock.current = s;
      s.onopen = () => { setLive(true); if (!session.held) void reread().catch(() => {}); };
      s.onmessage = (e) => {
        let m: { type?: string; body?: Record<string, unknown>; partial?: boolean; refs?: LiveDoc["refs"]; by?: string | null; until?: string; holder?: string; draft?: Draft | null };
        try { m = JSON.parse(String(e.data)) as typeof m; } catch { return; }
        // Another window of this person took the lock over: this one watches from now on.
        if (session.held) { if (m.type === "editor" && m.holder && m.holder !== holder) session.taken({ by: m.by ?? null, until: m.until ?? "" }); return; }
        if (m.type === "doc" && m.body) { if (realtime.current) { remote.current?.({ body: m.body, refs: m.refs, partial: m.partial }); drawing.current?.(null); } }
        else if (m.type === "draft") { if (realtime.current) drawing.current?.(m.draft ?? null); }
        else if (m.type === "saved") void reread().catch(() => {});
        // Let go or run out: free to edit now, and the last save is read.
        else if (m.type === "editor") { setBy(m.by ?? null); setUntil(m.until ?? null); if (!m.by) { drawing.current?.(null); void reread().catch(() => {}); } }
      };
      s.onclose = () => { if (sock.current === s) { sock.current = null; setLive(false); } if (!done) retry = setTimeout(open, 3000); };
    };
    open();
    return () => { done = true; clearTimeout(retry); if (sock.current === ws) { sock.current = null; setLive(false); } ws?.close(); };
  }, [opts.off, editing, file.id]);
  // Someone is shown editing: read the lock again when it would have run out (or after a lock's time, end unknown).
  useEffect(() => {
    if (opts.off || editing || by === null) return;
    const wait = until ? Math.max(1000, new Date(until).getTime() - Date.now() + 1500) : LOCK_MS + 5000;
    const t = setTimeout(() => void reread().catch(() => {}), wait);
    return () => clearTimeout(t);
  }, [opts.off, editing, by, until]);
  const queue = () => {
    const st = sending.current;
    if (st.timer) return;
    st.timer = setTimeout(() => {
      st.timer = null; st.at = Date.now();
      const s = sock.current, { doc: d, draft } = st;
      st.doc = null; st.draft = undefined;
      if (!s || s.readyState !== WebSocket.OPEN || !session.held) return;
      if (!d) { if (draft !== undefined) s.send(JSON.stringify({ type: "draft", draft })); return; }
      const data = JSON.stringify({ type: "doc", ...d() });
      // Too large to go whole: the watchers read it again after the save.
      s.send(data.length <= MAX_SEND ? data : JSON.stringify({ type: "saved" }));
    }, Math.max(0, SEND_MS - (Date.now() - st.at)));
  };
  const send = (doc: () => LiveDoc) => { if (!realtime.current) return; sending.current.doc = doc; sending.current.draft = undefined; queue(); };
  const sendDraft = (d: Draft | null) => { if (!realtime.current) return; sending.current.draft = d; queue(); };

  return {
    holder, editing, by: by === null ? null : nameOf(by), send, sendDraft, live,
    held: () => session.held, save: (id = file.id, change) => session.save(id, change), sure: () => session.sure(), lastHeld: () => new Date(session.lastHeld()), attach: (doc, from) => session.attach(from.id, doc, from), noted: (f) => session.noted(f),
    edit: () => take(),
    takeOver: () => take(true),
    stop: async (flush) => {
      if (flush) await flush();
      session.held = false;
      await api.releaseLock(file.id, holder);
      setEditing(false); setBy(null);
    },
    lost: () => session.lost(),
  };
}

