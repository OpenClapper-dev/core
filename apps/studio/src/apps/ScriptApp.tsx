// The Script app (docs/features/script.md, #619): a screenplay on one flowing page. A window that edits holds the edit lock
// (lock.ts), the others watch it as it changes. It saves by itself; checkpoints are what its writer goes back to.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Banner, Button, Dialog, dockShow, EmptyState, FindInput, FormField, BAR_GAP, LockControl, PropertyList, PropertyRow, PropertySection, SavedMark, Select, Spinner, TextArea, TextInput, ToolbarSpacer, useView, type CommandMenu, type DockLayout } from "@openclapper/design";
import {
  BREAKDOWN_FOLDER, BREAKDOWN_LABELS, caret, charactersOf, findText, hitAt, lockNumbers, MAX_TITLE_TEXT, unlockNumbers, moveScene, placesOf, scenesOf, scriptRefs, SCRIPT_ELEMENTS, SCRIPT_LABELS, scriptLength, setType, showMoment, tagPlaces, TITLE_FIELDS,
  type ElementType, type Pos, type Scene, type ScriptBody, type ScriptType, type Span, type TitleField, type TitlePage,
} from "@openclapper/model";
import * as api from "../api";
import type { Checkpoint, FileRec } from "../api";
import { count } from "../count";
import { fileSlate, kindOf } from "../fileKinds";
import { binFiles, duplicateFile, newShotIn, openFile, openFolder, showInFiles } from "../fileOps";
import * as store from "../files";
import { fileCommands, Frame, historyCommands } from "../Frame";
import { confirm, contextMenu, openDialog, toast, toastError } from "../hosts";
import { bind, useKeys } from "../keys";
import { useEditLock, type EditLock } from "../lock";
import { usePanels } from "../panels";
import { usePeople } from "../people";
import { useLive } from "../projects";
import { PropertySections } from "../propertyEditors";
import { labelOf, readerOf } from "../props";
import { checkpointLabel, Checkpoints, useCheckpoints } from "../script/Checkpoints";
import { bodyOf, useScriptDoc } from "../script/doc";
import { importScripts, SCRIPT_FILES } from "../script/importScript";
import { Elements } from "../script/Elements";
import { useBreakdown, useLinks } from "../script/links";
import { writesScript, type ScriptWriter } from "../script/open";
import { ReviewBar, ReviewBody, useReview, type Applied, type Reviewing } from "../script/Review";
import { doneWords } from "../script/reviewText";
import { Scenes } from "../script/Scenes";
import { takeScript } from "../script/rescue";
import { ReadText, ScriptText, usePaper, type TagKeys } from "../script/ScriptText";
import { markRanges, type ScriptSurface } from "../script/surface";
import { keyFor, tip } from "../shortcuts";
import { useUser } from "../user";
import * as wm from "../wm/wm";
import { StartScreen } from "./StartScreen";
import type { AppProps } from "./registry";
import { placeRoot } from "../place";

const PANELS: DockLayout = { left: { tabs: ["scenes", "elements"] }, right: { tabs: ["checkpoints", "props"] } };
const TITLE_LABELS: Record<TitleField, string> = { title: "Title", credit: "Credit", author: "Author", source: "Source", draft: "Draft", contact: "Contact" };

/** A script; opened without one, the start screen of the project's scripts, which also imports one. */
export function ScriptApp(p: AppProps) {
  const picker = useRef<HTMLInputElement>(null);
  if (p.win.resource?.type === "script") return <ScriptView {...p} />;
  const open = (f: FileRec) => wm.setResource(p.win.id, { type: "script", id: f.id });
  const field = <input ref={picker} type="file" accept={SCRIPT_FILES} multiple hidden onChange={(e) => { const t = e.currentTarget, files = [...(t.files ?? [])]; t.value = ""; void importScripts(placeRoot(p.projectId), files, undefined, open); }} />;
  return <StartScreen winId={p.win.id} projectId={p.projectId} type="script" adds={[{ id: "import", label: "Import a Fountain or text file…", icon: "upload", button: { text: "Import…" }, run: () => picker.current?.click() }]} setTitle={p.setTitle} setRoute={p.setRoute}>{field}</StartScreen>;
}

