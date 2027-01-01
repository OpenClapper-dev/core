// The edit lock of a file as a window holds it (docs/features/sketch.md, "The lock, editing and watching"): one
// lock per file, whichever window edits it. The window takes it when it opens and on Edit, renews it while it
// edits, lets it go on Stop editing and when it closes. A window that does not hold it watches: it reads the file
// again every few seconds and says who edits; in a project set to realtime it gets every change at once through
// the file's live room instead (live.ts). Used by the timeline, the shot and the board; the sketch keeps its own
// copy with its base photo and its renders.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import * as api from "./api";
import type { FileRec } from "./api";
import type { Draft } from "@openclapper/draw";
import { toastError } from "./hosts";
import { anyShown, main } from "./pages";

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
  /** Whether this window holds the lock right now (for saves made outside a render). */
  held: () => boolean;
  /** Take the lock (Edit); starts from the file as the server has it. */
  edit: () => Promise<void>;
  /** Take it from another window of this person (#556): that window becomes a viewer and loses what it had not saved. */
  takeOver: () => Promise<void>;
  /** Let it go (Stop editing); `flush` saves what is pending first. */
  stop: (flush?: () => Promise<void>) => Promise<void>;
  /** A save was refused with 423: someone else has it now. */
  lost: () => void;
  /** The editor hands its state to the watchers (realtime projects only; at most every 150 ms, the last one always). */
  send: (doc: () => LiveDoc) => void;
  /** The stroke or box being drawn, as it grows (null when it ends), for the watchers of a drawing. */
  sendDraft: (d: Draft | null) => void;
  /** Whether the live room is connected. */
  live: boolean;
}

/**
 * Holds the lock of `file` for this window. `onFresh` gets the file as the server has it when this window starts
 * editing and, while it watches, whenever the file changed; `leave` saves what is pending as the window closes, and
 * the lock is let go when that has ended (lockLeft.ts).
 */
export function useEditLock(file: FileRec, nameOf: (userId: string) => string, onFresh: (f: FileRec) => void, leave?: () => unknown, opts: { realtime?: boolean; onRemote?: (d: LiveDoc) => void; onDraft?: (d: Draft | null) => void; off?: boolean } = {}): EditLock {
  const holder = useMemo(() => `w${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`, []);
  const [editing, setEditing] = useState(false);
  // Who it is, by id: their name may be read only after the lock was.
  const [by, setBy] = useState<string | null>(null);
  // When the shown lock ends (null: not known): a viewer reads it again then, so a missed message cannot keep it stale (#556).
  const [until, setUntil] = useState<string | null>(null);
  const held = useRef(false);
  /** The lock being asked for, and whether the window is closed: then nothing takes it any more. */
  const asking = useRef<Promise<unknown> | null>(null), closed = useRef(false);
  const seen = useRef(file.updated_at);
  const fresh = useRef(onFresh);
  fresh.current = onFresh;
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

  const reread = async (always: boolean) => {
    const f = (await api.get<{ file: FileRec }>(`/api/files/${file.id}`)).file;
    if (!held.current) { setBy(f.lock?.by ?? null); setUntil(f.lock?.until ?? null); }
    if (always || f.updated_at !== seen.current) { seen.current = f.updated_at; fresh.current(f); }
  };
  const take = async (takeOver = false) => {
    if (closed.current) return;
    try {
      const ask = api.takeLock(file.id, holder, takeOver);
      asking.current = ask;
      // Without an answer (the page went away, the connection dropped) the server may have given it all the same.
      const answered = () => { if (asking.current === ask) asking.current = null; };
      const r = await ask.catch((e: unknown) => { if (e instanceof api.ApiError && e.status) answered(); throw e; });
      answered();
      if (closed.current) return;
      const was = held.current;
      held.current = r.ok;
      if (r.ok && was && sock.current?.readyState === WebSocket.OPEN) sock.current.send(JSON.stringify({ type: "held" }));
      setEditing(r.ok);
      setBy(r.ok ? null : r.lock.by ?? "");
      setUntil(r.ok ? null : r.lock.until);
      if (r.ok && !was) await reread(true);
    } catch (e) { toastError(e); }
  };
  useEffect(() => {
    // A file that is not edited under a lock (a set, a location): this window simply edits.
    if (opts.off) { held.current = true; setEditing(true); return; }
    closed.current = false;
    void api.locksLeft.free(file.id).then(() => take());
    const renew = setInterval(() => { if (held.current) void take(); }, RENEW_MS);
    // (Editors renew; a window open somewhere keeps its lock as long as it is open: "Take over" ends that, #556.)
    const look = setInterval(() => { if (!held.current && !liveRef.current && anyShown()) void reread(false).catch(() => {}); }, LOOK_MS);
    const gone = () => { leaving.current?.(); if (held.current || asking.current) api.locksLeft.leave(file.id, holder); };
    main.addEventListener("pagehide", gone);
    return () => {
      clearInterval(renew); clearInterval(look); main.removeEventListener("pagehide", gone);
      const last = leaving.current?.(), asked = asking.current;
      closed.current = true;
      if (held.current || asked) void api.locksLeft.close(file.id, holder, () => Promise.allSettled([last, asked]));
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
      s.onopen = () => { setLive(true); if (!held.current) void reread(false).catch(() => {}); };
      s.onmessage = (e) => {
        let m: { type?: string; body?: Record<string, unknown>; partial?: boolean; refs?: LiveDoc["refs"]; by?: string | null; until?: string; holder?: string; draft?: Draft | null };
        try { m = JSON.parse(String(e.data)) as typeof m; } catch { return; }
        // Another window of this person took the lock over: this one watches from now on.
        if (held.current) { if (m.type === "editor" && m.holder && m.holder !== holder) { held.current = false; setEditing(false); setBy(m.by ?? null); setUntil(m.until ?? null); } return; }
        if (m.type === "doc" && m.body) { if (realtime.current) { remote.current?.({ body: m.body, refs: m.refs, partial: m.partial }); drawing.current?.(null); } }
        else if (m.type === "draft") { if (realtime.current) drawing.current?.(m.draft ?? null); }
        else if (m.type === "saved") void reread(false).catch(() => {});
        // Let go or run out: free to edit now, and the last save is read.
        else if (m.type === "editor") { setBy(m.by ?? null); setUntil(m.until ?? null); if (!m.by) { drawing.current?.(null); void reread(false).catch(() => {}); } }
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
    const t = setTimeout(() => void reread(false).catch(() => {}), wait);
    return () => clearTimeout(t);
  }, [opts.off, editing, by, until]);
  const queue = () => {
    const st = sending.current;
    if (st.timer) return;
    st.timer = setTimeout(() => {
      st.timer = null; st.at = Date.now();
      const s = sock.current, { doc: d, draft } = st;
      st.doc = null; st.draft = undefined;
      if (!s || s.readyState !== WebSocket.OPEN || !held.current) return;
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
    held: () => held.current,
    edit: () => take(),
    takeOver: () => take(true),
    stop: async (flush) => {
      if (flush) await flush();
      held.current = false;
      await api.releaseLock(file.id, holder);
      setEditing(false); setBy(null);
    },
    lost: () => { held.current = false; setEditing(false); void take(); },
  };
}

