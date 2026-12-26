// The Shot, Set and Location apps (docs/features/shots.md, docs/rewrite/ux-3-shot.md): one window per file. A stage
// with the picture at the progression's playhead (or a content entry looked at), the file's properties beside it,
// and below the progression editor (shots only: one of the shot's progressions as a small timeline) and the content
// list. A canvas is edited in place: the canvas tool takes the stage. What is made inside a shot is an internal file
// of it; a progression is one too (#426 feedback 4), and the canvases made for it (its zooms, its overlay) are its own.
// Files are gathered from the docked Files panel (#568): into the content once each, into a progression as often as wanted.
import { takenFrame } from "../canvas/geometry";
import { getPrefs } from "../prefs";
import "../shots/shots.css";
import type { JSX } from "preact";
import { createPortal } from "preact/compat";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  AppIcon, Badge, Banner, Button, Checkbox, Dock, DropdownMenu, EmptyState, Icon, LockControl, NumberInput, PropertyList, PropertyRow, PropertySection, Segmented, Select, Slider, Spinner, StatusBar, TextInput, Toolbar, ToolbarSpacer,
  cx, dockCollapse, dockShow, insertAt, layerOf, moved, ontoTargets, useDropTargets, useSort, type DockLayout, type DockPanel, type Dragged,
} from "@openclapper/design";
import { DEFAULT_ITEM_MS, ITEM_MS, emptyCanvas, fileTypes, itemUnits, newProgression, type CanvasBody, type ItemData, type PresetBody, type Progression } from "@openclapper/model";
import * as api from "../api";
import type { FileRec, FileUse } from "../api";
import { fileSlate, kindOf } from "../fileKinds";
import { duplicateFile, openFile } from "../fileOps";
import * as store from "../files";
import { confirm, contextMenu, toast, toastError, type MenuEntry } from "../hosts";
import { bind, useKeys } from "../keys";
import { useNaming } from "../naming";
import { presetsIn } from "../optics";
import { usePanels } from "../panels";
import { usePeople } from "../people";
import { PhotoFactsSections } from "../photoParts";
import { addStarter, labelOf, labelTip, ownNameOf, readerOf } from "../props";
import { PropertySections } from "../propertyEditors";
import { useProjects } from "../projects";
import { keyFor } from "../shortcuts";
import { useUser } from "../user";
import { useEditLock, type EditLock } from "../lock";
import type { BrowserSession } from "../browser";
import { FilesPanel, type FilesTarget } from "../FilesPanel";
import { picksIn, PICTURES } from "../picking";
import { progChange, useDoc, useProgDoc, type Item, type ProgDoc } from "../shots/doc";
import { coverOf, frameIdsOf, pictureOf, progressionsOf, timesOf } from "../shots/progression";
import { Generator, zoomBlocker, type Made } from "../shots/Generator";
import { Pic } from "../shots/Pic";
import { see, type Mode, type PicCtx, type PicRef } from "../shots/picture";
import { CONTENT, itemFor, itemKind, itemKindLabel, useProgressionEditor } from "../shots/ProgressionEditor";
import { clock } from "../shots/progressionParts";
import { Editing } from "./CanvasApp";
import { StartScreen } from "./StartScreen";
import { count } from "../count";
import type { AppProps } from "./registry";
import { FileLabel } from "../labels";

const SOURCE = { own: "its own frame", default: "the default frame", picture: "the canvas's picture", none: "no frame" } as const;
/** Folded until files are added: the panel is wide, and most of the time a shot is only looked at. */
const FILES_FOLDED: DockLayout["left"] = { tabs: ["files"], collapsed: true };
const PANELS: DockLayout = { left: FILES_FOLDED, right: { tabs: ["props"] }, bottom: { dir: "col", kids: [{ tabs: ["prog"] }, { tabs: ["content"] }] } };
const PLACE_PANELS: DockLayout = { left: FILES_FOLDED, right: { tabs: ["props"] }, bottom: { tabs: ["content"] } };
/** Mounted in a timeline the room is smaller: the progression and the content share the lower place as tabs. */
const HOSTED_PANELS: DockLayout = { left: FILES_FOLDED, right: { tabs: ["props"] }, bottom: { tabs: ["prog", "content"] } };
const isPicture = (f: FileRec | undefined) => !!f && (f.type === "photo" || f.type === "canvas");

/** What the content of a set or a location takes: any file a person makes or imports, but not what only sorts, points or sets up. A shot takes pictures. */
const PLACE_TAKES = () => fileTypes().filter((t) => t.roots.includes("project") && !t.holds && !t.onlyIn && !t.insideOf && !["shortcut", "filter", "preset"].includes(t.type)).map((t) => t.type);
const COVER_TYPES = new Set(["photo", "canvas", "progression"]);
const EMPTY: ProgDoc = { body: newProgression(), items: [], overlay: null };

/** A shot, set or location (by the window's app); opened without one, the start screen of that type (#426). */
export function ShotApp(p: AppProps) {
  return p.resource ? <ShotView {...p} /> : <StartScreen winId={p.win.id} projectId={p.projectId} type={p.win.app} setTitle={p.setTitle} setRoute={p.setRoute} />;
}

function ShotView({ win, resource, projectId, setTitle, setRoute, focused }: AppProps) {
  const id = resource?.id ?? "";
  const { files, bin } = store.useRoot({ project: projectId });
  const f = files?.find((x) => x.id === id);
  useEffect(() => { setTitle(f?.name ?? kindOf(resource?.type ?? "shot").label); setRoute(id); }, [f?.name, id]);
  void win;
  if (!files) return <div className="oc-app st-center"><Spinner /></div>;
  if (!f) return <div className="oc-app"><EmptyState icon={kindOf(resource?.type ?? "shot").glyph} title="This file is gone">It was deleted or moved to the recycle bin.</EmptyState></div>;
  return <ShotWindow key={f.id} f={f} files={files} bin={bin ?? []} projectId={projectId} active={focused} />;
}

