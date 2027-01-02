// The board's window (docs/features/board.md): the drawing module (packages/draw) on a surface without edges, with what
// only a board has: files placed by their picture, their properties, and the docked Files panel they come from. It edits
// a board's body; the Board app saves it, keeps its history and holds the edit lock.
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  AppIcon, Button, Checkbox, colorCss, cx, dockShow, NameEdit, DropdownMenu, EmptyState, BAR_GAP, LockControl, NumberInput, PropertyLine, PropertyList, PropertySection, SavedMark, Segmented, Select, Switch, TextInput, ToolbarSpacer, ToolRail, useDropTargets, viewOf, type DockSheets, type Dragged, type CommandMenu, type SavedState,
  useView,
} from "@openclapper/design";
import { boundsOf, cellsAt, ColourButton, DrawInspector, DrawLayers, DrawObjects, DrawOptions, DrawOverlay, inRows, newId, nextName, SnapButton, StencilPicker, seenIn, toEdit, toStore, useDraw, useDrawView, viewOn, type Draft, type DrawMenuEntry, type From, type Obj, type P, type Steps } from "@openclapper/draw";
import {
  AREA_LEAST, areaPlace, areaProperties, BOARD_GRID, BOARD_REACH, BOARD_UNIT, boardLinks, carriedBy, changesOf, describePhotoFrame, fileBehind, fileTypes, firstLink, fitFile, growArea, linkedFiles, frameAround, framesOf, pictureOnBoard, linkedByScene, linkKey, linksFor, placedSize, PLACEABLE, placesIn, planDrop, roomIn, throughFrame, usedInside,
  type AreaLink, type AreaObject, type BoardBody, type DrawObject, type LinkEdit, type Through,
  roomOf, areaOwner, contentFolders, contentRows, folderMisfit, holdsContent, isContentFolder, misfitOf, areaProblem,
} from "@openclapper/model";
import "./board.css";
import type { FileRec } from "../api";
import type { BrowserSession } from "../browser";
import { asCompositions, placing as placeCompositions } from "../composition/placing";
import { readerIn } from "../composition/read";
import { drawBar, drawEdit, drawTools, drawZoom } from "../drawCommands";
import { fileCommands, Frame } from "../Frame";
import { getOutside, opensHere } from "../elsewhere";
import { FilesPanel, type FilesTarget } from "../FilesPanel";
import { fileSlate, kindOf } from "../fileKinds";
import { changeContents, notChanged, withLocks } from "../content/change";
import { contentName, FILES, nameCheck, openFile, releaseFile, showInFiles } from "../fileOps";
import * as store from "../files";
import { contextMenu, toast, toastError } from "../hosts";
import { bind, useKeys } from "../keys";
import { useEditorPanels } from "../panels";
import { picksIn } from "../picking";
import { setPrefs, usePrefs } from "../prefs";
import { PropertySections } from "../propertyEditors";
import { labelOf, labelTip, readerOf } from "../props";
import { keyFor, tip } from "../shortcuts";
import { count } from "../count";
import { areaLook, AreaView, barOf, linkText } from "./area";
import { busyKey, type Links } from "./links";
import { usePasted, type PlacedImage } from "./pasted";
import { FileView, placedObject, placedOf, type Placed, type Placing } from "./placed";
import { placeRoot } from "../place";

const PLANE = { w: BOARD_UNIT, h: BOARD_UNIT };
const ZOOM = { min: 0.02, max: 4 } as const;
/** Between files placed together, and how far one placed on the very spot of another steps aside, in px. */
const GAP = 24;
/** Before the view is measured: nothing is left out. */
const EVERYWHERE = { x: -1e6, y: -1e6, w: 2e6, h: 2e6 };
/** An area made by a click, in units: room for a few files. */
const NEW_AREA = { w: 0.8, h: 0.5 };
/** A folder's area made inside another one: room for two pictures. */
const NEW_FOLDER = { w: 0.72, h: 0.42 };
/** A list in a menu is no longer than this. */
const LISTED = 12;
/** What a board takes: what can be placed, and a template, which makes an instance (#616). */
const TAKES: readonly string[] = [...PLACEABLE, "template"];
/** A placed file whose menu makes an area of it: one other files are gathered under. */
const gathers = (x: FileRec | undefined): x is FileRec => !!x && holdsContent(x.type);
const AREA_TOOL = [{ id: "area", icon: "window", label: "Area" }] as const;
type ToolKey = Parameters<typeof keyFor<"board">>[1];

export interface BoardEditorProps {
  f: FileRec; files: FileRec[]; projectId: string;
  body: BoardBody;
  /** Every change; the changed body comes back as `body`. */
  onChange: (b: BoardBody) => void;
  /** The history of the body: a drag or a command is one step. */
  steps: Steps;
  /** Carries out what a drop changes in the files (links.ts). */
  links: Links;
  placing: Placing;
  /** Who edits, as the sketch says it. */
  access: { editing: true; onStop: () => void } | { editing: false; by: string | null; onEdit: () => void; onTakeOver?: () => void };
  undo: { can: boolean; run: () => void }; redo: { can: boolean; run: () => void };
  onRename?: (to: string) => Promise<unknown>;
  /** Duplicate and Move to the recycle bin. */
  file: { duplicate: () => void; bin?: () => void };
  saved: SavedState;
  /** The stroke or box being drawn, as it grows, handed on for viewers; and the editor's, for a viewer. */
  onDraft: (d: Draft | null) => void; remoteDraft: Draft | null;
  status: ComponentChildren;
  /** Told the document the board stands in: its picture takes theme and fonts from it. */
  page: { current: Document | null };
  /** Told how to get at the images that are still uploading when the window closes. */
  rest: { current: (() => Promise<PlacedImage[]> | null) | null };
  active: boolean;
  /** Alone in the phone app's web view, which names the board and has no other window; and how its panels show on a small screen. */
  hosted?: boolean; sheets?: DockSheets;
}

