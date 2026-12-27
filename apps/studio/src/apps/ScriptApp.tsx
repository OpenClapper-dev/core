// The Script app (docs/features/script.md, #619): a screenplay on one flowing page. A window that edits holds the edit lock
// (lock.ts), the others watch it as it changes. It saves by itself; checkpoints are what its writer goes back to.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { AppFrame, Banner, Button, Dialog, dockShow, EmptyState, FormField, LockControl, PropertyList, PropertyRow, PropertySection, SavedMark, SearchInput, Select, Spinner, TextArea, TextInput, type DockLayout } from "@openclapper/design";
import {
  caret, charactersOf, findText, MAX_TITLE_TEXT, moveScene, placesOf, scenesOf, SCRIPT_ELEMENTS, SCRIPT_LABELS, scriptLength, setType, TITLE_FIELDS,
  type Scene, type ScriptBody, type ScriptType, type Span, type TitleField, type TitlePage,
} from "@openclapper/model";
import * as api from "../api";
import type { Checkpoint, FileRec } from "../api";
import { count } from "../count";
import { fileSlate } from "../fileKinds";
import { binFiles, duplicateFile } from "../fileOps";
import * as store from "../files";
import { openDialog, toast, toastError } from "../hosts";
import { bind, useKeys } from "../keys";
import { useEditLock, type EditLock } from "../lock";
import { usePanels } from "../panels";
import { usePeople } from "../people";
import { useProjects } from "../projects";
import { PropertySections } from "../propertyEditors";
import { readerOf } from "../props";
import { checkpointLabel, Checkpoints, useCheckpoints } from "../script/Checkpoints";
import { bodyOf, useScriptDoc } from "../script/doc";
import { importScripts, SCRIPT_FILES } from "../script/importScript";
import { Scenes } from "../script/Scenes";
import { ReadText, ScriptText } from "../script/ScriptText";
import { markRanges, type ScriptSurface } from "../script/surface";
import { tip } from "../shortcuts";
import { useUser } from "../user";
import * as wm from "../wm/wm";
import { StartScreen } from "./StartScreen";
import type { AppProps } from "./registry";

const PANELS: DockLayout = { left: { tabs: ["scenes"] }, right: { tabs: ["checkpoints", "props"] } };
const TITLE_LABELS: Record<TitleField, string> = { title: "Title", credit: "Credit", author: "Author", source: "Source", draft: "Draft", contact: "Contact" };

/** A script; opened without one, the start screen of the project's scripts, which also imports one. */
export function ScriptApp(p: AppProps) {
  const picker = useRef<HTMLInputElement>(null);
  if (p.win.resource?.type === "script") return <ScriptView {...p} />;
  const open = (f: FileRec) => wm.setResource(p.win.id, { type: "script", id: f.id });
  const action = <><Button size="sm" icon="upload" title="A Fountain or plain text file" onClick={() => picker.current?.click()}>Import…</Button>
    <input ref={picker} type="file" accept={SCRIPT_FILES} multiple hidden onChange={(e) => { const t = e.currentTarget, files = [...(t.files ?? [])]; t.value = ""; void importScripts({ project: p.projectId }, files, null, open); }} /></>;
  return <StartScreen winId={p.win.id} projectId={p.projectId} type="script" action={action} setTitle={p.setTitle} setRoute={p.setRoute} />;
}

function ScriptView({ win, projectId, setTitle, setRoute, focused, close }: AppProps) {
  const id = win.resource?.id ?? "", { files } = store.useRoot({ project: projectId });
  const f = files?.find((x) => x.id === id);
  useEffect(() => { setTitle(f?.name ?? "Script"); setRoute(id); }, [f?.name, id]);
  if (!files) return <div className="st-center"><Spinner /></div>;
  if (!f || f.type !== "script") return <EmptyState icon="script" title="This script is gone">It was deleted or moved to the recycle bin.</EmptyState>;
  return <Editing key={f.id} f={f} files={files} projectId={projectId} active={focused} close={close} />;
}

