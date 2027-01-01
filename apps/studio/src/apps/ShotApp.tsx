// The Shot, Set and Location apps (docs/features/shots.md), and a person's window in Team (docs/features/team.md): one window per file. In the middle the stage: one of a shot's
// progressions in its editor (tracks/), or an item of the content looked at; a sketch is edited in place there. Beside it the
// tools, the files and the properties, below it the progression's tracks and the content list. What is made inside a shot is
// an internal file of it; a progression is one too (#426 feedback 4).
// Files are gathered from the docked Files panel (#568): into the content once each, into a progression as often as wanted.
import { sketchOn } from "../sketch/base";
import "../shots/shots.css";
import type { JSX } from "preact";
import { createPortal } from "preact/compat";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  AppIcon, BAR_GAP, Badge, Banner, Button, DropdownMenu, EmptyState, Icon, LockControl, PropertyList, PropertyRow, PropertySection, SavedMark, Segmented, Spinner,
  cx, menuEntries, runEntry, dockCollapse, dockShow, insertAt, layerOf, moved, ontoTargets, useDropTargets, useSort, type Command, type CommandEntry, type CommandMenu, type DockLayout, type DockPanel, type Dragged,
} from "@openclapper/design";
import { DrawOptions } from "@openclapper/draw";
import { allClips, contentTakes, emptyTracks, lengthOf, PICTURE_TYPES, pointingAt, systemDef, tracksOf, tracksRefs, type TracksBody } from "@openclapper/model";
import * as api from "../api";
import type { FileRec, FileUse } from "../api";
import { fileSlate, kindOf } from "../fileKinds";
import { duplicateFile, FILES, openFile, releaseFile as release } from "../fileOps";
import * as store from "../files";
import { fileCommands, Frame } from "../Frame";
import { confirm, contextMenu, toast, toastError, type MenuEntry } from "../hosts";
import { bind, useKeys } from "../keys";
import { useNaming } from "../naming";
import { usePanels } from "../panels";
import { usePeople } from "../people";
import { PhotoFactsSections } from "../photoParts";
import { addStarter, labelOf, labelTip, ownNameOf, readerOf } from "../props";
import { PropertySections } from "../propertyEditors";
import { useLive } from "../projects";
import { keyFor } from "../shortcuts";
import { useUser } from "../user";
import { useEditLock, type EditLock } from "../lock";
import type { BrowserSession } from "../browser";
import { FilesPanel, type FilesTarget } from "../FilesPanel";
import { picksIn } from "../picking";
import { useDoc } from "../shots/doc";
import { editsContent, type ContentEditor } from "../shots/open";
import { coverOf, progressionsOf } from "../shots/progression";
import { Pic } from "../shots/Pic";
import { see } from "../shots/picture";
import { ClipPanel } from "../tracks/ClipPanel";
import { useTracksDoc } from "../tracks/doc";
import { useTracksMenus } from "../tracks/commands";
import { EditStage, StageTools } from "../tracks/EditStage";
import { Source, StageSplit, useStageMode } from "../tracks/Source";
import { worldOf } from "../tracks/shown";
import { clock } from "../tracks/time";
import { TracksBar, TracksPanel, useScale } from "../tracks/TracksPanel";
import { forStage, startWith, TAKES, useTracksEditor } from "../tracks/useEditor";
import { usePlaying } from "../tracks/clock";
import { Editing } from "./SketchApp";
import { StartScreen } from "./StartScreen";
import { count } from "../count";
import { AccountSection } from "../team/Account";
import { printCrewList } from "../team/CrewList";
import { NeedsSection } from "../team/Needs";
import { PersonHead } from "../team/parts";
import { useAppView, usePrefs } from "../prefs";
import type { AppProps } from "./registry";
import { FileLabel } from "../labels";
import { placeRoot } from "../place";

/** Folded until files are added: the panel is wide, and most of the time a shot is only looked at. */
const PANELS: DockLayout = { left: { dir: "row", kids: [{ tabs: ["tools"] }, { tabs: ["files"], collapsed: true }], sizes: [1, 1] }, right: { tabs: ["props"] }, bottom: { dir: "row", kids: [{ tabs: ["prog"] }, { tabs: ["content"] }], sizes: [2.2, 1] } };
const PLACE_PANELS: DockLayout = { left: { tabs: ["files"], collapsed: true }, right: { tabs: ["props"] }, bottom: { tabs: ["content"] } };
const isPicture = (f: FileRec | undefined) => !!f && PICTURE_TYPES.includes(f.type);

/** A person's: their content is the window, there is no stage to look at it on. */
const PERSON_PANELS: DockLayout = { left: { tabs: ["files"], collapsed: true }, right: { tabs: ["props"] } };
/** A shot, set or location (by the window's app); opened without one, the start screen of that type (#426). */
export function ShotApp(p: AppProps) {
  return p.resource ? <ShotView {...p} /> : <StartScreen winId={p.win.id} projectId={p.projectId} type={p.win.app} setTitle={p.setTitle} setRoute={p.setRoute} />;
}

export function ShotView({ win, resource, projectId, setTitle, setRoute, focused }: AppProps) {
  const id = resource?.id ?? "";
  const { files, bin } = store.useRoot(placeRoot(projectId));
  const f = files?.find((x) => x.id === id);
  useEffect(() => { setTitle(f?.name ?? kindOf(resource?.type ?? "shot").label); setRoute(id); }, [f?.name, id]);
  void win;
  if (!files) return <div className="oc-app st-center"><Spinner /></div>;
  if (!f) return <div className="oc-app"><EmptyState icon={kindOf(resource?.type ?? "shot").glyph} title="This file is gone">It was deleted or moved to the recycle bin.</EmptyState></div>;
  return <ShotWindow key={f.id} f={f} files={files} bin={bin ?? []} projectId={projectId} active={focused} />;
}

