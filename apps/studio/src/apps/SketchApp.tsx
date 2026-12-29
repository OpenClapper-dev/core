// The Sketch app (docs/features/sketch.md): one window per sketch. A window that edits holds the edit lock
// (others watch the sketch read-only as it changes), saves every change on its own a moment after it was
// made, uploads the render and thumbnail with each save, and keeps the history for undo and redo. Stop
// editing lets the lock go and keeps the window open as a viewer; Edit takes it again when it is free.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { EmptyState, Spinner, type DockSheets, type Dragged } from "@openclapper/design";
import { placedFiles, sketchRefs, type SketchBody } from "@openclapper/model";
import * as api from "../api";
import type { FileRec } from "../api";
import { History, type Draft, type Steps } from "@openclapper/draw";
import type { BrowserSession } from "../browser";
import { isBehind } from "../composition/follow";
import { registerRedraw } from "../composition/pictures";
import { PLACES, readerIn } from "../composition/read";
import { FilesPanel } from "../FilesPanel";
import { picksIn } from "../picking";
import { SketchEditor } from "../sketch/SketchEditor";
import { baseOf } from "../sketch/base";
import { renderSketch } from "../sketch/render";
import { binFiles, duplicateFile } from "../fileOps";
import { loadFiles, rename, saveFile, useRoot } from "../files";
import { fileCommands } from "../Frame";
import { toastError } from "../hosts";
import { anyShown, main } from "../pages";
import { usePeople } from "../people";
import { setLive, useProjects } from "../projects";
import { useUser } from "../user";
import { StartScreen } from "./StartScreen";
import type { AppProps } from "./registry";

/** What is edited: the body and the base photo under it. */
interface Doc { doc: SketchBody; baseId: string | null }

const SAVE_AFTER_MS = 700;
const RENEW_MS = 20_000;
/** How long a lock holds without a renewal (the Worker's LOCK_MS). */
const LOCK_MS = 60_000;
/** How often a viewer reads the sketch again (the project's "Every 5 seconds" live updates, or while the live socket is down). */
const POLL_MS = 5_000;
/** At most this often the editor sends the sketch, or the stroke being drawn, to the live room. */
const SEND_MS = 120;
/** Larger sketches are not sent whole: viewers read them again after each save. */
const MAX_SEND = 1_000_000;

const NO_FILES: FileRec[] = [];
/** The longer side of the render and of the thumbnail, in px. */
const LONG = { render: 2048, thumbnail: 400 } as const;
// A composition placed in a sketch changed while nobody has the sketch open: its pictures are drawn anew.
registerRedraw("sketch", async (f, files, page) => {
  const body = f.body as unknown as SketchBody, input = { page, body, files, base: baseOf(files.get(f.refs?.find((r) => r.kind === "base")?.to ?? "")) };
  for (const part of ["render", "thumbnail"] as const) await api.putRender(f.id, part, await renderSketch(input, LONG[part]), "");
});

/** A sketch; opened without one, the start screen of the project's sketches (#426). */
export function SketchApp(p: AppProps) {
  return p.win.resource?.type === "sketch" ? <SketchView {...p} /> : <StartScreen winId={p.win.id} projectId={p.projectId} type="sketch" setTitle={p.setTitle} setRoute={p.setRoute} />;
}

function SketchView({ win, projectId, setTitle, setRoute, focused, close }: AppProps) {
  const id = win.resource?.type === "sketch" ? win.resource.id : null;
  const { files, bin } = useRoot({ project: projectId });
  const file = id ? files?.find((f) => f.id === id) : undefined;
  const user = useUser();
  const me = user.status === "signed-in" ? user.me.user : null;
  const project = useProjects().list?.find((p) => p.id === projectId);
  const people = usePeople(project?.workspace_id);
  useEffect(() => { setTitle(file ? file.name : "Sketch"); setRoute(id ?? ""); }, [file?.name, id]);
  if (!files) return <div className="st-center"><Spinner /></div>;
  if (!file || file.deleted_at) return <EmptyState icon="brush" title="This sketch is gone">It was deleted or moved to the recycle bin.</EmptyState>;
  return <Editing key={file.id} live={project?.live} active={focused} file={file} files={files} bin={bin ?? []} close={close} projectId={projectId} me={{ id: me?.id ?? "", name: me?.name ?? me?.email ?? "You" }} nameOf={(u) => (u === me?.id ? "You" : people.get(u) ?? "Someone")} />;
}

