// The Timeline app (docs/features/timeline.md, docs/rewrite/ux-4-timeline.md): one window per timeline. The stage
// plays the cut under the playhead; below it the strip (a ruler, the chapters, the clips, each as wide as it lasts);
// around it the project's files, the files in use, the chapters and the chosen clips. One person edits a timeline
// at a time (the edit lock); others watch it read-only. Edits save on their own and can be undone.
import { takenFrame } from "../canvas/geometry";
import "../shots/shots.css";
import "../timeline/timeline.css";
import type { ComponentChildren } from "preact";
import { createPortal } from "preact/compat";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  AppIcon, Badge, Banner, FileCard, Button, SplitView, Checkbox, ColorChooser, colorCss, Dock, DropdownMenu, EmptyState, Icon, NumberInput, Popover, PropertyList, PropertyRow, PropertySection, SearchInput, Segmented, Slider, Spinner, StatusBar, Switch, TextInput, Toolbar, ToolbarSpacer,
  cx, dockCollapse, dockShow, useDockLayout, useSort, type DockPanel,
  Playhead, TimeRuler, useTimeScrub,
} from "@openclapper/design";
import { emptyCanvas, HOLD_MS, MAX_FILE_NAME, timelineRefs, type CanvasBody, type Clip, type PresetBody, type TimelineBody } from "@openclapper/model";
import * as api from "../api";
import type { FileRec, FileUse } from "../api";
import { kindOf } from "../fileKinds";
import { openFile } from "../fileOps";
import * as store from "../files";
import { toast, toastError } from "../hosts";
import { bind, useKeys } from "../keys";
import { useEditLock } from "../lock";
import { presetsIn } from "../optics";
import { usePeople } from "../people";
import { getPrefs, setPrefs, usePrefs } from "../prefs";
import { definitionsIn } from "../props";
import { PropertySections } from "../propertyEditors";
import { useProjects } from "../projects";
import { useUser } from "../user";
import { Pic } from "../shots/Pic";
import { see, type Mode, type PicCtx } from "../shots/picture";
import { clock } from "../shots/progressionParts";
import { at as atTime, blocksOf, chaptersOf, moveClips, type Block, type Seg } from "../timeline/cut";
import { FilesPanel, type FilesCols, type FilesView } from "../timeline/FilesPanel";
import { SourcePane, type ClipRef } from "../timeline/SourcePane";
import { Editing } from "./CanvasApp";
import { launch, type AppProps } from "./registry";
import { StartScreen } from "./StartScreen";
import * as wm from "../wm/wm";
import { MasterApp } from "./MasterApp";
import { ShotWindow } from "./ShotApp";

const SAVE_AFTER_MS = 600;
const HISTORY = 100;
const STEP_MS = 500;
let n = 0;
const uid = () => `c${Date.now().toString(36)}${(++n).toString(36)}`;
const clampHold = (ms: number) => Math.min(HOLD_MS.max, Math.max(HOLD_MS.min, Math.round(ms / 100) * 100));
const remembered = <T,>(key: string, fallback: T): T => { try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; } };
const remember = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ } };
/** Which panes the centre shows: the file looked at (Source), the cut (Master), or both side by side. */
type StageView = "source" | "both" | "master";
const bodyOf = (f: FileRec): TimelineBody => ({ clips: [], holdMs: null, ...(f.body as Partial<TimelineBody> | undefined) });

/** `#/timeline/<id>?t=12.5`: the timeline and where the playhead was. */
export function timelineFromRoute(rest: string) {
  const [id, q] = rest.split("?");
  if (id === "master") return { resource: MASTER, state: undefined };
  const t = Number(new URLSearchParams(q ?? "").get("t"));
  return { resource: id ? { type: "timeline", id } : null, state: Number.isFinite(t) && t > 0 ? { t: t * 1000 } : undefined };
}

/**
 * A timeline, or the project's master timeline (the order of its timelines, #426: one app); opened
 * without one, the start screen of the project's timelines with the master first.
 */
export function TimelineApp(p: AppProps) {
  if (p.resource?.type === "master") return <MasterApp {...p} />;
  if (p.resource) return <TimelineView {...p} />;
  const master = <FileCard key="master" name="Master timeline" meta="The order of the timelines" art={<AppIcon glyph="film" color={1} size={48} />} title="Open the master timeline" onClick={() => wm.setResource(p.win.id, MASTER)} />;
  return <StartScreen winId={p.win.id} projectId={p.projectId} type="timeline" extra={master} setTitle={p.setTitle} setRoute={p.setRoute} />;
}
/** The master timeline as a window's resource: one per project, so one id stands for it. */
export const MASTER = { type: "master", id: "master" } as const;

/** Source and Master side by side, starting at half the width each (the grip moves it). */
function HalfSplit({ children }: { children: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => { setW(ref.current?.clientWidth ?? 0); }, []);
  return <div ref={ref} className="tl-split">{w > 0 && <SplitView defaultSize={Math.round(w / 2)} min={240} max={Math.max(240, w - 240)}>{children}</SplitView>}</div>;
}

function TimelineView({ win, resource, projectId, setTitle, setRoute, focused }: AppProps) {
  const id = resource?.id ?? "";
  const { files, bin } = store.useRoot({ project: projectId });
  const f = files?.find((x) => x.id === id);
  useEffect(() => { setTitle(f?.name ?? "Timeline"); }, [f?.name]);
  if (!files) return <div className="oc-app st-center"><Spinner /></div>;
  if (!f || f.type !== "timeline") return <div className="oc-app"><EmptyState icon="timeline" title="This timeline is gone">It was deleted or moved to the recycle bin.</EmptyState></div>;
  return <Cut key={f.id} f={f} files={files} bin={bin ?? []} projectId={projectId} active={focused} startAt={(win.state as { t?: number } | undefined)?.t ?? 0} setRoute={setRoute} />;
}