function ScriptView({ win, projectId, setTitle, setRoute, focused, close }: AppProps) {
  const id = win.resource?.id ?? "", { files } = store.useRoot(placeRoot(projectId));
  const f = files?.find((x) => x.id === id);
  useEffect(() => { setTitle(f?.name ?? "Script"); setRoute(id); }, [f?.name, id]);
  if (!files) return <div className="st-center"><Spinner /></div>;
  if (!f || f.type !== "script") return <EmptyState icon="script" title="This script is gone">It was deleted or moved to the recycle bin.</EmptyState>;
  return <Loaded key={f.id} f={f} files={files} projectId={projectId} active={focused} close={close} />;
}

/** A script's text; before that, what a page that went away could not save any more is saved. */
async function load(id: string): Promise<ScriptBody> {
  const x = await api.fetchFile(id), left = takeScript(localStorage, id, x.updated_at);
  if (!left) return bodyOf(x);
  // A reload: the page before may still hold the lock.
  await api.locksLeft.free(id);
  if (!left.late) try { return bodyOf(await api.putFile(id, { body: left.body, refs: scriptRefs(left.body) })); } catch { /* said below */ }
  toast("What was typed last before the page closed could not be kept: the script was changed since", { tone: "warning" });
  return bodyOf(x);
}
/** The project's list of files has no script's text (it would come with every read of it): it is read here, once. */
function Loaded(p: { f: FileRec; files: FileRec[]; projectId: string; active: boolean; close: () => void }) {
  const [text, setText] = useState<ScriptBody | null>(null), [error, setError] = useState<string | null>(null);
  const read = () => { setError(null); load(p.f.id).then(setText, (e: unknown) => setError(e instanceof Error ? e.message : String(e))); };
  useEffect(read, []);
  if (error) return <EmptyState icon="cloud-off" title="Could not load the script" action={<Button onClick={read}>Try again</Button>}>{error}</EmptyState>;
  return text ? <Editing {...p} text={text} /> : <div className="st-center"><Spinner /></div>;
}

/** The keys that tag, and as what. */
const TAGS = [["tagCharacter", "character"], ["tagExtra", "extra"], ["tagProp", "prop"], ["tagVehicle", "vehicle"], ["tagCostume", "costume"], ["tagMakeup", "makeup"], ["tagAnimal", "animal"], ["tagSound", "sound"], ["tagEffect", "effect"], ["tagDressing", "dressing"]] as const satisfies readonly (readonly [string, ElementType])[];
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

