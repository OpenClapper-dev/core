// The editor of a progression and of a timeline (docs/features/timeline.md): what is selected, the playhead, the track in
// use, and every command on clips and keyframes. The stage is the drawing module (packages/draw) over the clips at the
// playhead (onStage.ts); the tracks (TracksPanel.tsx) and the properties (ClipPanel.tsx) call the same commands. The window
// around it keeps the document (doc.ts), its lock and the files.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Dragged } from "@openclapper/design";
import { toEdit, toStore, useDraw, useDrawView, type DrawMenuEntry, type Obj } from "@openclapper/draw";
import {
  BOARD_REACH, CLIP_MS, placementAt, roomOf, compositionBox, compositionRefs, compositionSize, detachClip, gathered, MAX_TRACKS, middleOf, positionOf, shapeAt, STAGE_PX,
  addOver, addTrack, allClips, clipOf, coverSize, edgeFrom, emptyTracks, endingAt, endOf, fileClip, freeFor, hasClips, holdKey, insertClips, inSequence, keyAt, keyTimes, KEY_PROPS, lengthOf, moveClips, patchClip, placeholderClip, removeClips, removeKey, setKey, setValue, splitClips, trackOf, valueAt,
  type Clip, type DrawnBody, type DrawObject, type KeyProp, type Placement, type TracksBody, type TracksKind,
} from "@openclapper/model";
import type { FileRec } from "../api";
import { asCompositions } from "../composition/placing";
import { storePicture } from "../composition/pictures";
import { count } from "../count";
import { nameCheck } from "../fileOps";
import * as store from "../files";
import { contextMenu, prompt, toast, toastError } from "../hosts";
import { bind, isTyping, useKeys } from "../keys";
import { picksIn } from "../picking";
import { setPrefs, useAppView, usePrefs } from "../prefs";
import { keyFor } from "../shortcuts";
import { useClock, useRest } from "./clock";
import type { TracksDoc } from "./doc";
import { applyStage, localOf, objectsAt, under, type ClipObject } from "./onStage";
import { shownBy, viewOf, type World } from "./shown";
import { onStep, STEP_MS } from "./time";
import { ClipPicture, useImages } from "./StageView";
import { placeRoot } from "../place";

let serial = 0;
const id = (p: string) => `${p}${Date.now().toString(36)}${(++serial).toString(36)}`;
export const newClip = () => id("c"), newTrack = () => id("t");
/** The stage's paper, in px: what sizes read as while something is resized. */
const PAPER = 1920;
/** Cut or copied clips, across the windows of this page: each with the track it was on, counted from the lowest of them. */
const board: { clips: { track: number; clip: Clip }[] | null } = { clips: null };

/** One keyframe that is selected. */
export interface KeyRef { clip: string; prop: KeyProp; at: number }
export const keyId = (k: KeyRef) => `${k.clip}|${k.prop}|${k.at}`;

export interface EditorInput {
  kind: TracksKind;
  projectId: string;
  /** The progression or timeline; none: a shot without a progression. */
  file: FileRec | undefined;
  world: World; doc: TracksDoc;
  readonly: boolean;
  /** Keys are live: the window has the focus and nothing else in it holds them. */
  active: boolean;
  /** Where the playhead starts. */
  start?: number;
  onOpen: (f: FileRec) => void;
  /** Edits a clip's sketch in this window. */
  onSketch: (f: FileRec) => void;
  /** Something was selected. */
  onSelected?: () => void;
}
/** What a clip shows in each; a template makes an instance, which it shows. */
export const TAKES: Record<TracksKind, readonly string[]> = { progression: ["photo", "sketch", "composition", "template"], timeline: ["photo", "sketch", "composition", "template", "shot"] };
/** A composition's clip stands by its middle as it is now, so it stays there when the original grows. */
const standing = (world: World, c: Clip): Clip => { const s = shownBy(c, world, 1); return s.drawing ? { ...c, mid: s.drawing.box ? middleOf(s.drawing.box) : [0, 0] } : c; };
/** Files for the stage, with an instance made of each template among them, and the world that has those. */
export async function forStage(world: World, ids: readonly string[], projectId: string, container: string | null): Promise<{ ids: string[]; world: World }> {
  const made = await asCompositions(ids, projectId, world.files, container);
  return { ids: made, world: made.some((id) => !world.files.has(id)) ? { ...world, files: new Map([...world.files, ...store.byId(store.getRoot(placeRoot(projectId)).files ?? [])]) } : world };
}