function Cut({ f, files, bin, projectId, active, startAt, setRoute }: { f: FileRec; files: FileRec[]; bin: FileRec[]; projectId: string; active: boolean; startAt: number; setRoute: (r: string) => void }) {
  const user = useUser();
  const me = user.status === "signed-in" ? user.me.user : null;
  const project = useProjects().list?.find((p) => p.id === projectId);
  const people = usePeople(project?.workspace_id);
  const nameOf = (u: string) => (u === me?.id ? "You" : people.get(u) ?? "Someone");
  const prefs = usePrefs();
  const [name, setName] = useState(f.name);
  useEffect(() => { setName(f.name); }, [f.name]);
  const map =useMemo(() => new Map([...bin, ...files].map((x) => [x.id, x])), [files, bin]);
  const presetList = presetsIn(files);
  const ctx: PicCtx = { files: map, presets: new Map(presetList.map((p) => [p.id, p.body as PresetBody])) };

  // ---------- The document, its history, saving under the lock ----------
  const [body, setBody] = useState<TimelineBody>(() => bodyOf(f));
  const latest = useRef(body);
  latest.current = body;
  const history = useRef<{ past: TimelineBody[]; future: TimelineBody[]; at: number }>({ past: [], future: [], at: 0 });
  const [, tick] = useState(0);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [status, setStatus] = useState<"saved" | "waiting" | "saving" | "failed">("saved");
  const lock = useEditLock(f, nameOf, (x) => { const b = bodyOf(x); latest.current = b; setBody(b); }, () => { if (pending.current) { clearTimeout(pending.current); void save(); } },
    { realtime: project?.canvas_live === "realtime", onRemote: (d) => { const b = { clips: [], holdMs: null, ...d.body } as TimelineBody; latest.current = b; setBody(b); } });
  const readonly = !lock.editing;
  async function save() {
    pending.current = null;
    if (!lock.held()) return;
    const b = latest.current;
    setStatus("saving");
    try {
      await api.putFileLocked(f.id, { body: b, refs: timelineRefs(b) }, lock.holder);
      setStatus(pending.current ? "waiting" : "saved");
      void store.loadFiles({ project: projectId }, [f.id]);
    } catch (e) {
      setStatus("failed");
      if (e instanceof api.ApiError && e.status === 423) lock.lost(); else toastError(e);
    }
  }
  const flush = async () => { if (pending.current) { clearTimeout(pending.current); await save(); } };
  /** A change to the cut: shown at once, one step of the history (changes close together are one), saved a moment later. */
  const change = (next: TimelineBody | ((b: TimelineBody) => TimelineBody)) => {
    if (readonly) return;
    const b = typeof next === "function" ? next(latest.current) : next;
    const h = history.current, now = Date.now();
    if (now - h.at > 600) { h.past = [...h.past, latest.current].slice(-HISTORY); h.future = []; }
    h.at = now;
    latest.current = b; setBody(b); tick((x) => x + 1);
    setStatus("waiting");
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(() => void save(), SAVE_AFTER_MS);
    lock.send(() => ({ body: latest.current as unknown as Record<string, unknown> }));
  };
  const jump = (from: "past" | "future") => {
    if (readonly) return;
    const h = history.current, list = h[from];
    if (!list.length) return;
    const to = list[list.length - 1];
    h[from] = list.slice(0, -1);
    h[from === "past" ? "future" : "past"] = [...h[from === "past" ? "future" : "past"], latest.current];
    h.at = 0;
    latest.current = to; setBody(to); tick((x) => x + 1);
    setStatus("waiting");
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(() => void save(), SAVE_AFTER_MS);
    lock.send(() => ({ body: latest.current as unknown as Record<string, unknown> }));
  };
  const clips = body.clips;
  const setClips = (list: Clip[]) => change((b) => ({ ...b, clips: list }));
  const patch = (ids: readonly string[], c: Partial<Clip> | ((x: Clip) => Clip)) => setClips(clips.map((x) => (ids.includes(x.id) ? (typeof c === "function" ? c(x) : { ...x, ...c }) : x)));
  const hold = body.holdMs ?? prefs.clipHoldMs;

  // ---------- The clock ----------
  const blocks = useMemo(() => blocksOf(clips, map), [clips, map]);
  const total = blocks.length ? blocks[blocks.length - 1].start + blocks[blocks.length - 1].len : 0;
  const [t, setT] = useState(startAt);
  const [playing, setPlaying] = useState(false);
  // A canvas or a shot mounted on the stage (editing in place): the clip it belongs to.
  const [editing, setEditingState] = useState<string | null>(null);
  const [sel, setSel] = useState<string[]>(() => (clips[0] ? [clips[0].id] : []));
  const here = atTime(blocks, t);
  const chosen = blocks.filter((b) => sel.includes(b.clip.id));
  const one = chosen.length === 1 ? chosen[0] : null;
  const chapters = chaptersOf(blocks);
  const chapterAt = [...chapters].reverse().find((c) => here && c.start <= t);
  useEffect(() => {
    if (!playing) return;
    const t0 = performance.now() - t; let raf = 0;
    const step = () => { const now = performance.now() - t0; if (now >= total) { setPlaying(false); setT(0); } else { setT(now); raf = requestAnimationFrame(step); } };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, total]);
  // The address says where the playhead is when it stops.
  useEffect(() => { if (!playing) setRoute(`${f.id}${t > 0 ? `?t=${(t / 1000).toFixed(1)}` : ""}`); }, [playing, t > 0 ? Math.round(t / 100) : 0, f.id]);
  // While a file is edited in place the cut is locked (nothing moves the playhead or the clips) until Done.
  const seek = (time: number) => { if (editing) return; setPlaying(false); const x = Math.max(0, Math.min(total, time)); setT(x); const b = atTime(blocks, x)?.block; if (b) setSel([b.clip.id]); };
  const pick = (b: Block<FileRec>, e?: MouseEvent | KeyboardEvent, time = b.start) => {
    if (editing) return;
    setPlaying(false); setT(time);
    if (e && (e.ctrlKey || e.metaKey)) { setSel(sel.includes(b.clip.id) ? sel.filter((x) => x !== b.clip.id) : [...sel, b.clip.id]); return; }
    if (e?.shiftKey && sel.length) {
      const a = blocks.findIndex((x) => x.clip.id === sel[sel.length - 1]), z = blocks.indexOf(b);
      const [lo, hi] = a < z ? [a, z] : [z, a];
      setSel(blocks.slice(lo, hi + 1).map((x) => x.clip.id));
      return;
    }
    setSel([b.clip.id]);
  };

  // ---------- Changing the cut ----------
  const insertAt = () => { const last = clips.map((c) => c.id).filter((x) => sel.includes(x)).pop(); return last ? clips.findIndex((c) => c.id === last) + 1 : clips.length; };
  const insert = (refs: { file: string; frame?: string }[], index = insertAt()) => {
    if (readonly || editing || !refs.length) return;
    const made: Clip[] = refs.map((r) => ({ id: uid(), file: r.file, ...(r.frame ? { frame: r.frame } : {}), ms: hold }));
    setClips([...clips.slice(0, index), ...made, ...clips.slice(index)]);
    setSel(made.map((c) => c.id));
  };
  /** A placeholder gets the file and keeps its time and chapter. */
  const fill = (clipId: string, r: { file: string; frame?: string }) => { if (editing) return; patch([clipId], (c) => { const { title: _t, ...rest } = c; void _t; return { ...rest, file: r.file, ...(r.frame ? { frame: r.frame } : {}) }; }); setSel([clipId]); };
  const placeholder = () => { if (readonly) return; const c: Clip = { id: uid(), file: null, ms: hold, title: "Placeholder" }, i = insertAt(); setClips([...clips.slice(0, i), c, ...clips.slice(i)]); setSel([c.id]); setPanels(dockShow(panels, "clip")); };
  const remove = (ids: readonly string[]) => { if (readonly || !ids.length) return; setClips(clips.filter((c) => !ids.includes(c.id))); setSel([]); };
  const nudge = (d: number) => patch(sel, (c) => ({ ...c, ms: clampHold(c.ms + d) }));
  const shift = (d: -1 | 1) => {
    if (readonly || !sel.length) return;
    const idx = clips.map((c, i) => (sel.includes(c.id) ? i : -1)).filter((i) => i >= 0);
    const to = d < 0 ? Math.max(0, idx[0] - 1) : Math.min(clips.length, idx[idx.length - 1] + 2);
    setClips(moveClips(clips, sel, to));
  };
  const chapter = () => { if (!one) return; patch([one.clip.id], (c) => (c.chapter ? (({ chapter: _c, ...rest }) => (void _c, rest))(c) : { ...c, chapter: { title: "New chapter", color: 3 } })); };
  const makeCanvas = async (b: Block<FileRec>) => {
    const photo = b.file;
    if (!photo || readonly) return;
    try {
      const id = crypto.randomUUID();
      await api.createFile({ project: projectId }, id, { type: "canvas", container: photo.container && map.get(photo.container)?.type === "collection" ? map.get(photo.container)!.container : photo.container, body: { ...emptyCanvas(), surface: { kind: "photo" }, ...takenFrame(photo, new Set([...files].filter((x) => x.type === "preset" && !x.deleted_at).map((x) => x.id)), getPrefs().canvasTakesFrame) }, refs: [{ kind: "base", to: photo.id }] });
      await store.loadRoot({ project: projectId });
      patch([b.clip.id], { file: id, frame: undefined });
      toast(`“${photo.name}” is now a canvas in this clip: draw on it, give it a look, frame it`, { tone: "info" });
    } catch (e) { toastError(e); }
  };

  // ---------- Keys ----------
  const holdInput = useRef<HTMLDivElement>(null);
  const idx = one ? blocks.indexOf(one) : -1;
  useKeys(bind("timeline", {
    play: () => setPlaying(!playing),
    prev: () => { if (blocks[idx - 1]) pick(blocks[idx - 1]); else if (idx < 0 && blocks.length) pick(blocks[0]); },
    next: () => { if (blocks[idx + 1]) pick(blocks[idx + 1]); else if (idx < 0 && blocks.length) pick(blocks[0]); },
    first: () => { if (blocks.length) pick(blocks[0]); },
    last: () => { if (blocks.length) pick(blocks[blocks.length - 1]); },
    moveEarlier: () => shift(-1), moveLater: () => shift(1),
    shorter: () => nudge(-STEP_MS), longer: () => nudge(STEP_MS),
    hold: () => { holdInput.current?.querySelector("input")?.focus(); },
    placeholder, chapter,
    remove: () => remove(sel),
    all: () => setSel(clips.map((c) => c.id)),
    undo: () => jump("past"), redo: () => jump("future"),
  }), active && !editing);
  /** Mounts the clip's canvas or shot on the stage; playback stops and the playhead stays on the clip. */
  const editHere = (b: Block<FileRec>) => { if (!b.file || b.file.deleted_at || (b.file.type !== "canvas" && b.file.type !== "shot")) return; setPlaying(false); setT(b.start); setSel([b.clip.id]); setEditing(b.clip.id); };
  /** Edit a copy: the clip points at a copy of the file, which is edited here; the original stays as it is. */
  const editCopy = async (b: Block<FileRec>) => {
    if (!b.file || readonly) return;
    try {
      const copy = await store.duplicate(b.file);
      patch([b.clip.id], { file: copy.id });
      toast(`This clip shows “${copy.name}” now; “${b.file.name}” stays as it is`, { tone: "info" });
    } catch (e) { toastError(e); }
  };

  // ---------- Panels and view ----------
  const [panels, setPanels, resetPanels] = useDockLayout("timeline", { left: { tabs: ["files", "used", "chapters"] }, right: { tabs: ["clip"] }, bottom: { tabs: ["strip"] } });
  // While a file is edited in place, the file panels fold away to give it room; they come back after.
  const setEditing = (id: string | null) => { if (!!id !== !!editing) setPanels(dockCollapse(panels, "files", !!id)); setEditingState(id); };
  const [spread, setSpread] = useState("spread");
  const [scale, setScale] = useState(56);
  const [mode, setMode] = useState<Mode>("crop");
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("all");
  // Per browser, as the Files app keeps its view: how the Files panel lists, which panes the centre shows.
  const [filesView, setFilesViewState] = useState<FilesView>(() => remembered("timeline.files.view", "list"));
  const setFilesView = (v: FilesView) => { setFilesViewState(v); remember("timeline.files.view", v); };
  // How many cards across the Files panel: as many as fit (auto), or one or two whatever its width.
  const [filesCols, setFilesColsState] = useState<FilesCols>(() => remembered("timeline.files.cols", "auto"));
  const setFilesCols = (v: FilesCols) => { setFilesColsState(v); remember("timeline.files.cols", v); };
  const [stageView, setStageViewState] = useState<StageView>(() => remembered("timeline.stage", "master"));
  const setStageView = (v: StageView) => { setStageViewState(v); remember("timeline.stage", v); };
  // The file looked at in Source (this window only).
  const [source, setSource] = useState<ClipRef | null>(null);
  /** A click looks at a file in Source (seen when the pane shows); a double-click opens it in its own app. */
  const look = (r: ClipRef) => setSource(r);
  const openOwn = (fid: string) => { const x = map.get(fid); if (x) openFile(x, map); };
  const [uses, setUses] = useState<FileUse[]>([]);
  const useFile = one?.file && !one.file.deleted_at ? one.file : null;
  useEffect(() => { if (useFile) void api.fetchUses(useFile.id).then(setUses, () => setUses([])); else setUses([]); }, [useFile?.id]);
  const track = useRef<HTMLDivElement>(null), view = useRef<HTMLDivElement>(null);
  const defs = definitionsIn(files);
  const overlaySrc = (id: string | null | undefined) => { const o = id ? map.get(id) : undefined; return o && !o.deleted_at && o.updated_at !== o.created_at ? api.renderUrl(o, "render") : null; };
  const labelOf = (b: Block<FileRec>) => (!b.clip.file ? b.clip.title || "Placeholder" : !b.file ? "Missing file" : b.clip.frame ? `${b.file.name} · ${((b.file.body as unknown as CanvasBody | undefined)?.frames ?? []).find((x) => x.id === b.clip.frame)?.name ?? "frame"}` : b.file.name);
  const seenOf = (s: Seg, u = 0) => (s.ref ? see(s.ref, ctx, s.def ?? null, u) : null);

  // A file dragged from the Files panel: a ghost at the pointer; a line where it would land, or a placeholder lit up.
  // A collection drags all its photos, in its order, as clips side by side (it never fills a placeholder).
  const [drop, setDrop] = useState<{ x: number; y: number; label: string; line: [number, number, number] | null; at: number | null; into: string | null } | null>(null);
  const fileDrag = (r: ClipRef | ClipRef[], label: string) => (e: PointerEvent) => {
    const refs = Array.isArray(r) ? r : [r];
    if (e.button !== 0 || readonly || editing || !refs.length) return;
    const sx = e.clientX, sy = e.clientY;
    let live: typeof drop = null;
    const move = (m: PointerEvent) => {
      if (!live && Math.hypot(m.clientX - sx, m.clientY - sy) < 5) return;
      const box = track.current?.getBoundingClientRect(), inside = box && m.clientY > box.top - 40 && m.clientY < box.bottom + 16 && m.clientX > box.left - 8;
      let index: number | null = null, line: [number, number, number] | null = null, into: string | null = null;
      if (box && inside) {
        const els = [...track.current!.querySelectorAll<HTMLElement>(":scope > [data-sort]")], rs = els.map((c) => c.getBoundingClientRect());
        // Over the middle of a placeholder: it is filled. Elsewhere: a new clip goes between two.
        const hit = refs.length > 1 ? -1 : els.findIndex((el, i) => el.dataset.placeholder === "1" && m.clientX > rs[i].left + rs[i].width * 0.25 && m.clientX < rs[i].right - rs[i].width * 0.25);
        if (hit >= 0) into = els[hit].dataset.clip ?? null;
        else { index = rs.filter((x) => x.left + x.width / 2 < m.clientX).length; line = [index < rs.length ? rs[index].left - 2 : (rs[rs.length - 1]?.right ?? box.left) + 1, box.top, box.height]; }
      }
      live = { x: m.clientX, y: m.clientY, label, line, at: index, into }; setDrop(live);
    };
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); setDrop(null); if (live?.into) fill(live.into, refs[0]); else if (live?.at != null) insert(refs, live.at); };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  };
  const stretch = (b: Block<FileRec>) => (e: PointerEvent) => {
    e.preventDefault(); e.stopPropagation();
    if (readonly) return;
    const sx = e.clientX, orig = b.clip.ms, cid = b.clip.id;
    const move = (m: PointerEvent) => change((x) => ({ ...x, clips: x.clips.map((c) => (c.id === cid ? { ...c, ms: clampHold(orig + ((m.clientX - sx) / scale) * 1000) } : c)) }));
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  };
  const sort = useSort("x", (a, b) => { if (!readonly) setClips(moveClips(clips, [clips[a].id], b > a ? b + 1 : b)); });

  // ---------- The stage ----------
  const seg = here?.seg;
  const stageSeen = seg ? seenOf(seg, here!.u) : null;
  const editBlock = editing ? blocks.find((b) => b.clip.id === editing) : undefined;
  const editFile = editBlock?.file && !editBlock.file.deleted_at ? editBlock.file : undefined;
  const elsewhere = editFile ? uses.filter((u) => u.id !== f.id) : [];
  const meEditor = { id: me?.id ?? "", name: me?.name ?? me?.email ?? "You" };
  const stage = editFile ? (
    <div className="sh-edit">
      <div className="sh-host">
        <Button size="sm" icon="arrow-left" onClick={() => setEditing(null)}>Back to the cut</Button>
        <span className="sh-host__crumb"><AppIcon glyph="timeline" color={6} size={20} />{f.name}<Icon name="chevron-right" size={12} /><AppIcon glyph={kindOf(editFile.type).glyph} color={kindOf(editFile.type).color} size={20} /><strong>{editFile.name}</strong></span>
        <span className="sh-host__note">{elsewhere.length ? <><Icon name="link" size={12} /> You are changing the file itself. Also used in: {elsewhere.map((u) => u.name).join(", ")}</> : <><Icon name="file" size={12} /> Used only in this timeline</>}</span>
        <span style={{ flex: 1 }} />
        {elsewhere.length > 0 && !readonly && <Button size="sm" variant="quiet" icon="copy" title="A copy of the file takes its place in this clip and is edited here; the original stays as it is" onClick={() => void editCopy(editBlock!)}>Edit a copy instead</Button>}
        <Button size="sm" variant="quiet" icon="external" onClick={() => openFile(editFile, map)}>Open in {kindOf(editFile.type).label}</Button>
        <Button size="sm" variant="primary" icon="check" onClick={() => setEditing(null)}>Done</Button>
      </div>
      {editFile.type === "canvas"
        ? <Editing key={editFile.id} file={editFile} files={files} projectId={projectId} active={active} hosted live={project?.canvas_live} me={meEditor} nameOf={nameOf} />
        : <ShotWindow key={editFile.id} f={editFile} files={files} bin={bin} projectId={projectId} active={active} hosted />}
    </div>
  ) : (
    <div className="tl-stage">
      <div className={cx("sh-stage", (!seg || seg.kind !== "pic" && seg.kind !== "prog") && "is-empty")}>
        {!seg ? <EmptyState icon="timeline" title="An empty cut">Drag files in from the Files panel, or add a placeholder (P).</EmptyState>
          : seg.kind === "placeholder" ? <div className="tl-card"><Icon name="hourglass" size={20} /><strong>{here!.block.clip.title || "Placeholder"}</strong><span>A placeholder: something is still missing here.</span></div>
            : seg.kind === "missing" ? <div className="tl-card is-missing"><Icon name="warning" size={20} /><strong>{labelOf(here!.block)}</strong><span>The clip stays in its place until the file is restored or the clip is removed.</span></div>
              : seg.kind === "empty" || !stageSeen ? <div className="tl-card"><Icon name="slate" size={20} /><strong>{labelOf(here!.block)}</strong><span>This shot has no picture yet.</span></div>
                : <div className="sh-box"><Pic seen={stageSeen} mode={mode} overlay={overlaySrc(seg.overlay)} label /></div>}
        {seg && here && <span className="sh-caption">{chapterAt && <b className="tl-chap" style={{ background: colorCss(chapterAt.color) }}>{chapterAt.title}</b>}{labelOf(here.block)}{here.block.segs.length > 1 && <small> · picture {here.block.segs.indexOf(seg) + 1} of {here.block.segs.length}</small>}</span>}
      </div>
    </div>
  );

  // ---------- Source and Master ----------
  const sourceFile = source ? map.get(source.file) : undefined;
  const sourcePane = <SourcePane key={source ? `${source.file}${source.frame ?? ""}` : "none"} x={sourceFile} frame={source?.frame} files={files} map={map} ctx={ctx} mode={mode} overlaySrc={overlaySrc}
    canAdd={!readonly && !editing} onAdd={(r) => insert([r])} drag={(r, label) => fileDrag(r, label)} />;
  const masterPane = <div className="tl-master">{stageView !== "master" && <div className="tl-panehead"><b>Master</b><span className="tl-panehead__name">{f.name}</span></div>}{stage}</div>;
  // While a file is edited in place its editor takes the whole centre; the panes come back after Done.
  const centre = editFile || stageView === "master" ? stage : stageView === "source" ? sourcePane
    : <HalfSplit>{sourcePane}{masterPane}</HalfSplit>;

  // ---------- The strip ----------

  const scrub = useTimeScrub(scale, seek);
  const fit = () => { const w = view.current?.clientWidth; if (w && total) setScale(Math.max(2, (w - 34) / (total / 1000))); };
  const px = (ms: number) => (ms / 1000) * scale;
  // An empty cut is a drop zone too: the drag measures the track, so it stays mounted (#550).
  const strip = !blocks.length ? (
    <div className="tl-scroll" ref={view}>
      <div ref={track} className={cx("tl-track tl-track--empty", drop?.at != null && "is-target")}>
        <p className="sh-note">Nothing in this cut yet. Drag files here from the Files panel or press a file's plus, or add a placeholder.</p>
      </div>
    </div>
  ) : (
    <div className={cx("tl-scroll", editing && "is-locked")} ref={view} inert={!!editing} onWheel={(e) => { if (e.ctrlKey) { e.preventDefault(); setScale((s) => Math.min(240, Math.max(2, s * (e.deltaY < 0 ? 1.15 : 1 / 1.15)))); } }}>
      <div className="tl-lanes" style={{ width: px(total) }}>
        <TimeRuler scale={scale} seconds={total / 1000} scrub={scrub} />
        <div className="tl-chapters">{chapters.map((c) => <button type="button" key={c.clip} style={{ left: px(c.start), width: px(c.len), "--c": colorCss(c.color) }} title={`Chapter “${c.title}”`} onClick={(e) => pick(blocks.find((b) => b.clip.id === c.clip)!, e)}><Icon name="bookmark" size={10} />{c.title}</button>)}</div>
        <div className="tl-track" ref={track}>
          {blocks.map((b, i) => {
            const many = b.segs.length > 1, cells = many && spread === "spread" ? b.segs : [b.segs[0]];
            let s0 = b.start;
            const kindOfSeg = b.segs[0].kind;
            return (
              <div key={b.clip.id} data-sort data-clip={b.clip.id} data-placeholder={kindOfSeg === "placeholder" ? "1" : undefined} role="button" tabIndex={0}
                className={cx("tl-clip", sel.includes(b.clip.id) && "is-current", many && "is-group", kindOfSeg === "placeholder" && "is-placeholder", kindOfSeg === "missing" && "is-missing", drop?.into === b.clip.id && "is-target")}
                style={{ width: px(b.len), ...sort.style(i) }} title={labelOf(b)} onPointerDown={readonly ? undefined : sort.start(i)} onClick={(e) => pick(b, e)}
                onDblClick={() => { if (!b.file || b.file.deleted_at) return; if (b.file.type === "canvas" || b.file.type === "shot") editHere(b); else openFile(b.file, map); }}>
                <span className="tl-clip__cells">
                  {cells.map((s, k) => { const from = s0; s0 += s.ms; const sn = s.kind === "missing" ? null : seenOf(s); return (
                    <span key={k} className="tl-cell" style={{ flex: cells.length > 1 ? `${s.ms} 1 0px` : 1 }} onClick={(e) => { if (cells.length > 1) { e.stopPropagation(); pick(b, e, from); } }}>
                      <span className="sh-item__art sh-box">{sn ? <Pic seen={sn} overlay={overlaySrc(s.overlay)} /> : <span className="tl-cell__none"><Icon name={s.kind === "placeholder" ? "hourglass" : s.kind === "missing" ? "warning" : "slate"} /></span>}</span>
                    </span>
                  ); })}
                </span>
                <span className="tl-clip__label">{b.file && <AppIcon glyph={kindOf(b.file.type).glyph} color={kindOf(b.file.type).color} size={20} />}<b>{labelOf(b)}</b>{many && <small title={spread === "spread" ? "A progression, spread" : "A progression, collapsed"}><Icon name="layers" size={10} />{b.segs.length}</small>}<i className="oc-num">{clock(b.len)}</i></span>
                {!b.fixed && !readonly && <i data-nodrag className="sh-item__grip" title="Drag to change how long it holds" onPointerDown={stretch(b)} />}
              </div>
            );
          })}
          {sort.ghost((i) => <div className="tl-clip is-current" style={{ width: "100%" }}><span className="tl-clip__cells"><span className="tl-cell" style={{ flex: 1 }}><span className="sh-item__art sh-box">{(() => { const s = blocks[i].segs[0], sn = s.kind === "missing" ? null : seenOf(s); return sn ? <Pic seen={sn} /> : null; })()}</span></span></span><span className="tl-clip__label"><b>{labelOf(blocks[i])}</b></span></div>)}
        </div>
        <Playhead left={16 + px(Math.min(t, total))} scrub={scrub} />
      </div>
    </div>
  );
  // The transport moves the playhead, so it sits with the cut (#549 feedback); how pictures are drawn is the window's.
  const transport = (
    <span className="tl-transport">
      <Button size="sm" variant="quiet" icon="skip-back" label="To the start (Home)" onClick={() => seek(0)} />
      <Button size="sm" variant="quiet" icon="chevron-left" label="Previous clip (←)" disabled={idx <= 0} onClick={() => blocks[idx - 1] && pick(blocks[idx - 1])} />
      <Button size="sm" variant="primary" icon={playing ? "pause" : "play"} label={playing ? "Pause (Space)" : "Play (Space)"} disabled={!blocks.length} onClick={() => setPlaying(!playing)} />
      <Button size="sm" variant="quiet" icon="chevron-right" label="Next clip (→)" disabled={idx >= blocks.length - 1} onClick={() => blocks[idx + 1] && pick(blocks[idx + 1])} />
      <span className="tl-time oc-num"><strong>{clock(Math.min(t, total))}</strong> / {clock(total)}</span>
    </span>
  );
  const stripActions = editFile ? (
    <div className="sh-row">
      <span className="sh-count oc-num">{clips.length} clips · {clock(total)}</span>
      <span className="tl-locked"><Icon name="lock" size={12} />The cut is locked while you edit “{editFile.name}”</span>
      <span style={{ flex: 1 }} />
      <Button size="sm" variant="primary" icon="check" onClick={() => setEditing(null)}>Done</Button>
    </div>
  ) : (
    <div className="sh-row">
      {transport}
      <span className="sh-count oc-num">{clips.length} clips</span>
      <Button size="sm" variant="quiet" icon="undo" label="Undo (Ctrl+Z)" disabled={readonly || !history.current.past.length} onClick={() => jump("past")} />
      <Button size="sm" variant="quiet" icon="redo" label="Redo (Ctrl+Shift+Z)" disabled={readonly || !history.current.future.length} onClick={() => jump("future")} />
      <Button size="sm" variant="quiet" icon="hourglass" disabled={readonly} title="A place in the cut where something is still missing (P)" onClick={placeholder}>Placeholder</Button>
      <Button size="sm" variant="quiet" icon="bookmark" disabled={readonly || !one} selected={!!one?.clip.chapter} title="A chapter starts at the chosen clip (C)" onClick={chapter}>Chapter</Button>
      <span style={{ flex: 1 }} />
      <Popover align="end" trigger={<Button size="sm" variant="quiet" icon="clock" iconAfter="chevron-down" title="How long a clip holds when a file is added">New clips {clock(hold)}</Button>}>
        <div className="sh-pop">
          <Checkbox checked={body.holdMs != null} disabled={readonly} onChange={(c) => change((b) => ({ ...b, holdMs: c ? prefs.clipHoldMs : null }))}>This timeline has its own value</Checkbox>
          {body.holdMs != null
            ? <span className="sh-bar">In this timeline <NumberInput size="sm" value={body.holdMs / 1000} unit="s" min={0.1} max={3600} step={0.5} style={{ width: 96 }} onChange={(v) => change((b) => ({ ...b, holdMs: clampHold(v * 1000) }))} /></span>
            : <span className="sh-bar">For your account <NumberInput size="sm" value={prefs.clipHoldMs / 1000} unit="s" min={0.1} max={3600} step={0.5} style={{ width: 96 }} onChange={(v) => setPrefs({ clipHoldMs: clampHold(v * 1000) })} /></span>}
          <p className="sh-hint">A file or a placeholder added to a cut holds this long. Every timeline takes your account's value unless it has its own.</p>
        </div>
      </Popover>
      <Segmented label="Shots with a progression" value={spread} onChange={setSpread} options={[{ value: "spread", label: "Spread", title: "One cell per picture of a progression" }, { value: "collapsed", label: "Collapsed", title: "A progression as one clip showing its first picture" }]} />
      <Button size="sm" variant="quiet" icon="expand" title="Fit the whole cut into the width of the strip" onClick={fit}>Fit</Button>
      <span className="sh-bar" style={{ width: 150 }} title="Zoom the strip (Ctrl + wheel)"><Icon name="zoom-out" size={12} /><Slider min={2} max={240} step={2} value={Math.min(240, Math.max(2, Math.round(scale)))} onChange={setScale} /><Icon name="zoom-in" size={12} /></span>
    </div>
  );

  // ---------- The side panels ----------
  const offered = files.filter((x) => !x.internal_of && ["photo", "canvas", "shot", "collection"].includes(x.type) && (kind === "all" || x.type === kind || (kind === "photo" && x.type === "collection")) && (!q || x.name.toLowerCase().includes(q.toLowerCase())));
  const thumbSeen = (fid: string, frame?: string) => { const x = map.get(fid); if (x?.type !== "shot") return see({ to: fid, frame }, ctx); const s = blocksOf([{ id: "x", file: fid, ms: 1 }], map)[0].segs[0]; return seenOf(s) ?? see({ to: fid }, ctx); };
  const filesBody = <FilesPanel view={filesView} cols={filesCols} offered={offered} files={files} map={map} mark={prefs.collectionMark} shown={source} canAdd={!readonly && !editing}
    thumbSeen={thumbSeen} look={look} open={openOwn} add={(r) => insert(Array.isArray(r) ? r : [r])} drag={(r, label) => fileDrag(r, label)} />;
  const used = [...new Set(clips.filter((c) => c.file).map((c) => c.file!))].map((fid) => ({ fid, x: map.get(fid), count: clips.filter((c) => c.file === fid).length }));
  const placeholders = clips.filter((c) => !c.file);
  /** A click on a file in use goes to its next clip after the chosen one. */
  const nextUse = (pred: (c: Clip) => boolean) => { const list = blocks.filter((b) => pred(b.clip)); if (!list.length) return; const i = list.findIndex((b) => b.start > (one?.start ?? -1)); pick(list[i >= 0 ? i : 0]); };
  const usedBody = (
    <ul className="tl-files">
      {used.map(({ fid, x, count }) => (
        <li key={fid} className={cx("tl-file", (!x || x.deleted_at) && "is-missing")} onClick={() => nextUse((c) => c.file === fid)} title="Go to its next clip">
          <span className="sh-pickrow__art sh-box"><Pic seen={thumbSeen(fid)} /></span>
          <span className="sh-pickrow__name">{x ? x.name : "Missing file"}<small>{x?.deleted_at ? "In the recycle bin" : x ? kindOf(x.type).label : ""}</small></span>
          <Badge>{count}×</Badge>
        </li>
      ))}
      {placeholders.length > 0 && <li className="tl-file" onClick={() => nextUse((c) => !c.file)}><span className="tl-cell__none sh-pickrow__art"><Icon name="hourglass" /></span><span className="sh-pickrow__name">Placeholders<small>Nothing yet</small></span><Badge>{placeholders.length}×</Badge></li>}
      {!used.length && !placeholders.length && <li className="sh-note">Nothing in this cut yet.</li>}
    </ul>
  );
  const chaptersBody = !chapters.length ? <p className="sh-note">No chapters. Choose a clip and press Chapter (C): a chapter starts there.</p> : (
    <ul className="tl-files">{chapters.map((c) => <li key={c.clip} className={cx("tl-file", chapterAt?.clip === c.clip && "is-on")} onClick={() => pick(blocks.find((b) => b.clip.id === c.clip)!)}><i className="tl-dot" style={{ background: colorCss(c.color) }} /><span className="sh-pickrow__name">{c.title}<small className="oc-num">{clock(c.start)} · {clock(c.len)} long</small></span></li>)}</ul>
  );
  const holdRow = (b: Block<FileRec>) => b.fixed ? <PropertyRow label="Plays" value={`its progression: ${b.segs.length} pictures, ${clock(b.len)}`} /> : (
    <PropertyRow label="Holds">
      <span className="sh-bar" ref={holdInput}>
        <Button size="sm" variant="quiet" icon="minus" label="0.5 s shorter (-)" disabled={readonly} onClick={() => nudge(-STEP_MS)} />
        <NumberInput size="sm" value={b.clip.ms / 1000} unit="s" min={0.1} max={3600} step={0.5} disabled={readonly} style={{ width: 96 }} onChange={(v) => patch([b.clip.id], { ms: clampHold(v * 1000) })} />
        <Button size="sm" variant="quiet" icon="plus" label="0.5 s longer (+)" disabled={readonly} onClick={() => nudge(STEP_MS)} />
      </span>
    </PropertyRow>
  );
  const file = one?.file;
  const clipBody = !chosen.length ? <EmptyState icon="info" title="Nothing chosen">Click a clip in the strip; Shift or Ctrl to choose several.</EmptyState>
    : !one ? (
      <PropertyList>
        <PropertySection title={`${chosen.length} clips chosen`} icon="timeline">
          <PropertyRow label="Together" value={clock(chosen.reduce((a, b) => a + b.len, 0))} numeric />
          <PropertyRow label="Each holds">
            <span className="sh-bar">
              <Button size="sm" variant="quiet" icon="minus" label="0.5 s shorter (-)" disabled={readonly} onClick={() => nudge(-STEP_MS)} />
              <NumberInput size="sm" value={null} placeholder="Mixed" unit="s" min={0.1} max={3600} step={0.5} disabled={readonly} style={{ width: 96 }} onChange={(v) => { if (v != null) patch(sel, { ms: clampHold(v * 1000) }); }} />
              <Button size="sm" variant="quiet" icon="plus" label="0.5 s longer (+)" disabled={readonly} onClick={() => nudge(STEP_MS)} />
            </span>
          </PropertyRow>
          <p className="sh-note">Shots with a progression keep the progression's length. Alt + arrows move them together.</p>
          <div className="sh-row" style={{ borderBottom: 0 }}><Button size="sm" variant="quiet" icon="trash" disabled={readonly} onClick={() => remove(sel)}>Remove {chosen.length} clips</Button></div>
        </PropertySection>
      </PropertyList>
    ) : (
      <div className="sh-side">
        <header className="sh-head">
          <span className="sh-head__art sh-box">{one.segs[0].kind !== "missing" && seenOf(one.segs[0]) ? <Pic seen={seenOf(one.segs[0])!} /> : <span className="tl-cell__none"><Icon name={one.clip.file ? "warning" : "hourglass"} size={20} /></span>}</span>
          {one.clip.file ? <strong>{labelOf(one)}</strong> : <TextInput size="sm" value={one.clip.title ?? ""} disabled={readonly} aria-label="Title of the placeholder" placeholder="What is missing here" onInput={(e) => patch([one.clip.id], { title: e.currentTarget.value.slice(0, 200) })} />}
          {file && <span className="sh-head__type"><AppIcon glyph={kindOf(file.type).glyph} color={kindOf(file.type).color} size={20} />{kindOf(file.type).label}</span>}
        </header>
        {one.segs[0].kind === "missing" && <Banner tone="warning" action={file && <Button size="sm" variant="quiet" onClick={() => void store.restore({ project: projectId }, [file.id]).catch(toastError)}>Restore</Button>}>The file is {file ? "in the recycle bin" : "gone"}. The clip keeps its place.</Banner>}
        <PropertyList key={one.clip.id}>
          <PropertySection title="Clip" icon="timeline">
            {holdRow(one)}
            <PropertyRow label="Starts at" value={clock(one.start)} numeric />
            {one.fixed && <p className="sh-note">The pictures and their timing belong to the shot and are changed there. The clip has no time of its own.</p>}
            <div className="sh-row" style={{ borderBottom: 0 }}>
              {file && !file.deleted_at && (file.type === "canvas" || file.type === "shot") && <Button size="sm" icon="edit" title="Mounts the file's app in this window, in place of the stage (or double-click the clip)" onClick={() => editHere(one)}>Edit here</Button>}
              {file && !file.deleted_at && <Button size="sm" variant="quiet" icon="external" title={`Open the ${kindOf(file.type).label} in a window of its own`} onClick={() => openFile(file, map)}>Open in {kindOf(file.type).label}</Button>}
              {file?.type === "photo" && !file.deleted_at && <Button size="sm" variant="quiet" icon="brush" disabled={readonly} onClick={() => void makeCanvas(one)}>Make a canvas from it</Button>}
              {!one.clip.file && <Button size="sm" variant="quiet" icon="plus" disabled={readonly} onClick={() => { setPanels(dockShow(panels, "files")); toast("Drag a file from the Files panel onto the placeholder: it takes its place, its time and its chapter", { tone: "info" }); }}>Fill it</Button>}
              <Button size="sm" variant="quiet" icon="trash" disabled={readonly} onClick={() => remove([one.clip.id])}>Remove</Button>
            </div>
          </PropertySection>
          <PropertySection title="Chapter" icon="bookmark">
            <div className="sh-row" style={{ borderBottom: 0 }}><Switch checked={!!one.clip.chapter} disabled={readonly} onChange={() => chapter()}>A chapter starts here</Switch></div>
            {one.clip.chapter && (
              <PropertyRow label="Title">
                <span className="sh-bar" style={{ flex: 1 }}>
                  <Popover trigger={<button type="button" className="tl-swatch" disabled={readonly} style={{ background: colorCss(one.clip.chapter.color) }} aria-label="Chapter colour" />}><ColorChooser value={one.clip.chapter.color} label="Chapter colour" onChange={(c) => patch([one.clip.id], (x) => ({ ...x, chapter: { ...x.chapter!, color: c } }))} /></Popover>
                  <TextInput size="sm" value={one.clip.chapter.title} disabled={readonly} onInput={(e) => { const v = e.currentTarget.value.slice(0, 120); patch([one.clip.id], (x) => ({ ...x, chapter: { ...x.chapter!, title: v } })); }} />
                </span>
              </PropertyRow>
            )}
          </PropertySection>
          {useFile && uses.filter((u) => u.id !== f.id).length > 0 && (
            <PropertySection title={`The file is also used in · ${uses.filter((u) => u.id !== f.id).length}`} icon="link" defaultOpen={false}>
              <div className="sh-chips">{uses.filter((u) => u.id !== f.id).map((u) => { const x = map.get(u.id); return x ? <button type="button" key={u.id + u.kind} className="st-tag" onClick={() => openFile(x, map)}><AppIcon glyph={kindOf(x.type).glyph} color={kindOf(x.type).color} size={16} />{x.name}</button> : null; })}</div>
            </PropertySection>
          )}
          {useFile && <PropertySections projectId={projectId} targets={[useFile]} defs={defs} files={files} />}
        </PropertyList>
      </div>
    );

  const dockPanels: DockPanel[] = [
    { id: "files", title: "Files", icon: "folder", actions: <div className="sh-row"><SearchInput size="sm" value={q} onChange={setQ} placeholder="Name" style={{ flex: 1, minWidth: 90 }} /><Segmented label="View" value={filesView} onChange={(v) => setFilesView(v as FilesView)} options={[{ value: "list", icon: "list", title: "List" }, { value: "cards", icon: "grid", title: "Cards: bigger pictures, a collection as one card to scrub through" }]} /><Segmented label="Type" value={kind} onChange={setKind} options={[{ value: "all", label: "All" }, { value: "shot", icon: "slate", title: "Shots" }, { value: "photo", icon: "image", title: "Photos" }, { value: "canvas", icon: "brush", title: "Canvases" }]} />
      <DropdownMenu size="sm" variant="quiet" icon="more" align="end"
        items={[{ heading: "Cards across" }, ...(["auto", "1", "2"] as const).map((c) => ({ id: `cols:${c}`, label: c === "auto" ? "As many as fit" : c === "1" ? "One column" : "Two columns", checked: filesCols === c, disabled: filesView !== "cards" }))]}
        onSelect={(id) => { if (id.startsWith("cols:")) setFilesCols(id.slice(5) as FilesCols); }} /></div>, body: filesBody },
    { id: "used", title: "In use", icon: "files", body: usedBody },
    { id: "chapters", title: "Chapters", icon: "bookmark", body: chaptersBody },
    { id: "clip", title: chosen.length > 1 ? "Clips" : "Clip", icon: "info", body: <div className={cx((readonly || editing) && "tl-readonly-soft")} inert={!!editing}>{clipBody}</div> },
    { id: "strip", title: "Cut", icon: "film", actions: stripActions, body: strip },
  ];
  const master = project?.master ?? [];
  /** The name is typed in place, under the timeline's lock (read-only watchers see it plain). */
  const commitName = () => { const to = name.trim(); if (!to || to === f.name || readonly) { setName(f.name); return; } void store.rename(f, to, lock.holder).catch((e) => { toastError(e); setName(f.name); }); };
  return (
    <div className="oc-app">
      <Toolbar>
        <AppIcon glyph="timeline" color={6} size={24} />
        {readonly ? <strong className="st-title" title="Press Edit to rename the timeline">{f.name}</strong>
          : <TextInput size="sm" value={name} aria-label="Name of the timeline" maxLength={MAX_FILE_NAME} style={{ width: 240 }} onInput={(e) => setName(e.currentTarget.value)} onBlur={commitName} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { setName(f.name); e.currentTarget.blur(); } }} />}
        <Button size="sm" variant="quiet" icon="film" title="Open the master timeline: the order of the project's timelines" onClick={() => launch({ app: "timeline", resource: MASTER, title: "Master timeline" })}>{master.includes(f.id) ? `No. ${master.indexOf(f.id) + 1} in the master` : "Not in the master"}</Button>
        {lock.editing
          ? <Button size="sm" variant="quiet" icon="eye" title="Save, let the timeline go and keep watching it: someone else can edit it now" onClick={() => void lock.stop(flush)}>Stop editing</Button>
          : <span className="tl-viewing"><Icon name="eye" size={14} /><span>{lock.by === "You" ? "Editing in another window of yours" : lock.by ? `${lock.by} is editing` : "Nobody is editing"}</span>{lock.by === "You" ? <Button size="sm" variant="primary" icon="edit" title="Edit here: the other window stops editing and loses what it has not saved yet" onClick={() => void lock.takeOver()}>Take over</Button> : <Button size="sm" variant="primary" icon="edit" disabled={!!lock.by} onClick={() => void lock.edit()}>Edit</Button>}</span>}
        <ToolbarSpacer />
        <Segmented label="View mode" value={mode} disabled={!!editFile} title="How Source and Master draw a picture through its frame" onChange={(v) => setMode(v as Mode)} options={[{ value: "outline", label: "Outline" }, { value: "mask", label: "Mask" }, { value: "crop", label: "Crop" }, { value: "full", label: "Full" }]} />
        <Segmented label="Stage" value={stageView} disabled={!!editFile} onChange={(v) => setStageView(v as StageView)} options={[{ value: "source", label: "Source", title: "Only the file you look at" }, { value: "both", label: "Both", title: "The file you look at beside the cut" }, { value: "master", label: "Master", title: "Only the cut" }]} />
        <DropdownMenu size="sm" variant="quiet" icon="more" align="end" items={[{ id: "panels", label: "Panels back to their places", icon: "refresh" }]} onSelect={() => resetPanels()} />
      </Toolbar>
      <Dock panels={dockPanels} layout={panels} onLayoutChange={setPanels} zoneSizes={{ left: 300, right: 320, bottom: 300 }}>{centre}</Dock>
      <StatusBar>{clips.length} clips · {clock(total)} · {chapters.length} chapters{placeholders.length > 0 && <> · {placeholders.length} placeholders</>}{sel.length > 1 && <> · {sel.length} chosen</>}{playing && <> · playing</>}{editFile && <> · editing <strong>{editFile.name}</strong> in place: the cut is locked until Done</>} · {readonly ? (lock.live ? "Read-only, live" : "Read-only, read again every 5 s") : status === "saving" ? "Saving…" : status === "waiting" ? "Changed" : status === "failed" ? <strong>Not saved</strong> : "Saved"}</StatusBar>
      {drop && createPortal(<>{drop.line && <i className="tl-insert" style={{ left: drop.line[0], top: drop.line[1], height: drop.line[2] }} />}<div className="oc-dock__ghost" style={{ left: drop.x + 12, top: drop.y + 12 }}><Icon name={drop.into ? "check" : "plus"} size={12} />{drop.into ? `Fill the placeholder with ${drop.label}` : drop.label}</div></>, document.body)}
    </div>
  );
}