/** The window of one shot, set, location or person. */
function ShotWindow({ f, files, bin, projectId, active }: { f: FileRec; files: FileRec[]; bin: FileRec[]; projectId: string; active: boolean }) {
  const shot = f.type === "shot", person = f.type === "person", kind = kindOf(f.type), clipMs = usePrefs().clipHoldMs;
  const lockRef = useRef<EditLock | null>(null);
  const { doc, change, flush: flushDoc, reset, mine } = useDoc(f, shot ? lockRef : undefined);
  const map = useMemo(() => new Map([...bin, ...files].map((x) => [x.id, x])), [files, bin]);
  const world = useMemo(() => worldOf(files, map), [files, map]);
  const contentRefs = doc.content.map((to) => ({ kind: "content", to, data: null }));
  // The shot's progressions: files inside it that its content lists (#426 feedback 4); one at a time is edited.
  const progs = shot ? progressionsOf({ refs: contentRefs }, map) : [];
  const [activeId, setActive] = useState<string | null>(null);
  const progFile = progs.find((x) => x.id === activeId) ?? progs[0];
  const user = useUser();
  const me = user.status === "signed-in" ? user.me.user : null;
  const liveNow = useLive(projectId);
  const people = usePeople(projectId);
  const nameOf = (u: string) => (u === me?.id ? "You" : people.get(u) ?? "Someone");
  // A shot is edited by one window at a time (one lock per file, whichever window edits it), its progressions under the
  // same lock; others watch.
  const flushing = useRef<() => Promise<unknown>>(async () => {});
  const lock = useEditLock(f, nameOf, mine, (x) => { reset(x); void store.loadRoot(placeRoot(projectId)); }, () => flushing.current(), { off: !shot, realtime: liveNow === "realtime", onRemote: (d) => reset({ body: d.body, refs: d.refs as FileRec["refs"] }) });
  lockRef.current = lock;
  const readonly = shot && !lock.editing;
  const tracks = useTracksDoc(progFile, projectId, world, lockRef, shot && lock.editing);
  const flush = flushing.current = async () => { await flushDoc(); await tracks.flush(); };
  // While this window edits, a change of the content made elsewhere on the page goes through it (a drop on a board).
  const fromOutside = useRef<ContentEditor>(async () => false);
  fromOutside.current = async (fn) => { if (!lock.held()) return false; change((x) => ({ content: fn(x.content) })); return flushDoc(); };
  useEffect(() => (lock.editing ? editsContent(f.id, (fn) => fromOutside.current(fn)) : undefined), [f.id, lock.editing]);
  const ro = readonly ? { inert: true, className: "sh-readonly" } : {};

  const [tab, setTab] = useState("file");
  /** The content entry looked at in Source. */
  const [preview, setPreview] = useState<string | null>(null);
  const filesSession = useRef<BrowserSession | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [lines, setLines] = useAppView<string>("shot", "content", "cards");
  /** What was chosen last, for the panel beside: the item looked at, or something of the progression. */
  const [about, setAbout] = useState<"item" | "clip">("clip");
  const [uses, setUses] = useState<FileUse[]>([]);
  useEffect(() => { void api.fetchUses(f.id).then(setUses, () => setUses([])); }, [f.id, f.updated_at]);
  const [panels, setPanels, resetPanels] = usePanels(person ? "team" : f.type, shot ? PANELS : person ? PERSON_PANELS : PLACE_PANELS);
  const open = (x: FileRec) => openFile(x, map);
  const previewing = preview != null && doc.content.includes(preview) ? preview : null;
  /** Without a progression there is only what is looked at. */
  const { mode, setMode, command: stageCommand } = useStageMode("shot", "Progression", !progFile || !!editing);
  /** The progression is on the stage, alone or beside what is looked at. */
  const onStage = !!progFile && mode !== "source" && !editing;
  const itemFirst = !!previewing && (about === "item" || !onStage);

  // ---------- The progression ----------
  const ed = useTracksEditor({ kind: "progression", projectId, file: progFile, world, doc: tracks, readonly, active: active && onStage, onOpen: open, onSketch: (x) => edit(x.id), onSelected: () => { setAbout("clip"); setTab("entry"); } });
  const scale = useScale(ed), playing = usePlaying(ed.clock), clips = allClips(tracks.body);
  const pickProgression = (id: string) => { setActive(id); setAbout("clip"); if (mode === "source") setMode("both"); setTab("file"); if (editing) done(); };

  // ---------- What the stage shows ----------
  const shown = previewing ?? (!progFile && doc.content.length ? doc.content[0] : null);
  const seen = shown ? see(shown, map) : null;
  const entry = seen?.file && !seen.missing ? seen.file : null;
  const internal = files.filter((x) => x.internal_of === f.id);
  const cover = coverOf({ type: f.type, refs: contentRefs }, map), thumbAt = cover ? doc.content.indexOf(cover.to) : -1;

  // The sketch tool needs the room: the lists fold away while it is there and can be pulled up again.
  const fold = (c: boolean) => setPanels(dockCollapse(dockCollapse(panels, "prog", c), "content", c));
  const edit = (id: string) => { ed.clock.pause(); if (!editing) fold(true); setEditing(id); };
  const done = () => { if (editing) fold(false); setEditing(null); };
  /** Brings the Files panel up; a sketch edited here gives the sides back first. */
  const showFiles = () => { setPanels(dockShow(editing ? dockCollapse(dockCollapse(panels, "prog", false), "content", false) : panels, "files")); setEditing(null); };

  /** What a progression shows, as it is here. */
  const shownIn = (p: FileRec) => tracksRefs(p.id === progFile?.id ? tracks.body : tracksOf(p.body)).map((r) => r.to);
  /** Whether anything of this shot still points at a file: its content, or a clip of one of its progressions. */
  const usedHere = (id: string, content: readonly string[]) => content.includes(id) || progs.some((p) => shownIn(p).includes(id));
  /** Moves a file to the top of the content (adding it when it is not listed): what the shot is shown by, among its kind. */
  const toTop = (id: string) => {
    change((x) => ({ content: [id, ...x.content.filter((c) => c !== id)] }));
    toast(`“${map.get(id) ? labelOf(map.get(id)!) : "It"}” is the ${person ? "portrait" : "thumbnail"} now`, { tone: "info" });
  };
  const removeEntry = (i: number) => {
    const id = doc.content[i], x = map.get(id), content = doc.content.filter((_, j) => j !== i);
    // A progression lives only inside this shot: it goes with its entry, after asking.
    if (x?.type === "progression" && !x.deleted_at) { void removeProgression(x); return; }
    change({ content }); setPreview(null);
    if (x && x.internal_of === f.id && !usedHere(id, content)) void store.bin(placeRoot(projectId), [id]).catch(toastError);
  };
  /** A new progression inside this shot, at the end of its content, with these files one after the other; it is opened. */
  const newProgressionFile = async (ids: readonly string[] = []) => {
    const on = await forStage(world, ids, projectId, null), id = crypto.randomUUID(), body: TracksBody = ids.length ? startWith(on.world, on.ids, clipMs) : emptyTracks();
    let n = progs.length + 1;
    while (progs.some((p) => p.name === `Progression ${n}`)) n++;
    await api.putFileLocked(id, { type: "progression", project_id: projectId, internal_of: f.id, name: `Progression ${n}`, body, refs: tracksRefs(body) }, lock.holder);
    change((x) => ({ content: [...x.content, id] }));
    await store.loadRoot(placeRoot(projectId));
    pickProgression(id);
    return id;
  };
  /** Files into the progression; without one they start one. */
  const intoProgression = (ids: string[]) => { if (progFile) ed.insertFiles(ids); else void newProgressionFile(ids).catch(toastError); };
  /** Files into the content at a place, each once. */
  const addContent = (files: string[], at = doc.content.length) => {
    const ids = [...new Set(files)].filter((x) => !doc.content.includes(x));
    if (!ids.length) return;
    change((x) => ({ content: [...x.content.slice(0, at), ...ids, ...x.content.slice(at)] }));
    toast(`${count(ids.length, "file")} added to the content`, { tone: "info" });
  };
  /** A new sketch made inside this file (blank, or on a photo), put into its content after `after`, and edited here. */
  const newSketch = async (photo?: FileRec, afterIndex?: number) => {
    try {
      const id = crypto.randomUUID();
      await api.createFile(placeRoot(projectId), id, { type: "sketch", internal_of: f.id, ...(photo ? sketchOn(photo) : {}) });
      const at = afterIndex == null ? doc.content.length : afterIndex + 1;
      change({ content: [...doc.content.slice(0, at), id, ...doc.content.slice(at)] });
      await store.loadRoot(placeRoot(projectId));
      setPreview(id); edit(id);
    } catch (e) { toastError(e); }
  };
  const removeProgression = async (p: FileRec) => {
    if (!(await confirm({ danger: true, title: `Delete “${p.name}”?`, confirmLabel: "Delete", message: `Photos and sketches it shows stay in the project; what was drawn on its stage goes with it.${cover?.to === p.id ? " It is the shot's thumbnail." : ""}` }))) return;
    await tracks.flush();
    change((x) => ({ content: x.content.filter((c) => c !== p.id) }));
    setActive(null);
    try { await flushDoc(); await store.bin(placeRoot(projectId), [p.id]); toast(`“${p.name}” deleted`, { tone: "info" }); } catch (e) { toastError(e); }
  };
  // Files made inside this one have no other place to be named (#569): on their card or row in the content, under the
  // lock this window holds, which for a sketch edited here is the editor's own.
  const contentRef = useRef<HTMLDivElement>(null);
  const sketchHolder = useRef<string | null>(null);
  const naming = useNaming(contentRef, map, (x) => open(x), (x, to) => store.rename(x, to, (x.id === editing ? sketchHolder.current : null) ?? (lock.held() ? lock.holder : undefined)));
  const named = (x: FileRec | undefined): x is FileRec => !readonly && !!x?.internal_of && !x.deleted_at;
  useKeys(bind("shot", {
    rename: () => {
      const at = contentRef.current, id = at?.ownerDocument.activeElement?.closest<HTMLElement>("[data-file-id]");
      const x = map.get((id && at!.contains(id) ? id.dataset.fileId : itemFirst ? previewing : null) ?? "");
      if (named(x)) naming.rename(x); else return false;
    },
  }), active);
  const duplicateProgression = async (p: FileRec) => {
    try {
      await tracks.flush();
      const id = crypto.randomUUID();
      const copy = await api.duplicateFile(p.id, { id });
      change((x) => ({ content: [...x.content, id] }));
      await store.loadRoot(placeRoot(projectId));
      pickProgression(id);
      toast(`“${copy.name}” added`, { tone: "info" });
    } catch (e) { toastError(e); }
  };
  const binIt = async () => {
    if (!(await confirm({ danger: true, title: `Move “${f.name}” to the recycle bin?`, confirmLabel: "Move to the recycle bin", message: internal.length ? `Its ${count(internal.length, "internal file")} (${internal.map(labelOf).join(", ")}) ${internal.length === 1 ? "goes" : "go"} with it. The files in its content stay where they are.` : "The files in its content stay where they are." }))) return;
    await flush();
    try { await store.bin(placeRoot(projectId), [f.id]); } catch (e) { toastError(e); }
  };

  // A content card dragged out of its list onto a track or the stage becomes a clip there, or starts a progression.
  const toTrack = ontoTargets(() => contentRef.current, (i) => {
    const x = map.get(doc.content[i]);
    return shot && !readonly && x && isPicture(x) ? FILES.of([x.id], { icon: <AppIcon {...fileSlate(x)} size={20} />, name: labelOf(x) }) : null;
  });
  const drops = useDropTargets();
  const picturesIn = (d: Dragged) => (readonly ? [] : picksIn(d, map, TAKES.progression));
  const startProg = drops.target("start", { takes: (d) => (shot && picturesIn(d).length ? "Start a progression" : null), onDrop: (d) => intoProgression(picturesIn(d)) });
  // Files from the Files panel, a Files window or the desktop: into the content where they are dropped, or at its end on a stage without a progression.
  const takes = useMemo(() => contentTakes(f.type), [f.type]);
  const newIn = (d: Dragged) => (readonly ? [] : picksIn(d, map, takes).filter((id) => id !== f.id && !doc.content.includes(id)));
  const [gapLine, setGapLine] = useState<{ at: JSX.CSSProperties; layer: Element } | null>(null);
  const gapAt = (el: HTMLElement, e: PointerEvent) => insertAt(el, [...el.querySelectorAll("[data-sort]")], e, lines === "list" ? "y" : "grid");
  const intoContent = drops.target("content", {
    takes: (d) => (newIn(d).length ? "Add to the content" : null),
    onOver: (_d, e, el) => {
      if (!e || !doc.content.length) { setGapLine(null); return; }
      // A tile that is half scrolled out has its line only where the list is seen.
      const { line } = gapAt(el, e), box = el.parentElement!.getBoundingClientRect(), top = Math.max(line.top, box.top);
      setGapLine({ at: { ...line, top, height: Math.min(line.top + line.height, box.bottom) - top }, layer: layerOf(el) });
    },
    onDrop: (d, e, el) => { addContent(newIn(d), gapAt(el, e).index); setGapLine(null); },
  });
  const ontoStage = drops.target("stage", { takes: (d) => (newIn(d).length ? "Add to the content" : null), onDrop: (d) => addContent(newIn(d)) });
  const sortC = useSort("grid", (a, b) => change({ content: moved(doc.content, a, b) }), toTrack);
  const sortL = useSort("y", (a, b) => change({ content: moved(doc.content, a, b) }), toTrack);

  // ---------- The stage ----------
  const editFile = editing ? map.get(editing) : undefined;
  const add = shot && !readonly && !!progFile ? (id: string) => ed.insertFiles([id]) : undefined;
  const acts = entry && <>
    <Button size="sm" variant="quiet" icon="external" title={`Open in ${kindOf(entry.type).label}`} onClick={() => open(entry)}>Open</Button>
    {entry.type === "sketch" ? <Button size="sm" variant="quiet" icon="edit" onClick={() => edit(entry.id)}>Edit here</Button>
      : entry.type === "photo" && !readonly && <Button size="sm" variant="quiet" icon="brush" title="Makes a sketch on this photo" onClick={() => void newSketch(entry, previewing ? doc.content.indexOf(previewing) : undefined)}>Draw on this photo</Button>}
  </>;
  /** Where there is no picture to look at: nothing gathered yet, or a file that is gone. */
  const instead = !seen ? (progFile ? undefined : (
    <div className="sh-stage is-empty"><EmptyState icon={kind.glyph} title={shot ? "A shot with a name only" : `Nothing gathered for this ${kind.label.toLowerCase()} yet`}
      action={<span className="sh-bar"><Button icon="plus" onClick={showFiles}>Add files</Button><Button icon="brush" onClick={() => void newSketch()}>Draw a sketch</Button></span>}>
      {shot ? "Add photos or sketches when there are pictures for it." : "Add photos, floor plans and other files that belong to it."}
    </EmptyState></div>
  )) : seen.missing ? (
    <div className="sh-stage is-empty"><EmptyState icon="warning" title={seen.file ? `“${labelOf(seen.file)}” is in the recycle bin` : "This file is gone"}
      action={<span className="sh-bar">{seen.file && <Button icon="history" onClick={() => void store.restore(placeRoot(projectId), [seen.file!.id]).then(() => toast(`Restored “${labelOf(seen.file!)}”, also everywhere else it was used`, { tone: "info" }), toastError)}>Restore it</Button>}
        {previewing && <Button variant="quiet" icon="close" onClick={() => removeEntry(doc.content.indexOf(previewing))}>Remove the item</Button>}</span>} /></div>
  ) : undefined;
  const source = <Source key={shown ?? ""} x={entry} files={files} map={map} into={progFile?.name ?? ""} add={entry && (isPicture(entry) || entry.type === "collection") ? add : undefined} acts={acts} instead={instead} onOpen={(x) => (x.type === "sketch" ? edit(x.id) : open(x))} />;

  // ---------- Side panel: the file of this window ----------
  const defs = readerOf(files).defs;
  // Who points here: a reference property of the other type that targets this one. A project starts without one (#426), so the section offers to add it.
  const pointers = (type: string) => defs.filter((d) => d.def.field === "reference" && (d.def.targets ?? []).includes(f.type) && d.def.attached.some((a) => a.type === type));
  const pointsHere = f.type === "set" ? pointingAt(f, "shot", defs, map) : f.type === "location" ? pointingAt(f, "set", defs, map) : [];
  const offer = (which: "set" | "locations", label: string) => (
    <p className="sh-note">No {which === "set" ? "shot" : "set"} property refers to {which === "set" ? "sets" : "locations"} yet.{" "}<Button size="sm" icon="plus" onClick={() => void addStarter(projectId, files, which).catch(toastError)}>Add a {label} property</Button></p>
  );
  const role = (x: FileRec) => {
    if (x.type === "progression") return doc.content.includes(x.id) ? "A progression, in the content" : "A progression, not in the content";
    const inProgs = progs.filter((p) => shownIn(p).includes(x.id)).map((p) => p.name);
    return [inProgs.length && `in ${inProgs.join(", ")}`, doc.content.includes(x.id) && "in the content"].filter(Boolean).join(", ") || "Not used any more";
  };
  /** Made inside this file, and nothing of it shows it: left over, or made by a client whose next step failed (#595). */
  const unused = (x: FileRec) => !usedHere(x.id, doc.content);
  const usedBy = uses.filter((x) => x.id !== f.id);
  const fileTab = (
    <>
      {person ? <PersonHead f={f} files={files} map={map} /> : <header className="sh-head">
        <span className="sh-head__art sh-box">{cover ? <Pic seen={see(cover.to, map)} /> : <AppIcon {...fileSlate(f)} size={48} />}</span>
                <span className="sh-head__type"><AppIcon {...fileSlate(f)} size={20} />{kind.label}<small>{!cover ? "" : cover.type === "progression" ? ` · thumbnail: the start of ${map.get(cover.to)?.name ?? "its progression"}` : " · thumbnail: its first picture"}</small></span>
      </header>}
      <PropertyList key={f.id}>
        <PropertySections projectId={projectId} targets={[f]} defs={defs} files={files} />
        {person && <AccountSection f={f} files={files} projectId={projectId} />}
        {shot && <NeedsSection f={f} files={files} map={map} projectId={projectId} />}
        {f.type === "set" && <PropertySection title={`Shots that play here · ${pointsHere.length}`} icon="film-frame">{pointsHere.length ? <div className="sh-chips">{pointsHere.map((x) => <Chip key={x.id} f={x} onOpen={open} />)}</div> : !pointers("shot").length && !systemDef(defs, "shot.scene") ? offer("set", "Set") : <p className="sh-note">No shot plays here yet: none names this set{systemDef(defs, "shot.scene") ? ", or a scene that plays here" : ""}.</p>}</PropertySection>}
        {f.type === "location" && <PropertySection title={`Sets filmed here · ${pointsHere.length}`} icon="home">{pointsHere.length ? <div className="sh-chips">{pointsHere.map((x) => <Chip key={x.id} f={x} onOpen={open} />)}</div> : !pointers("set").length ? offer("locations", "Locations") : <p className="sh-note">No set names this location yet. A set's {pointers("set").map((d) => d.name).join(" or ")} property points here.</p>}</PropertySection>}
        {internal.length > 0 && (
          <PropertySection title={`Internal files · ${internal.length}`} icon="lock">
            <ul className="sh-internal">{internal.map((x) => (
              <li key={x.id}><AppIcon {...fileSlate(x)} size={20} /><span className="sh-internal__name">{labelOf(x)}<small>{ownNameOf(x) && `${ownNameOf(x)} · `}{role(x)}</small></span>
                {x.type === "sketch" && <Button size="sm" variant="quiet" icon="edit" label={`Edit ${labelOf(x)} here`} onClick={() => edit(x.id)} />}
                {x.type === "progression" && <Button size="sm" variant="quiet" icon="slideshow" label={`Open ${x.name} in the panel`} onClick={() => pickProgression(x.id)} />}
                {!readonly && (x.type !== "progression" || !doc.content.includes(x.id)) && <DropdownMenu size="sm" variant="quiet" icon="more" align="end" items={[...(unused(x) ? [{ id: "list", label: "List it in the content", icon: "plus" as const }] : []), ...(x.type === "progression" ? [] : [{ id: "release", label: "Make it a project file…", icon: "external" as const }, { id: "delete", label: "Delete", icon: "trash" as const, danger: true, disabled: !unused(x) }])]}
                  onSelect={(a) => (a === "list" ? change((c) => ({ content: [...c.content, x.id] })) : a === "release" ? void release(x) : void store.bin(placeRoot(projectId), [x.id]).catch(toastError))} />}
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

  // ---------- Side panel: the selected clips, or the entry looked at ----------
  const clipFile = !itemFirst && onStage && ed.one?.file ? map.get(ed.one.file) : undefined, tabFile = itemFirst ? entry : clipFile && !clipFile.deleted_at ? clipFile : null;
  const facts = (x: FileRec) => <>{x.type === "photo" && <PhotoFactsSections f={x} map={map} />}<PropertySections projectId={projectId} targets={[x]} defs={defs} files={files} /></>;
  const entryTab = onStage && !itemFirst ? <PropertyList><ClipPanel ed={ed}>{tabFile && facts(tabFile)}</ClipPanel></PropertyList> : !tabFile ? <EmptyState icon="info" title="Nothing selected">Click a clip or an item of the content.</EmptyState> : (
    <>
      <header className="sh-head">
        <span className="sh-head__art sh-box"><Pic seen={seen!} /></span>
        <strong title={labelTip(tabFile)}>{labelOf(tabFile)}</strong>
        <span className="sh-head__type"><AppIcon {...fileSlate(tabFile)} size={20} />{kindOf(tabFile.type).label}<span style={{ flex: 1 }} /><Button size="sm" variant="quiet" icon="external" onClick={() => open(tabFile)}>Open</Button>{tabFile.type === "sketch" && <Button size="sm" icon="edit" onClick={() => edit(tabFile.id)}>Edit here</Button>}</span>
      </header>
      {tabFile.internal_of && <Banner tone="info" icon="lock" action={tabFile.internal_of === f.id ? <Button size="sm" variant="quiet" onClick={() => void release(tabFile)}>Make it a project file</Button> : undefined}>An internal file of {tabFile.internal_of === f.id ? `this ${kind.label.toLowerCase()}` : map.get(tabFile.internal_of) ? labelOf(map.get(tabFile.internal_of)!) : "this shot"}.</Banner>}
      <PropertyList key={tabFile.id}>{facts(tabFile)}</PropertyList>
    </>
  );
  const entryLabel = onStage && !itemFirst ? (ed.chosen.length > 1 ? count(ed.chosen.length, "clip") : ed.chosen.length ? "Clip" : "Stage") : tabFile && labelOf(tabFile);

  // ---------- The progression panel ----------
  const progressionCommands = (p: FileRec): CommandEntry[] => [
    { id: "progression-rename", label: "Rename", icon: "edit", disabled: readonly, button: false, run: () => { setPanels(dockShow(panels, "content")); naming.rename(p); } },
    { id: "progression-thumb", label: "Use as thumbnail", icon: "image", disabled: readonly || cover?.to === p.id || !clips.length, run: () => toTop(p.id) },
    { id: "progression-copy", label: "Duplicate", icon: "copy", disabled: readonly, button: false, run: () => void duplicateProgression(p) }, "-",
    { id: "progression-remove", label: "Delete…", icon: "trash", danger: true, disabled: readonly, button: false, run: () => void removeProgression(p) },
  ];
  const progMenu = progFile ? menuEntries([{ heading: "Progressions of this shot" }, { id: "go", label: "Progression", inline: true, value: progFile.id, pick: pickProgression, options: progs.map((x) => ({ value: x.id, label: x.name })) }, "-", { id: "new", label: "New progression", icon: "plus", disabled: readonly, run: () => void newProgressionFile().catch(toastError) }, ...progressionCommands(progFile)]) : [];
  const progHead = progFile && (
    <div className="sh-row pg-head">
      <DropdownMenu size="sm" variant="secondary" icon="slideshow" label={progFile.name} items={progMenu} onSelect={(id) => runEntry(progMenu, id)} />
      <TracksBar ed={ed} at={scale} />
    </div>
  );
  const progBody = progFile ? <TracksPanel ed={ed} at={scale} /> : (
    <div className={cx("sh-noprog", drops.over === "start" && "is-drop")} {...ro} {...startProg}>
      <p className="sh-note">This shot has no progression. Drop photos or sketches here to start one, or:</p>
      <span className="sh-bar"><Button size="sm" icon="plus" onClick={() => void newProgressionFile().catch(toastError)}>New progression</Button></span>
    </div>
  );

  // ---------- The content ----------
  /** A content entry: the picture standing for it (a progression's stage) and its file. */
  const entryOf = (id: string) => { const s = see(id, map); return { s, x: s.file, missing: !!s.missing }; };
  const menuItems = (id: string, i: number) => {
    const { x, missing } = entryOf(id), first = i === thumbAt;
    // A progression with something on it stands for the shot before any picture does.
    const can = person ? x?.type === "photo" : x?.type === "progression" ? allClips(x.id === progFile?.id ? tracks.body : tracksOf(x.body)).length > 0 : cover?.type !== "progression";
    const thumb = { id: "thumb", label: person ? (first ? "Is the portrait" : "Use as the portrait") : first ? "Is the thumbnail" : "Use as thumbnail", icon: "image" as const, disabled: first || readonly || missing || !can };
    const rename = { id: "rename", label: "Rename", icon: "edit" as const, kbd: keyFor("shot", "rename") };
    if (missing || !x) return [{ id: "remove", label: "Remove the item", icon: "close" as const }];
    if (x.type === "progression") return [thumb, { id: "show", label: "Open it here", icon: "slideshow" as const }, rename, { id: "dup", label: "Duplicate", icon: "copy" as const }, { separator: true as const }, { id: "remove", label: "Delete…", icon: "trash" as const, danger: true }];
    return [
      thumb,
      ...(x.type === "sketch" ? [{ id: "edit", label: "Edit here", icon: "edit" as const }] : []),
      { id: "open", label: `Open in the ${kindOf(x.type).label} app`, icon: "external" as const },
      ...(x.internal_of ? [rename] : []),
      ...(x.type === "photo" ? [{ id: "draw", label: "Draw on this photo", icon: "brush" as const }] : []),
      ...(shot && isPicture(x) ? [{ id: "prog", label: progFile ? `Add to ${progFile.name}` : "Start a progression with it", icon: "slideshow" as const }] : []),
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
    else if (a === "draw" && x) void newSketch(x, i);
    else if (a === "release" && x) void release(x);
    else if (a === "prog") intoProgression([id]);
    else if (a === "remove") removeEntry(i);
  };
  const menuOf = (id: string, i: number) => readonly ? null : <DropdownMenu size="sm" variant="quiet" icon="more" align="end" className="sh-tile__menu" items={menuItems(id, i)} onSelect={runMenu(id, i)} />;
  const rightMenu = (id: string, i: number) => (e: MouseEvent) => {
    if (readonly) return;
    e.preventDefault();
    contextMenu(e, menuItems(id, i).map((m): MenuEntry => ("id" in m && m.id ? { ...m, run: () => runMenu(id, i)(m.id) } : { separator: true })));
  };
  const clickEntry = (id: string) => {
    ed.clock.pause();
    const x = map.get(id);
    if (x?.type === "progression" && !x.deleted_at) { pickProgression(id); return; }
    setPreview(id); setAbout("item"); setTab("entry");
    if (progFile && mode === "programme") setMode("both");
    if (editing) { if (x?.type === "sketch") setEditing(id); else done(); }
  };
  const openEntry = (id: string) => { const x = map.get(id); if (x && !x.deleted_at) { if (x.type === "progression") pickProgression(id); else if (x.type === "sketch") edit(id); else open(x); } };
  const missingName = (x?: FileRec) => (x ? `${labelOf(x)} · in the recycle bin` : "Missing file");
  const metaOf = (x: FileRec | undefined) => {
    if (!x) return "";
    if (x.type === "progression") { const b = x.id === progFile?.id ? tracks.body : tracksOf(x.body); return `${count(allClips(b).length, "clip")} · ${clock(lengthOf(b))}`; }
    const ps = progs.filter((p) => shownIn(p).includes(x.id)).map((p) => p.name);
    return `${kindOf(x.type).label}${x.internal_of ? " · internal" : ""}${ps.length ? ` · in ${ps.join(", ")}` : ""}`;
  };
  // Files the progressions show that the list does not hold: they count as the shot's content all the same.
  const through = [...new Set(progs.flatMap(shownIn))].filter((id) => !doc.content.includes(id) && map.get(id) && !map.get(id)!.deleted_at);
  const contentActions = (
    <div className="sh-row" {...ro}>
      <span className="sh-count oc-num">{count(doc.content.length, "item")}{through.length ? ` · ${through.length} more through progressions` : ""}</span>
      <span style={{ flex: 1 }} />
      <Segmented label="Content as" value={lines} onChange={setLines} options={[{ value: "cards", icon: "grid", title: "Cards" }, { value: "list", icon: "list", title: "Rows" }]} />
      {shot && <Button size="sm" variant="quiet" icon="slideshow" title="A new progression, made inside this shot" onClick={() => void newProgressionFile().catch(toastError)}>New progression</Button>}
      <Button size="sm" variant="quiet" icon="brush" title={`A new sketch, made inside this ${kind.label.toLowerCase()}`} onClick={() => void newSketch()}>New sketch</Button>
      <Button size="sm" icon="plus" onClick={showFiles}>Add files</Button>
    </div>
  );
  const throughList = through.length > 0 && (
    <details className="sh-through"><summary>{through.length} {through.length === 1 ? "file counts" : "files count"} as content through a progression without being listed</summary>
      <div className="sh-chips">{through.map((id) => { const x = map.get(id)!, edited = naming.edit(x); return edited ? <span key={id} data-file-id={id}>{edited}</span> : <button key={id} data-file-id={id} type="button" className="st-tag" onClick={() => { const c = clips.find((y) => y.file === id); if (c) { ed.select([c.id]); ed.seek(c.at); } }}
        onContextMenu={(e) => { e.preventDefault(); if (!readonly) contextMenu(e, [{ id: "list", label: "List it in the content", icon: "plus", run: () => change((c) => ({ content: [...c.content, id] })) }, named(x) && { id: "rename", label: "Rename", icon: "edit", kbd: keyFor("shot", "rename"), run: () => naming.rename(x) }]); }}><AppIcon {...fileSlate(x)} size={16} />{labelOf(x)}</button>; })}</div>
    </details>
  );
  const thumbName = person ? "Portrait" : "Thumbnail";
  const isCur = (id: string) => (map.get(id)?.type === "progression" ? id === progFile?.id : previewing === id && (!progFile || mode !== "programme"));
  const contentBody = !doc.content.length && !through.length ? <p className="sh-note">{person ? "No photos yet. The first one is the portrait, in every list and on the crew list." : "Nothing yet. Add photos, sketches or progressions."}</p> : lines === "list" ? (
    <>
      <ul className="sh-lines">
        {doc.content.map((id, i) => {
          const { s, x, missing } = entryOf(id);
          return (
            <li key={id} data-sort data-file-id={id} role="button" tabIndex={0} className={cx("sh-line", isCur(id) && "is-current", missing && "is-missing")} style={sortL.style(i)} onPointerDown={readonly ? undefined : sortL.start(i)} onKeyDown={readonly ? undefined : sortL.keys(i)} onClick={() => clickEntry(id)} onDblClick={() => openEntry(id)} onContextMenu={rightMenu(id, i)}>
              <Icon name="grip" size={12} /><span className="sh-line__art sh-box"><Pic seen={s} /></span>
              <span className="sh-line__name">{missing ? missingName(x) : naming.edit(x!) ?? <FileLabel f={x!} />}{i === thumbAt && <> <Badge tone="accent">{thumbName}</Badge></>}</span>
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
              <span className="sh-tile__art sh-box"><Pic seen={s} />{x && !missing && x.type !== "photo" && <span className="sh-tile__type"><AppIcon {...fileSlate(x)} size={20} /></span>}{x?.internal_of && <span className="sh-tile__lock" title="An internal file"><Icon name="lock" size={10} /></span>}{i === thumbAt && <span className="sh-tile__thumb">{thumbName}</span>}</span>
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

  const intoContentTarget: FilesTarget = { id: "content", where: "the content", takes, used: (id) => (doc.content.includes(id) ? 1 : 0), add: (ids) => addContent(ids) };
  const filesTargets: FilesTarget[] = [intoContentTarget, ...(shot ? [{ id: "prog", where: progFile ? progFile.name : "a new progression", takes: TAKES.progression, again: true, used: (id: string) => clips.filter((c) => c.file === id).length, add: intoProgression }] : [])];
  const contentList = <div ref={contentRef} className={cx("sh-content", drops.over === "content" && "is-drop")} {...intoContent}>{contentBody}</div>;
  const dockPanels: DockPanel[] = [
    // Without a progression there is nothing to draw on.
    ...(shot && progFile ? [{ id: "tools", title: "Tools", icon: "brush" as const, slim: true, body: onStage ? <StageTools ed={ed} /> : null }] : []),
    { id: "files", title: "Files", icon: "folder", body: <FilesPanel about={f} files={files} projectId={projectId} targets={filesTargets} takes={shot ? "photos and sketches; compositions in a progression" : undefined} disabled={readonly} session={filesSession} /> },
    { id: "props", title: "Properties", icon: "info", body: <div className="sh-side"><div className="sh-tabs"><Segmented label="Side panel" value={entryLabel ? tab : "file"} onChange={setTab} options={[{ value: "file", label: kind.label, icon: kind.glyph }, ...(entryLabel ? [{ value: "entry", label: entryLabel, icon: onStage && !itemFirst ? (ed.chosen.length ? "tracks" as const : "aspect" as const) : kindOf(tabFile!.type).glyph }] : [])]} /></div>{tab === "entry" && entryLabel ? entryTab : fileTab}</div> },
    ...(shot ? [{ id: "prog", title: "Progression", icon: "slideshow" as const, actions: progHead || undefined, body: progBody }] : []),
    ...(person ? [] : [{ id: "content", title: "Content", icon: "files" as const, actions: contentActions, body: contentList }]),
  ];

  const tk = useTracksMenus(ed, scale, !onStage);
  const view: Command = { id: "content-as", label: "Content as", inline: true, value: lines, pick: setLines, options: [{ value: "cards", icon: "grid", label: "Content as cards" }, { value: "list", icon: "list", label: "Content as rows" }] };
  const menus: CommandMenu[] = [
    { id: "file", label: "File", entries: [
      { id: "add-files", label: "Add files", icon: "plus", disabled: readonly, button: { text: true }, run: showFiles },
      { id: "new-sketch", label: "New sketch", icon: "brush", disabled: readonly, button: { text: true }, run: () => void newSketch() },
      shot && { id: "new-progression", label: "New progression", icon: "slideshow", disabled: readonly, run: () => void newProgressionFile().catch(toastError) },
      shot && { id: "progression", label: "Progression", disabled: !progFile, items: [
        progs.length > 1 && { id: "progression-now", label: "Which", inline: true, button: false, value: progFile?.id, pick: pickProgression, options: progs.map((x) => ({ value: x.id, label: x.name })) }, "-",
        ...(progFile ? progressionCommands(progFile) : []),
      ] },
      ...(person ? [{ id: "crew-list", label: "Print the crew list…", icon: "printer" as const, run: () => printCrewList(projectId) }] : []),
      ...fileCommands({ duplicate: () => void flush().then(() => duplicateFile(f)), bin: () => void binIt() }),
    ] },
    ...(shot ? [{ id: "edit", label: "Edit", entries: tk.edit }] : []),
    { id: "view", label: "View", entries: [...(shot ? [stageCommand, "-" as const, ...tk.zoom, "-" as const] : []), view] },
    ...(shot ? [tk.clip, tk.playback] : []),
  ];
  return (
    <Frame app={person ? "team" : f.type} file={f} slate={fileSlate(f)} name={f.name} onRename={readonly ? undefined : (to) => store.rename(f, to, lock.editing && shot ? lock.holder : undefined)} menus={menus}
      lock={shot ? <LockControl what="shot" editing={lock.editing} by={lock.by} onStop={() => void lock.stop(async () => { await flush(); })} onEdit={() => void lock.edit()} onTakeOver={() => void lock.takeOver()} /> : undefined}
      saved={shot && progFile && lock.editing ? <SavedMark state={tracks.saved} /> : undefined}
      bar={shot ? ["undo", "redo", "stage-zoom-out", "stage-fit", "stage-zoom-in", BAR_GAP, "stage"] : person ? [] : ["add-files", "new-sketch"]}
      options={onStage && !readonly ? <DrawOptions draw={ed.draw} /> : undefined}
      dock={{ panels: dockPanels, layout: panels, onLayoutChange: setPanels, onReset: resetPanels, zones: editing ? ["bottom"] : undefined, oneSide: true, zoneSizes: { left: 540, right: 340, bottom: shot ? 300 : 220 } }}
      status={<>{doc.content.length} in the content{through.length > 0 && <>, {through.length} more through progressions</>}{progFile && <> · {progFile.name}: {count(clips.length, "clip")}, {clock(lengthOf(tracks.body))}{ed.sel.length > 0 && <>, <strong>{ed.sel.length} selected</strong></>}</>}{internal.length > 0 && <> · {count(internal.length, "internal file")}</>}{playing && <> · playing</>}{editing && <> · editing <strong>{editFile && labelOf(editFile)}</strong> in place</>}{readonly && <> · read-only{lock.live ? ", live" : ", read again every 5 s"}</>}</>}>
      {editing && editFile ? (
        <div className="sh-edit">
          <div className="sh-host">
            <Button size="sm" icon="arrow-left" onClick={done}>Back to {f.name}</Button>
            <span className="sh-host__crumb"><AppIcon {...fileSlate(f)} size={20} />{f.name}<Icon name="chevron-right" size={12} /><AppIcon {...fileSlate(editFile)} size={20} /><strong>{labelOf(editFile)}</strong></span>
            <span className="sh-host__note">{editFile.internal_of ? <><Icon name="lock" size={12} /> Internal file of this {kind.label.toLowerCase()}</> : <><Icon name="link" size={12} /> A project file: changes show everywhere it is used</>}</span>
            <span style={{ flex: 1 }} />
            <Button size="sm" variant="primary" icon="check" onClick={done}>Done</Button>
          </div>
          <Editing key={editFile.id} holderRef={sketchHolder} file={editFile} files={files} projectId={projectId} active={active} hosted live={liveNow} me={{ id: me?.id ?? "", name: me?.name ?? me?.email ?? "You" }} nameOf={nameOf} />
        </div>
      ) : person ? <div className="sh-whole">{contentActions}{contentList}</div> : (
        <StageSplit mode={progFile ? mode : "source"} name={progFile?.name ?? ""} source={<div className={cx("sh-stage", "sh-stage--source", drops.over === "stage" && "is-drop")} {...ontoStage}>{source}</div>}><EditStage ed={ed} /></StageSplit>
      )}
      {gapLine && createPortal(<i className="oc-drop-line" style={gapLine.at} />, gapLine.layer)}
    </Frame>
  );
}

/** A file as a chip that opens it. */
function Chip({ f, onOpen }: { f: FileRec; onOpen: (f: FileRec) => void }) {
  return <button type="button" className="st-tag" title={`Open ${labelTip(f)}`} onClick={() => onOpen(f)}><AppIcon {...fileSlate(f)} size={16} />{labelOf(f)}</button>;
}
