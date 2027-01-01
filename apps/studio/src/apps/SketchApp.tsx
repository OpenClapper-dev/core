// The Sketch app (docs/features/sketch.md): one window per sketch. A window that edits holds the edit lock (lock.ts;
// others watch the sketch read-only as it changes), saves every change on its own a moment after it was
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
import { loadFiles, rename, useRoot } from "../files";
import { fileCommands } from "../Frame";
import { toastError } from "../hosts";
import { useEditLock } from "../lock";
import { usePeople } from "../people";
import { useLive, setLive, useProjects } from "../projects";
import { useUser } from "../user";
import { StartScreen } from "./StartScreen";
import type { AppProps } from "./registry";
import { placeRoot } from "../place";

/** What is edited: the body and the base photo under it. */
interface Doc { doc: SketchBody; baseId: string | null }

const SAVE_AFTER_MS = 700;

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
  const { files, bin } = useRoot(placeRoot(projectId));
  const file = id ? files?.find((f) => f.id === id) : undefined;
  const user = useUser();
  const me = user.status === "signed-in" ? user.me.user : null;
  const liveNow = useLive(projectId);
  const people = usePeople(projectId);
  useEffect(() => { setTitle(file ? file.name : "Sketch"); setRoute(id ?? ""); }, [file?.name, id]);
  if (!files) return <div className="st-center"><Spinner /></div>;
  if (!file || file.deleted_at) return <EmptyState icon="brush" title="This sketch is gone">It was deleted or moved to the recycle bin.</EmptyState>;
  return <Editing key={file.id} live={liveNow} active={focused} file={file} files={files} bin={bin ?? []} close={close} projectId={projectId} me={{ id: me?.id ?? "", name: me?.name ?? me?.email ?? "You" }} nameOf={(u) => (u === me?.id ? "You" : people.get(u) ?? "Someone")} />;
}