function Editing({ f, text, files, projectId, active, close }: { f: FileRec; /** What it is opened with. */ text: ScriptBody; files: FileRec[]; projectId: string; active: boolean; close: () => void }) {
  const user = useUser(), me = user.status === "signed-in" ? user.me.user : null;
  const liveNow = useLive(projectId), people = usePeople(projectId);
  const nameOf = (u: string) => (u === me?.id ? "You" : people.get(u) ?? "Someone");
  const lockRef = useRef<EditLock | null>(null), doc = useScriptDoc(f, text, projectId, lockRef);
  const lock = useEditLock(f, nameOf, doc.mine, doc.fresh, () => doc.flush(), { realtime: liveNow === "realtime", onRemote: (d) => doc.show(bodyOf(d)) });
  lockRef.current = lock;
  const [panels, setPanels, resetPanels] = usePanels("script", PANELS);

  // ---------- A checkpoint that is looked at stands in the text's place ----------
  const points = useCheckpoints(f, lock.editing), [naming, setNaming] = useState<string | null>(null);
  const [looking, setLooking] = useState<{ c: Checkpoint; body: ScriptBody } | null>(null), read = useRef<ScriptSurface | null>(null);
  // ---------- A breakdown's review, in the text's place too ----------
  const last = useBreakdown(f), [reviewing, setReviewing] = useState<Reviewing | null>(null), [applied, setApplied] = useState<Applied | null>(null);
  const review = useReview(f, files, last, reviewing, (a) => { setReviewing(null); setLooking(null); setApplied(a); void points.load(); });
  const editing = lock.editing && !looking && !reviewing, body = looking?.body ?? doc.body, els = body.elements, links = useLinks(els, files, last), tags = useRef<TagKeys | null>(null);
  const surface = () => (looking ? read.current : doc.surface.current);

  // A change from elsewhere on the page (a character renamed) is a step here while this window writes.
  const fromOutside = useRef<ScriptWriter>({ elements: () => [], change: async () => {} });
  fromOutside.current = {
    elements: () => doc.now.current.body.elements,
    change: (fn) => {
      const { body: { elements }, sel: { from, to } } = doc.now.current, next = fn(elements), at = (p: typeof from) => ({ i: p.i, at: Math.min(p.at, next[p.i]?.text.length ?? 0) });
      doc.apply({ elements: next, sel: { from: at(from), to: at(to) } }, "", false); doc.settle();
      return doc.flush();
    },
  };
  useEffect(() => (lock.editing ? writesScript(f.id, { elements: () => fromOutside.current.elements(), change: (fn) => fromOutside.current.change(fn) }) : undefined), [f.id, lock.editing]);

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
  const [q, setQ] = useState(""), [, seen] = useState(0), box = useRef<HTMLSpanElement>(null), view = useView(), owner = useRef({});
  // `from`: where the search starts while its words are typed; `hit`: the current match, by its element, since the text around it may change.
  const from = useRef<Pos>({ i: 0, at: 0 }), hit = useRef<Pos & { id?: string }>({ i: 0, at: 0 });
  const hits = useMemo(() => findText(els, q), [els, q]);
  const placeOf = (h: typeof hit.current): Pos => { const i = els[h.i]?.id === h.id ? h.i : els.findIndex((e) => e.id === h.id); return i < 0 ? h : { i, at: h.at }; };
  const n = hitAt(hits, placeOf(hit.current)), here = hits[n] ?? null;
  const goHit = (all: typeof hits, k: number) => { const h = all[k]; hit.current = { i: h.i, at: h.from, id: els[h.i]?.id }; seen((x) => x + 1); surface()?.reveal({ i: h.i, at: h.from }); };
  useEffect(() => {
    if (here) hit.current = { i: here.i, at: here.from, id: els[here.i]?.id };
    const s = surface();
    if (!s) return;
    let off: (() => void) | undefined;
    const t = view.setTimeout(() => { const rangeOf = (h: typeof here) => (h ? s.rangeOf(h.i, h.from, h.to) : null); off = markRanges(view, owner.current, hits.flatMap((h) => rangeOf(h) ?? []), rangeOf(here)); });
    return () => { view.clearTimeout(t); off?.(); };
  }, [hits, here, looking, view]);
  const find = (d: 1 | -1) => { if (!hits.length) return; goHit(hits, (n + d + hits.length) % hits.length); from.current = { ...hit.current }; };
  // From what is in sight when the search began, whatever each further letter scrolled to.
  const search = (v: string) => { if (!q) from.current = { i: surface()?.firstInSight() ?? 0, at: 0 }; setQ(v); const all = findText(els, v), k = hitAt(all, from.current); if (k >= 0) goHit(all, k); };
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
      doc.change(bodyOf(r.file), true); lock.noted(r.file);
      await points.load();
      void store.loadFiles(placeRoot(projectId), [f.id]);
      toast(r.kept ? `Rolled back to “${checkpointLabel(c)}”. What was there before is a checkpoint too.` : `Rolled back to “${checkpointLabel(c)}”`);
    } catch (e) { toastError(e); }
  };
  const breakDown = async (c: Checkpoint) => {
    try { setReviewing({ c, body: looking?.c.id === c.id ? looking.body : bodyOf(await api.fetchCheckpoint(f.id, c.id)) }); setApplied(null); } catch (e) { toastError(e); void points.load(); }
  };
  const undoBreakdown = async (id: string, ask: boolean) => {
    if (ask && !(await confirm({ title: "Undo the last breakdown?", message: "The files it made go to the recycle bin, the ones it moved there come back, and what it changed is as before. What was changed since stays, and so do files in use by now: a scene a shot names, with its set and characters.", confirmLabel: "Undo it" }))) return;
    try {
      const r = await api.undoBreakdown(f.id, id);
      setApplied(null);
      const parts = [r.binned && `${count(r.binned, "file")} moved to the recycle bin`, r.restored && `${r.restored} restored`, r.changed && `${r.changed} as before`, r.left && `${r.left} left as changed since`, r.kept && `${r.kept} kept, in use by now`].filter(Boolean);
      toast(`The breakdown is undone${parts.length ? `: ${parts.join(", ")}` : ""}`, { tone: "success" });
    } catch (e) { toastError(e); }
    await Promise.all([store.loadRoot(placeRoot(projectId)), points.load()]);
  };
  const fixed = scenes.filter((s) => doc.body.elements[s.at]?.number).length, scenesFixed = scenes.length > 0 && fixed === scenes.length;
  const numbers = (to: typeof lockNumbers) => { doc.apply({ elements: to(doc.now.current.body.elements), sel: doc.now.current.sel }, "", false); doc.settle(); };
  const titlePage = () => openDialog((shut) => <TitleDialog title={doc.now.current.body.title ?? {}} close={shut} onSave={(t) => { const { title: _, ...rest } = doc.now.current.body; doc.change(Object.keys(t).length ? { title: t, ...rest } : rest); }} />);

  const [paper, setPaper] = usePaper();
  const toFind = () => { const i = box.current?.querySelector("input"); i?.focus(); i?.select(); };
  const only = (fn: () => unknown) => () => { if (!editing) return false; void fn(); };
  useKeys(bind("script", {
    toScene: only(retype("scene")), toAction: only(retype("action")), toCharacter: only(retype("character")), toParenthetical: only(retype("parenthetical")), toDialogue: only(retype("dialogue")), toTransition: only(retype("transition")),
    toShot: only(retype("shot")), toSection: only(retype("section")), toSynopsis: only(retype("synopsis")), toNote: only(retype("note")),
    ...Object.fromEntries(TAGS.map(([action, as]) => [action, only(() => tags.current?.tag(as))])), tagOpen: () => { if (looking || reviewing) return false; tags.current?.open(); },
    prevScene: () => step(-1), nextScene: () => step(1),
    find: toFind, findNext: () => find(1), findPrev: () => find(-1),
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
  const key = (a: Parameters<typeof keyFor<"script">>[1]) => keyFor("script", a), off = !editing, away = !!review;
  const menus: CommandMenu[] = [
    { id: "file", label: "File", entries: [
      { id: "checkpoint", label: "Set a checkpoint", icon: "flag", kbd: key("checkpoint"), disabled: off, button: { text: true, primary: true }, run: () => void checkpoint() },
      { id: "save", label: "Save now", icon: "save", kbd: key("save"), disabled: off, run: () => void doc.flush() }, "-",
      { id: "title-page", label: "Title page…", icon: "file-text", disabled: off, run: titlePage },
      ...fileCommands({ duplicate: () => void doc.flush().then(() => duplicateFile(f)), bin: () => void doc.flush().then(() => binFiles(placeRoot(projectId), [f])).then((gone) => { if (gone) close(); }) }),
    ] },
    { id: "edit", label: "Edit", entries: [
      ...historyCommands(doc.undo, doc.redo, { undo: key("undo"), redo: key("redo") }, off), "-",
      { id: "find", label: "Find", icon: "search", kbd: key("find"), disabled: away, button: false, run: toFind },
      { id: "find-next", label: "Next match", kbd: key("findNext"), disabled: away || !hits.length, run: () => find(1) },
      { id: "find-prev", label: "Previous match", kbd: key("findPrev"), disabled: away || !hits.length, run: () => find(-1) },
    ] },
    { id: "view", label: "View", entries: [
      { id: "paper", label: "Paper", icon: "file", value: paper, pick: setPaper, options: [{ value: "white", label: "White always" }, { value: "theme", label: "Follow the theme" }] }, "-",
      { id: "scene-prev", label: "To the scene before", icon: "arrow-up", kbd: key("prevScene"), disabled: away || !scenes.length, run: () => step(-1) },
      { id: "scene-next", label: "To the next scene", icon: "arrow-down", kbd: key("nextScene"), disabled: away || !scenes.length, run: () => step(1) },
    ] },
    { id: "format", label: "Format", entries: [
      { id: "element", label: "Element", icon: "text", disabled: off || !at.id, value: at.type || null, pick: (t) => retype(t as ScriptType)(), options: SCRIPT_ELEMENTS.map((t) => ({ value: t, label: SCRIPT_LABELS[t], kbd: key(`to${t[0].toUpperCase()}${t.slice(1)}` as "toScene") })),
        button: { draw: () => <span className="sc-type"><Select size="sm" aria-label="Element" value={at.type} disabled={off || !at.id} onChange={(t) => t && retype(t as ScriptType)()} options={[...(at.type ? [] : [{ value: "", label: at.id ? "Several" : "Element", disabled: true }]), ...SCRIPT_ELEMENTS.map((t) => ({ value: t, label: SCRIPT_LABELS[t] }))]} /></span> } },
      { id: "tag", label: "Tag as", icon: "tag", disabled: off, items: TAGS.map(([action, as]) => ({ id: `tag-${as}`, label: BREAKDOWN_LABELS[as][0], icon: kindOf(as).glyph, kbd: key(action), run: () => tags.current?.tag(as) })) },
      { id: "tag-open", label: "What the tag stands for", kbd: key("tagOpen"), disabled: away || !!looking, run: () => tags.current?.open() }, "-",
      { id: "numbers", label: "Lock the scene numbers", icon: "lock", checked: scenesFixed, disabled: off || !scenes.length, run: () => numbers(scenesFixed ? unlockNumbers : lockNumbers) },
    ] },
  ];
  const goPlace = (i: number, from: number, to: number) => { const s = surface(); if (!s) return; s.select({ from: { i, at: from }, to: { i, at: to } }, { focus: !looking && lock.editing, scroll: false }); s.reveal({ i, at: from }, true); };
  return (
    <Frame app="script" file={f} slate={fileSlate(f)} name={f.name} onRename={lock.editing ? (to) => store.rename(f, to, lock.holder) : undefined} menus={menus}
      lock={<LockControl what="script" editing={lock.editing} by={lock.by} onStop={() => void lock.stop(async () => { await doc.flush(); })} onEdit={() => void lock.edit()} onTakeOver={() => void lock.takeOver()} />}
      saved={lock.editing ? <SavedMark state={doc.saved} /> : undefined}
      second={review ? <><ReviewBar r={review} /><ToolbarSpacer /><Button size="sm" onClick={() => setReviewing(null)}>Cancel</Button><Button size="sm" variant="primary" icon="check" loading={review.busy} disabled={!review.review || review.busy} onClick={() => void review.apply()}>Apply</Button></> : undefined}
      bar={review ? [] : ["undo", "redo", "element", BAR_GAP, "checkpoint"]}
      search={review ? undefined : <span ref={box} className="sc-find"><FindInput value={q} onChange={search} count={hits.length} at={n} onStep={find} onLeave={leaveFind}
        tips={{ find: tip("Find", "script", "find"), prev: tip("Previous match", "script", "findPrev"), next: tip("Next match", "script", "findNext") }} /></span>}
      dock={{ layout: panels, onLayoutChange: setPanels, onReset: resetPanels, oneSide: true, zones: review ? [] : undefined, zoneSizes: { left: 260, right: 300, bottom: 220 }, panels: [
        { id: "scenes", title: "Scenes", icon: "scene", body: <Scenes scenes={scenes} current={current} marks={links.broken ? links.marks : undefined} onMenu={links.broken ? (s, e) => { const file = links.sceneFile(s.id), set = s.heading.place ? links.fileOf("set", s.heading.place) : null; contextMenu(e, [file && { id: "file", label: "Show the scene in Files", icon: "folder-open", run: () => showInFiles(file, links.map) }, file && { id: "shot", label: "New shot", icon: "film-frame", run: () => void newShotIn(file) }, set && { id: "set", label: `Open “${labelOf(set)}”`, icon: "home", run: () => openFile(set, links.map) }]); } : undefined} onGo={go} onMove={editing ? (a, b) => { const now = doc.now.current.body.elements, to = moveScene(now, a, b), i = to.findIndex((e) => e.id === scenes[a].id); doc.apply({ elements: to, sel: caret(Math.max(0, i), 0) }, "", false); doc.settle(); doc.surface.current?.reveal({ i, at: 0 }, true); } : undefined} /> },
        { id: "checkpoints", title: "Checkpoints", icon: "flag", body: <Checkpoints f={f} {...points} editing={lock.editing} looking={looking?.c.id ?? null} naming={naming} onNaming={setNaming} onLook={(c) => void look(c)} onBack={(c) => void back(c)} onSet={() => void checkpoint()} onBreak={f.home ? undefined : (c) => void breakDown(c)} onUndo={() => { if (last) void undoBreakdown(last.id, true); }} who={(id) => (id ? nameOf(id) : "Someone")} /> },
        { id: "elements", title: "Elements", icon: "tag", body: <Elements links={links} onGo={(p) => goPlace(p.i, p.from, p.to)} onTag={editing ? (at) => { const now = doc.now.current.body.elements; doc.apply({ elements: tagPlaces(now, at.filter((m) => now[m.i] === els[m.i]), "character"), sel: doc.now.current.sel }, "", false); doc.settle(); } : undefined} /> },
        { id: "props", title: "Properties", icon: "info", body: facts },
      ] }}
      status={review ? <>The checkpoint “{checkpointLabel(review.on.c)}”, {last ? <>compared with the last breakdown, {showMoment(last.at)}</> : "never broken down before"}{review.review?.counts.conflicts ? <> · {count(review.review.counts.conflicts, "conflict")}</> : ""}</> : <>{count(scenes.length, "scene")} · about {count(size.pages, "page")} · {count(size.words, "word")}{looking ? " · a checkpoint, read-only" : lock.editing ? "" : lock.live ? " · read-only, live" : " · read-only, read again every 5 s"}</>}>
      <div className="sc-app">
        {applied && !review && <Banner tone="success" onDismiss={() => setApplied(null)} action={<>
          {editing && !scenesFixed && <Button size="sm" icon="lock" title="A scene put between two is then 12A, and the others keep their numbers" onClick={() => numbers(lockNumbers)}>Lock the scene numbers</Button>}
          {applied.counts.made > 0 && <Button size="sm" icon="folder-open" onClick={() => openFolder(store.fixedFolder(files, BREAKDOWN_FOLDER)?.id ?? null)}>Show in Files</Button>}
          {last?.id === applied.id && <Button size="sm" icon="undo" onClick={() => void undoBreakdown(applied.id, false)}>Undo</Button>}
        </>}>Broken down: {doneWords(applied.counts)}{applied.counts.skipped ? `, ${applied.counts.skipped} left for later` : ""}</Banner>}
        {review && <ReviewBody r={review} label={checkpointLabel(review.on.c)} />}
        {looking && !review && <Banner tone="info" action={<>{!f.home && <Button size="sm" variant="primary" icon="files" onClick={() => void breakDown(looking.c)}>Break down…</Button>}{lock.editing && <Button size="sm" icon="history" onClick={() => void back(looking.c)}>Roll back to it</Button>}<Button size="sm" onClick={() => setLooking(null)}>Back to the script</Button></>}>The checkpoint “{checkpointLabel(looking.c)}”</Banner>}
        {looking && !review && <ReadText key={looking.c.id} body={looking.body} surface={read} />}
        {/* Kept, out of sight, while a checkpoint is looked at: the caret and what is typed stay. */}
        <div className="sc-app__text" hidden={!!looking || !!review}><ScriptText id={f.id} doc={doc} editing={lock.editing} links={links} current={looking ? null : at.id} keys={tags} onTitle={titlePage} onCaret={moved} /></div>
      </div>
    </Frame>
  );
}
