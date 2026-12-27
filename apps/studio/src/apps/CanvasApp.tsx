// The Canvas app (docs/features/canvas.md): one window per canvas. A window that edits holds the edit lock
// (others watch the canvas read-only as it changes), saves every change on its own a moment after it was
// made, uploads the render and thumbnail with each save, and keeps the history for undo and redo. Stop
// editing lets the lock go and keeps the window open as a viewer; Edit takes it again when it is free.
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { EmptyState, Spinner } from "@openclapper/design";
import { canvasRefs, focalsOf, type CanvasBody, type PresetBody } from "@openclapper/model";
import * as api from "../api";
import type { FileRec } from "../api";
import { History, type Draft, type Steps } from "@openclapper/draw";
import { CanvasEditor, type PlaceablePhoto } from "../canvas/CanvasEditor";
import { pictureOf, rectOf, type BasePhoto } from "../canvas/geometry";
import { renderCanvas } from "../canvas/render";
import { loadFiles, saveFile, useRoot } from "../files";
import { toastError } from "../hosts";
import { imageUrl } from "../media";
import { presetsIn } from "../optics";
import { usePeople } from "../people";
import { PresetFlow, type draftOf } from "../PresetFlow";
import { useProjects } from "../projects";
import { useUser } from "../user";
import { StartScreen } from "./StartScreen";
import type { AppProps } from "./registry";
import { labelOf } from "../props";

/** What is edited: the body and the base photo under it. */
interface Doc { doc: CanvasBody; baseId: string | null }

const SAVE_AFTER_MS = 700;
const RENEW_MS = 20_000;
/** How long a lock holds without a renewal (the Worker's LOCK_MS). */
const LOCK_MS = 60_000;
/** How often a viewer reads the canvas again (the project's "Every 5 seconds" live updates, or while the live socket is down). */
const POLL_MS = 5_000;
/** At most this often the editor sends the canvas, or the stroke being drawn, to the live room. */
const SEND_MS = 120;
/** Larger canvases are not sent whole: viewers read them again after each save. */
const MAX_SEND = 1_000_000;

export const baseOf = (f: FileRec | undefined): BasePhoto | null => (f && f.type === "photo" ? {
  id: f.id, name: labelOf(f), src: imageUrl(f.id, "preview"), width: f.photo?.width || 1000, aspect: f.photo && f.photo.height ? f.photo.width / f.photo.height : 4 / 3,
  view: f.photo?.angle_of_view ? { horizontal: f.photo.angle_of_view.horizontal, vertical: f.photo.angle_of_view.vertical } : null,
} : null);

/** A canvas; opened without one, the start screen of the project's canvases (#426). */
export function CanvasApp(p: AppProps) {
  return p.win.resource?.type === "canvas" ? <CanvasView {...p} /> : <StartScreen winId={p.win.id} projectId={p.projectId} type="canvas" setTitle={p.setTitle} setRoute={p.setRoute} />;
}

function CanvasView({ win, projectId, setTitle, setRoute, focused }: AppProps) {
  const id = win.resource?.type === "canvas" ? win.resource.id : null;
  const { files } = useRoot({ project: projectId });
  const file = id ? files?.find((f) => f.id === id) : undefined;
  const user = useUser();
  const me = user.status === "signed-in" ? user.me.user : null;
  const project = useProjects().list?.find((p) => p.id === projectId);
  const people = usePeople(project?.workspace_id);
  useEffect(() => { setTitle(file ? file.name : "Canvas"); setRoute(id ?? ""); }, [file?.name, id]);
  if (!files) return <div className="st-center"><Spinner /></div>;
  if (!file || file.deleted_at) return <EmptyState icon="brush" title="This canvas is gone">It was deleted or moved to the recycle bin.</EmptyState>;
  return <Editing key={file.id} live={project?.canvas_live} active={focused} file={file} files={files} projectId={projectId} me={{ id: me?.id ?? "", name: me?.name ?? me?.email ?? "You" }} nameOf={(u) => (u === me?.id ? "You" : people.get(u) ?? "Someone")} />;
}

