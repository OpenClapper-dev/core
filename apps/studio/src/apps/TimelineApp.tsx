// The Timeline app (docs/features/timeline.md): one window per timeline, the editor of tracks/ at the scale of the project,
// where a clip can be a whole shot. Around it the Files panel, the files in use and the chapters. One person edits a
// timeline at a time (the edit lock); others watch it as it changes.
import { sketchOn } from "../sketch/base";
import "../shots/shots.css";
import "../timeline/timeline.css";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { BAR_GAP, AppIcon, Badge, Banner, Button, cx, dockCollapse, dockShow, EmptyState, Icon, LockControl, PropertyList, PropertySection, SavedMark, Spinner, type CommandMenu, type DockLayout, type DockPanel } from "@openclapper/design";
import { DrawOptions } from "@openclapper/draw";
import { allClips, chaptersOf, lengthOf, placeBeside, type Clip, type TracksBody } from "@openclapper/model";
import * as api from "../api";
import type { FileRec, FileUse } from "../api";
import type { BrowserSession } from "../browser";
import { count } from "../count";
import { useFileArt } from "../fileArt";
import { fileSlate, kindOf } from "../fileKinds";
import { binFiles, duplicateFile, openFile } from "../fileOps";
import * as store from "../files";
import { fileCommands, Frame } from "../Frame";
import { FilesPanel, type FilesTarget } from "../FilesPanel";
import { toast, toastError } from "../hosts";
import { OwnName } from "../labels";
import { useEditLock, type EditLock } from "../lock";
import { usePanels } from "../panels";
import { usePeople } from "../people";
import { PhotoFactsSections } from "../photoParts";
import { liveOf, useProjects } from "../projects";
import { labelOf, readerOf } from "../props";
import { PropertySections } from "../propertyEditors";
import { ChapterList, ClipPanel } from "../tracks/ClipPanel";
import { usePlaying } from "../tracks/clock";
import { useTracksDoc } from "../tracks/doc";
import { useTracksMenus } from "../tracks/commands";
import { EditStage, StageTools } from "../tracks/EditStage";
import { worldOf } from "../tracks/shown";
import { Source, StageSplit, useStageMode } from "../tracks/Source";
import { clock } from "../tracks/time";
import { TracksBar, TracksPanel, useScale } from "../tracks/TracksPanel";
import { useTracksEditor } from "../tracks/useEditor";
import { useUser } from "../user";
import * as wm from "../wm/wm";
import { MasterApp } from "./MasterApp";
import { type AppProps, launch } from "./registry";
import { Editing } from "./SketchApp";
import { StartScreen } from "./StartScreen";
import { placeRoot } from "../place";

/** `#/timeline/<id>?t=12.5`: the timeline and where the playhead was. */
export function timelineFromRoute(rest: string) {
  const [id, q] = rest.split("?");
  if (id === "master") return { resource: MASTER, state: undefined };
  const t = Number(new URLSearchParams(q ?? "").get("t"));
  return { resource: id ? { type: "timeline", id } : null, state: Number.isFinite(t) && t > 0 ? { t: t * 1000 } : undefined };
}

/**
 * A timeline, or the project's master timeline (the order of its timelines, #426: one app); opened
 * without one, the start screen of the project's timelines, with the master in its File menu.
 */
export function TimelineApp(p: AppProps) {
  if (p.resource?.type === "master") return <MasterApp {...p} />;
  if (p.resource) return <TimelineView {...p} />;
  return <StartScreen winId={p.win.id} projectId={p.projectId} type="timeline" adds={[{ id: "master", label: "Open the master timeline", icon: "tracks", button: { text: "Master timeline" }, run: () => { wm.setResource(p.win.id, MASTER); } }]} setTitle={p.setTitle} setRoute={p.setRoute} />;
}
/** The master timeline as a window's resource: one per project, so one id stands for it. */
export const MASTER = { type: "master", id: "master" } as const;

const PANELS: DockLayout = { left: { dir: "row", kids: [{ tabs: ["tools"] }, { tabs: ["files", "used", "chapters"], collapsed: true }], sizes: [1, 1] }, right: { tabs: ["props"] }, bottom: { tabs: ["tracks"] } };

function TimelineView({ win, resource, projectId, setTitle, setRoute, focused, close }: AppProps) {
  const id = resource?.id ?? "", { files, bin } = store.useRoot(placeRoot(projectId));
  const f = files?.find((x) => x.id === id);
  useEffect(() => { setTitle(f?.name ?? "Timeline"); }, [f?.name]);
  if (!files) return <div className="oc-app st-center"><Spinner /></div>;
  if (!f || f.type !== "timeline") return <div className="oc-app"><EmptyState icon="tracks" title="This timeline is gone">It was deleted or moved to the recycle bin.</EmptyState></div>;
  return <Timeline key={f.id} f={f} files={files} bin={bin ?? []} projectId={projectId} active={focused} start={(win.state as { t?: number } | undefined)?.t ?? 0} setRoute={setRoute} close={close} />;
}