const cleaned = (t: TitlePage): TitlePage => Object.fromEntries(TITLE_FIELDS.flatMap((k) => (t[k]?.trim() ? [[k, t[k]!.trim().slice(0, MAX_TITLE_TEXT)]] : [])));
function TitleDialog({ title, onSave, close }: { title: TitlePage; onSave: (t: TitlePage) => void; close: () => void }) {
  const [t, setT] = useState(title);
  const set = (k: TitleField) => (e: { currentTarget: { value: string } }) => { const v = e.currentTarget.value; setT((x) => ({ ...x, [k]: v })); };
  const save = () => { onSave(cleaned(t)); close(); };
  return (
    <Dialog fixed title="Title page" onClose={close} footer={<><Button onClick={close}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <form className="sc-titleform" onSubmit={(e) => { e.preventDefault(); save(); }}>
        {TITLE_FIELDS.map((k) => <FormField key={k} label={TITLE_LABELS[k]}>{k === "contact" ? <TextArea value={t[k] ?? ""} rows={2} maxLength={MAX_TITLE_TEXT} onInput={set(k)} /> : <TextInput value={t[k] ?? ""} maxLength={MAX_TITLE_TEXT} placeholder={k === "credit" ? "Written by" : undefined} onInput={set(k)} />}</FormField>)}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

function Editing({ f, files, projectId, active, close }: { f: FileRec; files: FileRec[]; projectId: string; active: boolean; close: () => void }) {
  const user = useUser(), me = user.status === "signed-in" ? user.me.user : null;
  const project = useProjects().list?.find((p) => p.id === projectId), people = usePeople(project?.workspace_id);
  const nameOf = (u: string) => (u === me?.id ? "You" : people.get(u) ?? "Someone");
  const lockRef = useRef<EditLock | null>(null), doc = useScriptDoc(f, projectId, lockRef);
  const lock = useEditLock(f, nameOf, doc.fresh, () => doc.flush(), { realtime: project?.live === "realtime", onRemote: (d) => doc.show(bodyOf(d)) });
  lockRef.current = lock;
  const [panels, setPanels, resetPanels] = usePanels("script", PANELS);

  // ---------- A checkpoint that is looked at stands in the text's place ----------
  const points = useCheckpoints(f, lock.editing), [naming, setNaming] = useState<string | null>(null);
  const [looking, setLooking] = useState<{ c: Checkpoint; body: ScriptBody } | null>(null), read = useRef<ScriptSurface | null>(null);
  const editing = lock.editing && !looking, body = looking?.body ?? doc.body, els = body.elements;
  const surface = () => (looking ? read.current : doc.surface.current);

  // ---------- Where the caret is ----------
  const [at, setAt] = useState<{ type: ScriptType | "" ; id: string | null; words: boolean }>({ type: "", id: null, words: false }), sel = useRef<Span | null>(null);
  const moved = (s: Span | null) => {
    if (!s) return;
    sel.current = s;
    const now = doc.now.current.body.elements, types = new Set(now.slice(s.from.i, s.to.i + 1).map((e) => e.type)), e = now[s.from.i];
    const type = types.size === 1 ? e?.type ?? "" : "", next = { type, id: e?.id ?? null, words: s.from.i !== s.to.i || s.from.at !== s.to.at } as const;
    setAt((was) => (was.type === next.type && was.id === next.id && was.words === next.words ? was : next));
  };
  const scenes = useMemo(() => scenesOf(els), [els]), size = useMemo(() => scriptLength(els), [els]);
  const cast = useMemo(() => charactersOf(els), [els]), places = useMemo(() => placesOf(els), [els]);
  const current = useMemo(() => { const i = els.findIndex((e) => e.id === at.id); return scenes.filter((s) => s.at <= i).pop()?.id ?? null; }, [scenes, at.id]);
  const go = (s: Scene) => { const x = surface(), i = (looking ? els : doc.now.current.body.elements).findIndex((e) => e.id === s.id); if (!x || i < 0) return; x.select(caret(i, 0), { scroll: false }); x.reveal({ i, at: 0 }, true); setAt((w) => ({ ...w, id: s.id })); };
  const step = (d: 1 | -1) => { const i = scenes.findIndex((s) => s.id === current), to = scenes[i < 0 ? (d > 0 ? 0 : -1) : i + d]; if (to) go(to); };
  const retype = (type: ScriptType) => () => { const s = doc.surface.current?.selection ?? sel.current; if (editing && s) { const d = setType(doc.now.current.body.elements, s, type); doc.apply(d); moved(d.sel); } };

  // ---------- Find ----------
  const [q, setQ] = useState(""), [hit, setHit] = useState(0), box = useRef<HTMLSpanElement>(null), owner = useRef({});
  const hits = useMemo(() => findText(els, q), [els, q]), here = hits.length ? hits[Math.min(hit, hits.length - 1)] : null;
  useEffect(() => {
    const view = box.current?.ownerDocument.defaultView as (Window & typeof globalThis) | null, s = surface();
    if (!view || !s) return;
    const t = view.setTimeout(() => { const rangeOf = (h: typeof here) => (h ? s.rangeOf(h.i, h.from, h.to) : null); markRanges(view, owner.current, hits.flatMap((h) => rangeOf(h) ?? []), rangeOf(here)); });
    return () => { view.clearTimeout(t); markRanges(view, owner.current, [], null); };
  }, [hits, here, looking]);
  const find = (d: 1 | -1, from = hit) => { if (!hits.length) return; const n = (from + d + hits.length) % hits.length; setHit(n); surface()?.reveal({ i: hits[n].i, at: hits[n].from }); };
  // The first match after what is in sight.
  const search = (v: string) => { setQ(v); const all = findText(els, v), top = surface()?.firstInSight() ?? 0, n = Math.max(0, all.findIndex((h) => h.i >= top)); setHit(n); if (all[n]) surface()?.reveal({ i: all[n].i, at: all[n].from }); };
  const leaveFind = () => { const h = here; setQ(""); const s = surface(); if (h && s) s.select({ from: { i: h.i, at: h.from }, to: { i: h.i, at: h.to } }); else s?.select(doc.now.current.sel); };

  // ---------- Checkpoints ----------
  const checkpoint = async () => {
    if (!editing) return;
    try {
      await doc.flush();
      const c = await api.putCheckpoint(f.id, crypto.randomUUID(), undefined, lock.holder);
      await points.load();
      setPanels(dockShow(panels, "checkpoints"));
      setNaming(c.id);
    } catch (e) { toastError(e); }
  };
  const look = async (c: Checkpoint | null) => {
    if (!c) { setLooking(null); return; }
    try { setLooking({ c, body: bodyOf(await api.fetchCheckpoint(f.id, c.id)) }); } catch (e) { toastError(e); void points.load(); }
  };
  const back = async (c: Checkpoint) => {
    if (!lock.editing) return;
    try {
      await doc.flush();
      const r = await api.restoreCheckpoint(f.id, c.id, lock.holder);
      setLooking(null);
      doc.change(bodyOf(r.file), true);
      await points.load();
      void store.loadFiles({ project: projectId }, [f.id]);
      toast(r.kept ? `Rolled back to “${checkpointLabel(c)}”. What was there before is a checkpoint too.` : `Rolled back to “${checkpointLabel(c)}”`);
    } catch (e) { toastError(e); }
  };
  const titlePage = () => openDialog((shut) => <TitleDialog title={doc.now.current.body.title ?? {}} close={shut} onSave={(t) => { const { title: _, ...rest } = doc.now.current.body; doc.change(Object.keys(t).length ? { title: t, ...rest } : rest); }} />);

  const only = (fn: () => unknown) => () => { if (!editing) return false; void fn(); };
  useKeys(bind("script", {
    toScene: only(retype("scene")), toAction: only(retype("action")), toCharacter: only(retype("character")), toParenthetical: only(retype("parenthetical")), toDialogue: only(retype("dialogue")), toTransition: only(retype("transition")),
    toShot: only(retype("shot")), toSection: only(retype("section")), toSynopsis: only(retype("synopsis")), toNote: only(retype("note")),
    prevScene: () => step(-1), nextScene: () => step(1),
    find: () => { const i = box.current?.querySelector("input"); i?.focus(); i?.select(); }, findNext: () => find(1), findPrev: () => find(-1),
    save: () => { void doc.flush(); }, checkpoint: only(checkpoint), undo: only(doc.undo.run), redo: only(doc.redo.run),
  }), active);

  const facts = (
    <PropertyList>
      <PropertySection title="Script" icon="info">
        <PropertyRow label="Pages" value={`about ${size.pages}`} /><PropertyRow label="Words" value={String(size.words)} /><PropertyRow label="Scenes" value={String(scenes.length)} />
        <PropertyRow label="Places" value={String(places.length)} /><PropertyRow label="Characters" value={String(cast.length)} />
      </PropertySection>
      {cast.length > 0 && <PropertySection title={`Characters · ${cast.length}`} icon="character" defaultOpen={false}>{[...cast].sort((a, b) => b.count - a.count).map((c) => <PropertyRow key={c.name} label={c.name} value={count(c.count, "line")} />)}</PropertySection>}
      <PropertySections projectId={projectId} targets={[f]} defs={readerOf(files).defs as Parameters<typeof PropertySections>[0]["defs"]} files={files} />
    </PropertyList>
  );
  return (
    <AppFrame slate={fileSlate(f)} name={f.name} file={f.id} onRename={lock.editing ? (to) => store.rename(f, to, lock.holder).catch(toastError) : undefined}
      lock={<LockControl what="script" editing={lock.editing} by={lock.by} onStop={() => void lock.stop(async () => { await doc.flush(); })} onEdit={() => void lock.edit()} onTakeOver={() => void lock.takeOver()} />}
      saved={lock.editing ? <SavedMark state={doc.saved} /> : undefined}
      tools={<>
        {lock.editing && <>
          <Button size="sm" variant="quiet" icon="undo" label={tip("Undo", "script", "undo")} disabled={!editing || !doc.undo.can} onClick={doc.undo.run} />
          <Button size="sm" variant="quiet" icon="redo" label={tip("Redo", "script", "redo")} disabled={!editing || !doc.redo.can} onClick={doc.redo.run} />
          {/* The caret stays in the text while the type is picked. */}
          <span className="sc-type" onMouseDown={(e) => e.preventDefault()}><Select size="sm" aria-label="Element" value={at.type} disabled={!editing || !at.id} onChange={(t) => t && retype(t as ScriptType)()} options={[...(at.type ? [] : [{ value: "", label: at.id ? "Several" : "Element", disabled: true }]), ...SCRIPT_ELEMENTS.map((t) => ({ value: t, label: SCRIPT_LABELS[t] }))]} /></span>
        </>}
        <span ref={box} className="sc-find"><SearchInput size="sm" value={q} placeholder="Find" onChange={search} title={tip("Find", "script", "find")} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); find(e.shiftKey ? -1 : 1); } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); leaveFind(); } }} />
          {q && <span className="sc-find__n oc-num" role="status">{hits.length ? `${Math.min(hit, hits.length - 1) + 1} of ${hits.length}` : "No match"}</span>}</span>
      </>}
      action={lock.editing ? <Button size="sm" variant="primary" icon="flag" disabled={!editing} title={tip("Set a checkpoint", "script", "checkpoint")} onClick={() => void checkpoint()}>Set a checkpoint</Button> : undefined}
      menu={[...(lock.editing ? [{ id: "title", label: "Title page…", icon: "file-text" as const, disabled: !editing, run: titlePage }, { separator: true as const }] : []),
        { id: "copy", label: "Duplicate", icon: "copy", run: () => void doc.flush().then(() => duplicateFile(f)) }, { separator: true }, { id: "bin", label: "Move to the recycle bin", icon: "trash", danger: true, run: () => void doc.flush().then(() => binFiles({ project: projectId }, [f])).then(close) }]}
      dock={{ layout: panels, onLayoutChange: setPanels, onReset: resetPanels, zoneSizes: { left: 260, right: 300, bottom: 220 }, panels: [
        { id: "scenes", title: "Scenes", icon: "scene", body: <Scenes scenes={scenes} current={current} onGo={go} onMove={editing ? (a, b) => { const now = doc.now.current.body.elements, to = moveScene(now, a, b), i = to.findIndex((e) => e.id === scenes[a].id); doc.apply({ elements: to, sel: caret(Math.max(0, i), 0) }, "", false); doc.surface.current?.reveal({ i, at: 0 }, true); } : undefined} /> },
        { id: "checkpoints", title: "Checkpoints", icon: "flag", body: <Checkpoints f={f} {...points} editing={lock.editing} looking={looking?.c.id ?? null} naming={naming} onNaming={setNaming} onLook={(c) => void look(c)} onBack={(c) => void back(c)} onSet={() => void checkpoint()} who={(id) => (id ? nameOf(id) : "Someone")} /> },
        { id: "props", title: "Properties", icon: "info", body: facts },
      ] }}
      status={<>{count(scenes.length, "scene")} · about {count(size.pages, "page")} · {count(size.words, "word")}{looking ? " · a checkpoint, read-only" : lock.editing ? "" : lock.live ? " · read-only, live" : " · read-only, read again every 5 s"}</>}>
      <div className="sc-app">
        {looking && <Banner tone="info" action={<>{lock.editing && <Button size="sm" variant="primary" icon="history" onClick={() => void back(looking.c)}>Roll back to it</Button>}<Button size="sm" onClick={() => setLooking(null)}>Back to the script</Button></>}>The checkpoint “{checkpointLabel(looking.c)}”</Banner>}
        {looking && <ReadText key={looking.c.id} body={looking.body} surface={read} />}
        {/* Kept, out of sight, while a checkpoint is looked at: the caret and what is typed stay. */}
        <div className="sc-app__text" hidden={!!looking}><ScriptText id={f.id} doc={doc} editing={lock.editing} onTitle={titlePage} onCaret={moved} /></div>
      </div>
    </AppFrame>
  );
}