export function Editing({ file, files, projectId, me, nameOf, active, hosted, live, backdrop, holderRef }: { file: FileRec; files: FileRec[]; projectId: string; me: { id: string; name: string }; nameOf: (u: string) => string; active: boolean; hosted?: boolean; live?: api.CanvasLive; backdrop?: ComponentChildren; /** Told the lock's token, for what the host saves on this canvas meanwhile (its name). */ holderRef?: { current: string | null } }) {
  // The window's own token for the lock: a second window of the same person is someone else.
  const holder = useMemo(() => `w${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`, []);
  if (holderRef) holderRef.current = holder;
  const [doc, setDoc] = useState<CanvasBody>(() => file.body as unknown as CanvasBody);
  const [baseId, setBaseId] = useState<string | null>(() => file.refs?.find((r) => r.kind === "base")?.to ?? null);
  // Whether this window edits; when it does not, who does (null: nobody).
  const [editing, setEditing] = useState(false);
  const [lockedBy, setLockedBy] = useState<string | null>(null);
  // When the shown lock ends (null: not known): a viewer reads it again then, so a missed message cannot keep it stale (#556).
  const [lockUntil, setLockUntil] = useState<string | null>(null);
  const [status, setStatus] = useState<"saved" | "waiting" | "saving" | "failed">("saved");
  const [flow, setFlow] = useState<{ start?: Partial<ReturnType<typeof draftOf>>; done: (id: string, body: PresetBody) => void } | null>(null);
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

  /** Shows the canvas as the server has it now, and who edits it; the start of an edit and each look of a viewer. */
  const reread = async (always: boolean) => {
    const f = (await api.get<{ file: FileRec }>(`/api/files/${file.id}`)).file;
    if (!held.current) { setLockedBy(f.lock?.by ? nameOf(f.lock.by) : null); setLockUntil(f.lock?.until ?? null); }
    if ((always || f.updated_at !== seen.current) && f.body) {
      seen.current = f.updated_at;
      const b = f.body as unknown as CanvasBody, bid = f.refs?.find((r) => r.kind === "base")?.to ?? null;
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
      setLockedBy(r.ok ? null : nameOf(r.lock.by));
      setLockUntil(r.ok ? null : r.lock.until);
      // Starting to edit: from what the canvas is now, not from what a viewer last saw.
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
  const apply = (b: CanvasBody, bid: string | null) => { setDoc(b); setBaseId(bid); latest.current = { doc: b, baseId: bid }; };

  // The live socket: the editor when this window holds the lock, else a viewer; opened again on Edit and Stop editing, and
  // after a drop. In every project, so who edits is never stale (#426); strokes and the canvas stream only in a realtime one.
  const streaming = useRef(live === "realtime");
  streaming.current = live === "realtime";
  useEffect(() => {
    let ws: WebSocket | null = null, done = false, retry: ReturnType<typeof setTimeout> | undefined;
    const open = () => {
      const s = new WebSocket(`${location.origin.replace(/^http/, "ws")}/api/canvases/${file.id}/live?holder=${holder}`);
      ws = s; sock.current = s;
      s.onopen = () => { setConnected(true); if (!held.current) void reread(false).catch(() => {}); };
      s.onmessage = (e) => {
        let m: { type?: string; body?: CanvasBody; base?: string | null; draft?: Draft | null; by?: string | null; until?: string; holder?: string };
        try { m = JSON.parse(String(e.data)) as typeof m; } catch { return; }
        // Another window of this person took the lock over: this one watches from now on (what it had not saved is lost).
        if (held.current) {
          if (m.type === "editor" && m.holder && m.holder !== holder) {
            if (pending.current) { clearTimeout(pending.current); pending.current = null; }
            held.current = false; setEditing(false); setLockedBy(m.by ? nameOf(m.by) : null); setLockUntil(m.until ?? null);
          }
          return;
        }
        if (m.type === "doc" && m.body) { if (streaming.current) { apply(m.body, m.base ?? null); setRemoteDraft(null); } }
        else if (m.type === "draft") { if (streaming.current) setRemoteDraft(m.draft ?? null); }
        else if (m.type === "saved") void reread(false).catch(() => {});
        else if (m.type === "editor") { setLockedBy(m.by ? nameOf(m.by) : null); setLockUntil(m.until ?? null); if (!m.by) { setRemoteDraft(null); void reread(false).catch(() => {}); } }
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
  /** Sends the canvas (or the stroke being drawn) to the viewers, at most every SEND_MS; the last state always goes. */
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
    // A viewer reads the canvas again every few seconds, while its page is shown.
    const look = setInterval(() => { if (!held.current && !connectedRef.current && !document.hidden) void reread(false).catch(() => {}); }, POLL_MS);
    const last = () => { if (pending.current) { clearTimeout(pending.current); void save(); } };
    const gone = () => { last(); if (held.current || asking.current) api.locksLeft.leave(file.id, holder); };
    window.addEventListener("pagehide", gone);
    return () => {
      clearInterval(renew); clearInterval(look); window.removeEventListener("pagehide", gone);
      last();
      const asked = asking.current;
      closed.current = true;
      // The last save with its pictures ends first: they need the lock.
      if (held.current || asked) void api.locksLeft.close(file.id, holder, () => Promise.allSettled([saving.current, asked]));
    };
  }, []);

  const byId = useMemo(() => new Map(files.map((f) => [f.id, f])), [files]);
  const base = baseOf(baseId ? byId.get(baseId) : undefined);
  const presets = presetsIn(files).map((p) => ({ id: p.id, name: p.name, body: p.body }));
  const photos: PlaceablePhoto[] = files.filter((f) => f.type === "photo" && f.photo?.stored.preview).sort((a, b) => (b.photo!.taken_at ?? "").localeCompare(a.photo!.taken_at ?? ""))
    .map((f) => ({ id: f.id, name: f.name, label: labelOf(f), thumb: imageUrl(f.id, "thumbnail"), src: imageUrl(f.id, "preview") }));

  function save(): Promise<void> { const p = store(); saving.current = p; return p; }
  async function store() {
    pending.current = null;
    if (!held.current) return;
    const { doc: b, baseId: bid } = latest.current;
    setStatus("saving");
    try {
      seen.current = (await saveFile(file.id, { body: b, refs: canvasRefs(b, bid) }, holder)).updated_at;
      const input = { page: page.current ?? document, body: b, base: baseOf(bid ? byId.get(bid) : undefined), photoSrc: (pid: string) => imageUrl(pid, "preview") };
      // A canvas with a picture is shown cropped to it in a thumbnail (05-composition.md).
      const ctxF = { base: input.base, presets: new Map(presetsIn(files).map((p) => [p.id, p.body])) };
      const pf = pictureOf(b, ctxF), pr = pf ? rectOf(pf, ctxF) : null;
      const box = pr ? (pr.inner ?? pr) : null;
      const crop = pf && box && box.w <= 1 && box.h <= 1 ? { x: pf.cx - box.w / 2, y: pf.cy - box.h / 2, w: box.w, h: box.h } : undefined;
      const [render, thumb] = [await renderCanvas(input, 2048), await renderCanvas(input, 400, crop)];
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

  const show = (to: Doc) => { apply(to.doc, to.baseId); tick((n) => n + 1); schedule(); send({ doc: true }); };
  const change = (b: CanvasBody, baseId = latest.current.baseId) => {
    if (!held.current) return;
    history.record(latest.current);
    show({ doc: b, baseId });
  };
  const jump = (to: Doc | undefined) => { if (to && held.current) show(to); };
  const steps: Steps = { begin: () => history.begin(), end: () => history.end(), cancel: () => jump(history.cancel()) };
  const setBase = (pid: string | null) => { const { doc: b } = latest.current; change(pid && b.surface.kind !== "photo" ? { ...b, surface: { kind: "photo" } } : b, pid); };

  return (
    <>
      <CanvasEditor page={page} body={doc} steps={steps} base={base} presets={presets} photos={photos} photoSrc={(pid) => imageUrl(pid, "preview")}
        onChange={change} onBase={setBase} active={active} hosted={hosted} title={file.name} me={me} nameOf={nameOf} backdrop={backdrop}
        access={editing ? { editing: true, onStop: () => void stop() } : { editing: false, by: lockedBy, onEdit: () => void take(), onTakeOver: () => void take(true) }}
        onDraft={(d) => send({ draft: d })} remoteDraft={editing ? null : remoteDraft}
        undo={{ can: history.canUndo, run: () => jump(history.undo(latest.current)) }} redo={{ can: history.canRedo, run: () => jump(history.redo(latest.current)) }}
        onNewPreset={(start, then) => setFlow({ start: start ? { format: start.format, formatName: null, multiplier: start.multiplier, squeeze: start.squeeze, delivery: start.delivery, lenses: "primes", primes: [start.focal] } : undefined, done: (pid, body) => then(pid, start && focalsOf(body.lenses).includes(start.focal) ? start.focal : focalsOf(body.lenses)[0]) })}
        status={status === "saving" ? "Saving…" : status === "waiting" ? "Changed" : status === "failed" ? <strong>Not saved</strong> : !editing ? (connected ? "Read-only, live" : "Read-only · updated every 5 s") : connected ? "Saved · live" : "Saved"} />
      {flow && <PresetFlow projectId={projectId} files={files} start={flow.start} onCreated={(pid, body) => flow.done(pid, body)} onClose={() => setFlow(null)} />}
    </>
  );
}