function Timeline({ f, files, bin, projectId, active, start, setRoute, close }: { f: FileRec; files: FileRec[]; bin: FileRec[]; projectId: string; active: boolean; start: number; setRoute: (r: string) => void; close?: () => void }) {
  const user = useUser(), me = user.status === "signed-in" ? user.me.user : null;
  const project = useProjects().list?.find((p) => p.id === projectId), people = usePeople(projectId);
  const nameOf = (u: string) => (u === me?.id ? "You" : people.get(u) ?? "Someone");
  const map = useMemo(() => new Map([...bin, ...files].map((x) => [x.id, x])), [files, bin]), world = useMemo(() => worldOf(files, map), [files, map]);
  const art = useFileArt(files, map);

  const lockRef = useRef<EditLock | null>(null), late = useRef<{ show: (b: unknown) => void; flush: () => Promise<unknown> } | null>(null);
  const lock = useEditLock(f, nameOf, (x) => late.current?.show(x.body), () => late.current?.flush(), { realtime: liveOf(projectId) === "realtime", onRemote: (d) => late.current?.show(d.body) });
  lockRef.current = lock;
  const readonly = !lock.editing;
  const doc = useTracksDoc(f, projectId, world, lockRef, lock.editing, (b: TracksBody) => lock.send(() => ({ body: b as unknown as Record<string, unknown> })));
  late.current = doc;

  /** The clip whose sketch is edited in place. */
  const [editing, setEditingState] = useState<string | null>(null);
  const [panels, setPanels, resetPanels] = usePanels("timeline", PANELS);
  const setEditing = (id: string | null) => { if (!!id !== !!editing) setPanels(dockCollapse(panels, "tracks", !!id)); setEditingState(id); };
  const editFile = editing ? map.get(editing) : undefined, edits = !!editFile && !editFile.deleted_at;
  const open = (x: FileRec) => openFile(x, map);
  const ed = useTracksEditor({ kind: "timeline", projectId, file: f, world, doc, readonly, active: active && !edits, start, onOpen: open, onSketch: (x) => { ed.clock.pause(); setEditing(x.id); } });
  const scale = useScale(ed), playing = usePlaying(ed.clock), clips = allClips(doc.body);
  // The address says where the playhead is when it stands.
  useEffect(() => { if (!playing) setRoute(`${f.id}${ed.t > 0 ? `?t=${(ed.t / 1000).toFixed(1)}` : ""}`); }, [playing, ed.t, f.id]);

  /** The item looked at in Source. */
  const [look, setLook] = useState<string | null>(null), looked = look ? map.get(look) : undefined;
  const { mode, setMode, command: stage } = useStageMode("timeline", "Master", edits);
  const lookAt = (id: string) => { setLook(id); if (mode === "programme") setMode("both"); };
  const session = useRef<BrowserSession | null>(null);
  const file = ed.one?.file ? map.get(ed.one.file) : undefined, live = file && !file.deleted_at ? file : null, asked = editFile ?? live;
  const [uses, setUses] = useState<FileUse[]>([]);
  useEffect(() => { if (asked) void api.fetchUses(asked.id).then(setUses, () => setUses([])); else setUses([]); }, [asked?.id]);
  const elsewhere = uses.filter((u) => u.id !== f.id);
  const nameIn = (u: FileUse) => (map.has(u.id) ? labelOf(map.get(u.id)!) : u.name);

  /** The clip shows a sketch on its photo from now on, which is edited here. */
  const drawOn = async (c: Clip, photo: FileRec) => {
    try {
      const id = crypto.randomUUID(), inside = photo.container ? map.get(photo.container) : undefined;
      await api.createFile(placeRoot(projectId), id, { type: "sketch", container: placeBeside(map, inside?.type === "collection" ? inside.container : photo.container, "sketch"), ...sketchOn(photo) });
      await store.loadRoot(placeRoot(projectId));
      ed.showIn(c.id, id); setEditing(id);
    } catch (e) { toastError(e); }
  };
  /** The clips with this sketch point at a copy, which is edited; the sketch itself stays as it is. */
  const editCopy = async (x: FileRec) => {
    try {
      const copy = await store.duplicate(x);
      doc.command((b) => ({ ...b, tracks: b.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.file === x.id ? { ...c, file: copy.id } : c)) })) }));
      setEditing(copy.id);
      toast(`This timeline shows “${labelOf(copy)}” now; “${labelOf(x)}” stays as it is`, { tone: "info" });
    } catch (e) { toastError(e); }
  };

  // ---------- The side panels ----------
  /** With one placeholder selected, a file added goes into it. */
  const hole = ed.one?.kind === "placeholder" ? ed.one.id : null;
  const targets: FilesTarget[] = [{ id: "timeline", where: "the timeline", takes: ed.takes, again: true, used: (id) => clips.filter((c) => c.file === id).length, add: (ids) => (hole && ids.length === 1 ? ed.showIn(hole, ids[0]) : ed.insertFiles(ids)) }];
  const used = [...new Set(clips.flatMap((c) => c.file ?? []))].map((id) => ({ id, x: map.get(id), n: clips.filter((c) => c.file === id).length })), holes = clips.filter((c) => c.kind === "placeholder");
  /** To the next clip after the selected one. */
  const nextUse = (is: (c: Clip) => boolean) => { const list = clips.filter(is).sort((a, b) => a.at - b.at), c = list.find((x) => x.at > (ed.one?.at ?? -1)) ?? list[0]; if (c) { ed.select([c.id]); ed.seek(c.at); } };
  const usedBody = (
    <ul className="tl-files">
      {used.map(({ id, x, n }) => (
        <li key={id} className={cx("tl-file", (!x || x.deleted_at) && "is-missing", look === id && mode !== "programme" && "is-on")} onClick={() => lookAt(id)} title="Look at it in Source">
          {x && !x.deleted_at ? art.icon(x, 24) : <Icon name="warning" size={24} />}
          <span className="sh-pickrow__name">{x ? labelOf(x) : "Missing file"}<small>{x && <OwnName f={x} sep=" · " />}{x?.deleted_at ? "In the recycle bin" : x ? kindOf(x.type).label : ""}</small></span>
          <Button size="sm" variant="quiet" iconAfter="arrow-right" title="Go to its next clip" onClick={(e) => { e.stopPropagation(); nextUse((c) => c.file === id); }}>{n}×</Button>
        </li>
      ))}
      {holes.length > 0 && <li className="tl-file" onClick={() => nextUse((c) => c.kind === "placeholder")}><Icon name="hourglass" size={24} /><span className="sh-pickrow__name">Placeholders</span><Badge>{holes.length}×</Badge></li>}
      {!used.length && !holes.length && <li className="sh-note">Nothing in this timeline yet.</li>}
    </ul>
  );
  const props = (
    <PropertyList>
      {file?.deleted_at && <Banner tone="warning" action={<Button size="sm" variant="quiet" onClick={() => void store.restore(placeRoot(projectId), [file.id]).catch(toastError)}>Restore</Button>}>The file is in the recycle bin. The clip keeps its place.</Banner>}
      <ClipPanel ed={ed} onFill={() => setPanels(dockShow(panels, "files"))}>
        {live && <>
          {live.type === "photo" && !readonly && <div className="dr-bar"><Button size="sm" icon="brush" title="The clip shows a new sketch on this photo" onClick={() => void drawOn(ed.one!, live)}>Draw on this photo</Button></div>}
          {elsewhere.length > 0 && <PropertySection title={`Also used in · ${elsewhere.length}`} icon="link" defaultOpen={false}><div className="sh-chips">{elsewhere.map((u) => { const x = map.get(u.id); return x ? <button type="button" key={u.id + u.kind} className="st-tag" onClick={() => open(x)}><AppIcon {...fileSlate(x)} size={16} />{labelOf(x)}</button> : null; })}</div></PropertySection>}
          {live.type === "photo" && <PhotoFactsSections f={live} map={map} />}
          <PropertySections projectId={projectId} targets={[live]} defs={readerOf(files).defs} files={files} />
        </>}
      </ClipPanel>
    </PropertyList>
  );
  const dockPanels: DockPanel[] = [
    { id: "tools", title: "Tools", icon: "brush", slim: true, body: edits ? null : <StageTools ed={ed} /> },
    { id: "files", title: "Files", icon: "folder", body: <FilesPanel about={f} files={files} projectId={projectId} targets={targets} takes="photos, sketches, compositions and shots only" disabled={readonly || edits} session={session} /> },
    { id: "used", title: "In use", icon: "files", body: usedBody },
    { id: "chapters", title: "Chapters", icon: "bookmark", body: <ChapterList ed={ed} /> },
    { id: "props", title: "Properties", icon: "info", body: <div inert={edits || undefined}>{props}</div> },
    { id: "tracks", title: "Tracks", icon: "tracks", actions: <TracksBar ed={ed} at={scale} />, body: <TracksPanel ed={ed} at={scale} /> },
  ];
  const master = project?.master ?? [], chapters = chaptersOf(doc.body);
  const tk = useTracksMenus(ed, scale, edits), inMaster = master.includes(f.id) ? `No. ${master.indexOf(f.id) + 1} in the master` : "Not in the master";
  const menus: CommandMenu[] = [
    { id: "file", label: "File", entries: [
      { id: "master", label: "Open the master timeline", icon: "tracks", button: { text: inMaster }, run: () => { launch({ app: "timeline", resource: MASTER, title: "Master timeline" }); } },
      ...fileCommands({ duplicate: () => void doc.flush().then(() => duplicateFile(f)), bin: () => void doc.flush().then(() => binFiles(placeRoot(projectId), [f])).then((gone) => { if (gone) close?.(); }) }),
    ] },
    { id: "edit", label: "Edit", entries: tk.edit },
    { id: "view", label: "View", entries: [stage, "-", ...tk.zoom] },
    tk.clip, tk.playback,
  ];
  return (
    <Frame app="timeline" file={f} slate={fileSlate(f)} name={f.name} onRename={readonly ? undefined : (to) => store.rename(f, to, lock.holder)} menus={menus}
      lock={<LockControl what="timeline" editing={lock.editing} by={lock.by} onStop={() => void lock.stop(async () => { await doc.flush(); })} onEdit={() => void lock.edit()} onTakeOver={() => void lock.takeOver()} />}
      saved={readonly ? undefined : <SavedMark state={doc.saved} />}
      bar={["undo", "redo", "stage-zoom-out", "stage-fit", "stage-zoom-in", BAR_GAP, "stage", "master"]}
      options={edits || readonly || mode === "source" ? undefined : <DrawOptions draw={ed.draw} />}
      dock={{ panels: dockPanels, layout: panels, onLayoutChange: setPanels, onReset: resetPanels, zones: edits ? ["bottom"] : undefined, oneSide: true, zoneSizes: { left: 540, right: 340, bottom: 320 } }}
      status={<>{count(clips.length, "clip")} · {count(doc.body.tracks.length, "track")} · {clock(lengthOf(doc.body))}{chapters.length > 0 && <> · {count(chapters.length, "chapter")}</>}{holes.length > 0 && <> · {count(holes.length, "placeholder")}</>}{ed.sel.length > 0 && <> · <strong>{ed.sel.length} selected</strong></>}{playing && <> · playing</>}{edits && <> · editing <strong>{labelOf(editFile!)}</strong></>}{readonly && <> · read-only{lock.live ? ", live" : ", read again every 5 s"}</>}</>}>
      {edits ? (
        <div className="sh-edit">
          <div className="sh-host">
            <Button size="sm" icon="arrow-left" onClick={() => setEditing(null)}>Back to {f.name}</Button>
            <span className="sh-host__crumb"><AppIcon {...fileSlate(editFile!)} size={20} /><strong>{labelOf(editFile!)}</strong></span>
            {elsewhere.length > 0 && <span className="sh-host__note"><Icon name="link" size={12} /> Changes show also in {elsewhere.map(nameIn).join(", ")}</span>}
            <span style={{ flex: 1 }} />
            {elsewhere.length > 0 && !readonly && <Button size="sm" variant="quiet" icon="copy" title="This timeline shows a copy, which is edited here; the sketch stays as it is" onClick={() => void editCopy(editFile!)}>Edit a copy instead</Button>}
            <Button size="sm" variant="primary" icon="check" onClick={() => setEditing(null)}>Done</Button>
          </div>
          <Editing key={editFile!.id} file={editFile!} files={files} projectId={projectId} active={active} hosted live={liveOf(projectId)} me={{ id: me?.id ?? "", name: me?.name ?? me?.email ?? "You" }} nameOf={nameOf} />
        </div>
      ) : <StageSplit mode={mode} name="Master" source={<Source key={look ?? ""} x={looked && !looked.deleted_at ? looked : null} files={files} map={map} into="the timeline" onOpen={open} add={readonly || !looked || !ed.takes.includes(looked.type) && looked.type !== "collection" ? undefined : (id) => ed.insertFiles([id])}
        acts={looked && !looked.deleted_at && <Button size="sm" variant="quiet" icon="external" title={`Open in ${kindOf(looked.type).label}`} onClick={() => open(looked)}>Open</Button>} />}><EditStage ed={ed} /></StageSplit>}
    </Frame>
  );
}