export function BoardEditor({ f, files, projectId, body, onChange, steps: history, links, placing, access, undo, redo, onRename, file, saved, onDraft, remoteDraft, status, page, rest: pictures, active, hosted, sheets }: BoardEditorProps) {
  const locked = !access.editing, { map } = placing, { surface } = body;
  const now = useRef(body);
  now.current = body;
  const change = (c: Partial<BoardBody>) => {
    if (locked) return;
    const { colours, ...rest } = { ...now.current, ...c };
    now.current = { ...rest, ...(colours?.length ? { colours } : {}) };
    onChange(now.current);
  };

  // ---------- The placed files ----------
  // Read once per state of the project's files and per object; the objects themselves stay the same while nothing changes.
  const placed = useMemo(() => {
    const known = new WeakMap<object, Placed>();
    return (o: Pick<Obj, "file" | "through">) => { let p = known.get(o); if (!p) known.set(o, p = placedOf(o, placing)); return p; };
  }, [placing]);
  /** Stored objects, each placed file as high as its picture is now. */
  const fitted = (os: readonly DrawObject[]) => os.map((o) => { if (o.kind !== "file") return o; const a = placed(o).aspect; return a === null ? o : fitFile(o, a); });
  const objects = useMemo(() => fitted(body.objects), [body.objects, placed]);

  // ---------- The areas, and how the files stand to them ----------
  const world = useMemo(() => ({ files: map, defs: placing.defs }), [placing]);
  // A drop decides, not the way there: while something is dragged everything keeps the state it had.
  const dragging = useRef(false), [settled, settle] = useState(0);
  const over = (fn: () => void) => () => { fn(); dragging.current = false; settle((n) => n + 1); };
  const steps: Steps = { begin: () => { dragging.current = true; history.begin(); }, end: over(history.end), cancel: over(history.cancel) };
  const kept = useRef<ReturnType<typeof boardLinks> | null>(null);
  const states = useMemo(() => (kept.current = dragging.current && kept.current ? kept.current : boardLinks(objects, world)), [objects, world, settled]);
  /** The links a file lacks, without those that are being made. */
  const missingOf = (o: AreaObject): AreaLink[] => { const file = fileBehind(o); return (states.objects.get(o.id)?.missing ?? []).filter((link) => !links.busy.has(busyKey({ link, file: file! }))); };
  const outsideOf = (o: AreaObject): AreaLink[] => states.objects.get(o.id)?.outside ?? [];
  const says = (ls: readonly AreaLink[], is: boolean) => (ls.length ? ls.map((l) => linkText(l, placing, is)).join(" · ") + (is ? ls.length > 1 ? ", outside their areas" : ", outside its area" : "") : undefined);
  /** Objects were dropped, or are new: what that changes in the files, said and undone with this step of the board. */
  const landed = (before: readonly AreaObject[], moved: readonly string[], along: readonly string[], keys?: { ctrl: boolean }) => {
    const plan = planDrop(before, fitted(now.current.objects), moved, along, world);
    // Ctrl copies, as in Files: what would leave a content stays in it, and its copy goes on.
    if (keys?.ctrl && changesOf(plan.edits, world).content.some((o) => o.op === "move")) { void copyInstead(before, [...moved, ...along]).catch(notChanged); return; }
    if (plan.edits.length || plan.kept.length || plan.misfits.length) links.run(plan, now.current);
  };
  /** Links made or taken away by a command, not by a drop. */
  const relink = (edits: LinkEdit[]) => { if (!locked && edits.length) links.run({ edits, kept: [], misfits: [] }); };
  const restore = (os: readonly AreaObject[]) => relink(os.flatMap((o) => missingOf(o).map((link) => ({ link, file: fileBehind(o)!, on: true }))));

  const [sel, setSel] = useState<string[]>([]);
  /** The area whose folder is being named in its bar, and the one something from a panel is dragged over. */
  const [titling, setTitling] = useState<string | null>(null), [overArea, setOverArea] = useState<string | null>(null);
  /** The innermost area at a point whose content takes this file. */
  const takingAt = (o: AreaObject, f: FileRec | undefined) => (f ? placesIn(objects).areasOf(o).find((a) => a.link?.kind === "content" && !areaProblem(a.link, world) && !misfitOf(a.link, f, world)) : undefined);
  // What is dragged on the board lights up the area it would go into.
  const held1 = dragging.current && sel.length === 1 ? objects.find((o) => o.id === sel[0] && (o.kind === "file" || isContentFolder(map.get(fileBehind(o) ?? "")))) : undefined, lit = overArea ?? (held1 && takingAt(held1, map.get(fileBehind(held1)!))?.id) ?? null;
  /** What the next file chosen in the Files panel is for: it takes the place of this placed file, or this area stands for it. */
  const [asking, setAsking] = useState<{ id: string; as: "place" | "area" } | null>(null);
  const replacing = asking?.as === "place" ? asking.id : null, naming = asking?.as === "area" ? asking.id : null;
  const [panels, setPanels, resetPanels] = useEditorPanels("board", { left: { dir: "row", kids: [{ tabs: ["tools"] }, { tabs: ["files"], ...(hosted ? { collapsed: true } : {}) }], sizes: [1, 1] }, right: { dir: "col", kids: [{ tabs: ["properties"] }, { tabs: ["layers"] }], sizes: [3, 2] } }, { hosted, sheets, list: ["files", "properties", "layers"] });
  const session = useRef<BrowserSession | null>(null);

  // ---------- The surface ----------
  /** The room the board is seen in, in px of the screen. */
  const [room, setRoom] = useState<{ w: number; h: number } | null>(null), win = useView();
  const boxesOf = (os: readonly DrawObject[]) => boundsOf(os.filter((o) => o.kind !== "group").map((o) => ({ x: o.x * BOARD_UNIT, y: o.y * BOARD_UNIT, w: o.w * BOARD_UNIT, h: o.h * BOARD_UNIT, rot: o.rot })));
  /** The view with these objects in it, no larger than life. */
  const fittedOn = (os: readonly DrawObject[]) => (room && os.some((o) => o.kind !== "group") ? viewOn(boxesOf(os), room, { min: ZOOM.min, max: 1 }) : { z: 1, x: 0, y: 0 });
  const view = useDrawView({ abort: () => draw.abort(), space: true, active: active && !locked, ...ZOOM, home: () => fittedOn(objects.filter((o) => o.visible)) });
  const { z } = view.view;
  useEffect(() => {
    const el = view.fit.current;
    if (!el) return;
    page.current = el.ownerDocument;
    const read = () => setRoom({ w: el.clientWidth, h: el.clientHeight }), watch = new win.ResizeObserver(read);
    read(); watch.observe(el);
    return () => watch.disconnect();
  }, [win]);
  // It opens with everything on it in view.
  const opened = useRef(false);
  useEffect(() => { if (room && room.w > 0 && !opened.current) { opened.current = true; view.reset(); } }, [room]);
  const cell = surface.grid ? cellsAt(surface.grid, z) : null;

  function onSelect(ids: string[], from: From): void { setSel(ids); if (asking && ids.join() !== asking.id) setAsking(null); if (ids.length && from !== "layers" && !sheets) setPanels(dockShow(panels, "properties", false)); }
  const open = (o: AreaObject) => { const x = map.get(fileBehind(o) ?? ""); if (x) openFile(x, map); };
  const nameOf = (o: Obj) => (o.kind === "area" ? areaLook(o, placing, objects).label : placed(o).label);
  const fileMenu = (os: readonly Obj[], held: boolean): DrawMenuEntry[] => {
    // What is the compositions' own; opening and showing them is as for any placed file.
    const own = put.menu(os, held).filter((x) => !("id" in x && x.id === "open")), more: DrawMenuEntry[] = own.length ? [...own, { separator: true }] : [];
    const o = os.length === 1 ? os[0] : null, lost = held && locked ? [] : os.filter((x) => missingOf(x).length);
    const link: DrawMenuEntry[] = lost.length ? [
      { id: "relink", label: lost.length > 1 ? `Restore the links of ${lost.length} files` : "Restore link", icon: "link", run: () => restore(lost) },
      ...(held || os.some((x) => x.kind !== "file") ? [] : [{ id: "off", label: "Remove from the board", icon: "close", run: () => draw.remove(os.map((x) => x.id)) } as const]),
    ] : [];
    if (o?.kind === "area") return areaMenu(o, link);
    const many = held || o ? [] : os.filter((y) => y.kind === "file" && gathers(placed(y).file)), areas: DrawMenuEntry[] = many.length > 1 ? [{ id: "areas", label: many.length === os.length ? "Make areas of them" : `Make areas of ${many.length} of them`, icon: "window", run: () => areasOf(many) }] : [];
    if (o?.kind !== "file") return [...link, ...areas, ...(link.length + areas.length && own.length ? [{ separator: true } as const] : []), ...own];
    const free = outsideOf(o).filter((l) => { const k = l.kind === "content" ? usedInside(map.get(l.file!)!, o.file!, world) : null; return (!k || k.why === "thumbnail") && !linkedByScene(l, map.get(o.file!)!, world); });
    const p = placed(o), x = p.file, frames = x?.photo ? framesOf(x.photo).filter((t) => throughFrame(x.photo!, t, placing.presets)) : [];
    const show = (id: string, label: string, t: Through | undefined): DrawMenuEntry => ({ id, label, checked: o.through?.frame === t?.frame && o.through?.as === t?.as, run: () => setThrough(o.id, t) });
    return [
      ...link, ...(link.length ? [{ separator: true } as const] : []), ...more,
      ...(x && !opensHere(x.type) ? [] : [{ id: "open", label: "Open", icon: "external", disabled: !x, run: () => open(o) } as const]),
      ...(held ? [] : [{ id: "replace", label: "Replace with…", icon: "refresh", run: () => replace(o.id) } as const]),
      ...(!held && gathers(x) ? [{ id: "areaof", label: "Make an area of it", icon: "window", run: () => { const l = firstLink(x, placing.defs); if (l) areaOf(o.id, l); } } as const] : []),
      ...(getOutside() ? [] : [{ id: "files", label: "Show in Files", icon: "folder-open", disabled: !x, run: () => { if (x) showInFiles(x, map); } } as const]),
      ...(o.file && timesOf(o.file) > 1 ? [{ id: "next", label: "Go to the next place", icon: "arrow-right", kbd: locked ? undefined : keyFor("board", "nextPlace"), run: () => nextPlace(o) } as const] : []),
      ...(free.length && !locked ? [{ id: "unlink", label: "Remove the link", icon: "close", run: () => relink(free.map((l) => ({ link: l, file: o.file!, on: false }))) } as const] : []),
      ...(x?.internal_of === f.id && !locked ? [{ id: "release", label: "Make it a project file…", icon: "external", run: () => void releaseFile(x) } as const] : []),
      ...(held || !frames.length ? [] : [{ separator: true } as const, show("whole", "Show the whole picture", undefined),
        // Many frames are chosen in the properties.
        ...frames.slice(0, 5).map((t) => show(`cut-${t.id}`, `Show through “${t.name}”`, { frame: t.id, as: "crop" }))]),
    ];
  };
  const areaMenu = (o: Obj, link: DrawMenuEntry[]): DrawMenuEntry[] => {
    const inIt = objects.filter((x) => states.areas.get(o.id)?.unlinked.includes(x.id)), more = states.areas.get(o.id)?.notPlaced ?? [], x = map.get(fileBehind(o) ?? ""), holds = o.link?.kind === "content" && !areaProblem(o.link, world), folder = isContentFolder(x);
    return [
      ...link,
      ...(!locked && holds ? [{ id: "folder", label: "New folder", icon: "folder-plus", disabled: !!folderMisfit(x!, null, (id) => map.get(id)), run: () => void newFolder(o.id) } as const] : []),
      ...(!locked && inIt.length ? [{ id: "linkall", label: `Link the ${count(inIt.length, "file")} in it`, icon: "link", run: () => restore(inIt) } as const] : []),
      ...(!locked && more.length ? [{ id: "placeall", label: `Place what is not placed · ${more.length}`, icon: "plus", run: () => placeIn(o.id, more) } as const] : []),
      ...(!locked && folder ? [{ id: "name", label: "Rename", icon: "edit", run: () => setTitling(o.id) } as const] : []),
      ...(x ? [{ separator: true } as const, ...(opensHere(folder ? areaOwner(o.link!, map)?.type ?? "" : x.type) ? [{ id: "open", label: "Open", icon: "external", run: () => open(o) } as const] : []), ...(getOutside() ? [] : [{ id: "files", label: "Show in Files", icon: "folder-open", run: () => showInFiles(x, map) } as const])] : []),
    ];
  };
  /** The links of an area that stand nowhere on the board, to place one or all. */
  const listMissing = (o: Obj) => (e: MouseEvent) => {
    const more = states.areas.get(o.id)?.notPlaced ?? [];
    contextMenu(e, [
      ...(more.length > 1 ? [{ id: "all", label: `Place all ${more.length}`, icon: "plus" as const, run: () => placeIn(o.id, more) }, { separator: true as const }] : []),
      ...more.slice(0, LISTED).map((id) => { const x = map.get(id)!; return { id, label: labelOf(x), icon: fileSlate(x).glyph, run: () => placeIn(o.id, [id]) }; }),
      ...(more.length > LISTED ? [{ id: "rest", label: `and ${more.length - LISTED} more`, disabled: true, run: () => {} }] : []),
    ]);
  };
  const viewOwn = (o: Obj) => {
    const lost = says(missingOf(o), false);
    if (o.kind === "area") {
      const look = areaLook(o, placing, objects), state = states.areas.get(o.id), named = titling === o.id && look.file;
      // A folder that has nothing says what it is for, until the first file lies in it.
      const empty = !locked && isContentFolder(look.file) && !contentRows(look.file!, (id) => map.get(id)).length && !links.busy.size && !state?.linked;
      return <AreaView look={look} state={state} bar={barOf(o.w * BOARD_UNIT, z)} unlinked={lost} onPlace={locked ? undefined : listMissing(o)} lit={lit === o.id} hint={empty ? "Drop files here, or paste a picture" : undefined}
        naming={named ? <span className="bd-area__name" onPointerDown={(e) => e.stopPropagation()}><NameEdit name={named.name} aria-label="Name of the folder" check={nameCheck} onSave={(to) => withLocks([areaOwner(o.link!, map) as FileRec], (h) => store.rename(named, to, h))} onLost={toastError} onDone={() => setTitling(null)} /></span> : undefined} />;
    }
    return <FileView o={o} p={placed(o)} scale={z * (page.current ? viewOf(page.current.documentElement).devicePixelRatio : 1)} unlinked={lost} outside={says(outsideOf(o), true)} />;
  };
  /** Compositions on it: in a placed file's frame, detached and made where their drawing stands in it. */
  const put = placeCompositions({
    f, projectId, files: map, bin: placing.bin, what: "board", paper: PLANE, locked, endless: true, now: () => now.current.objects,
    command: (fn) => { steps.begin(); change({ objects: fn(now.current.objects) }); steps.end(); }, undo: undo.run, select: setSel, onPlaced: (before, ids) => landed(fitted(before), ids, []),
    frame: { spot: (o) => pictureOnBoard(o, placed(o).aspect ?? o.w / o.h), around: frameAround },
  });
  const draw = useDraw({
    tools: AREA_TOOL, onPress: (e, _at, tool) => { if (tool !== "area") return false; draw.drawFrom(e, "area", makeArea); return true; },
    carried: carriedBy, onDropped: landed,
    objects, onObjects: (os) => change({ objects: os }), steps, paper: PLANE, endless: { near: room ? seenIn(view.view, room) : EVERYWHERE, reach: BOARD_REACH }, readonly: locked, selection: sel, onSelect,
    grid: cell && cell === surface.grid ? cell : null, colours: body.colours, onColours: (colours) => change({ colours }), menu: contextMenu, hint: (h) => keyFor("board", h),
    textSize: usePrefs().textSize, onTextSize: (textSize) => setPrefs({ textSize }), stencils: usePrefs().stencils, onStencils: (stencils) => setPrefs({ stencils }),
    own: { view: viewOwn, name: nameOf, icon: (o) => { const x = o.kind === "file" ? placed(o).file : undefined; return x ? <AppIcon {...fileSlate(x)} size={16} /> : null; }, open, menu: fileMenu },
  });
  const { tool, setTool, pointing, objs } = draw;
  useEffect(() => { if (!locked) onDraft(draw.draft); }, [draw.draft]);
  useEffect(() => { if (locked) setAsking(null); }, [locked]);

  // ---------- Placing files ----------
  /** The files put on top of everything around a point (in units), in rows when there are several; selected. */
  const place = (ids: readonly string[], at: P, shapes: ReadonlyMap<string, number> = new Map()) => {
    if (locked || !ids.length) return;
    if (ids.some((id) => isContentFolder(map.get(id)))) { placeFolders(ids.filter((id) => isContentFolder(map.get(id))), at); place(ids.filter((id) => !isContentFolder(map.get(id))), at, shapes); return; }
    if (ids.some((id) => map.get(id)?.type === "template")) {
      // Its instance is placed, in the shape the template has.
      void asCompositions(ids, projectId, map, f.container).then((made) => place(made, at, new Map(made.flatMap((id, i) => { const b = readerIn(map).of(ids[i])?.box; return b ? [[id, b[2] / b[3]]] : []; }))), toastError);
      return;
    }
    // Several put into an area all belong in it, so they are laid out in it.
    const area = ids.length > 1 && placesIn(objects).areasOf({ id: "", kind: "file", x: at[0], y: at[1], w: 0, h: 0, visible: true })[0];
    if (area) { placeIn(area.id, ids); return; }
    const sizes = ids.map((file) => placedSize(shapes.get(file) ?? placed({ file }).aspect ?? 4 / 3)), gap = GAP / BOARD_UNIT;
    let spots = inRows(sizes, at, gap);
    // In the very middle of another object it would hide that one: a step down and to the right.
    const mid = (x: number, y: number, s: { w: number; h: number }): P => [x + s.w / 2, y + s.h / 2], others = now.current.objects.filter((o) => o.kind !== "group" && o.kind !== "area").map((o) => mid(o.x, o.y, o));
    const taken = ([x, y]: P) => { const m = mid(x, y, sizes[0]); return others.some((o) => Math.abs(o[0] - m[0]) < gap / 2 && Math.abs(o[1] - m[1]) < gap / 2); };
    while (taken(spots[0])) spots = spots.map(([x, y]) => [x + gap, y + gap]);
    putFiles(ids.map((file, i) => ({ file, x: spots[i][0], y: spots[i][1], ...sizes[i] })));
  };
  /** Files placed in boxes, on top; the areas they are in take them. */
  const putFiles = (at: readonly PlacedImage[]) => {
    const before = objects, os = at.map((p): Obj => ({ id: newId("f"), kind: "file", name: "", ...p, stroke: 0, width: 0, opacity: 1, visible: true, locked: false }));
    draw.add(...os);
    landed(before, os.map((o) => o.id), []);
  };
  /** How large something is that is placed in an area: a file as everywhere, a folder's area as its files need, laid out in it. */
  interface Put { id: string; w: number; h: number; inside: (x: number, y: number) => DrawObject[] }
  const sizeOf = (id: string): Put => {
    const x = map.get(id);
    if (!isContentFolder(x)) { const s = placedSize(placed({ file: id }).aspect ?? 4 / 3); return { id, ...s, inside: (x, y) => [placedObject({ file: id, x, y, ...s })] }; }
    const link: AreaLink = { kind: "content", file: id }, kids = linkedFiles(link, world).map(sizeOf), columns = Math.ceil(Math.sqrt(kids.length)), widest = Math.max(0, ...kids.map((k) => k.w)), gap = GAP / BOARD_UNIT;
    const w = Math.max(NEW_FOLDER.w, columns * widest + (columns + 1) * gap), room = roomIn({ x: 0, y: 0, w, h: NEW_FOLDER.h }, [], kids);
    return { id, w, h: room.h, inside: (x, y) => [newArea({ x, y, w, h: room.h, link }), ...kids.flatMap((k, i) => k.inside(x + room.places[i].x, y + room.places[i].y))] };
  };
  /** Files and folders placed in an area, under what lies in it; it grows for them. */
  const placeIn = (id: string, files: readonly string[]) => {
    const area = now.current.objects.find((o) => o.id === id), { lies } = placesIn(objects);
    if (locked || !area) return;
    const sizes = files.map(sizeOf), lying = objects.filter((o) => o.kind !== "group" && lies(o, area)), before = objects, wide = Math.max(area.w, ...sizes.map((s) => s.w + (2 * GAP) / BOARD_UNIT)), room = roomIn({ ...area, w: wide }, lying, sizes);
    const os = sizes.flatMap((s, i) => s.inside(room.places[i].x, room.places[i].y));
    const grown = growArea(now.current.objects, id, { w: wide, h: Math.min(room.h, 2 * BOARD_REACH) });
    steps.begin(); change({ objects: [...grown, ...os] }); steps.end();
    setSel(os.length === 1 || files.length === 1 ? [os[0].id] : os.filter((o) => files.includes(fileBehind(o) ?? "")).map((o) => o.id));
    // They are for this area and those around it, whatever else they come to lie over.
    const fresh = new Set(os.map((o) => o.id)), around = new Set([id, ...placesIn(grown).areasOf(grown.find((o) => o.id === id)!).map((a) => a.id)]), mine = (list: readonly DrawObject[]) => fitted(list).filter((o) => o.kind !== "area" || fresh.has(o.id) || around.has(o.id));
    const plan = planDrop(mine(before), mine(now.current.objects), [...fresh], [], world);
    if (plan.edits.length || plan.kept.length || plan.misfits.length) links.run(plan, now.current);
  };
  /** Folders of a content dragged in, or placed: an area for each, with what is in it. */
  const placeFolders = (ids: readonly string[], at: P) => {
    const before = objects, gap = GAP / BOARD_UNIT;
    let x = at[0];
    const os = ids.map(sizeOf).flatMap((s, i) => { const made = s.inside(i ? x : x - s.w / 2, at[1] - s.h / 2); x = (i ? x : x - s.w / 2) + s.w + gap; return made; });
    steps.begin(); change({ objects: [...now.current.objects, ...os] }); steps.end();
    setSel(os.filter((o) => ids.includes(fileBehind(o) ?? "")).map((o) => o.id));
    landed(before, os.map((o) => o.id), []);
  };
  /** A new folder in the content an area stands for, as an area inside it, named in its bar. One step with its making: Undo takes both back. */
  const newFolder = async (id: string, size: { w: number; h: number } = NEW_FOLDER) => {
    const area = objects.find((o) => o.id === id), inside = area?.link?.kind === "content" ? area.link.file : null;
    if (locked || !area || !inside) return;
    const folder = crypto.randomUUID(), root = placeRoot(projectId);
    try { await changeContents(root, [{ op: "folder", to: inside, id: folder, name: "New folder" }]); } catch (e) { notChanged(e); return; }
    const os = now.current.objects, at = os.find((o) => o.id === id);
    if (!at) return;
    const { lies } = placesIn(os), room = roomIn({ ...at, w: Math.max(at.w, size.w + (2 * GAP) / BOARD_UNIT) }, os.filter((o) => o.kind !== "group" && lies(o, at)), [size]), a = newArea({ ...room.places[0], ...size, link: { kind: "content", file: folder } });
    steps.begin(); change({ objects: [...growArea(os, id, { w: size.w + (2 * GAP) / BOARD_UNIT, h: room.h }), a] }); steps.end();
    links.with({ undo: () => store.bin(root, [folder]), redo: () => store.restore(root, [folder]) }, now.current);
    setSel([a.id]); setTitling(a.id);
  };
  /**
   * What was dragged with Ctrl out of a content stays where it was; copies of it stand where it was let go. A folder is
   * copied with everything in it, and its copy's areas stand for the copy's folders; a file is linked there too.
   */
  const copyInstead = async (before: readonly AreaObject[], ids: readonly string[]) => {
    const all = now.current.objects, going = all.filter((o) => ids.includes(o.id) || (!!o.group && ids.includes(o.group))), was = new Map((before as readonly DrawObject[]).map((o) => [o.id, o])), is = placesIn(all), root = placeRoot(projectId);
    change({ objects: all.map((o) => was.get(o.id) ?? o) });
    const made: string[] = [], folders = new Map<string, string>();
    let said = "";
    for (const o of going) {
      const x = map.get(fileBehind(o) ?? ""), to = isContentFolder(x) && !folders.has(x!.id) ? is.areasOf(o).find((a) => a.link?.kind === "content" && !misfitOf(a.link, x!, world)) : undefined, into = to?.link?.kind === "content" ? to.link.file : null;
      if (!x || !into || going.some((y) => y.id === to!.id) || x.internal_of === into) continue;
      const owner = areaOwner(to!.link!, map) as FileRec, copy = await withLocks([owner], (h) => store.duplicate(x, { into }, h)), fresh = store.filesById(root);
      made.push(copy.id);
      // The copy has the same folders in the same order.
      const there = [x, ...contentFolders(x, (id) => map.get(id))], here = [fresh.get(copy.id)!, ...contentFolders(fresh.get(copy.id)!, (id) => fresh.get(id))];
      there.forEach((y, i) => { if (here[i]) folders.set(y.id, here[i].id); });
      said = `“${x.name}” copied to “${contentName(map.get(into)!, map)}”`;
    }
    const names = new Map(going.map((o) => [o.id, newId(o.kind === "area" ? "a" : "f")]));
    const copies = going.map((o): DrawObject => ({ ...o, id: names.get(o.id)!, ...(o.group ? { group: names.get(o.group) ?? null } : {}), ...(o.link?.kind === "content" && folders.has(o.link.file ?? "") ? { link: { kind: "content", file: folders.get(o.link.file!)! } } : {}) }));
    const old = fitted(now.current.objects);
    steps.begin(); change({ objects: [...now.current.objects, ...copies] }); steps.end();
    setSel(copies.filter((o) => !o.group).slice(0, 1).map((o) => o.id));
    const files = store.filesById(root), plan = planDrop(old, fitted(now.current.objects), copies.map((o) => o.id), [], { files, defs: placing.defs });
    if (made.length) {
      const body = now.current;
      links.with({ undo: () => store.bin(root, made), redo: () => store.restore(root, made) }, body);
      toast(said, { action: { label: "Undo", onClick: () => { if (now.current === body) undo.run(); else void store.bin(root, made).catch(toastError); } } });
    } else if (plan.edits.length) links.run({ ...plan, kept: [], misfits: [] }, now.current);
  };
  /** Placed files as areas for their content, in rows in the order they stood, from where the first one is. One step; no drop, so no link changes. */
  const areasOf = (os: readonly Obj[]) => {
    const line = Math.max(...os.map((o) => o.h)) / 2, list = [...os].sort((a, b) => (Math.abs(a.y - b.y) > line ? a.y - b.y : a.x - b.x)), columns = Math.ceil(Math.sqrt(list.length * 1.6)), gap = GAP / BOARD_UNIT, x0 = Math.min(...os.map((o) => o.x)), y0 = Math.min(...os.map((o) => o.y));
    const made = list.map((o, i) => newArea({ x: x0 + (i % columns) * (NEW_AREA.w + gap), y: y0 + Math.floor(i / columns) * (NEW_AREA.h + gap), ...NEW_AREA, link: { kind: "content", file: o.file! } })), gone = new Set(os.map((o) => o.id));
    steps.begin(); change({ objects: [...made, ...now.current.objects.filter((o) => !gone.has(o.id))] }); steps.end();
    setSel(made.map((o) => o.id));
    const types = [...new Set(list.map((o) => placed(o).file!.type))], body = now.current;
    toast(`${types.length === 1 ? count(made.length, kindOf(types[0]).label.toLowerCase(), kindOf(types[0]).plural.toLowerCase()) : count(made.length, "file")} are areas now`, { action: { label: "Undo", onClick: () => { if (now.current === body) undo.run(); } } });
  };
  const newArea = (at: { x: number; y: number; w: number; h: number; link?: AreaLink; group?: string }): DrawObject => {
    const names = now.current.objects.filter((o) => o.kind === "area").map((o) => o.name);
    return toStore({ id: newId("a"), kind: "area", name: names.includes("Area") ? nextName("Area", names) : "Area", ...at, stroke: 0, width: 0, opacity: 1, visible: true, locked: false }, BOARD_REACH);
  };
  /** An area over the box that was drawn, under what is in it; a click makes one of a usual size. */
  const makeArea = (pts: P[]) => {
    const [a, b] = [pts[0], pts[pts.length - 1]], least = AREA_LEAST / BOARD_UNIT, w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]), tiny = w < 0.02 && h < 0.02;
    const o = newArea({ x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), ...(tiny ? NEW_AREA : { w: Math.max(w, least), h: Math.max(h, least) }) });
    const os = [...now.current.objects];
    os.splice(areaPlace(os, o), 0, o);
    change({ objects: os });
    draw.setTool("select"); onSelect([o.id], "surface");
  };
  /** A placed file as an area that stands for it, around the same middle: in the areas the file was in it still is. No drop, so no link changes. */
  const areaOf = (id: string, link: AreaLink) => {
    const os = [...now.current.objects], at = os.findIndex((o) => o.id === id), was = os[at], w = Math.max(NEW_AREA.w, was.w), h = Math.max(NEW_AREA.h, was.h);
    const o = newArea({ x: was.x + (was.w - w) / 2, y: was.y + (was.h - h) / 2, w, h, link, ...(was.group ? { group: was.group } : {}) });
    os.splice(at, 1);
    os.splice(was.group ? at : areaPlace(os, o), 0, o);
    steps.begin(); change({ objects: os }); steps.end();
    onSelect([o.id], "surface");
  };
  /** The file asked for was chosen: where one panel shows at a time, what it was chosen for is back in front. */
  const answered = () => { if (sheets && asking) setPanels(dockShow(panels, "properties")); setAsking(null); };
  /** What an area stands for, and does. */
  const bindTo = (id: string, link: AreaLink | null) => { alter(id, ({ link: _was, ...o }) => ({ ...o, ...(link ? { link } : {}) })); answered(); };
  /** An area that stands for a file, for a new folder of its content instead; named in its bar. */
  const folderFor = async (id: string, owner: FileRec) => {
    const folder = crypto.randomUUID(), root = placeRoot(projectId);
    try { await changeContents(root, [{ op: "folder", to: owner.id, id: folder, name: "New folder" }]); } catch (e) { notChanged(e); return; }
    bindTo(id, { kind: "content", file: folder });
    links.with({ undo: () => store.bin(root, [folder]), redo: () => store.restore(root, [folder]) }, now.current);
    setTitling(id);
  };
  /** The middle of what is seen, in units; asked when a file is added, since the panel is not drawn again while the view moves. */
  const seenNow = useRef(view.view);
  seenNow.current = view.view;
  const middle = (): P => { const v = seenNow.current; return [-v.x / v.z / BOARD_UNIT, -v.y / v.z / BOARD_UNIT]; };
  /** One object changed, as a step of its own. */
  const alter = (id: string, fn: (o: Obj) => Obj) => { steps.begin(); change({ objects: objects.map((o) => (o.id === id ? toStore(fn(toEdit(o)), BOARD_REACH) : o)) }); steps.end(); };
  /** Shown whole or through a frame; the height follows (`fitFile`). */
  const setThrough = (id: string, through: Through | undefined) => alter(id, (o) => { const n = { ...o, through }, a = placedOf(n, placing).aspect; return a === null ? n : fitFile(n, a); });
  /** Another file in the same place: as wide, or as high where its picture is upright and the other was not. */
  const swap = (id: string, file: string) => {
    const before = objects;
    alter(id, ({ through: _was, ...o }) => {
      const s = placedSize(placed({ file }).aspect ?? 4 / 3), k = Math.max(o.w, o.h) / Math.max(s.w, s.h), w = s.w * k, h = s.h * k;
      return { ...o, file, x: o.x + (o.w - w) / 2, y: o.y + (o.h - h) / 2, w, h };
    });
    answered();
    landed(before, [id], []);
  };
  const ask = (id: string, as: "place" | "area") => { setSel([id]); setAsking({ id, as }); setPanels(dockShow(panels, "files")); };
  const replace = (id: string) => ask(id, "place");
  /** The types an area can stand for: with content, or named by a property. */
  const boundable = useMemo(() => fileTypes().filter((t) => t.roots.includes("project") && linksFor({ id: "", type: t.type }, placing.defs).length > 0).map((t) => t.type), [placing]);
  const timesOf = (id: string) => objs.filter((o) => o.kind === "file" && o.file === id).length;
  const target: FilesTarget = naming
    ? { id: "area", where: "the area", at: "on the board", act: "Let the area stand for this", one: true, takes: boundable, again: true, used: timesOf, add: ([id]) => bindTo(naming, firstLink(map.get(id)!, placing.defs)) }
    : replacing
    ? { id: "replace", where: "the board", at: "on the board", act: "Replace with this", one: true, takes: PLACEABLE, again: true, used: timesOf, add: ([id]) => swap(replacing, id) }
    : { id: "board", where: "the board", at: "on the board", takes: TAKES, again: true, used: timesOf, add: (ids) => place(ids, middle()) };
  // A content folder dragged out of a window is placed as an area; what it holds stands in it.
  const drops = useDropTargets(), dropped = (d: Dragged) => (locked ? [] : [...picksIn(d, map, TAKES), ...(FILES.in(d) ?? []).filter((id) => isContentFolder(map.get(id)))]);
  /** The area a file from a panel would go into. */
  const under = (d: Dragged, e: PointerEvent) => { const [id] = dropped(d), at = draw.at(e), x = map.get(id ?? ""); return isContentFolder(x) ? undefined : takingAt({ id: "", kind: "file", x: at[0], y: at[1], w: 0, h: 0, visible: true }, x); };
  const ontoBoard = drops.target("board", {
    takes: (d, _mode, e) => { if (!dropped(d).length) return null; const a = under(d, e); return a ? `Add to ${labelOf(map.get((a.link as { file: string }).file)!)}` : "Place on the board"; },
    onOver: (d, e) => setOverArea((e && under(d, e)?.id) ?? null),
    onDrop: (d, e) => { setAsking(null); setOverArea(null); place(dropped(d), draw.at(e)); },
  });

  const pasted = usePasted({ f, files, projectId, off: locked, active, host: view.fit, at: (e) => draw.at(e), middle, onReady: putFiles });
  pictures.current = pasted.rest;

  // ---------- What is selected ----------
  const chosen = draw.marks.filter((o) => o.kind === "file"), inGroups = draw.following.filter((o) => o.kind === "file");
  /** The files behind what is selected, each once, also those in a selected group. */
  const theirs = [...new Set([...chosen, ...inGroups].map((o) => o.file))].map((id) => (id ? placed({ file: id }).file : undefined)).filter((x): x is FileRec => !!x);
  /** Where else on the board the selected files are. */
  const also = pointing && theirs.length ? objs.filter((o) => o.kind === "file" && !!o.file && !draw.ids.includes(o.id) && !(o.group && draw.ids.includes(o.group)) && draw.shown(o) && theirs.some((x) => x.id === o.file)) : [];
  const goTo = (os: readonly DrawObject[]) => { if (os.some((o) => o.kind !== "group")) view.setView(fittedOn(os)); };
  const toSelection = () => { const ids = new Set([...draw.ids, ...draw.following.map((o) => o.id)]); if (!ids.size) return false; goTo(objects.filter((o) => ids.has(o.id))); };
  /** To the next place the same file has. */
  const nextPlace = (o: Obj) => { const all = objects.filter((x) => x.kind === "file" && x.file === o.file), n = all[(all.findIndex((x) => x.id === o.id) + 1) % all.length]; if (!locked) setSel([n.id]); view.setView({ z, x: -(n.x + n.w / 2) * BOARD_UNIT * z, y: -(n.y + n.h / 2) * BOARD_UNIT * z }); };

  // ---------- Keys ----------
  const manyPlaces = draw.one?.kind === "file" && !!draw.one.file && timesOf(draw.one.file) > 1;
  useKeys(bind("board", {
    undo: draw.key(() => undo.run()), redo: draw.key(() => redo.run()),
    select: draw.keys.select, scale: draw.keys.scale, nudge: draw.keys.nudge, nudgeMore: draw.keys.nudge, pen: draw.keys.pen, eraser: draw.keys.eraser, line: draw.keys.line, arrow: draw.keys.arrow, rect: draw.keys.rect, ellipse: draw.keys.ellipse, text: draw.keys.text, stencil: draw.keys.stencil,
    remove: draw.keys.remove, duplicate: draw.keys.duplicate, group: draw.keys.group, ungroup: draw.keys.ungroup, type: draw.keys.type,
    front: draw.keys.front, forward: draw.keys.forward, backward: draw.keys.backward, back: draw.keys.back,
    area: draw.key(() => setTool("area")),
    nextPlace: draw.key(() => { if (!manyPlaces) return false; nextPlace(draw.one!); }),
    clear: (e) => { if (asking) { setAsking(null); return; } return draw.keys.clear(e); },
    zoomIn: view.zoomIn, zoomOut: view.zoomOut, fit: view.reset, full: () => view.zoomTo(1), toSelection,
  }), active);

  // ---------- The panels ----------
  const ofArea = (o: Obj) => {
    const l = o.link, look = areaLook(o, placing, objects), state = states.areas.get(o.id), props = areaProperties(placing.defs), stands = naming === o.id ? "file" : !l ? "none" : l.kind === "value" ? "value" : "file";
    const owner = l && look.file ? (areaOwner(l, map) as FileRec | undefined) ?? look.file : undefined, folders = owner && l?.kind !== "value" ? contentFolders(owner, (id) => map.get(id)) : [];
    const options: AreaLink[] = l && owner && "file" in l ? [...linksFor(owner, placing.defs).slice(0, 1), ...(holdsContent(owner.type) ? folders.map((x): AreaLink => ({ kind: "content", file: x.id })) : []), ...linksFor(owner, placing.defs).slice(1)] : [], prop = l?.kind === "value" ? props.find((d) => d.id === l.property) : undefined;
    const values = (d: (typeof props)[number]) => (d.def.field === "yesno" ? [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }] : (d.def.options ?? []).map((x) => ({ value: x.id, label: x.label })));
    const toValue = (d: (typeof props)[number], v: string) => bindTo(o.id, { kind: "value", property: d.id, value: d.def.field === "yesno" ? v === "yes" : v });
    const lost = missingOf(o), inIt = objects.filter((x) => state?.unlinked.includes(x.id)), more = state?.notPlaced ?? [];
    return (
      <>
        <PropertyLine label="Stands for"><Segmented label="What the area stands for" value={stands} options={[{ value: "none", label: "Nothing" }, { value: "file", label: "A file" }, ...(props.length || stands === "value" ? [{ value: "value", label: "A value" }] : [])]}
          onChange={(to) => { if (to === "none") bindTo(o.id, null); else if (to === "file") ask(o.id, "area"); else if (l?.kind !== "value") toValue(props[0], values(props[0])[0].value); }} /></PropertyLine>
        {stands === "none" && <>
          <PropertyLine label="Title"><TextInput size="sm" className="dr-grow" aria-label="Title" value={o.name} maxLength={120} onInput={(e) => draw.patch([o.id], { name: e.currentTarget.value })} /></PropertyLine>
          <PropertyLine label="Colour"><ColourButton value={o.stroke} label="Colour of the area" draw={draw} onChange={(stroke) => draw.patch([o.id], { stroke })} /></PropertyLine>
        </>}
        {naming === o.id && <p className="dr-note">Choose the file in the Files panel.</p>}
        {stands === "file" && look.file && naming !== o.id && <>
          <PropertyLine><span className="bd-of" title={labelTip(look.file)}><AppIcon {...fileSlate(look.file)} size={20} /><strong>{look.label}</strong></span></PropertyLine>
          <div className="dr-bar">{opensHere(owner!.type) && <Button size="sm" icon="external" onClick={() => open(o)}>Open</Button>}<Button size="sm" onClick={() => ask(o.id, "area")}>Choose another…</Button></div>
          <PropertyLine label="On drop"><Select size="sm" aria-label="What a file dropped in gets" value={linkKey(l!)} onChange={(k) => { if (k === "new") void folderFor(o.id, owner!); else bindTo(o.id, options.find((x) => linkKey(x) === k)!); }}
            options={[...options.map((x) => ({ value: linkKey(x), label: x.kind === "file" ? `Gets it as ${placing.defs.find((d) => d.id === x.property)!.name}` : x.kind === "content" && x.file !== owner!.id ? `Goes into ${contentName(map.get(x.file!)!, map).split(" › ").slice(1).join(" › ")}` : "Goes into its content" })), ...(holdsContent(owner!.type) ? [{ value: "new", label: "Goes into a new folder…" }] : [])]} /></PropertyLine>
        </>}
        {l?.kind === "value" && stands === "value" && <>
          <PropertyLine label="Property"><Select size="sm" aria-label="Property" value={l.property} onChange={(id) => { const d = props.find((x) => x.id === id)!; toValue(d, values(d)[0].value); }} options={props.map((d) => ({ value: d.id, label: d.name }))} /></PropertyLine>
          {prop && <PropertyLine label="Value"><Select size="sm" aria-label="Value" value={typeof l.value === "boolean" ? (l.value ? "yes" : "no") : l.value} onChange={(v) => toValue(prop, v)} options={values(prop)} /></PropertyLine>}
        </>}
        {look.problem && naming !== o.id && <>
          <p className="dr-note">{look.problem}, so nothing dropped in is linked.</p>
          {stands === "file" && <div className="dr-bar"><Button size="sm" onClick={() => ask(o.id, "area")}>Choose another…</Button></div>}
        </>}
        {l && !look.problem && state && <PropertyLine label="Files">{[`${state.linked} linked`, ...(inIt.length ? [`${inIt.length} not linked`] : []), ...(more.length ? [`${more.length} not placed`] : [])].join(" · ")}</PropertyLine>}
        {l && (inIt.length > 0 || more.length > 0) && <div className="dr-bar">
          {inIt.length > 0 && <Button size="sm" icon="link" onClick={() => restore(inIt)}>Link {inIt.length === 1 ? "it" : `the ${inIt.length}`}</Button>}
          {more.length > 0 && <Button size="sm" icon="plus" onClick={() => placeIn(o.id, more)}>Place {more.length === 1 ? "it" : `the ${more.length}`}</Button>}
        </div>}
        {lost.length > 0 && <div className="dr-bar"><span className="dr-grow">{says(lost, false)}</span><Button size="sm" icon="link" onClick={() => restore([o])}>Restore link</Button></div>}
      </>
    );
  };
  const ofOwn = (o: Obj) => {
    if (o.kind === "area") return ofArea(o);
    if (o.kind !== "file") return null;
    const lost = missingOf(o), outside = says(outsideOf(o), true);
    const p = placed(o), x = p.file, frames = x?.photo ? framesOf(x.photo) : [], t = o.through, times = o.file ? timesOf(o.file) : 0;
    const gone = !!t && !p.crop && !p.outline;
    return (
      <>
        <PropertyLine><span className="bd-of" title={x && labelTip(x)}>{x && <AppIcon {...fileSlate(x)} size={20} />}<strong>{p.label}</strong></span></PropertyLine>
        <div className="dr-bar">
          {(!x || opensHere(x.type)) && <Button size="sm" icon="external" disabled={!x} onClick={() => open(o)}>Open</Button>}
          <Button size="sm" selected={replacing === o.id} aria-pressed={replacing === o.id} onClick={() => (replacing === o.id ? setAsking(null) : replace(o.id))}>Replace with…</Button>
        </div>
        {x?.type === "composition" && p.drawing && p.drawing.marks.length > 0 && put.hiding(o, p.drawing)}
        {x?.type === "composition" && <div className="dr-bar"><Button size="sm" variant="quiet" icon="scissors" disabled={!p.drawing || !roomOf(p.drawing)} title="Plain drawings here, which do not follow the composition any more" onClick={() => put.detach(o.id)}>Detach</Button></div>}
        {replacing === o.id && <p className="dr-note">Choose the file in the Files panel.</p>}
        {lost.length > 0 && <div className="dr-bar"><span className="dr-grow">{says(lost, false)}</span><Button size="sm" icon="link" onClick={() => restore([o])}>Restore link</Button></div>}
        {outside && <p className="dr-note">{outside}</p>}
        {x?.internal_of === f.id && <div className="dr-bar"><span className="dr-grow">Only on this board{files.some((y) => y.refs?.some((r) => r.kind === "content" && r.to === x.id)) && ", and so is its link in a content: it goes with the board"}</span><Button size="sm" onClick={() => void releaseFile(x)}>Make it a project file…</Button></div>}
        {times > 1 && <PropertyLine label="Placed"><span>{times} times</span><Button size="sm" variant="quiet" icon="arrow-right" title={tip("Next place", "board", "nextPlace")} onClick={() => nextPlace(o)}>Next place</Button></PropertyLine>}
        {(frames.length > 0 || gone) && x?.photo && (
          <>
            <PropertyLine label="Show"><Select size="sm" value={t ? t.frame : ""} onChange={(v) => setThrough(o.id, v ? { frame: v, as: t?.as ?? "crop" } : undefined)}
              options={[{ value: "", label: "Whole picture" }, ...(t && !frames.some((fr) => fr.id === t.frame) ? [{ value: t.frame, label: "A frame that is gone" }] : []), ...frames.map((fr) => { const d = describePhotoFrame(fr, x.photo!, (id) => map.get(id)?.name); return { value: fr.id, label: fr.name.includes(d) ? fr.name : `${fr.name} · ${d}` }; })]} /></PropertyLine>
            {t && <PropertyLine label="As"><Segmented label="How the frame is shown" value={t.as} onChange={(as) => setThrough(o.id, { frame: t.frame, as: as as Through["as"] })} options={[{ value: "crop", label: "Cut to it" }, { value: "outline", label: "Outline" }]} /></PropertyLine>}
            {gone && <p className="dr-note">This frame cannot be shown on the photo any more, so the whole picture is.</p>}
          </>
        )}
      </>
    );
  };
  const setSurface = (c: Partial<BoardBody["surface"]>) => { const { grid, gridColor, ...rest } = { ...now.current.surface, ...c }; change({ surface: { ...rest, ...(grid ? { grid } : {}), ...(gridColor !== undefined ? { gridColor } : {}) } }); };
  const [gridCell, setGridCell] = useState(surface.grid ?? 50);
  const surfaceSection = (
    <PropertySection title="Board" icon="board">
      <PropertyLine label="Colour">{surface.color !== null && <ColourButton value={surface.color} label="Board colour" draw={draw} onChange={(color) => setSurface({ color })} />}<Checkbox checked={surface.color === null} onChange={(none) => setSurface({ color: none ? null : "#ffffff" })}>None</Checkbox></PropertyLine>
      <PropertyLine label="Grid">
        <Switch checked={surface.grid != null} aria-label="Grid" onChange={(on) => setSurface({ grid: on ? gridCell : undefined })} />
        {surface.grid != null && <>
          <NumberInput size="sm" className="dr-px" aria-label="Cell size" value={surface.grid} min={BOARD_GRID.min} max={BOARD_GRID.max} step={10} unit="px" commitOnBlur onChange={(n) => { const c = Math.round(Math.min(BOARD_GRID.max, Math.max(BOARD_GRID.min, n))); setGridCell(c); setSurface({ grid: c }); }} />
          <ColourButton value={surface.gridColor ?? 0} label="Grid colour" draw={draw} onChange={(gridColor) => setSurface({ gridColor })} />
        </>}
      </PropertyLine>
    </PropertySection>
  );
  /** Images made on this board: those that stand nowhere on it any more are placed again, or go. */
  const own = files.filter((x) => x.internal_of === f.id), ownSection = own.length > 0 && (
    <PropertySection title={`Only on this board · ${own.length}`} icon="lock">
      {own.map((x) => { const n = timesOf(x.id); return (
        <div key={x.id} className="dr-bar"><span className="bd-of dr-grow" title={labelTip(x)}><AppIcon {...fileSlate(x)} size={20} /><span className="bd-own">{labelOf(x)}{!n && <small>Not used any more</small>}</span></span>
          <DropdownMenu size="sm" variant="quiet" icon="more" align="end" items={[...(n ? [] : [{ id: "place", label: "Place it", icon: "plus" as const }]), { id: "release", label: "Make it a project file…", icon: "external" as const }, { id: "delete", label: "Delete", icon: "trash" as const, danger: true, disabled: n > 0 }]}
            onSelect={(a) => (a === "place" ? place([x.id], middle()) : a === "release" ? void releaseFile(x) : void store.bin(placeRoot(projectId), [x.id]).catch(toastError))} /></div>
      ); })}
    </PropertySection>
  );
  const ro = locked ? { inert: true, className: "dr-readonly" } : {};
  const [move, scaleTool, ...rest] = draw.tools.map((t) => ({ ...t, kbd: keyFor("board", t.id as ToolKey) }));
  const properties = (
    <PropertyList {...ro}>
      {!draw.marks.length && surfaceSection}
      {!draw.marks.length && ownSection}
      <DrawInspector draw={draw} own={ofOwn} />
      {draw.marks.length > 0 && put.makeBar(draw.ids)}
      {/* The files' own properties: saved with the files at once, no part of the board or its undo. */}
      {theirs.length > 0 && <>
        {theirs.length > 1 && <PropertySection title={count(theirs.length, "file")} icon="files"><p className="dr-note">Changes go to the files, wherever they are used.</p></PropertySection>}
        <PropertySections projectId={projectId} targets={theirs} defs={readerOf(files).defs} files={files} />
      </>}
    </PropertyList>
  );
  // Long lists, and nothing in them depends on the view: they are left alone while it moves.
  const quiet = [objects, files, sel, asking, panels, locked];
  const filesPanel = useMemo(() => <FilesPanel about={f} files={files} projectId={projectId} targets={[target]} takes={naming ? "the area stands for the next one" : replacing ? "the next one replaces the selected file" : "photos, sketches, compositions, shots, places and breakdown only"} disabled={locked} alone={hosted} session={session} />, quiet);
  const layers = useMemo(() => <PropertyList {...ro}><DrawLayers draw={draw} /></PropertyList>, [...quiet, draw.open]);

  // By finger there is no pasting and no dragging in from outside: pictures of this device are chosen.
  const chooser = useRef<HTMLInputElement>(null);
  const fromDevice = hosted && <input ref={chooser} type="file" accept="image/*" multiple hidden onChange={(e) => { const el = e.currentTarget; pasted.add([...(el.files ?? [])]); el.value = ""; }} />;
  const menus: CommandMenu[] = [
    { id: "file", label: "File", entries: [hosted && { id: "image", label: "Add pictures from this device…", icon: "image", disabled: locked, run: () => chooser.current?.click() }, ...fileCommands(file)] },
    drawEdit("board", draw, locked ? undefined : undo, locked ? undefined : redo),
    { id: "view", label: "View", entries: [
      ...drawZoom("board", view, "Show everything", true),
      { id: "to-selection", label: "Show the selected objects", icon: "crosshair", kbd: keyFor("board", "toSelection"), disabled: !draw.ids.length, run: () => void toSelection() }, "-",
      { id: "next-place", label: "Go to the file's next place", icon: "arrow-right", kbd: keyFor("board", "nextPlace"), disabled: !manyPlaces, run: () => nextPlace(draw.one!) },
    ] },
    drawTools("board", draw, setTool),
  ];

  const n = objs.filter((o) => o.kind === "file").length, areas = objs.filter((o) => o.kind === "area").length, drawn = objs.filter((o) => o.kind !== "group").length - n - areas;
  return (
    <Frame app="board" file={f} slate={fileSlate(f)} name={f.name} onRename={onRename} menus={menus}
      lock={<LockControl what="board" {...access} />} saved={!(hosted && locked) && <SavedMark state={saved} />}
      // Who only watches in the phone app needs the room to read who edits.
      bar={hosted && locked ? ["zoom-fit"] : drawBar(hosted, hosted ? ["image"] : [BAR_GAP, "snap"])}
      options={locked || hosted ? undefined : <DrawOptions draw={draw} />}
      second={locked || !hosted ? undefined : <><DrawOptions draw={draw} /><ToolbarSpacer /><SnapButton draw={draw} /></>}
      dock={{ layout: panels, onLayoutChange: setPanels, onReset: resetPanels, oneSide: true, sheets, zoneSizes: { left: 440, right: 320 }, panels: [
        { id: "tools", title: "Tools", icon: "brush", slim: true, body: <div {...ro}><ToolRail value={tool} onChange={setTool} tools={[move, scaleTool, { separator: true }, ...rest.slice(0, 6), { separator: true }, ...rest.slice(6)]} /></div> },
        { id: "files", title: "Files", icon: "folder", tall: true, body: filesPanel },
        { id: "properties", title: "Properties", icon: "info", body: properties },
        { id: "layers", title: "Layers", icon: "layers", body: layers },
      ] }}
      status={<>{count(n, "file")}{areas > 0 && <> · {count(areas, "area")}</>} · {count(drawn, "drawn object")}{draw.ids.length > 0 && <> · <strong>{draw.ids.length} selected</strong></>}{also.length > 0 && <> · {also.length} more {also.length === 1 ? "place" : "places"} on the board</>}{status}</>}>
      <div ref={view.fit} className={cx("bd-view dr-view", (drops.over === "board" || pasted.over) && "is-drop")} style={{ background: surface.color !== null ? colorCss(surface.color) : undefined }} {...view.props} {...pasted.props} {...ontoBoard}>
        {cell && room && <span className="bd-grid" aria-hidden="true" style={{ backgroundSize: `${cell * z}px ${cell * z}px`, backgroundPosition: `${room.w / 2 + view.view.x}px ${room.h / 2 + view.view.y}px`, ...(surface.gridColor != null ? { "--bd-line": colorCss(surface.gridColor) } : {}) }} />}
        <div className="bd-zero" style={{ transform: `translate(${view.view.x}px, ${view.view.y}px) scale(${z})`, "--inv": 1 / z }}>
          <DrawObjects draw={draw} remote={locked ? remoteDraft : null} />
          <DrawOverlay draw={draw} zoom={z}>
            {also.map((o) => <span key={o.id} className="bd-also" style={{ left: `${o.x * 100}%`, top: `${o.y * 100}%`, width: `${o.w * 100}%`, height: `${o.h * 100}%`, transform: o.rot ? `rotate(${o.rot}deg)` : undefined }} />)}
            {pasted.view}
          </DrawOverlay>
        </div>
        {!objs.length && !draw.draft && <div className="bd-empty"><EmptyState icon="board" title="An empty board">{locked ? "" : hosted ? "Add files from the Files panel, or draw." : "Drag files here from the Files panel, paste an image, or draw."}</EmptyState></div>}
        <StencilPicker draw={draw} />
        {fromDevice}
      </div>
    </Frame>
  );
}
