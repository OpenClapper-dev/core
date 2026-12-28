// The Compositions app (docs/features/compositions.md, #616): one window per composition and per template, and without a file
// the start screen with a row of each. A window that edits holds the edit lock (lock.ts), the others watch. It saves
// every change a moment after it was made, keeps the history, and draws the picture once the drawing rests; then the
// pictures of everything that shows it (composition/pictures.ts).
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { DropdownMenu, EmptyState, Spinner, type SavedState } from "@openclapper/design";
import { History, type Draft, type Steps } from "@openclapper/draw";
import { compositionRefs, emptyComposition, emptyTemplate, isInstance, splitParts, type CompositionBody, type DrawnBody, type TemplateBody } from "@openclapper/model";
import * as api from "../api";
import type { FileRec } from "../api";
import { CompositionEditor } from "../composition/CompositionEditor";
import { BOTH, cardLine } from "../composition/facts";
import { isBehind } from "../composition/follow";
import { drawFollowers, storePicture } from "../composition/pictures";
import { makeInstance } from "../composition/placing";
import { drawingOf, instanceName } from "../composition/read";
import { binFiles, duplicateFile, nameCheck } from "../fileOps";
import * as store from "../files";
import { prompt, toast, toastError } from "../hosts";
import { useEditLock } from "../lock";
import { usePeople } from "../people";
import { useProjects } from "../projects";
import { labelOf } from "../props";
import { useUser } from "../user";
import * as wm from "../wm/wm";
import { StartScreen } from "./StartScreen";
import type { AppProps } from "./registry";

const SAVE_AFTER_MS = 700, PICTURE_AFTER_MS = 1500;
type AnyBody = CompositionBody | TemplateBody;
const TYPES = ["composition", "template"];

/** `#/composition/<id>`, a template's too: the file says which it is. */
export const compositionFromRoute = (rest: string) => ({ resource: rest ? { type: "composition", id: rest } : null });

export function CompositionApp(p: AppProps) {
  return p.win.resource ? <CompositionView {...p} /> : <Start {...p} />;
}

/** Asks for a name and makes an instance. */
async function newFrom(t: FileRec, projectId: string, files: ReadonlyMap<string, FileRec>): Promise<FileRec | null> {
  const name = await prompt({ title: `New instance of “${labelOf(t)}”`, label: "Name", value: instanceName(t, files.values()), confirmLabel: "Create", check: nameCheck });
  if (!name) return null;
  try { return await makeInstance(t, projectId, files, name, t.container); } catch (e) { toastError(e); return null; }
}

function Start({ win, projectId, setTitle, setRoute }: AppProps) {
  const root = { project: projectId }, { files } = store.useRoot(root), map = useMemo(() => store.byId(files ?? []), [files]);
  const templates = (files ?? []).filter((f) => f.type === "template"), open = (f: FileRec) => wm.setResource(win.id, { type: f.type, id: f.id });
  const from = (t: FileRec) => void newFrom(t, projectId, map).then((f) => { if (f) open(f); });

  return (
    <StartScreen winId={win.id} projectId={projectId} type="composition" also={["template"]} setTitle={setTitle} setRoute={setRoute}
      action={templates.length > 0 && <DropdownMenu size="sm" variant="secondary" icon="template" label="New from template" align="end" items={templates.map((t) => ({ id: t.id, label: labelOf(t), icon: "template" as const }))} onSelect={(id) => from(map.get(id)!)} />}
      listed={{
        meta: (f) => cardLine(f, map), said: BOTH, visible: ["f:template", "f:instances", "f:exposed", "changed"],
        parts: (list) => [{ id: "compositions", label: "Compositions", icon: "composition", files: list.filter((f) => f.type === "composition") }, { id: "templates", label: "Templates", icon: "template", files: list.filter((f) => f.type === "template") }],
      }}
      more={(f) => (f.type === "template" ? [{ id: "instance", label: "New instance…", icon: "plus", run: () => from(f) }] : [])} />
  );
}