/** The window of one shot, set or location; a timeline mounts it in place (`hosted`). */
export function ShotWindow({ f, files, bin, projectId, active, hosted }: { f: FileRec; files: FileRec[]; bin: FileRec[]; projectId: string; active: boolean; hosted?: boolean }) {
  const shot = f.type === "shot", kind = kindOf(f.type);
  const lockRef = useRef<EditLock | null>(null);
  const { doc, change, flush: flushDoc, reset } = useDoc(f, shot ? lockRef : undefined);
  const map = useMemo(() => new Map([...bin, ...files].map((x) => [x.id, x])), [files, bin]);
  const contentRefs = doc.content.map((to) => ({ kind: "content", to, data: null }));
  // The shot's progressions: files inside it that its content lists (#426 feedback 4); one at a time in the panel.
  const progs = shot ? progressionsOf({ refs: contentRefs }, map) : [];
  const [activeId, setActive] = useState<string | null>(null);
  const progFile = progs.find((x) => x.id === activeId) ?? progs[0];
  const pd = useProgDoc(progFile, lockRef);
  const flush = async () => { await flushDoc(); await pd.flush(); };
  const presetList = presetsIn(files);
  const ctx: PicCtx = { files: map, presets: new Map(presetList.map((p) => [p.id, p.body as PresetBody])) };
  const user = useUser();
  const me = user.status === "signed-in" ? user.me.user : null;
  const project = useProjects().list?.find((p) => p.id === projectId);
  const people = usePeople(project?.workspace_id);
  const nameOf = (u: string) => (u === me?.id ? "You" : people.get(u) ?? "Someone");
  // A shot is edited by one window at a time (one lock per file, whichever window edits it); others watch.
  const lock = useEditLock(f, nameOf, (x) => { reset(x); void store.loadRoot({ project: projectId }); }, () => void flush(), { off: !shot, realtime: project?.canvas_live === "realtime", onRemote: (d) => reset({ body: d.body, refs: d.refs as FileRec["refs"] }) });
  lockRef.current = lock;
  const readonly = shot && !lock.editing;
  const ro = readonly ? { inert: true, className: "sh-readonly" } : {};

  const [mode, setMode] = useState<Mode>("crop");
  const [tab, setTab] = useState("file");
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  /** A content entry looked at on the stage instead of the playhead's picture. */
  const [preview, setPreview] = useState<string | null>(null);
  const filesSession = useRef<BrowserSession | null>(null);
  const [gen, setGen] = useState<{ gap: number; edit?: Item; start?: string } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [lines, setLines] = useState("cards");
  const [uses, setUses] = useState<FileUse[]>([]);
  useEffect(() => { void api.fetchUses(f.id).then(setUses, () => setUses([])); }, [f.id, f.updated_at]);
  const [panels, setPanels, resetPanels] = usePanels(f.type, hosted ? HOSTED_PANELS : shot ? PANELS : PLACE_PANELS, hosted ? "hosted" : undefined);

  const pdoc: ProgDoc | null = shot && progFile && pd.doc ? pd.doc : null;
  const prog: Progression | null = pdoc?.body ?? null;
  const items = pdoc?.items ?? [];
  const times = prog ? timesOf(prog, items, map) : [];
  const total = times.reduce((a, b) => a + b, 0);
  const starts = times.map((_, i) => times.slice(0, i).reduce((a, b) => a + b, 0));
  const tt = Math.min(t, total);
  const atI = items.length ? Math.max(0, starts.findIndex((s, i) => tt < s + times[i] || i === items.length - 1)) : -1;
  const atU = atI >= 0 && times[atI] ? Math.min(1, (tt - starts[atI]) / times[atI]) : 0;

  // ---------- Undo for the progression (Ctrl+Z), one history per progression ----------
  const hist = useRef<{ id: string | null; past: ProgDoc[]; future: ProgDoc[]; merge: string | null }>({ id: null, past: [], future: [], merge: null });
  if (hist.current.id !== (progFile?.id ?? null)) hist.current = { id: progFile?.id ?? null, past: [], future: [], merge: null };
  const [, bump] = useState(0);
  const editProg = (fn: (d: ProgDoc) => ProgDoc, merge?: string) => {
    if (!pdoc || readonly) return;
    const h = hist.current;
    if (!merge || merge !== h.merge) { h.past.push(pdoc); if (h.past.length > 100) h.past.shift(); }
    h.merge = merge ?? null; h.future = [];
    const next = fn(pd.doc ?? pdoc);
    pd.change(() => next); bump((n) => n + 1);
    sweep(pd.doc ?? pdoc, next);
  };
  const jump = (from: "past" | "future") => {
    const h = hist.current, d = h[from].pop();
    if (!d || !pdoc || readonly) return;
    h[from === "past" ? "future" : "past"].push(pdoc); h.merge = null;
    pd.change(() => d); setSel([]); bump((n) => n + 1);
    sweep(pdoc, d);
  };
  /**
   * The progression's own canvases (its zooms) go to the bin with the last item that showed them, so none lingers
   * unused; an undo that brings such an item back restores its canvas.
   */
  const sweep = (before: ProgDoc, after: ProgDoc) => {
    if (!progFile) return;
    const uses = (d: ProgDoc) => new Set([...d.items.map((i) => i.to), ...(d.overlay ? [d.overlay] : [])]);
    const was = uses(before), now = uses(after), own = (id: string) => { const x = map.get(id); return x?.type === "canvas" && x.internal_of === progFile.id ? x : null; };
    const gone = [...was].filter((id) => !now.has(id) && own(id) && !own(id)!.deleted_at);
    const back = [...now].filter((id) => own(id)?.deleted_at);
    if (gone.length) void store.bin({ project: projectId }, gone).catch(toastError);
    if (back.length) void store.restore({ project: projectId }, back).catch(toastError);
  };

  // Playback runs on the clock from the playhead, so a smooth move takes the time it says.
  const totalRef = useRef(total);
  totalRef.current = total;
  useEffect(() => {
    if (!playing) return;
    let last = performance.now(), raf = 0;
    const tick = (now: number) => {
      const dt = now - last; last = now;
      setT((x) => { const n = x + dt; if (n >= totalRef.current) { setPlaying(false); return totalRef.current; } return n; });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);
  const seek = (ms: number) => { setPreview(null); setT(Math.max(0, Math.min(ms, total))); };
  const togglePlay = () => { if (!items.length) return; setPreview(null); if (!playing && tt >= total - 1) setT(0); setPlaying(!playing); };
  const pickProgression = (id: string) => { setActive(id); setSel([]); setT(0); setPlaying(false); setPreview(null); if (editing) done(); };

  // ---------- What the stage shows ----------
  /** What a content entry shows: a progression its first picture. */
  const entryRef = (id: string): { ref: PicRef; def: Progression["frame"] } => {
    const x = map.get(id);
    if (x?.type !== "progression") return { ref: { to: id }, def: null };
    const c = coverOf({ type: "shot", refs: [{ kind: "content", to: id, data: null }] }, map);
    return c ? { ref: c.ref, def: c.def } : { ref: { to: id }, def: null };
  };
  const previewing = preview != null && doc.content.includes(preview) ? preview : null;
  const fromProg = !previewing && atI >= 0;
  const item: Item | null = fromProg ? items[atI] : null;
  const pic = item ? pictureOf(item, map, atU) : null;
  const shown = previewing ? entryRef(previewing) : pic ? { ref: pic.ref, def: prog!.frame } : doc.content.length && !pdoc ? entryRef(doc.content[0]) : null;
  const seen = shown ? see(shown.ref, ctx, shown.def, pic?.u ?? 0) : null;
  const entry = seen?.file && !seen.missing ? seen.file : null;
  const overlayFile = prog && pdoc?.overlay ? map.get(pdoc.overlay) : undefined;
  const overlaySrc = overlayFile && !overlayFile.deleted_at && overlayFile.updated_at !== overlayFile.created_at ? api.renderUrl(overlayFile, "render") : null;
  const over = item && prog?.overlayShown ? overlaySrc : null;
  const internal = files.filter((x) => x.internal_of === f.id);
  const cover = coverOf({ type: f.type, refs: contentRefs }, map);
  const thumbAt = doc.content.findIndex((id) => { const x = map.get(id); return !!x && !x.deleted_at && COVER_TYPES.has(x.type); });
  const isThumb = !!progFile && doc.content[thumbAt] === progFile.id;

  // The canvas tool needs the room: the lists fold away while it is mounted and can be pulled up again. Drawing the
  // overlay keeps the progression open: scrubbing it changes the picture seen behind the overlay.
  const fold = (c: boolean, prog = c) => setPanels(dockCollapse(dockCollapse(panels, "prog", prog), "content", c));
  const edit = (id: string) => { setPlaying(false); if (!editing) fold(true, id !== pdoc?.overlay); else if (id === pdoc?.overlay) setPanels(dockCollapse(panels, "prog", false)); setEditing(id); };
  const [dim, setDim] = useState(true);
  const overlayEditing = !!editing && editing === pdoc?.overlay;
  // Behind the overlay while it is drawn: the picture at the playhead, through its frame.
  const atPic = atI >= 0 ? pictureOf(items[atI], map, atU) : null;
  const backdropSeen = atPic ? see(atPic.ref, ctx, prog!.frame, atPic.u) : null;
  const done = () => { if (editing) fold(false); setEditing(null); };
  const open = (x: FileRec) => openFile(x, map);
  /** Brings the Files panel up; a canvas edited here gives the sides back first. */
  const showFiles = () => { setPanels(dockShow(editing ? dockCollapse(dockCollapse(panels, "prog", false), "content", false) : panels, "files")); setEditing(null); };
  const patchItem = (key: string, data: Partial<ItemData>) => editProg((d) => ({ ...d, items: d.items.map((i) => (i.key === key ? { ...i, data: { ...i.data, ...data } } : i)) }));

  /** Whether anything of this shot still points at a file: its content, or an item or the overlay of one of its progressions. */
  const usedHere = (id: string, content: readonly string[]) => content.includes(id)
    || progs.some((p) => (p.id === progFile?.id && pdoc ? [...pdoc.items.map((i) => i.to), ...(pdoc.overlay ? [pdoc.overlay] : [])] : (p.refs ?? []).map((r) => r.to)).includes(id));
  /** Moves a file to the top of the content (adding it when it is not listed): the shot's thumbnail now. */
  const toTop = (id: string) => {
    change((x) => ({ content: [id, ...x.content.filter((c) => c !== id)] }));
    toast(`“${map.get(id) ? labelOf(map.get(id)!) : "It"}” is the shot's thumbnail now${map.get(id)?.type === "progression" ? ": its first picture" : ""}`, { tone: "info" });
  };
  const removeEntry = (i: number) => {
    const id = doc.content[i], x = map.get(id), content = doc.content.filter((_, j) => j !== i);
    // A progression lives only inside this shot: it goes with its entry, after asking.
    if (x?.type === "progression" && !x.deleted_at) { void removeProgression(x); return; }
    change({ content }); setPreview(null);
    if (x && x.internal_of === f.id && !usedHere(id, content)) void store.bin({ project: projectId }, [id]).catch(toastError);
  };
  /** A new progression inside this shot, at the end of its content, with what it starts with; it opens in the panel. */
  const newProgressionFile = async (start: Partial<ProgDoc> = {}, named?: string) => {
    const id = crypto.randomUUID();
    let n = progs.length + 1;
    while (progs.some((p) => p.name === `Progression ${n}`)) n++;
    const d: ProgDoc = { ...EMPTY, ...start };
    await api.putFileLocked(id, { type: "progression", project_id: projectId, internal_of: f.id, name: named ?? `Progression ${n}`, ...progChange(d) }, lock.holder);
    change((x) => ({ content: [...x.content, id] }));
    await store.loadRoot({ project: projectId });
    pickProgression(id);
    return id;
  };
  /** Files (or one frame of a canvas) as new items at `gap`; without a progression they start one. */
  const insertFiles = (refs: { to: string; frame?: string }[], gap: number) => {
    const made = refs.map((r) => itemFor(r, DEFAULT_ITEM_MS));
    if (pdoc) editor.insertItems(made, gap);
    else void newProgressionFile({ items: made }).catch(toastError);
  };
  /** Files into the content at a place, each once. */
  const addContent = (refs: PicRef[], at = doc.content.length) => {
    const ids = [...new Set(refs.map((r) => r.to))].filter((x) => !doc.content.includes(x));
    if (!ids.length) return;
    change((x) => ({ content: [...x.content.slice(0, at), ...ids, ...x.content.slice(at)] }));
    toast(`${count(ids.length, "file")} added to the content`, { tone: "info" });
  };
  /** A new canvas made inside this file (blank, or on a photo), put into its content after `after`, and edited here. */
  const newCanvas = async (photo?: FileRec, afterIndex?: number) => {
    try {
      const id = crypto.randomUUID();
      const body = photo ? { ...emptyCanvas(), surface: { kind: "photo" }, ...takenFrame(photo, new Set([...files].filter((x) => x.type === "preset" && !x.deleted_at).map((x) => x.id)), getPrefs().canvasTakesFrame) } : emptyCanvas();
      await api.createFile({ project: projectId }, id, { type: "canvas", internal_of: f.id, body, ...(photo ? { refs: [{ kind: "base", to: photo.id }] } : {}) });
      const at = afterIndex == null ? doc.content.length : afterIndex + 1;
      change({ content: [...doc.content.slice(0, at), id, ...doc.content.slice(at)] });
      await store.loadRoot({ project: projectId });
      setPreview(id); edit(id);
    } catch (e) { toastError(e); }
  };
  const addOverlay = async () => {
    if (!progFile) return;
    try {
      const id = crypto.randomUUID(), aspect = seen?.rect ? (seen.rect.w * seen.aspect) / seen.rect.h : seen?.aspect ?? 16 / 9;
      const body: CanvasBody = { ...emptyCanvas(Math.min(10, Math.max(0.1, aspect))), surface: { kind: "blank", aspect: Math.min(10, Math.max(0.1, aspect)), color: null } };
      await api.createFile({ project: projectId }, id, { type: "canvas", name: "Overlay", internal_of: progFile.id, body });
      editProg((d) => ({ ...d, overlay: id, body: { ...d.body, overlayShown: true } }));
      await store.loadRoot({ project: projectId });
      edit(id);
    } catch (e) { toastError(e); }
  };
  /**
   * The generator's zoom: one canvas inside the progression and one zoom block, inserted at `gen.gap`. Opened on a
   * zoom block (`gen.edit`), it changes that block's canvas (photo, frames, name) and the block's time and mode.
   */
  const generate = async (m: Made) => {
    const gap = gen?.gap ?? items.length, editItem = gen?.edit;
    setGen(null);
    try {
      // A changed zoom is a fresh canvas in place of the old one (which goes to the bin with its last item, and
      // comes back on undo): a generated canvas is never drawn on, so it keeps showing its photo, not a render.
      if (m.canvas && editItem && progFile) {
        const id = crypto.randomUUID();
        await api.createFile({ project: projectId }, id, { type: "canvas", name: m.name, internal_of: progFile.id, body: { ...emptyCanvas(), surface: { kind: "photo" }, frames: m.frames, picture: m.frames[0]?.id ?? null }, refs: [{ kind: "base", to: m.photo }] });
        await store.loadRoot({ project: projectId });
        editProg((d) => ({ ...d, items: d.items.map((x) => (x.key === editItem.key ? { ...x, to: id, data: m.item } : x)) }));
        toast(`“${m.name}” changed`, { tone: "info" });
        return;
      }
      const pid = progFile?.id ?? await newProgressionFile();
      const id = crypto.randomUUID();
      const body: CanvasBody = { ...emptyCanvas(), surface: { kind: "photo" }, frames: m.frames, picture: m.frames[0]?.id ?? null };
      await api.createFile({ project: projectId }, id, { type: "canvas", name: m.name, internal_of: pid, body, refs: [{ kind: "base", to: m.photo }] });
      await store.loadRoot({ project: projectId });
      const made: Item = { key: `z${id}`, to: id, data: m.item };
      if (pdoc && progFile?.id === pid) editor.insertItems([made], Math.min(gap, items.length));
      else await store.saveFile(pid, progChange({ ...EMPTY, items: [made] }), lock.holder).then(() => store.loadRoot({ project: projectId }));
      toast(`Zoom added from “${m.name}”`, { tone: "info" });
    } catch (e) { toastError(e); }
  };
  /** A zoom block in steps as single frames of its canvas, each its own item with its part of the time. */
  const split = (it: Item) => {
    const ids = frameIdsOf(map, it.to), n = ids.length;
    if (it.data.zoom?.mode !== "steps" || n < 2) return;
    const ms = Math.max(100, Math.round(it.data.ms / n / 100) * 100);
    const parts: Item[] = ids.map((frame) => ({ key: `${it.key}-${frame}`, to: it.to, data: { ms, frame } }));
    editProg((d) => ({ ...d, items: d.items.flatMap((x) => (x.key === it.key ? parts : [x])) }));
    setSel(parts.map((p) => p.key));
    toast(`Split into ${count(n, "frame")}`, { tone: "info" });
  };
  /** The photos that belong to the shot: listed in its content, shown by its progressions, or the base of such a canvas. */
  const inShot = new Set<string>();
  for (const id of [...doc.content, ...progs.flatMap((p) => (p.id === progFile?.id && pdoc ? pdoc.items.map((i) => i.to) : (p.refs ?? []).filter((r) => r.kind === "item").map((r) => r.to)))]) {
    const x = map.get(id);
    if (x?.type === "photo") inShot.add(id);
    const base = x?.type === "canvas" ? x.refs?.find((r) => r.kind === "base")?.to : undefined;
    if (base) inShot.add(base);
  }
  const removeProgression = async (p: FileRec) => {
    if (!(await confirm({ danger: true, title: `Delete “${p.name}”?`, confirmLabel: "Delete", message: `Its zooms and its overlay go with it. Photos and canvases it shows stay in the project.${doc.content[thumbAt] === p.id ? " It is the shot's thumbnail: the next item takes over." : ""}` }))) return;
    await pd.flush();
    change((x) => ({ content: x.content.filter((c) => c !== p.id) }));
    setActive(null); setSel([]); setT(0); setPlaying(false);
    try { await store.bin({ project: projectId }, [p.id]); toast(`“${p.name}” deleted`, { tone: "info" }); } catch (e) { toastError(e); }
  };
  // Files made inside this one have no other place to be named (#569): on their card or row in the content, under the
  // lock this window holds, which for a canvas edited here is the editor's own.
  const contentRef = useRef<HTMLDivElement>(null);
  const canvasHolder = useRef<string | null>(null);
  const naming = useNaming(contentRef, map, (x) => open(x), (x, to) => store.rename(x, to, (x.id === editing ? canvasHolder.current : null) ?? (lock.held() ? lock.holder : undefined)));
  const named = (x: FileRec | undefined): x is FileRec => !readonly && !!x?.internal_of && !x.deleted_at;
  useKeys(bind("shot", {
    rename: () => {
      const at = contentRef.current, id = at?.ownerDocument.activeElement?.closest<HTMLElement>("[data-file-id]");
      const x = map.get((id && at!.contains(id) ? id.dataset.fileId : previewing) ?? "");
      if (named(x)) naming.rename(x); else return false;
    },
  }), active);
  const duplicateProgression = async (p: FileRec) => {
    try {
      await pd.flush();
      const id = crypto.randomUUID();
      await api.duplicateFile(p.id, { id, name: `${p.name} (copy)` });
      change((x) => ({ content: [...x.content, id] }));
      await store.loadRoot({ project: projectId });
      pickProgression(id);
      toast(`“${p.name} (copy)” added`, { tone: "info" });
    } catch (e) { toastError(e); }
  };
  const release = async (x: FileRec) => {
    if (!(await confirm({ title: `Make “${labelOf(x)}” a project file?`, message: `It appears in Files and in search, and other files can use it. This cannot be undone.`, confirmLabel: "Make it a project file" }))) return;
    try { await api.releaseFile(x.id); await store.loadRoot({ project: projectId }); toast(`“${labelOf(x)}” is now a file of the project`, { tone: "info" }); } catch (e) { toastError(e); }
  };
  const binIt = async () => {
    if (!(await confirm({ danger: true, title: `Move “${f.name}” to the recycle bin?`, confirmLabel: "Move to the recycle bin", message: internal.length ? `Its ${count(internal.length, "internal file")} (${internal.map(labelOf).join(", ")}) ${internal.length === 1 ? "goes" : "go"} with it. The files in its content stay where they are.` : "The files in its content stay where they are." }))) return;
    await flush();
    try { await store.bin({ project: projectId }, [f.id]); } catch (e) { toastError(e); }
  };

  // ---------- The progression editor ----------
  const editor = useProgressionEditor({
    shot: f.id, file: progFile ?? f, doc: pdoc ?? EMPTY, progs, files: map, ctx, presets: presetList, readonly,
    keys: active && shot && !hosted && !!pdoc && !editing && gen == null,
    overlaySrc, overlayEditing: !!pdoc?.overlay && editing === pdoc.overlay,
    times, starts, total, t: tt, seek, playing, togglePlay, sel, setSel: (k) => { setSel(k); if (k.length) { setPreview(null); setTab("entry"); } },
    edit: editProg, undo: () => jump("past"), redo: () => jump("future"), canUndo: hist.current.past.length > 0, canRedo: hist.current.future.length > 0,
    isThumb, useAsThumb: () => progFile && toTop(progFile.id),
    pick: pickProgression, addNew: () => void newProgressionFile().catch(toastError),
    rename: () => progFile && naming.rename(progFile), duplicate: () => progFile && void duplicateProgression(progFile), remove: () => progFile && void removeProgression(progFile),
    generate: (gap) => setGen({ gap }), editZoom: (it) => setGen({ gap: items.indexOf(it), edit: it }), split: (it) => split(it),
    // The panel adds at the playhead, so that goes to where the pictures are wanted.
    addPictures: (gap) => { seek(starts[gap] ?? total); showFiles(); toast(`Drag pictures onto the track, or select one and add it to ${progFile?.name ?? "the progression"}`, { tone: "info" }); },
    addOverlay: () => void addOverlay(), editOverlay: () => pdoc?.overlay && (editing === pdoc.overlay ? done() : edit(pdoc.overlay)),
    editCanvas: edit, thumbFile: toTop, insertFiles,
  });
  // A content card dragged out of its list onto the track becomes an item there, or starts a progression.
  const toTrack = ontoTargets(() => contentRef.current, (i) => {
    const x = map.get(doc.content[i]);
    return shot && !readonly && x && isPicture(x) ? CONTENT.of({ shot: f.id, id: x.id }, { icon: <AppIcon {...fileSlate(x)} size={20} />, name: labelOf(x) }) : null;
  });
  const drops = useDropTargets();
  const picturesIn = (d: Dragged) => { const c = CONTENT.in(d); return c ? (c.shot === f.id ? [{ to: c.id }] : []) : picksIn(d, map, PICTURES); };
  const startProg = drops.target("start", { accepts: (d) => shot && !readonly && picturesIn(d).length > 0, onDrop: (d) => insertFiles(picturesIn(d), 0) });
  // Files from the Files panel, a Files window or the desktop: into the content where they are dropped, at its end on the stage.
  const contentTakes = useMemo(() => (shot ? PICTURES : PLACE_TAKES()), [shot]);
  const newIn = (d: Dragged) => (readonly ? [] : picksIn(d, map, contentTakes).filter((r) => r.to !== f.id && !doc.content.includes(r.to)));
  const [gapLine, setGapLine] = useState<{ at: JSX.CSSProperties; layer: Element } | null>(null);
  const gapAt = (el: HTMLElement, e: PointerEvent) => insertAt(el, [...el.querySelectorAll("[data-sort]")], e, lines === "list" ? "y" : "grid");
  const intoContent = drops.target("content", {
    accepts: (d) => newIn(d).length > 0,
    onOver: (_d, e, el) => {
      if (!e || !doc.content.length) { setGapLine(null); return; }
      // A tile that is half scrolled out has its line only where the list is seen.
      const { line } = gapAt(el, e), box = el.parentElement!.getBoundingClientRect(), top = Math.max(line.top, box.top);
      setGapLine({ at: { ...line, top, height: Math.min(line.top + line.height, box.bottom) - top }, layer: layerOf(el) });
    },
    onDrop: (d, e, el) => { addContent(newIn(d), gapAt(el, e).index); setGapLine(null); },
  });
  const ontoStage = drops.target("stage", { accepts: (d) => newIn(d).length > 0, onDrop: (d) => addContent(newIn(d)) });
  const sortC = useSort("grid", (a, b) => change({ content: moved(doc.content, a, b) }), toTrack);
  const sortL = useSort("y", (a, b) => change({ content: moved(doc.content, a, b) }), toTrack);

  // ---------- The stage ----------
  const editFile = editing ? map.get(editing) : undefined;
  const stage = !seen ? (
    pdoc ? <EmptyState icon="slideshow" title={`${progFile!.name} is empty`}>Drag photos or canvases onto its track, or generate a zoom.</EmptyState>
    : <EmptyState icon={kind.glyph} title={shot ? "A shot with a name only" : `Nothing gathered for this ${kind.label.toLowerCase()} yet`}
      action={<span className="sh-bar"><Button icon="plus" onClick={showFiles}>Add files</Button><Button icon="brush" onClick={() => void newCanvas()}>Draw a canvas</Button></span>}>
      {shot ? "Add photos or canvases when there are pictures for it." : "Add photos, floor plans and other files that belong to it."}
    </EmptyState>
  ) : seen.missing ? (
    <EmptyState icon="warning" title={seen.file ? `“${labelOf(seen.file)}” is in the recycle bin` : "This file is gone"}
      action={<span className="sh-bar">{seen.file && <Button icon="history" onClick={() => void store.restore({ project: projectId }, [seen.file!.id]).then(() => toast(`Restored “${labelOf(seen.file!)}”, also everywhere else it was used`, { tone: "info" }), toastError)}>Restore it</Button>}
        {previewing && <Button variant="quiet" icon="close" onClick={() => removeEntry(doc.content.indexOf(previewing))}>Remove the item</Button>}</span>} />
  ) : (
    <>
      <div className="sh-box" onDblClick={() => entry && (entry.type === "canvas" ? edit(entry.id) : open(entry))}>{isPicture(entry ?? undefined) ? <Pic seen={seen} mode={mode} overlay={over} label /> : <Pic seen={seen} />}</div>
      <span className="sh-caption">
        {fromProg && <><span className="sh-rec" />{progFile!.name} · <span className="oc-num">{clock(tt)}</span> ·</>}
        <AppIcon {...fileSlate(entry!)} size={20} />{labelOf(entry!)}{seen.name && <> · {seen.name} <small>({SOURCE[seen.source]})</small></>}{entry!.internal_of && <Badge icon="lock">internal</Badge>}
      </span>
      <span className="sh-stageacts">
        {previewing && pdoc && <Button size="sm" icon="slideshow" title="Show the picture at the progression's playhead again" onClick={() => setPreview(null)}>Back to the playhead</Button>}
        <Button size="sm" variant="quiet" icon="external" title={`Open in ${kindOf(entry!.type).label}`} onClick={() => open(entry!)}>Open</Button>
        {entry!.type === "canvas" ? <Button size="sm" icon="edit" onClick={() => edit(entry!.id)}>Edit here</Button>
          : entry!.type === "photo" && !readonly && <Button size="sm" icon="brush" title="Makes a canvas on this photo" onClick={() => void newCanvas(entry!, previewing ? doc.content.indexOf(previewing) : undefined)}>Draw or frame</Button>}
      </span>
    </>
  );

  // ---------- Side panel: the file of this window ----------
  const defs = readerOf(files).defs;
  // Who points here: a reference property of the other type that targets this one. A project starts without one (#426), so the section offers to add it.
  const pointers = (type: string) => defs.filter((d) => d.def.field === "reference" && (d.def.targets ?? []).includes(f.type) && d.def.attached.some((a) => a.type === type));
  const pointsHere = (type: string) => files.filter((x) => x.type === type && !x.internal_of && pointers(type).some((d) => ((v) => (Array.isArray(v) ? v : [v]).includes(f.id))(x.values?.[d.id])));
  const offer = (which: "set" | "locations", label: string) => (
    <p className="sh-note">No {which === "set" ? "shot" : "set"} property refers to {which === "set" ? "sets" : "locations"} yet.{" "}<Button size="sm" icon="plus" onClick={() => void addStarter(projectId, files, which).catch(toastError)}>Add a {label} property</Button></p>
  );
  const role = (x: FileRec) => {
    if (x.type === "progression") return doc.content.includes(x.id) ? "A progression, in the content" : "A progression, not in the content";
    const inProgs = progs.filter((p) => (p.refs ?? []).some((r) => r.to === x.id)).map((p) => p.name);
    return [inProgs.length && `in ${inProgs.join(", ")}`, doc.content.includes(x.id) && "in the content"].filter(Boolean).join(", ") || "Not used any more";
  };
  /** Made inside this file, and nothing of it shows it: left over, or made by a client whose next step failed (#595). */
  const unused = (x: FileRec) => !usedHere(x.id, doc.content);
  const usedBy = uses.filter((x) => x.id !== f.id);
  const fileTab = (
    <>
      <header className="sh-head">
        <span className="sh-head__art sh-box">{cover ? <Pic seen={see(cover.ref, ctx, cover.def)} /> : <AppIcon {...fileSlate(f)} size={48} />}</span>
        <TextInput size="sm" value={f.name} required aria-label="Name" maxLength={120} onCommit={(to) => store.rename(f, to, lock.editing ? lock.holder : undefined).catch(toastError)} />
        <span className="sh-head__type"><AppIcon {...fileSlate(f)} size={20} />{kind.label}<small>{cover ? (cover.progression ? ` · thumbnail: the first picture of ${map.get(cover.progression)?.name ?? "its progression"} (the first item of the content)` : " · thumbnail: the first item of the content") : thumbAt >= 0 ? " · thumbnail: an empty progression, a placeholder" : ""}</small></span>
      </header>
      <PropertyList key={f.id}>
        <PropertySections projectId={projectId} targets={[f]} defs={defs} files={files} />
        {f.type === "set" && <PropertySection title={`Shots that play here · ${pointsHere("shot").length}`} icon="slate">{pointsHere("shot").length ? <div className="sh-chips">{pointsHere("shot").map((x) => <Chip key={x.id} f={x} onOpen={open} />)}</div> : !pointers("shot").length ? offer("set", "Set") : <p className="sh-note">No shot names this set yet. A shot's {pointers("shot").map((d) => d.name).join(" or ")} property points here.</p>}</PropertySection>}
        {f.type === "location" && <PropertySection title={`Sets filmed here · ${pointsHere("set").length}`} icon="home">{pointsHere("set").length ? <div className="sh-chips">{pointsHere("set").map((x) => <Chip key={x.id} f={x} onOpen={open} />)}</div> : !pointers("set").length ? offer("locations", "Locations") : <p className="sh-note">No set names this location yet. A set's {pointers("set").map((d) => d.name).join(" or ")} property points here.</p>}</PropertySection>}
        {internal.length > 0 && (
          <PropertySection title={`Internal files · ${internal.length}`} icon="lock">
            <ul className="sh-internal">{internal.map((x) => (
              <li key={x.id}><AppIcon {...fileSlate(x)} size={20} /><span className="sh-internal__name">{labelOf(x)}<small>{ownNameOf(x) && `${ownNameOf(x)} · `}{role(x)}</small></span>
                {x.type === "canvas" && <Button size="sm" variant="quiet" icon="edit" label={`Edit ${labelOf(x)} here`} onClick={() => edit(x.id)} />}
                {x.type === "progression" && <Button size="sm" variant="quiet" icon="slideshow" label={`Open ${x.name} in the panel`} onClick={() => pickProgression(x.id)} />}
                {!readonly && (x.type !== "progression" || !doc.content.includes(x.id)) && <DropdownMenu size="sm" variant="quiet" icon="more" align="end" items={[...(unused(x) ? [{ id: "list", label: "List it in the content", icon: "plus" as const }] : []), ...(x.type === "progression" ? [] : [{ id: "release", label: "Make it a project file…", icon: "external" as const }, { id: "delete", label: "Delete", icon: "trash" as const, danger: true, disabled: !unused(x) }])]}
                  onSelect={(a) => (a === "list" ? change((c) => ({ content: [...c.content, x.id] })) : a === "release" ? void release(x) : void store.bin({ project: projectId }, [x.id]).catch(toastError))} />}
              </li>
            ))}</ul>
            <p className="sh-note">Internal: not in Files or in search; copied and deleted with this {kind.label.toLowerCase()}.</p>
          </PropertySection>
        )}
        {usedBy.length > 0 && <PropertySection title={`Used in · ${usedBy.length}`} icon="link" defaultOpen={false}><div className="sh-chips">{usedBy.map((x) => { const r = map.get(x.id); return r ? <Chip key={x.id + x.kind} f={r} onOpen={open} /> : null; })}</div></PropertySection>}
        <PropertySection title="System" icon="info" defaultOpen={false}><PropertyRow label="Created" value={new Date(f.created_at).toLocaleString()} /><PropertyRow label="Created by" value={f.created_by ? nameOf(f.created_by) : "–"} />{f.updated_at && <PropertyRow label="Changed" value={new Date(f.updated_at).toLocaleString()} />}</PropertySection>
      </PropertyList>
    </>
  );

  // ---------- Side panel: the chosen items, or the entry looked at ----------
  const chosen = items.filter((i) => sel.includes(i.key));
  const focusItem = !previewing ? (chosen.length === 1 ? chosen[0] : !chosen.length ? item : null) : null;
  const fi = focusItem ? items.indexOf(focusItem) : -1;
  const focusPic = focusItem ? (focusItem === item ? pic! : pictureOf(focusItem, map, 0)) : null;
  const focusSeen = focusItem && focusPic ? see(focusPic.ref, ctx, prog!.frame, focusPic.u) : null;
  const tabFile = previewing ? entry : focusSeen?.file && !focusSeen.missing ? focusSeen.file : null;
  const canvasFrames = (x: FileRec | null | undefined) => (x?.type === "canvas" ? ((x.body as unknown as CanvasBody | undefined)?.frames ?? []) : []);
  const itemSection = (it: Item, i: number) => {
    const k = itemKind(it, map), n = itemUnits(it.data, frameIdsOf(map, it.to).length), frames = canvasFrames(map.get(it.to));
    const each = prog!.timing.mode === "each";
    const base = map.get(map.get(it.to)?.refs?.find((r) => r.kind === "base")?.to ?? "");
    return (
      <div {...ro}><PropertySection title={`In ${progFile!.name}`} icon="slideshow">
        <PropertyRow label="Kind" value={itemKindLabel(k)} />
        <PropertyRow label="Starts at"><span className="oc-num">{clock(starts[i])}</span></PropertyRow>
        <PropertyRow label={n > 1 ? "Each step holds" : "Holds"}>{each
          ? <span className="sh-bar"><NumberInput size="sm" value={it.data.ms / n / 1000} unit="s" min={0.1} max={600 / n} step={0.1} onChange={(v) => patchItem(it.key, { ms: Math.min(Math.floor(ITEM_MS.max / n / 100) * 100, Math.max(100, Math.round(v * 10) * 100)) * n })} />{n > 1 && <small className="oc-num">{clock(it.data.ms)} in all</small>}</span>
          : <span className="oc-num">{clock(times[i])} of {clock(total)}</span>}</PropertyRow>
        {k === "zoom" && <PropertyRow label="Zoom" value={it.data.zoom!.mode === "steps" ? `In steps: ${frames.map((x) => x.name).join(", ")}` : `Smooth, ${frames[0]?.name ?? "?"} → ${frames[frames.length - 1]?.name ?? "?"}${it.data.zoom!.ease ? ", eased" : ""}`} />}
        {k === "zoom" && base && <PropertyRow label="Made from" value={labelOf(base)} />}
        {it.data.move && <PropertyRow label="Moves"><Checkbox checked={it.data.move.ease} onChange={(c) => patchItem(it.key, { move: { ...it.data.move!, ease: c } })}>Ease in and out</Checkbox></PropertyRow>}
        {(it.data.move || it.data.zoom?.mode === "smooth") && <PropertyRow label="Look through"><span className="sh-bar" style={{ flex: 1 }}><Slider min={0} max={100} value={Math.round((i === atI ? atU : 0) * 100)} onChange={(v) => { setPlaying(false); seek(starts[i] + (v / 100) * times[i] * 0.999); }} /><b className="oc-num">{focusSeen?.name}</b></span></PropertyRow>}
        {k !== "zoom" && !it.data.move && frames.length > 0 && <PropertyRow label="Shows"><Select size="sm" value={it.data.frame ?? ""} onChange={(v) => patchItem(it.key, { frame: v || undefined })} options={[{ value: "", label: "The canvas as a whole" }, ...frames.map((x) => ({ value: x.id, label: `Frame ${x.name}` }))]} /></PropertyRow>}
        <PropertyRow label="Seen through" value={!focusSeen ? "–" : focusSeen.source === "none" ? (focusSeen.optics ? "No frame" : "No frame: it has no angle of view") : SOURCE[focusSeen.source]} />
        <PropertyRow label="In the shot" value={doc.content.includes(it.to) ? "An item of the content" : `Counts as content through ${progs.filter((p) => (p.id === progFile!.id ? items.some((x) => x.to === it.to) : (p.refs ?? []).some((r) => r.to === it.to))).map((p) => p.name).join(", ")}`} />
        {k === "zoom" && !readonly && <div className="sh-row"><Button size="sm" icon="edit" onClick={() => setGen({ gap: i, edit: it })}>Edit the zoom…</Button>{it.data.zoom!.mode === "steps" && <Button size="sm" variant="quiet" icon="columns" onClick={() => split(it)}>Split into single frames</Button>}</div>}
      </PropertySection></div>
    );
  };
  const entryTab = chosen.length > 1 && !previewing ? (
    <>
      <header className="sh-head"><strong>{chosen.length} items selected</strong><span className="sh-head__type">Together <span className="oc-num">{clock(chosen.reduce((a, it) => a + (times[items.indexOf(it)] ?? 0), 0))}</span> in {progFile?.name}</span></header>
      <div className="sh-row" {...ro}><Button size="sm" icon="trash" variant="quiet" onClick={() => { editProg((d) => ({ ...d, items: d.items.filter((x) => !sel.includes(x.key)) })); setSel([]); }}>Delete them</Button></div>
      <p className="sh-note">Deleting removes them from the progression; the files stay in the project.</p>
    </>
  ) : !tabFile ? <EmptyState icon="info" title="Nothing selected">Click an item of the progression or the content.</EmptyState> : (
    <>
      <header className="sh-head">
        <span className="sh-head__art sh-box"><Pic seen={(focusSeen ?? seen)!} overlay={focusItem && prog?.overlayShown ? overlaySrc : null} /></span>
        <strong title={labelTip(tabFile)}>{labelOf(tabFile)}</strong>
        <span className="sh-head__type"><AppIcon {...fileSlate(tabFile)} size={20} />{kindOf(tabFile.type).label}<span style={{ flex: 1 }} /><Button size="sm" variant="quiet" icon="external" onClick={() => open(tabFile)}>Open</Button>{tabFile.type === "canvas" && <Button size="sm" icon="edit" onClick={() => edit(tabFile.id)}>Edit here</Button>}</span>
      </header>
      {tabFile.internal_of && <Banner tone="info" icon="lock" action={tabFile.internal_of === f.id ? <Button size="sm" variant="quiet" onClick={() => void release(tabFile)}>Make it a project file</Button> : undefined}>An internal file of {tabFile.internal_of === f.id ? `this ${kind.label.toLowerCase()}` : map.get(tabFile.internal_of) ? labelOf(map.get(tabFile.internal_of)!) : "this shot"}.</Banner>}
      <PropertyList key={tabFile.id + (focusItem ? focusItem.key : "c")}>
        {focusItem && prog && itemSection(focusItem, fi)}
        {tabFile.type === "photo" && <PhotoFactsSections f={tabFile} map={map} />}
        <PropertySections projectId={projectId} targets={[tabFile]} defs={defs} files={files} />
      </PropertyList>
    </>
  );
  const entryLabel = chosen.length > 1 && !previewing ? `${chosen.length} items` : tabFile && labelOf(tabFile);

  // ---------- The progression panel ----------
  const progBody = shot && (pdoc ? editor.body : (
    <div className={cx("sh-noprog", drops.over === "start" && "is-drop")} {...ro} {...startProg}>
      <p className="sh-note">This shot has no progression. Drop a photo or canvas of the content here to start one, or:</p>
      <span className="sh-bar"><Button size="sm" icon="plus" onClick={() => void newProgressionFile().catch(toastError)}>New progression</Button><Button size="sm" variant="quiet" icon="frame" onClick={() => setGen({ gap: 0 })}>Generate a zoom…</Button></span>
    </div>
  ));

  // ---------- The content ----------
  /** A content entry: the picture standing for it (a progression's first picture) and its own file. */
  const entryOf = (id: string) => {
    const own = map.get(id), r = entryRef(id), s = see(r.ref, ctx, r.def);
    return own?.type === "progression" ? { s, x: own as FileRec | undefined, missing: !!own.deleted_at } : { s, x: s.file, missing: !!s.missing };
  };
  const insertHere = (id: string) => insertFiles([{ to: id }], pdoc ? editor.playheadGap() : 0);
  const menuItems = (id: string, i: number) => {
    const { x, missing } = entryOf(id), first = i === thumbAt;
    const thumb = { id: "thumb", label: first ? "Is the thumbnail" : "Use as thumbnail", icon: "image" as const, disabled: first || readonly || missing };
    const rename = { id: "rename", label: "Rename", icon: "edit" as const, kbd: keyFor("shot", "rename") };
    if (missing || !x) return [{ id: "remove", label: "Remove the item", icon: "close" as const }];
    if (x.type === "progression") return [thumb, { id: "show", label: "Open in the progression panel", icon: "slideshow" as const }, rename, { id: "dup", label: "Duplicate", icon: "copy" as const }, { separator: true as const }, { id: "remove", label: "Delete…", icon: "trash" as const, danger: true }];
    return [
      thumb,
      ...(x.type === "canvas" ? [{ id: "edit", label: "Edit here", icon: "edit" as const }] : []),
      { id: "open", label: `Open in the ${kindOf(x.type).label} app`, icon: "external" as const },
      ...(x.internal_of ? [rename] : []),
      ...(x.type === "photo" ? [{ id: "draw", label: "Draw or frame", icon: "brush" as const }] : []),
      ...(shot && x.type === "photo" && !zoomBlocker(x) ? [{ id: "zoom", label: "Generate a zoom from it…", icon: "frame" as const }] : []),
      ...(shot && isPicture(x) ? [{ id: "prog", label: pdoc ? `Insert into ${progFile!.name} at the playhead` : "Start a progression with it", icon: "slideshow" as const }] : []),
      ...(x.internal_of === f.id ? [{ id: "release", label: "Make it a project file…", icon: "unlock" as const }] : []),
      { separator: true as const },
      { id: "remove", label: x.internal_of === f.id && !usedHere(id, doc.content.filter((c) => c !== id)) ? "Remove and delete" : "Remove from the content", icon: "close" as const, danger: x.internal_of === f.id },
    ];
  };
  const runMenu = (id: string, i: number) => (a: string) => {
    const x = map.get(id);
    if (a === "thumb") toTop(id);
    else if (a === "show") pickProgression(id);
    else if (a === "rename" && x) naming.rename(x);
    else if (a === "dup" && x) void duplicateProgression(x);
    else if (a === "edit") { setPreview(id); edit(id); }
    else if (a === "open" && x) open(x);
    else if (a === "draw" && x) void newCanvas(x, i);
    else if (a === "zoom") setGen({ gap: pdoc ? editor.playheadGap() : 0, start: id });
    else if (a === "release" && x) void release(x);
    else if (a === "prog") insertHere(id);
    else if (a === "remove") removeEntry(i);
  };
  const menuOf = (id: string, i: number) => readonly ? null : <DropdownMenu size="sm" variant="quiet" icon="more" align="end" className="sh-tile__menu" items={menuItems(id, i)} onSelect={runMenu(id, i)} />;
  const rightMenu = (id: string, i: number) => (e: MouseEvent) => {
    if (readonly) return;
    e.preventDefault();
    contextMenu(e, menuItems(id, i).map((m): MenuEntry => ("id" in m && m.id ? { ...m, run: () => runMenu(id, i)(m.id) } : { separator: true })));
  };
  const clickEntry = (id: string) => {
    setPlaying(false);
    const x = map.get(id);
    if (x?.type === "progression" && !x.deleted_at) { pickProgression(id); return; }
    setPreview(id); setSel([]); setTab("entry");
    if (editing) { if (x?.type === "canvas") setEditing(id); else done(); }
  };
  const openEntry = (id: string) => { const x = map.get(id); if (x && !x.deleted_at) { if (x.type === "progression") pickProgression(id); else if (x.type === "canvas") edit(id); else open(x); } };
  const missingName = (x?: FileRec) => (x ? `${labelOf(x)} · in the recycle bin` : "Missing file");
  const metaOf = (x: FileRec | undefined) => {
    if (!x) return "";
    if (x.type === "progression") { const p = x.id === progFile?.id ? pdoc : null, its = p?.items ?? (x.refs ?? []).filter((r) => r.kind === "item"), ms = x.id === progFile?.id ? total : timesOf({ ...newProgression(), ...(x.body as Partial<Progression>) }, (x.refs ?? []).filter((r) => r.kind === "item").map((r) => ({ to: r.to, data: r.data as unknown as ItemData })), map).reduce((a, b) => a + b, 0); return `${count(its.length, "item")} · ${clock(ms)}`; }
    const ps = progs.filter((p) => (p.id === progFile?.id && pdoc ? pdoc.items.some((it) => it.to === x.id) : (p.refs ?? []).some((r) => r.to === x.id))).map((p) => p.name);
    return `${kindOf(x.type).label}${x.internal_of ? " · internal" : ""}${ps.length ? ` · in ${ps.join(", ")}` : ""}`;
  };
  // Files the progressions show that the list does not hold: they count as the shot's content all the same.
  const through = shot ? [...new Set(progs.flatMap((p) => (p.id === progFile?.id && pdoc ? pdoc.items.map((i) => i.to) : (p.refs ?? []).filter((r) => r.kind === "item").map((r) => r.to))))].filter((id) => !doc.content.includes(id) && map.get(id) && !map.get(id)!.deleted_at) : [];
  const contentActions = (
    <div className="sh-row" {...ro}>
      <span className="sh-count oc-num">{count(doc.content.length, "item")}{through.length ? ` · ${through.length} more through progressions` : ""}</span>
      <span style={{ flex: 1 }} />
      <Segmented label="Content as" value={lines} onChange={setLines} options={[{ value: "cards", icon: "grid", title: "Cards" }, { value: "list", icon: "list", title: "Rows" }]} />
      {shot && <Button size="sm" variant="quiet" icon="slideshow" title="A new progression, made inside this shot" onClick={() => void newProgressionFile().catch(toastError)}>New progression</Button>}
      <Button size="sm" variant="quiet" icon="brush" title={`A new canvas, made inside this ${kind.label.toLowerCase()}`} onClick={() => void newCanvas()}>New canvas</Button>
      <Button size="sm" icon="plus" onClick={showFiles}>Add files</Button>
    </div>
  );
  const throughList = through.length > 0 && (
    <details className="sh-through"><summary>{through.length} {through.length === 1 ? "file counts" : "files count"} as content through a progression without being listed</summary>
      <div className="sh-chips">{through.map((id) => { const x = map.get(id)!, edited = naming.edit(x); return edited ? <span key={id} data-file-id={id}>{edited}</span> : <button key={id} data-file-id={id} type="button" className="st-tag" onClick={() => { setPreview(null); setPlaying(false); const i = items.findIndex((it) => it.to === id); if (i >= 0) { seek(starts[i]); setSel([items[i].key]); } }}
        onContextMenu={(e) => { e.preventDefault(); if (!readonly) contextMenu(e, [{ id: "list", label: "List it in the content", icon: "plus", run: () => change((c) => ({ content: [...c.content, id] })) }, { id: "thumb", label: "Use as thumbnail", icon: "image", run: () => toTop(id) }, named(x) && { id: "rename", label: "Rename", icon: "edit", kbd: keyFor("shot", "rename"), run: () => naming.rename(x) }]); }}><AppIcon {...fileSlate(x)} size={16} />{labelOf(x)}</button>; })}</div>
    </details>
  );
  const isCur = (id: string) => (map.get(id)?.type === "progression" ? id === progFile?.id : previewing === id);
  const contentBody = !doc.content.length && !through.length ? <p className="sh-note">Nothing yet. Add photos, canvases or progressions.</p> : lines === "list" ? (
    <>
      <ul className="sh-lines">
        {doc.content.map((id, i) => {
          const { s, x, missing } = entryOf(id);
          return (
            <li key={id} data-sort data-file-id={id} role="button" tabIndex={0} className={cx("sh-line", isCur(id) && "is-current", missing && "is-missing")} style={sortL.style(i)} onPointerDown={readonly ? undefined : sortL.start(i)} onKeyDown={readonly ? undefined : sortL.keys(i)} onClick={() => clickEntry(id)} onDblClick={() => openEntry(id)} onContextMenu={rightMenu(id, i)}>
              <Icon name="grip" size={12} /><span className="sh-line__art sh-box"><Pic seen={s} /></span>
              <span className="sh-line__name">{missing ? missingName(x) : naming.edit(x!) ?? <FileLabel f={x!} />}{i === thumbAt && <> <Badge tone="accent">Thumbnail</Badge></>}</span>
              <span className="sh-line__type">{x && !missing && <><AppIcon {...fileSlate(x)} size={20} />{metaOf(x)}</>}</span>
              {menuOf(id, i)}
            </li>
          );
        })}
        {sortL.ghost((i) => <div className="sh-line is-current"><Icon name="grip" size={12} /><span className="sh-line__art sh-box"><Pic seen={entryOf(doc.content[i]).s} /></span><span className="sh-line__name">{map.has(doc.content[i]) && labelOf(map.get(doc.content[i])!)}</span></div>)}
      </ul>
      {throughList}
    </>
  ) : (
    <>
      <div className="sh-strip">
        {doc.content.map((id, i) => {
          const { s, x, missing } = entryOf(id);
          return (
            <div key={id} data-sort data-file-id={id} role="button" tabIndex={0} className={cx("sh-tile", isCur(id) && "is-current", id === progFile?.id && "is-active", missing && "is-missing")} style={sortC.style(i)} onPointerDown={readonly ? undefined : sortC.start(i)} onKeyDown={readonly ? undefined : sortC.keys(i)} onClick={() => clickEntry(id)} onDblClick={() => openEntry(id)} onContextMenu={rightMenu(id, i)}>
              <span className="sh-tile__art sh-box"><Pic seen={s} />{x && !missing && x.type !== "photo" && <span className="sh-tile__type"><AppIcon {...fileSlate(x)} size={20} /></span>}{x?.internal_of && <span className="sh-tile__lock" title="An internal file"><Icon name="lock" size={10} /></span>}{i === thumbAt && <span className="sh-tile__thumb">Thumbnail</span>}</span>
              <span className="sh-tile__name" title={missing ? undefined : labelTip(x!)}>{missing ? missingName(x) : naming.edit(x!) ?? labelOf(x!)}</span>
              <span className="sh-tile__meta">{!missing && metaOf(x)}</span>
              {menuOf(id, i)}
            </div>
          );
        })}
        {sortC.ghost((i) => <div className="sh-tile is-current"><span className="sh-tile__art sh-box"><Pic seen={entryOf(doc.content[i]).s} /></span><span className="sh-tile__name">{map.has(doc.content[i]) && labelOf(map.get(doc.content[i])!)}</span></div>)}
      </div>
      {throughList}
    </>
  );

  const filesTargets: FilesTarget[] = [
    { id: "content", where: "the content", takes: contentTakes, used: (id) => (doc.content.includes(id) ? 1 : 0), add: (refs) => addContent(refs) },
    ...(pdoc ? [{ id: "prog", where: progFile!.name, takes: PICTURES, again: true, frames: true, used: (id: string) => items.filter((i) => i.to === id).length, add: (refs: PicRef[]) => insertFiles(refs, editor.playheadGap()) }] : []),
  ];
  const dockPanels: DockPanel[] = [
    { id: "files", title: "Files", icon: "folder", body: <FilesPanel about={f} files={files} projectId={projectId} targets={filesTargets} takes={shot ? "photos and canvases only" : undefined} disabled={readonly} session={filesSession} /> },
    { id: "props", title: "Properties", icon: "info", body: <div className="sh-side"><div className="sh-tabs"><Segmented label="Side panel" value={entryLabel ? tab : "file"} onChange={setTab} options={[{ value: "file", label: kind.label, icon: kind.glyph }, ...(entryLabel ? [{ value: "entry", label: entryLabel, icon: tabFile ? kindOf(tabFile.type).glyph : "slideshow" as const }] : [])]} /></div>{tab === "entry" && entryLabel ? entryTab : fileTab}</div> },
    ...(shot ? [{ id: "prog", title: "Progression", icon: "slideshow" as const, actions: pdoc ? <div {...(readonly ? { className: "sh-readonly" } : {})}>{editor.head}</div> : undefined, body: progBody || null }] : []),
    { id: "content", title: "Content", icon: "files", actions: contentActions, body: <div ref={contentRef} className={cx("sh-content", drops.over === "content" && "is-drop")} {...intoContent}>{contentBody}</div> },
  ];

  return (
    <div className="oc-app">
      <Toolbar>
        <AppIcon {...fileSlate(f)} size={24} /><strong className="st-title">{f.name}</strong>
        {shot && <LockControl what="shot" editing={lock.editing} by={lock.by} onStop={() => void lock.stop(flush)} onEdit={() => void lock.edit()} onTakeOver={() => void lock.takeOver()} />}
        <ToolbarSpacer />
        {!editing && <Segmented label="View mode" value={mode} disabled={!seen?.rect} onChange={(v) => setMode(v as Mode)} options={[{ value: "outline", label: "Outline" }, { value: "mask", label: "Mask" }, { value: "crop", label: "Crop" }, { value: "full", label: "Full" }]} />}
        <DropdownMenu size="sm" variant="quiet" icon="more" align="end" items={[{ id: "panels", label: "Reset panels", icon: "refresh" }, { separator: true }, { id: "dup", label: "Duplicate", icon: "copy" }, { id: "bin", label: "Move to the recycle bin…", icon: "trash", danger: true }]}
          onSelect={(x) => (x === "panels" ? resetPanels() : x === "bin" ? void binIt() : void flush().then(() => duplicateFile(f)))} />
      </Toolbar>
      <Dock panels={dockPanels} layout={panels} onLayoutChange={setPanels} zones={editing ? ["bottom"] : undefined} oneSide zoneSizes={{ left: 540, right: hosted ? 300 : 340, bottom: hosted ? 200 : shot ? 480 : 220 }}>
        {editing && editFile ? (
          <div className="sh-edit">
            <div className="sh-host">
              <Button size="sm" icon="arrow-left" onClick={done}>Back to {f.name}</Button>
              <span className="sh-host__crumb"><AppIcon {...fileSlate(f)} size={20} />{f.name}{editFile.internal_of && editFile.internal_of !== f.id && <><Icon name="chevron-right" size={12} /><AppIcon kind="file" glyph="slideshow" color={10} size={20} />{map.get(editFile.internal_of)?.name}</>}<Icon name="chevron-right" size={12} /><AppIcon {...fileSlate(editFile)} size={20} /><strong>{editFile.id === pdoc?.overlay ? "Overlay" : labelOf(editFile)}</strong></span>
              <span className="sh-host__note">{editFile.internal_of ? <><Icon name="lock" size={12} /> Internal file of this {kind.label.toLowerCase()}</> : <><Icon name="link" size={12} /> A project file: changes show everywhere it is used</>}</span>
              <span style={{ flex: 1 }} />
              {overlayEditing && <Checkbox checked={dim} onChange={setDim}>Dim the backdrop</Checkbox>}
              <Button size="sm" variant="primary" icon="check" onClick={done}>Done</Button>
            </div>
            {overlayEditing && <div className="sh-backnote"><Icon name="image" size={12} />{backdropSeen?.file && !backdropSeen.missing ? <>Behind the overlay: <strong>{labelOf(backdropSeen.file)}</strong>{backdropSeen.name && <> · {backdropSeen.name}</>} at <span className="oc-num">{clock(tt)}</span>. Scrub the progression to change it.</> : "The progression is empty: nothing behind the overlay."}</div>}
            <Editing key={editFile.id} holderRef={canvasHolder} file={editFile} files={files} projectId={projectId} active={active} hosted live={project?.canvas_live}
              me={{ id: me?.id ?? "", name: me?.name ?? me?.email ?? "You" }} nameOf={nameOf}
              backdrop={overlayEditing && backdropSeen && !backdropSeen.missing ? <span className={cx("sh-box sh-backdrop", dim && "is-dim")}><Pic seen={backdropSeen} mode="crop" /></span> : undefined} />
          </div>
        ) : <div className={cx("sh-stage", (!seen || seen.missing) && "is-empty", drops.over === "stage" && "is-drop")} {...ontoStage}>{stage}</div>}
      </Dock>
      <StatusBar>{doc.content.length} in the content{through.length > 0 && <>, {through.length} more through progressions</>}{progFile && pdoc && <> · {progFile.name}: {count(items.length, "item")}, {clock(total)}{sel.length > 0 && <>, {sel.length} selected</>}</>}{internal.length > 0 && <> · {count(internal.length, "internal file")}</>}{playing && <> · playing <strong className="oc-num">{clock(tt)}</strong></>}{editing && <> · editing <strong>{editFile && labelOf(editFile)}</strong> in place</>}{readonly && <> · read-only{lock.live ? ", live" : " · updated every 5 s"}</>}</StatusBar>
      {gapLine && createPortal(<i className="oc-drop-line" style={gapLine.at} />, gapLine.layer)}
      {gen != null && <Generator files={files} presets={presetList} ctx={ctx} inShot={inShot} start={gen.start ?? (entry?.type === "photo" ? entry.id : undefined)}
        editing={gen.edit && map.get(gen.edit.to) ? { canvas: map.get(gen.edit.to)!, data: gen.edit.data } : undefined}
        where={gen.edit ? "in place of the block" : pdoc ? `inserted into ${progFile!.name} at ${clock(starts[gen.gap] ?? total)}` : "in a new progression"}
        onMake={(m) => void generate(m)} onClose={() => setGen(null)} />}
    </div>
  );
}

/** A file as a chip that opens it. */
function Chip({ f, onOpen }: { f: FileRec; onOpen: (f: FileRec) => void }) {
  return <button type="button" className="st-tag" title={`Open ${labelTip(f)}`} onClick={() => onOpen(f)}><AppIcon {...fileSlate(f)} size={16} />{labelOf(f)}</button>;
}