export function Editing({ file, files, bin = NO_FILES, projectId, me, nameOf, active, hosted, alone, sheets, live, holderRef, close }: { /** Closes its window, where it has one of its own: its File menu names, copies and deletes the sketch. */ close?: () => void; file: FileRec; files: FileRec[]; /** The recycle bin, where a composition placed in it may be. */ bin?: FileRec[]; projectId: string; me: { id: string; name: string }; nameOf: (u: string) => string; active: boolean; hosted?: boolean; /** Alone in the phone's web view; on a small screen with its panels as `sheets`. */ alone?: boolean; sheets?: DockSheets; live?: api.LiveUpdates; /** Told the lock's token, for what the host saves on this sketch meanwhile (its name). */ holderRef?: { current: string | null } }) {
  const [doc, setDoc] = useState<SketchBody>(() => file.body as unknown as SketchBody);
  const [baseId, setBaseId] = useState<string | null>(() => file.refs?.find((r) => r.kind === "base")?.to ?? null);
  const [status, setStatus] = useState<"saved" | "waiting" | "saving" | "failed">("saved");
  // A step of the history is the body with its base photo, which is a reference of the file: one without the other could not be saved.
  const hist = useRef<History<Doc> | null>(null);
  const history = (hist.current ??= new History<Doc>());
  const [, tick] = useState(0);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ doc, baseId });
  latest.current = { doc, baseId };
  const saving = useRef<Promise<unknown> | null>(null);
  /** The document the editor stands in: the render is drawn there. */
  const page = useRef<Document | null>(null);

  const [remoteDraft, setRemoteDraft] = useState<Draft | null>(null);
  const apply = (b: SketchBody, bid: string | null) => { setDoc(b); setBaseId(bid); latest.current = { doc: b, baseId: bid }; };
  const baseIn = (refs: readonly { kind: string; to: string }[] | undefined) => refs?.find((r) => r.kind === "base")?.to ?? null;
  const refsNow = () => sketchRefs(latest.current.baseId, latest.current.doc.objects);
  const lock = useEditLock(file, nameOf, () => ({ body: latest.current.doc, refs: refsNow() }), (f) => { history.clear(); apply(f.body as unknown as SketchBody, baseIn(f.refs)); setRemoteDraft(null); }, () => flush(),
    { realtime: live === "realtime", onRemote: (d) => apply(d.body as unknown as SketchBody, baseIn(d.refs)), onDraft: setRemoteDraft });
  const { editing, holder } = lock;
  if (holderRef) holderRef.current = holder;

  const byId = useMemo(() => new Map(files.map((f) => [f.id, f])), [files]);
  const base = baseOf(baseId ? byId.get(baseId) : undefined);
  const filesSession = useRef<BrowserSession | null>(null), binned = useMemo(() => new Map(bin.map((f) => [f.id, f])), [bin]);
  const known = useRef(byId);
  known.current = byId;
  // A composition in it changed elsewhere: it is shown at once, and the pictures follow with a save.
  const looks = useMemo(() => JSON.stringify(placedFiles(doc.objects).map((id) => readerIn(byId).of(id))), [doc.objects, byId]), shownAs = useRef<{ looks: string; of: unknown }>({ looks, of: doc.objects });
  useEffect(() => { const was = shownAs.current; shownAs.current = { looks, of: doc.objects }; if (lock.held() && was.of === doc.objects && was.looks !== looks) schedule(); }, [looks]);
  useEffect(() => { if (editing && placedFiles(latest.current.doc.objects).length && isBehind(file, known.current)) schedule(); }, [editing]);

  function save(): Promise<void> { const p = store(); saving.current = p; return p; }
  async function store() {
    pending.current = null;
    if (!lock.held()) return;
    setStatus("saving");
    try {
      if (!(await lock.save())) { setStatus("saved"); return; }
      const { doc: b, baseId: bid } = latest.current;
      const input = { page: page.current ?? document, body: b, base: baseOf(bid ? known.current.get(bid) : undefined), files: known.current };
      const [render, thumb] = [await renderSketch(input, LONG.render), await renderSketch(input, LONG.thumbnail)];
      await api.putRender(file.id, "render", render, holder);
      await api.putRender(file.id, "thumbnail", thumb, holder);
      setStatus(pending.current ? "waiting" : "saved");
      void loadFiles(placeRoot(projectId), [file.id]);
    } catch (e) {
      setStatus("failed");
      if (e instanceof api.ApiError && e.status === 423) lock.lost(); else toastError(e);
    }
  }
  const schedule = () => { setStatus("waiting"); if (pending.current) clearTimeout(pending.current); pending.current = setTimeout(() => void save(), SAVE_AFTER_MS); };

  /** What waits is saved now. */
  const flush = async () => { if (pending.current) { clearTimeout(pending.current); await save(); } else await saving.current; };
  const show = (to: Doc) => { apply(to.doc, to.baseId); tick((n) => n + 1); schedule(); lock.send(() => ({ body: latest.current.doc as unknown as Record<string, unknown>, refs: refsNow() })); };
  const change = (b: SketchBody, baseId = latest.current.baseId) => {
    if (!lock.held()) return;
    history.record(latest.current);
    show({ doc: b, baseId });
  };
  const jump = (to: Doc | undefined) => { if (to && lock.held()) show(to); };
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
        access={editing ? { editing: true, onStop: () => void lock.stop(flush) } : { editing: false, by: lock.by, onEdit: () => void lock.edit(), onTakeOver: () => void lock.takeOver() }}
        onDraft={lock.sendDraft} remoteDraft={editing ? null : remoteDraft}
        undo={{ can: history.canUndo, run: () => jump(history.undo(latest.current)) }} redo={{ can: history.canRedo, run: () => jump(history.redo(latest.current)) }}
        saved={status === "waiting" ? "changed" : status === "failed" ? "unsaved" : status} status={!editing && (lock.live ? "read-only, live" : "read-only, read again every 5 s")}
        onRename={editing ? (to) => rename(file, to, holder) : undefined} file={close && fileCommands({ duplicate: () => void flush().then(() => duplicateFile(file)), bin: () => void flush().then(() => binFiles(placeRoot(projectId), [file])).then((gone) => { if (gone) close(); }) })} more={more} />
    </>
  );
}