function CompositionView({ win, projectId, setTitle, setRoute, focused, close }: AppProps) {
  const id = win.resource?.id ?? "", { files, bin } = store.useRoot({ project: projectId });
  const f = files?.find((x) => x.id === id);
  useEffect(() => { setTitle(f?.name ?? "Compositions"); setRoute(id); }, [f?.name, id]);
  if (!files) return <div className="st-center"><Spinner /></div>;
  if (!f || !TYPES.includes(f.type)) return <EmptyState icon="composition" title="This composition is gone">It was deleted or moved to the recycle bin.</EmptyState>;
  return <Editing key={f.id} f={f} files={files} bin={bin ?? []} projectId={projectId} active={focused} close={close} />;
}

const bodyOf = (f: Pick<FileRec, "type" | "body">): AnyBody => (isInstance(f.body) ? f.body : { ...(f.type === "template" ? emptyTemplate() : emptyComposition()), ...(f.body as Partial<DrawnBody> | undefined) });

function Editing({ f, files, bin, projectId, active, close }: { f: FileRec; files: FileRec[]; bin: FileRec[]; projectId: string; active: boolean; close?: () => void }) {
  const root = { project: projectId };
  const user = useUser(), me = user.status === "signed-in" ? user.me.user : null;
  const project = useProjects().list?.find((p) => p.id === projectId), extensions = project?.extensions ?? [], people = usePeople(project?.workspace_id);
  const nameOf = (u: string) => (u === me?.id ? "You" : people.get(u) ?? "Someone");
  const [body, setBody] = useState(() => bodyOf(f));
  const map = useMemo(() => store.byId(files), [files]), gone = useMemo(() => store.byId(bin), [bin]);

  // ---------- The document, its history, saving under the lock ----------
  const latest = useRef(body), around = useRef(map);
  around.current = map;
  const show = (b: AnyBody) => { latest.current = b; setBody(b); };
  const hist = useRef<History<AnyBody> | null>(null), history = (hist.current ??= new History<AnyBody>());
  const [remote, setRemote] = useState<Draft | null>(null), [saved, setSaved] = useState<SavedState>("saved");
  const page = useRef<Document | null>(null), waits = useRef<{ save?: ReturnType<typeof setTimeout>; picture?: ReturnType<typeof setTimeout> }>({}), under = useRef<Promise<unknown>>(Promise.resolve());
  const lock = useEditLock(f, nameOf, (x) => { history.clear(); show(bodyOf(x)); setRemote(null); }, () => flush(),
    { realtime: project?.live === "realtime", onRemote: (d) => show(bodyOf({ type: f.type, body: d.body })), onDraft: setRemote });
  const failed = (e: unknown) => { if (e instanceof api.ApiError && e.status === 423) lock.lost(); else toastError(e); };
  const inTurn = (fn: () => Promise<void>) => (under.current = (api.goingAway() ? Promise.resolve() : under.current).then(fn));
  const save = () => {
    clearTimeout(waits.current.save); waits.current.save = undefined;
    return inTurn(async () => {
      if (!lock.held()) return;
      const b = latest.current;
      setSaved("saving");
      try {
        await store.saveFile(f.id, { body: b, refs: compositionRefs(b) as { kind: string; to: string }[] }, lock.holder);
        setSaved(waits.current.save ? "changed" : "saved");
        void store.loadFiles(root, [f.id]);
      } catch (e) { setSaved("unsaved"); failed(e); }
    });
  };
  const picture = () => {
    clearTimeout(waits.current.picture); waits.current.picture = undefined;
    return inTurn(async () => {
      if (!lock.held()) return;
      try {
        // As it is here now, which the store may not have read yet.
        const now = new Map(around.current).set(f.id, { ...f, body: latest.current as unknown as Record<string, unknown> });
        await storePicture(f.id, now, page.current ?? document, lock.holder);
        await store.loadFiles(root, [f.id]);
        drawFollowers(projectId, f.id);
      } catch (e) { failed(e); }
    });
  };
  const soon = (what: "save" | "picture", ms: number, fn: () => unknown) => { clearTimeout(waits.current[what]); waits.current[what] = setTimeout(fn, ms); };
  function flush(): Promise<unknown> { if (waits.current.save) void save(); if (waits.current.picture) void picture(); return under.current; }

  const put = (b: AnyBody) => {
    show(b); setSaved("changed");
    soon("save", SAVE_AFTER_MS, save); soon("picture", PICTURE_AFTER_MS, picture);
    lock.send(() => ({ body: latest.current as unknown as Record<string, unknown> }));
  };
  const change = (b: AnyBody) => { if (!lock.held()) return; history.record(latest.current); put(b); };
  const jump = (to: AnyBody | undefined) => { if (to && lock.held()) put(to); };
  const steps: Steps = { begin: () => history.begin(), end: () => history.end(), cancel: () => jump(history.cancel()) };
  const undo = () => jump(lock.held() ? history.undo(latest.current) : undefined), redo = () => jump(lock.held() ? history.redo(latest.current) : undefined);

  // What it is made of changed elsewhere (its template, a composition in it), or its picture was left behind while nobody edited it.
  const looks = useMemo(() => JSON.stringify(drawingOf(body as unknown as Record<string, unknown>, map)), [body, map]), drawn = useRef<string | null>(null);
  useEffect(() => { const first = drawn.current === null; drawn.current = looks; if (!first && lock.held()) soon("picture", PICTURE_AFTER_MS, picture); }, [looks]);
  useEffect(() => { if (lock.editing && isBehind(f, around.current)) soon("picture", PICTURE_AFTER_MS, picture); }, [lock.editing]);

  /** The drawing goes to a new template, and this composition is its first instance: every place it has keeps it. */
  const makeTemplate = async () => {
    if (isInstance(latest.current)) return;
    const name = await prompt({ title: "Make a template of it", label: "Name of the template", value: f.name.replace(/\s+\d+$/, "") || f.name, confirmLabel: "Make", check: nameCheck });
    const b = latest.current;
    if (!name || isInstance(b) || !lock.held()) return;
    const { ext, ...drawing } = b, { template, instance } = splitParts(ext), t: TemplateBody = { ...drawing, exposed: [], ...(template ? { ext: template } : {}) };
    try {
      const made = await store.create(root, "template", { name, container: f.container, body: t as unknown as Record<string, unknown>, refs: compositionRefs(t) as { kind: string; to: string }[] });
      steps.begin(); change({ of: made.id, values: {}, ...(instance ? { ext: instance } : {}) }); steps.end();
      void storePicture(made.id, new Map(around.current).set(made.id, made), document).then(() => store.loadFiles(root, [made.id])).catch(() => {});
      const after = latest.current;
      toast(`“${name}” is a template now, and “${f.name}” its first instance`, { action: { label: "Undo", onClick: () => { if (latest.current !== after || !lock.held()) { toast("It changed since: use its own Undo", { tone: "info" }); return; } undo(); void flush().then(() => store.bin(root, [made.id])).catch(toastError); } } });
    } catch (e) { toastError(e); }
  };
  const isTemplate = f.type === "template";
  return (
    // An instance's window has other panels: turned into one, or out of one, it is another editor on the same history.
    <CompositionEditor key={`${isInstance(body) ? "instance" : "drawn"} ${extensions.join()}`} extensions={extensions} f={f} files={files} map={map} bin={gone} projectId={projectId} body={body} onChange={change} steps={steps} active={active} page={page}
      access={lock.editing ? { editing: true, onStop: () => void lock.stop(async () => { await flush(); }) } : { editing: false, by: lock.by, onEdit: () => void lock.edit(), onTakeOver: () => void lock.takeOver() }}
      undo={{ can: history.canUndo, run: undo }} redo={{ can: history.canRedo, run: redo }}
      onRename={lock.editing ? (to) => store.rename(f, to, lock.holder).catch(toastError) : undefined}
      menu={[
        ...(!isTemplate && !isInstance(body) ? [{ id: "template", label: "Make a template of it…", icon: "template", disabled: !lock.editing, run: () => void makeTemplate() } as const, { separator: true } as const] : []),
        { id: "copy", label: "Duplicate", icon: "copy", run: () => void flush().then(() => duplicateFile(f)) }, { separator: true },
        { id: "bin", label: "Move to the recycle bin", icon: "trash", danger: true, run: () => void flush().then(() => binFiles(root, [f])).then((gone) => { if (gone) close?.(); }) },
      ]}
      saved={saved} onDraft={lock.sendDraft} remoteDraft={lock.editing ? null : remote}
      status={lock.editing ? "" : lock.live ? " · read-only, live" : " · read-only, read again every 5 s"} />
  );
}