/** Files as clips one after the other; what is put on an empty stage first gives it its shape. A shot lasts as long as what it plays. */
export function clipsFor(world: World, b: TracksBody, ids: readonly string[], ms: number): { clips: Clip[]; body: TracksBody } {
  const made = ids.map((f) => { const c = standing(world, fileClip(newClip(), f, 0, ms)), s = shownBy(c, world, b.stage.aspect); return s.plays?.ms ? { ...c, ms: Math.max(STEP_MS, s.plays.ms) } : c; });
  // A composition has no format of its own to give.
  const one = made.find((c) => !c.mid), first = one && shownBy(one, world, 0);
  return { clips: inSequence(made), body: !hasClips(b) && first && first.aspect > 0 ? { ...b, stage: { ...b.stage, aspect: Math.min(10, Math.max(0.1, first.aspect)) } } : b };
}
/** A new body with these files. */
export function startWith(world: World, ids: readonly string[], ms: number): TracksBody { const { clips, body } = clipsFor(world, emptyTracks(), ids, ms); return insertClips(body, 0, clips, 0); }

export function useTracksEditor(o: EditorInput) {
  const { kind, doc, world, readonly } = o, { body } = doc, takes = TAKES[kind], what = kind;
  const ms = usePrefs().clipHoldMs, textSize = usePrefs().textSize, stencils = usePrefs().stencils;
  const clock = useClock(lengthOf(body), o.start), t = useRest(clock);
  const [sel, setSel] = useState<string[]>([]), [keySel, setKeySel] = useState<KeyRef[]>([]), [current, setCurrent] = useState<string | null>(null);
  /** Clips that touch are a sequence: what is done to one moves the others along. */
  const [together, setTogether] = useAppView("tracks", "together", true), [loop, putLoop] = useState(clock.loop), setLoop = (on: boolean) => { clock.setLoop(on); putLoop(on); };
  /** Whether the stage or the tracks were used last: the arrows are theirs. */
  const area = useRef<"stage" | "tracks">("tracks");
  useImages(body, world);
  // Another progression, or clips someone else took away: nothing of it stays selected.
  const has = (c: string) => !!clipOf(body, c), picked = sel.filter(has), keys = keySel.filter((k) => { const c = clipOf(body, k.clip); return c && keyAt(c, k.prop, k.at); });
  useEffect(() => { clock.pause(); clock.seek(o.start ?? 0); setSel([]); setKeySel([]); setCurrent(null); }, [o.file?.id]);
  const select = (ids: string[]) => { setSel(ids); setKeySel([]); if (ids.length) { const b = doc.now(), i = trackOf(b, ids[ids.length - 1]); if (i >= 0) setCurrent(b.tracks[i].id); o.onSelected?.(); } };

  const shown = (c: Clip) => shownBy(c, world, body.stage.aspect), plays = (c: Clip) => !!shown(c).plays;
  /** The track in use: the one chosen, else the first from the back that is not locked. */
  const inUse = (b: TracksBody) => { const i = b.tracks.findIndex((x) => x.id === current && !x.locked); return i >= 0 ? i : Math.max(0, b.tracks.findIndex((x) => !x.locked)); };
  const free = (ids: readonly string[], b = doc.now()) => ids.filter((x) => { const i = trackOf(b, x); return i >= 0 && !b.tracks[i].locked; });
  const chosen = picked.map((x) => clipOf(body, x)!), one = chosen.length === 1 ? chosen[0] : null;

  // ---------- The stage ----------
  const paper = { w: PAPER, h: PAPER / body.stage.aspect };
  /** The playhead at the end of a selected clip: the stage shows that clip's last moment, not what begins there. */
  const ending = endingAt(body, t, picked, STEP_MS / 2);
  const objects = useMemo(() => objectsAt(body, ending ?? t, (c) => { const s = shownBy(c, world, body.stage.aspect); return { aspect: s.aspect, view: viewOf(c, s) }; }, ending !== null), [body, t, ending, world]);
  /** What the module works on: also what it handed over last, between two draws. */
  const live = useRef<ClipObject[]>(objects), was = useRef(objects);
  if (was.current !== objects) { was.current = objects; live.current = objects; }
  const clipOn = (x: Pick<Obj, "id">) => { const c = clipOf(doc.now(), x.id); return c ?? null; };
  const own = {
    view: (x: Obj) => { const c = clipOn(x); return c && <ClipPicture c={c} s={shown(c)} at={placementAt(c, localOf(c, t))} local={localOf(c, t)} world={world} />; }, name: (x: Obj) => { const c = clipOn(x); return c ? shown(c).label : ""; }, icon: () => null,
    open: (x: Obj) => { const c = clipOn(x); if (c) openClip(c); },
    menu: (objs: readonly Obj[], locked: boolean): DrawMenuEntry[] => { const c = objs.length === 1 ? clipOn(objs[0]) : null; return c ? fileEntries(c, locked) : makeEntry(objs.map((x) => x.id), locked); },
  };
  const draw = useDraw({
    objects, paper, readonly: readonly || !o.file, selection: picked, onSelect: (ids) => select(ids), steps: doc.steps, tracks: true, without: ["eraser"], own,
    onObjects: (to) => { const from = live.current; live.current = to as ClipObject[]; doc.change((b) => applyStage(b, from, live.current, { t: clock.now, track: inUse(b), ms, moving: picked, together, newId: newTrack, viewOf: (c) => viewOf(c, shown(c)) })); },
    centred: (x) => { const c = clipOn(x); return !!c && (c.kind !== "drawn" || !!c.keys?.size); },
    colours: body.colours, onColours: (colours) => doc.change((b) => { const { colours: _c, ...rest } = b; return colours?.length ? { ...rest, colours } : rest; }),
    textSize, onTextSize: (v) => setPrefs({ textSize: v }), stencils, onStencils: (v) => setPrefs({ stencils: v }), theme: "dark", menu: contextMenu, hint: (h) => (h === "group" || h === "ungroup" ? "" : keyFor("tracks", h)), start: { stroke: "#ffffff" },
  });
  const view = useDrawView({ abort: () => draw.abort(), space: false, active: o.active });

  // ---------- Commands on clips ----------
  const command = doc.command;
  /** What can be done with what a clip shows, for every menu. */
  const openClip = (c: Clip) => { const f = shown(c).file; if (!f) return; if (f.type === "sketch") o.onSketch(f); else o.onOpen(f); };
  const fileEntries = (c: Clip, locked: boolean): DrawMenuEntry[] => {
    const f = shown(c).file, no = locked || readonly;
    return [
      ...(f ? [...(f.type === "sketch" ? [{ id: "sketch", label: "Edit the sketch here", icon: "edit" as const, run: () => o.onSketch(f) }] : []), { id: "open", label: "Open in its own window", icon: "external" as const, run: () => o.onOpen(f) }] : []),
      ...(!no && canDetach(c) ? [{ id: "detach", label: "Detach", icon: "scissors" as const, run: () => detach(c) }] : []),
      ...(c.kind === "drawn" ? makeEntry([c.id], no) : []),
      ...(c.kind !== "drawn" && !no ? [{ id: "fit", label: "Fit the stage", icon: "frame" as const, run: () => toStage(c, "fit") }, { id: "fill", label: "Fill the stage", icon: "expand" as const, run: () => toStage(c, "fill") }] : []),
    ];
  };
  /** A picture in the middle of the stage, whole or covering it; with keyframes, at the playhead. */
  const toStage = (c: Clip, how: "fit" | "fill") => command((b) => patchClip(b, c.id, (x) => {
    const view = viewOf(x, shown(x)), stage = b.stage.aspect;
    if (view) { const now_ = localOf(x, clock.now), size = compositionSize(view, stage, how), { w, h } = compositionBox({ x: 0, y: 0, size, rot: 0 }, view, x.mid, stage); return setValue(setValue(setValue(x, "place", now_, positionOf({ x: 0.5 - w / 2, y: 0.5 - h / 2, w, h }, view, x.mid, stage)), "rot", now_, 0), "size", now_, size); }
    const at = localOf(x, clock.now); return setValue(setValue(setValue(x, "place", at, [0.5, 0.5]), "rot", at, 0), "size", at, how === "fit" ? 1 : coverSize(shown(x).aspect, b.stage.aspect)); }));
  // ---------- Compositions (#616) ----------
  /** Does something with files once an instance is made of each template among them; at once where there is none. */
  const withInstances = (ids: readonly string[], then: (ids: readonly string[], world: World) => void) => {
    if (!ids.some((id) => world.files.get(id)?.type === "template")) { then(ids, world); return; }
    void forStage(world, ids, o.projectId, null).then((r) => then(r.ids, r.world), toastError);
  };
  const offerUndo = (text: string, back?: () => void) => { const after = JSON.stringify(doc.now()); toast(text, { action: { label: "Undo", onClick: () => { if (JSON.stringify(doc.now()) !== after) { toast(`The ${what} changed since: use its own Undo`, { tone: "info" }); return; } doc.undo.run(); back?.(); } } }); };
  /** A composition's clip as a clip for each thing drawn in it, on tracks of their own right in front of it. */
  const canDetach = (c: Clip) => { const d = shown(c).drawing; return !!d && !!roomOf(d); };
  const detach = (c: Clip) => {
    const s = shown(c), b = doc.now(), parts = s.drawing && free([c.id]).length ? detachClip(c, s.drawing, b.stage.aspect, newClip) : [], more = parts.length - 1;
    if (!parts.length) return;
    if (b.tracks.length + more > MAX_TRACKS) { toast(`Detaching “${s.label}” needs ${count(more, "more track")}, and a ${what} has at most ${MAX_TRACKS}`, { tone: "warning" }); return; }
    command((x) => {
      const at = trackOf(x, c.id);
      let out: TracksBody = { ...x, tracks: x.tracks.map((t) => ({ ...t, clips: t.clips.map((k) => (k.id === c.id ? parts[0] : k)) })) };
      parts.slice(1).forEach((p, i) => { out = insertClips(addTrack(out, at + 1 + i, newTrack()), at + 1 + i, [p], p.at, false); });
      return out;
    });
    select(parts.map((p) => p.id));
    offerUndo(`“${s.label}” detached: ${count(parts.length, "drawn clip")}`);
  };
  /** The clips a new composition can be made of: drawn ones and compositions, all on the stage now. */
  const gatherable = (ids: readonly string[]): Clip[] | null => { const cs = ids.flatMap((id) => clipOf(doc.now(), id) ?? []); return cs.length && !(cs.length === 1 && cs[0].kind !== "drawn") && cs.every((c) => (c.kind === "drawn" || !!shown(c).drawing) && objects.some((x) => x.id === c.id)) && free(ids).length === ids.length ? cs : null; };
  /**
   * "Make a composition of it": what is selected becomes a file, and one clip shows it. A single clip keeps its time and its
   * keyframes; several are taken as they stand at the playhead, from the first one's start to the last one's end.
   */
  const makeComposition = async (ids: readonly string[]) => {
    const cs = gatherable(ids), one_ = cs?.length === 1 ? cs[0] : null, stage = doc.now().stage.aspect;
    if (!cs || readonly) return;
    const name = await prompt({ title: "Make a composition of it", label: "Name of the composition", value: one_?.name ?? "", confirmLabel: "Make", check: nameCheck });
    if (!name || doc.now().stage.aspect !== stage || !gatherable(ids)) return;
    const middle: Placement = { x: 0.5, y: 0.5, size: 1, rot: 0, opacity: 1 };
    const os: DrawObject[] = one_ ? [shapeAt(one_, middle)] : objects.filter((x) => ids.includes(x.id)).map(({ clip: _c, locked: _l, ...x }) => { const c = clipOf(doc.now(), x.id)!, view = viewOf(c, shown(c)); return { ...x, locked: false, ...(view ? { file: c.file, view } : {}) }; });
    const g = gathered(os, STAGE_PX, stage), body_: DrawnBody = { objects: g.objects.map((x) => toStore(toEdit(x), BOARD_REACH)) };
    try {
      const f = await store.create(placeRoot(o.projectId), "composition", { name, body: body_ as unknown as Record<string, unknown>, refs: compositionRefs(body_) as { kind: string; to: string }[] });
      const id_ = newClip(), from = Math.min(...cs.map((c) => c.at)), end = Math.max(...cs.map(endOf)), first = body_.objects[0], base = { id: id_, kind: "file" as const, file: f.id };
      command((b) => {
        if (one_) return patchClip(b, one_.id, ({ drawn: _d, name: _n, ...c }) => ({ ...c, ...base, mid: [first.x + first.w / 2, first.y + first.h / 2] }));
        const track = Math.max(...cs.map((c) => trackOf(b, c.id))), c: Clip = { ...fileClip(id_, f.id, from, Math.min(CLIP_MS.max, end - from)), x: g.place.x + g.place.w / 2, y: g.place.y + g.place.h / 2, mid: middleOf(g.place.view) };
        return addOver(removeClips(b, ids, false), track, c, newTrack);
      });
      select([id_]);
      void storePicture(f.id, new Map(world.files).set(f.id, f), document).then(() => store.loadFiles(placeRoot(o.projectId), [f.id])).catch(() => {});
      offerUndo(`“${name}” is a composition now`, () => void store.bin(placeRoot(o.projectId), [f.id]).catch(toastError));
    } catch (e) { toastError(e); }
  };
  const makeEntry = (ids: readonly string[], no: boolean): DrawMenuEntry[] => (!no && !readonly && gatherable(ids) ? [{ id: "make", label: "Make a composition of it…", icon: "composition", run: () => void makeComposition(ids) }] : []);

  /** Into the sequence of a track: at a time, else after what is selected on it, else at the playhead. */
  const insertFiles = (ids: readonly string[], to?: { track: number; at: number }) => { if (!readonly && ids.length) withInstances(ids, (all, w) => insertNow(all, w, to)); };
  const insertNow = (ids: readonly string[], world: World, to?: { track: number; at: number }) => {
    let made: Clip[] = [];
    command((b) => {
      const n = clipsFor(world, b, ids, ms), track = to?.track ?? inUse(b), after = b.tracks[track].clips.filter((c) => picked.includes(c.id)).at(-1);
      made = n.clips;
      return insertClips(n.body, track, made, to?.at ?? (after ? endOf(after) : clock.now), together);
    });
    seeAt(made);
  };
  /** Onto the stage: over what is there at the playhead, on the next track that is free; the first ones make a sequence. */
  const dropOnStage = (ids: readonly string[]) => { if (!readonly && ids.length) withInstances(ids, hasClips(doc.now()) ? dropNow : insertNow); };
  const dropNow = (ids: readonly string[], world: World) => {
    let made: Clip[] = [];
    command((b) => { made = clipsFor(world, b, ids, ms).clips; return made.reduce((x, c) => addOver(x, inUse(x), { ...c, at: clock.now }, newTrack), b); });
    seeAt(made);
  };
  /** New clips are selected, and the playhead stands where the first of them starts. */
  const seeAt = (made: readonly Clip[]) => { const c = made[0] && clipOf(doc.now(), made[0].id); if (!c) return; select(made.map((x) => x.id)); clock.length = lengthOf(doc.now()); if (clock.now < c.at || clock.now >= endOf(c)) clock.seek(c.at); };
  const addPlaceholder = (to?: { track: number; at: number }) => { if (readonly || kind !== "timeline") return; const c = placeholderClip(newClip(), "Placeholder", 0, ms); command((b) => { const track = to?.track ?? inUse(b), after = b.tracks[track].clips.filter((x) => picked.includes(x.id)).at(-1); return insertClips(b, track, [c], to?.at ?? (after ? endOf(after) : clock.now), together); }); seeAt([c]); };
  /** Another file in a clip, which keeps its place, its time and its keyframes. */
  const showIn = (clip: string, file: string) => withInstances([file], ([id], world) => { command((b) => patchClip(b, clip, (c) => { const { name: _n, frame: _f, progression: _p, from: _x, drawn: _d, mid: _m, bare: _b, ...rest } = c; return standing(world, { ...rest, kind: "file", file: id }); })); select([clip]); });
  const remove = (ids: readonly string[] = picked) => { const gone = free(ids); if (readonly || !gone.length) return; command((b) => removeClips(b, gone, together)); setSel([]); };
  const split = () => {
    if (readonly) return;
    const b = doc.now(), at = clock.now, mine = under(b, at, picked), ids = mine.length ? mine : under(b, at);
    const next = splitClips(b, ids, at, newClip, plays);
    if (next === b) { toast("No clip to split at the playhead", { tone: "info" }); return; }
    command(() => next);
    const old = new Set(allClips(b).map((c) => c.id));
    select(allClips(next).filter((c) => !old.has(c.id)).map((c) => c.id));
  };
  const copy = (cut: boolean) => {
    const b = doc.now(), on = b.tracks.flatMap((x, i) => x.clips.filter((c) => picked.includes(c.id)).map((clip) => ({ track: i, clip })));
    if (!on.length) return;
    const low = on[0].track;
    board.clips = on.map((x) => ({ ...x, track: x.track - low }));
    if (cut) remove(); else toast(`${count(on.length, "clip")} copied`, { tone: "info" });
  };
  /** Clips put in again as new ones: each on its track, from a time on. */
  const pasteInto = (b: TracksBody, list: readonly { track: number; clip: Clip }[], at: number): { body: TracksBody; made: string[] } => {
    const first = Math.min(...list.map((x) => x.clip.at)), made: string[] = [];
    let out = b;
    for (const n of new Set(list.map((x) => x.track))) {
      const block = list.filter((x) => x.track === n).map(({ clip }) => { const c = { ...clip, id: newClip() }; made.push(c.id); return c; });
      while (n >= out.tracks.length) { const more = addTrack(out, out.tracks.length, newTrack()); if (more === out) return { body: out, made }; out = more; }
      if (!out.tracks[n].locked) out = insertClips(out, n, block, at + block[0].at - first, together);
    }
    return { body: out, made };
  };
  const paste = (to?: { track: number; at: number }) => {
    if (readonly) return;
    const list = board.clips?.filter(({ clip }) => kind === "timeline" || (clip.kind !== "placeholder" && world.files.get(clip.file ?? "")?.type !== "shot")).map((x) => { if (kind === "timeline") return x; const { chapter: _c, progression: _p, from: _f, ...clip } = x.clip; return { ...x, clip }; });
    if (!list?.length) { toast("Nothing to paste", { tone: "info" }); return; }
    let made: string[] = [];
    command((b) => {
      const at = to?.at ?? clock.now, base = to?.track ?? (list.every((x) => x.clip.kind === "drawn") ? freeFor(b, inUse(b), list, at) : inUse(b));
      const r = pasteInto(b, list.map((x) => ({ ...x, track: x.track + base })), at);
      made = r.made; return r.body;
    });
    seeAt(made.flatMap((x) => clipOf(doc.now(), x) ?? []));
  };
  /** Copies right after the selected clips, on their tracks. */
  const duplicate = () => {
    if (readonly || !free(picked).length) return;
    let made: string[] = [];
    command((b) => { const on = new Set(free(picked, b)), list = b.tracks.flatMap((x, i) => x.clips.filter((c) => on.has(c.id)).map((clip) => ({ track: i, clip }))), r = pasteInto(b, list, Math.max(...list.map((x) => endOf(x.clip)))); made = r.made; return r.body; });
    seeAt(made.flatMap((x) => clipOf(doc.now(), x) ?? []));
  };
  /** A new track, by its place from the back; it is the one in use from then on. */
  const addTrackAt = (at: number) => { const t = newTrack(); command((b) => addTrack(b, at, t)); setCurrent(t); };
  /** A clip typed to another start: into the sequence there, or the nearest place with room. */
  const moveTo = (c: Clip, at: number) => { if (free([c.id]).length) command((b) => moveClips(b, [c.id], onStep(at) - c.at, 0, together)); };
  const patch = (clip: string, fn: (c: Clip) => Clip) => { if (free([clip]).length) doc.change((b) => patchClip(b, clip, fn)); };

  // ---------- Keyframes ----------
  /** A property set at the playhead, for a clip. */
  const setProp = <P extends KeyProp>(c: Clip, prop: P, v: Parameters<typeof setValue<P>>[3]) => patch(c.id, (x) => setValue(x, prop, localOf(x, clock.now), v));
  /** A keyframe at the playhead, made with the value it has there, or taken away. */
  const toggleKey = (c: Clip, prop: KeyProp) => { if (!free([c.id]).length) return; const at = localOf(c, clock.now); command((b) => patchClip(b, c.id, (x) => (keyAt(x, prop, at) ? removeKey(x, prop, at) : setKey(x, prop, at, valueAt(x, prop, at))))); };
  const setHold = (list: readonly KeyRef[], hold: boolean) => command((b) => list.reduce((x, k) => patchClip(x, k.clip, (c) => holdKey(c, k.prop, k.at, hold)), b));
  const removeKeys = (list: readonly KeyRef[] = keys) => { if (readonly || !list.length) return; command((b) => list.reduce((x, k) => patchClip(x, k.clip, (c) => removeKey(c, k.prop, k.at)), b)); setKeySel([]); };
  const selectKeys = (list: KeyRef[]) => { setKeySel(list); if (list.length) { setSel([...new Set(list.map((k) => k.clip))]); o.onSelected?.(); } };
  /** The keyframes of a clip at one time: of one property, or of all that have one there. */
  const keysAt = (c: Clip, at: number, prop?: KeyProp): KeyRef[] => (prop ? [prop] : KEY_PROPS).filter((p) => keyAt(c, p, at)).map((p) => ({ clip: c.id, prop: p, at }));
  /** To the next keyframe of the selected clips, or of the one property; without any, nothing. */
  const toKey = (way: 1 | -1, prop?: KeyProp) => {
    const at = clock.now, all = (chosen.length ? chosen : allClips(body)).flatMap((c) => keyTimes(c, prop).map((k) => c.at + k)).sort((a, b) => a - b), to = way > 0 ? all.find((x) => x > at + 1) : all.filter((x) => x < at - 1).at(-1);
    if (to !== undefined) { clock.pause(); clock.seek(to); }
  };
  /** To the next start or end of a clip. */
  const toEdge = (way: 1 | -1) => { const to = edgeFrom(body, clock.now, way); if (to !== undefined) { clock.pause(); clock.seek(to); } };
  const seek = (at: number) => { clock.pause(); clock.seek(at); };

  // ---------- Keys ----------
  const typing = (fn: () => void) => (e: KeyboardEvent) => { if (isTyping(e)) return false; fn(); };
  const step = (by: number) => () => seek(clock.now + by);
  /** After a press on the stage the arrows move what is selected there and a copy lies over it; else both are the tracks'. */
  const onStage = () => area.current === "stage" && !clock.playing && draw.ids.length > 0;
  const nudge = (e: KeyboardEvent) => (onStage() ? draw.keys.nudge(e) : false);
  const chapter = () => { if (kind !== "timeline" || !one || !free([one.id]).length) return false; command((b) => patchClip(b, one.id, (c) => { const { chapter: had, ...rest } = c; return had ? rest : { ...c, chapter: { title: "New chapter", color: 3 } }; })); };
  useKeys(bind("tracks", {
    play: () => clock.toggle(),
    nudge, nudgeMore: nudge,
    stepBack: step(-STEP_MS), stepOn: step(STEP_MS), secondBack: step(-1000), secondOn: step(1000), start: () => seek(0), end: () => seek(clock.length),
    prevEdge: () => toEdge(-1), nextEdge: () => toEdge(1), prevKey: () => toKey(-1), nextKey: () => toKey(1),
    split, remove: () => (keys.length ? removeKeys() : remove()), duplicate: (e) => (onStage() ? draw.keys.duplicate(e) : duplicate()),
    cut: typing(() => copy(true)), copy: typing(() => copy(false)), paste: typing(() => paste()), all: typing(() => select(allClips(body).map((c) => c.id))),
    undo: draw.key(doc.undo.run), redo: draw.key(doc.redo.run),
    select: draw.keys.select, scale: draw.keys.scale, pen: draw.keys.pen, line: draw.keys.line, arrow: draw.keys.arrow, rect: draw.keys.rect, ellipse: draw.keys.ellipse, text: draw.keys.text, stencil: draw.keys.stencil, type: draw.keys.type,
    front: draw.keys.front, forward: draw.keys.forward, backward: draw.keys.backward, back: draw.keys.back,
    placeholder: () => (kind === "timeline" ? addPlaceholder() : false), chapter,
    clear: (e) => { if (draw.keys.clear(e) !== false) { setKeySel([]); return; } if (!keys.length && !picked.length) return false; select([]); },
  }), o.active && !!o.file);

  const pictures = (d: Dragged) => (readonly ? [] : picksIn(d, world.files, takes));
  return {
    kind, what, file: o.file, doc, body, world, readonly, clock, t, ms, setMs: (v: number) => setPrefs({ clipHoldMs: onStep(v) }), takes, pictures,
    sel: picked, select, chosen, one, keys, selectKeys, keysAt, shown, plays, inUse, setCurrent, together, setTogether, loop, setLoop, area, view, draw, objects,
    insertFiles, dropOnStage, addPlaceholder, showIn, remove, split, copy, paste, canPaste: !!board.clips, duplicate, patch, free, moveTo, addTrackAt, chapter, openClip, fileEntries, toStage, detach, gatherable, makeComposition,
    setProp, toggleKey, setHold, removeKeys, toKey, toEdge, seek,
  };
}
export type Editor = ReturnType<typeof useTracksEditor>;