export function Editing({ file, files, bin = NO_FILES, projectId, me, nameOf, active, hosted, alone, sheets, live, holderRef, close }: { /** Closes its window, where it has one of its own: its File menu names, copies and deletes the sketch. */ close?: () => void; file: FileRec; files: FileRec[]; /** The recycle bin, where a composition placed in it may be. */ bin?: FileRec[]; projectId: string; me: { id: string; name: string }; nameOf: (u: string) => string; active: boolean; hosted?: boolean; /** Alone in the phone's web view; on a small screen with its panels as `sheets`. */ alone?: boolean; sheets?: DockSheets; live?: api.LiveUpdates; /** Told the lock's token, for what the host saves on this sketch meanwhile (its name). */ holderRef?: { current: string | null } }) {
  // The window's own token for the lock: a second window of the same person is someone else.
  const holder = useMemo(() => `w${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`, []);
  if (holderRef) holderRef.current = holder;
  const [doc, setDoc] = useState<SketchBody>(() => file.body as unknown as SketchBody);
  const [baseId, setBaseId] = useState<string | null>(() => file.refs?.find((r) => r.kind === "base")?.to ?? null);
  // Whether this window edits; when it does not, who does (null: nobody).
  const [editing, setEditing] = useState(false);
  const [lockedBy, setLockedBy] = useState<string | null>(null);
  // When the shown lock ends (null: not known): a viewer reads it again then, so a missed message cannot keep it stale (#556).
  const [lockUntil, setLockUntil] = useState<string | null>(null);
  const [status, setStatus] = useState<"saved" | "waiting" | "saving" | "failed">("saved");
  // A step of the history is the body with its base photo, which is a reference of the file: one without the other could not be saved.
  const hist = useRef<History<Doc> | null>(null);
  const history = (hist.current ??= new History<Doc>());
  const [, tick] = useState(0);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ doc, baseId });
  latest.current = { doc, baseId };
  const held = useRef(false);
  /** The lock being asked for, the save under way, and whether the window is closed: then nothing takes the lock any more (lockLeft.ts). */
  const asking = useRef<Promise<unknown> | null>(null), saving = useRef<Promise<unknown> | null>(null), closed = useRef(false);
  /** The document the editor stands in: the render is drawn there. */
  const page = useRef<Document | null>(null);

  const seen = useRef(file.updated_at);
  // The live room (projects set to realtime): this window's socket, and what a viewer gets from it.
  const sock = useRef<WebSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const connectedRef = useRef(false);
  connectedRef.current = connected;
  const [remoteDraft, setRemoteDraft] = useState<Draft | null>(null);
  const sendState = useRef<{ at: number; timer: ReturnType<typeof setTimeout> | null; draft: Draft | null; doc: boolean }>({ at: 0, timer: null, draft: null, doc: false });

  /** Shows the sketch as the server has it now, and who edits it; the start of an edit and each look of a viewer. */
  const reread = async (always: boolean) => {
    const f = (await api.get<{ file: FileRec }>(`/api/files/${file.id}`)).file;
    if (!held.current) { setLockedBy(f.lock?.by ?? null); setLockUntil(f.lock?.until ?? null); }
    if ((always || f.updated_at !== seen.current) && f.body) {
      seen.current = f.updated_at;
      const b = f.body as unknown as SketchBody, bid = f.refs?.find((r) => r.kind === "base")?.to ?? null;
      setDoc(b); setBaseId(bid); latest.current = { doc: b, baseId: bid };
    }
  };
  // The lock: taken when the window opens and on Edit, renewed while the window edits, let go on Stop editing and when it closes.
  /** `takeOver`: from another window of this person (#556); that window watches from then on. */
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
      setEditing(r.ok);
      if (r.ok && was && sock.current?.readyState === WebSocket.OPEN) sock.current.send(JSON.stringify({ type: "held" }));
      setLockedBy(r.ok ? null : r.lock.by);
      setLockUntil(r.ok ? null : r.lock.until);
      // Starting to edit: from what the sketch is now, not from what a viewer last saw.
      if (r.ok && !was) { history.clear(); await reread(true); }
    } catch (e) { toastError(e); }
  };
  const stop = async () => {
    if (pending.current) { clearTimeout(pending.current); await save(); }
    held.current = false;
    // Let go first: the live socket that opens next must find the lock free and make this window a viewer.
    await api.releaseLock(file.id, holder);
    setEditing(false); setLockedBy(null);
  };
  const apply = (b: SketchBody, bid: string | null) => { setDoc(b); setBaseId(bid); latest.current = { doc: b, baseId: bid }; };

  // The live socket: the editor when this window holds the lock, else a viewer; opened again on Edit and Stop editing, and
  // after a drop. In every project, so who edits is never stale (#426); strokes and the sketch stream only in a realtime one.
  const streaming = useRef(live === "realtime");
  streaming.current = live === "realtime";
  useEffect(() => {
    let ws: WebSocket | null = null, done = false, retry: ReturnType<typeof setTimeout> | undefined;
    const open = () => {
      const s = new WebSocket(`${location.origin.replace(/^http/, "ws")}/api/files/${file.id}/live?holder=${holder}`);
      ws = s; sock.current = s;
      s.onopen = () => { setConnected(true); if (!held.current) void reread(false).catch(() => {}); };
      s.onmessage = (e) => {
        let m: { type?: string; body?: SketchBody; base?: string | null; draft?: Draft | null; by?: string | null; until?: string; holder?: string };
        try { m = JSON.parse(String(e.data)) as typeof m; } catch { return; }
        // Another window of this person took the lock over: this one watches from now on (what it had not saved is lost).
        if (held.current) {
          if (m.type === "editor" && m.holder && m.holder !== holder) {
            if (pending.current) { clearTimeout(pending.current); pending.current = null; }
            held.current = false; setEditing(false); setLockedBy(m.by ?? null); setLockUntil(m.until ?? null);
          }
          return;
        }
        if (m.type === "doc" && m.body) { if (streaming.current) { apply(m.body, m.base ?? null); setRemoteDraft(null); } }
        else if (m.type === "draft") { if (streaming.current) setRemoteDraft(m.draft ?? null); }
        else if (m.type === "saved") void reread(false).catch(() => {});
        else if (m.type === "editor") { setLockedBy(m.by ?? null); setLockUntil(m.until ?? null); if (!m.by) { setRemoteDraft(null); void reread(false).catch(() => {}); } }
      };
      s.onclose = () => { if (sock.current === s) { sock.current = null; setConnected(false); } if (!done) retry = setTimeout(open, 3000); };
    };
    open();
    return () => { done = true; clearTimeout(retry); if (sock.current === ws) { sock.current = null; setConnected(false); } ws?.close(); };
  }, [editing]);
  // Someone is shown editing: read the lock again when it would have run out (or after a lock's time, end unknown).
  useEffect(() => {
    if (editing || !lockedBy) return;
    const wait = lockUntil ? Math.max(1000, new Date(lockUntil).getTime() - Date.now() + 1500) : LOCK_MS + 5000;
    const t = setTimeout(() => void reread(false).catch(() => {}), wait);
    return () => clearTimeout(t);
  }, [editing, lockedBy, lockUntil]);
  /** Sends the sketch (or the stroke being drawn) to the viewers, at most every SEND_MS; the last state always goes. */
  const send = (what: { doc: true } | { draft: Draft | null }) => {
    if (!streaming.current) return;
    const st = sendState.current;
    if ("doc" in what) { st.doc = true; st.draft = null; } else st.draft = what.draft;
    if (st.timer) return;
    st.timer = setTimeout(() => {
      st.timer = null; st.at = Date.now();
      const s = sock.current;
      if (!s || s.readyState !== WebSocket.OPEN || !held.current) { st.doc = false; return; }
      if (st.doc) {
        st.doc = false;
        const data = JSON.stringify({ type: "doc", body: latest.current.doc, base: latest.current.baseId });
        if (data.length <= MAX_SEND) s.send(data);
      } else s.send(JSON.stringify({ type: "draft", draft: st.draft }));
    }, Math.max(0, SEND_MS - (Date.now() - st.at)));
  };

  useEffect(() => {
    closed.current = false;
    void api.locksLeft.free(file.id).then(() => take());
    // (A viewer with a live socket gets every change from it; the reading below is for "every 5 seconds" and for a dropped socket.)
    const renew = setInterval(() => { if (held.current) void take(); }, RENEW_MS);
    // A viewer reads the sketch again every few seconds, while its page is shown.
    const look = setInterval(() => { if (!held.current && !connectedRef.current && anyShown()) void reread(false).catch(() => {}); }, POLL_MS);
    const last = () => { if (pending.current) { clearTimeout(pending.current); void save(); } };
    const gone = () => { last(); if (held.current || asking.current) api.locksLeft.leave(file.id, holder); };
    main.addEventListener("pagehide", gone);
    return () => {
      clearInterval(renew); clearInterval(look); main.removeEventListener("pagehide", gone);
      last();
      const asked = asking.current;
      closed.current = true;
      // The last save with its pictures ends first: they need the lock.
      if (held.current || asked) void api.locksLeft.close(file.id, holder, () => Promise.allSettled([saving.current, asked]));
    };
  }, []);

  const byId = useMemo(() => new Map(files.map((f) => [f.id, f])), [files]);
  const base = baseOf(baseId ? byId.get(baseId) : undefined);
  const filesSession = useRef<BrowserSession | null>(null), binned = useMemo(() => new Map(bin.map((f) => [f.id, f])), [bin]);
  const known = useRef(byId);
  known.current = byId;
  // A composition in it changed elsewhere: it is shown at once, and the pictures follow with a save.
  const looks = useMemo(() => JSON.stringify(placedFiles(doc.objects).map((id) => readerIn(byId).of(id))), [doc.objects, byId]), shownAs = useRef<{ looks: string; of: unknown }>({ looks, of: doc.objects });
  useEffect(() => { const was = shownAs.current; shownAs.current = { looks, of: doc.objects }; if (held.current && was.of === doc.objects && was.looks !== looks) schedule(); }, [looks]);
  useEffect(() => { if (editing && placedFiles(latest.current.doc.objects).length && isBehind(file, known.current)) schedule(); }, [editing]);

  function save(): Promise<void> { const p = store(); saving.current = p; return p; }
  async function store() {
    pending.current = null;
    if (!held.current) return;
    const { doc: b, baseId: bid } = latest.current;
    setStatus("saving");
    try {
      seen.current = (await saveFile(file.id, { body: b, refs: sketchRefs(bid, b.objects) }, holder)).updated_at;
      const input = { page: page.current ?? document, body: b, base: baseOf(bid ? known.current.get(bid) : undefined), files: known.current };
      const [render, thumb] = [await renderSketch(input, LONG.render), await renderSketch(input, LONG.thumbnail)];
      await api.putRender(file.id, "render", render, holder);
      await api.putRender(file.id, "thumbnail", thumb, holder);
      setStatus(pending.current ? "waiting" : "saved");
      // Too large to go whole over the live socket: viewers read it again now.
      if (sock.current?.readyState === WebSocket.OPEN && JSON.stringify(b).length > MAX_SEND - 100) sock.current.send(JSON.stringify({ type: "saved" }));
      void loadFiles({ project: projectId }, [file.id]);
    } catch (e) {
      setStatus("failed");
      if (e instanceof api.ApiError && e.status === 423) { held.current = false; void take(); } else toastError(e);
    }
  }
  const schedule = () => { setStatus("waiting"); if (pending.current) clearTimeout(pending.current); pending.current = setTimeout(() => void save(), SAVE_AFTER_MS); };

  /** What waits is saved now. */
  const flush = async () => { if (pending.current) { clearTimeout(pending.current); await save(); } else await saving.current; };
  const show = (to: Doc) => { apply(to.doc, to.baseId); tick((n) => n + 1); schedule(); send({ doc: true }); };
  const change = (b: SketchBody, baseId = latest.current.baseId) => {
    if (!held.current) return;
    history.record(latest.current);
    show({ doc: b, baseId });
  };
  const jump = (to: Doc | undefined) => { if (to && held.current) show(to); };
  const steps: Steps = { begin: () => history.begin(), end: () => history.end(), cancel: () => jump(history.cancel()) };
  const setBase = (pid: string | null) => { const { doc: b } = latest.current; change(pid && b.surface.kind !== "photo" ? { ...b, surface: { kind: "photo" } } : b, pid); };

  const addPlaced = useRef<((ids: string[]) => void) | null>(null);
  const around = { f: file, projectId, files: byId, bin: binned, in: (d: Dragged) => picksIn(d, byId, PLACES), add: addPlaced };
  const photos = {
    panel: <FilesPanel about={file} files={files} projectId={projectId} disabled={!editing} alone={alone} session={filesSession} takes="one photo underneath, compositions"
      targets={[{ id: "under", where: "the sketch", act: "Put underneath", one: true, takes: ["photo"], used: (id) => (id === baseId ? 1 : 0), add: ([id]) => setBase(id) },
        { id: "place", where: "the sketch", takes: PLACES, again: true, used: (id) => doc.objects.filter((o) => o.kind === "file" && o.file === id).length, add: (ids) => addPlaced.current?.(ids) }]} />,
    in: (d: Dragged) => { const ids = picksIn(d, byId, ["photo"]); return ids.length === 1 ? ids[0] : null; },
  };
  const project = useProjects().list?.find((p) => p.id === projectId);
  // The project's, so the same for everyone in it and for every file that is watched; set here, where it shows most.
  const more = project ? [{ id: "live", label: "Live updates in this project", button: false, value: project.live ?? "realtime", pick: (v: string) => void setLive(project, v as "realtime" | "gradual").catch(toastError), options: [{ value: "realtime", label: "Realtime" }, { value: "gradual", label: "Every 5 seconds" }] }] : [];
  return (
    <>
      <SketchEditor page={page} body={doc} steps={steps} base={base} photos={photos} around={around}
        onChange={change} onBase={setBase} active={active} hosted={hosted} alone={alone} sheets={sheets} me={me} nameOf={nameOf}
        access={editing ? { editing: true, onStop: () => void stop() } : { editing: false, by: lockedBy && nameOf(lockedBy), onEdit: () => void take(), onTakeOver: () => void take(true) }}
        onDraft={(d) => send({ draft: d })} remoteDraft={editing ? null : remoteDraft}
        undo={{ can: history.canUndo, run: () => jump(history.undo(latest.current)) }} redo={{ can: history.canRedo, run: () => jump(history.redo(latest.current)) }}
        saved={status === "waiting" ? "changed" : status === "failed" ? "unsaved" : status} status={!editing && (connected ? "read-only, live" : "read-only, read again every 5 s")}
        onRename={editing ? (to) => rename(file, to, holder) : undefined} file={close && fileCommands({ duplicate: () => void flush().then(() => duplicateFile(file)), bin: () => void flush().then(() => binFiles({ project: projectId }, [file])).then((gone) => { if (gone) close(); }) })} more={more} />
    </>
  );
}
