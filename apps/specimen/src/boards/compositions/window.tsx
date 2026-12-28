// One window for every drawing of the compositions board (#616): a composition's or a template's editor, a composition
// made from a template (its drawing read only, beside the form of what the template exposes), and the files a
// composition is placed in (a board, a sketch over a photo, a progression's stage). All of them are the drawing module
// (`useDraw`, `DrawObjects`, `DrawOverlay`) on the window frame; a placed composition and a light are objects the
// surface shows itself (the module's `own`, as a board's placed file). The Studio's own editors need its store, so the
// surfaces around the module are rebuilt here with the Studio's classes (`bd-`, `sk-`). Everything runs on a copy of
// the board's fake project: drawing, placing, exposing, setting, detaching, undo.
import type { ComponentChildren, JSX } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import {
  AppFrame, AppIcon, Badge, Banner, Button, Confirm, ContextMenu, Dialog, DropdownMenu, EmptyState, Icon, LockControl, PropertyLine, PropertyList, PropertyRow, PropertySection, SavedMark, Select, Switch, TextInput, Toast, ToolbarSpacer, ToolRail, colorCss, cx,
  type DockLayout, type DockPanel, type FrameMenuItem,
} from "@openclapper/design";
import { DrawInspector, DrawLayers, DrawObjects, DrawOptions, DrawOverlay, History, SnapButton, StencilPicker, useDraw, useDrawView, viewOn, ZoomButtons, type DrawMenuEntry, type Obj } from "@openclapper/draw";
import { STAGE_INK } from "@openclapper/ext-flows";
import { BOARD_REACH, type DrawObject } from "@openclapper/model";
import { keyFor, tip } from "@studio/shortcuts";
import { DEVICES, deviceName, MODEL_NAMES } from "../flow-objects/data";
import { COMPS, count, extent, flat, heldBy, holds, KIND_ICONS, KIND_NAMES, LIGHT_R, madeFrom, nest, PAINTS, PLACES, resolve, SLATE, type Comp, type Comps, type Exposed, type ExposedKind, type Light, type Value } from "./data";
import { CompArt, CompName, CompPicture, LightMark, MissingArt, PhotoCard } from "./parts";

const PLANE = { w: 1000, h: 1000 }, EVERYWHERE = { x: -1e6, y: -1e6, w: 2e6, h: 2e6 };
const LIGHT = "light:", PHOTO = "photo:";
const isLight = (o: Pick<Obj, "file">) => !!o.file?.startsWith(LIGHT), isPhoto = (o: Pick<Obj, "file">) => !!o.file?.startsWith(PHOTO);
const isPlaced = (o: Pick<Obj, "kind" | "file">) => o.kind === "file" && !isLight(o) && !isPhoto(o);
const base = { name: "", stroke: 0, width: 2, opacity: 1, visible: true, locked: false } as const;

/** A composition placed at its own shape, `w` wide; `shape`: the surface's width by its height (1 on a surface without edges). */
function put(id: string, file: string, all: Comps, x: number, y: number, wide: number | null, shape = 1, rot = 0): DrawObject {
  const f = flat(file, all), w = wide ?? f?.box.w ?? 0.4;
  return nest(id, file, (all[file] ?? COMPS[file])?.name ?? "", x, y, w, f?.box.w ? (w * shape * f.box.h) / f.box.w : w * 0.5, rot);
}
const photo = (n: number, name: string, x: number, y: number): DrawObject => ({ ...base, id: `p${n}`, kind: "file", name, x, y, w: 0.3, h: 0.246, width: 0, file: `${PHOTO}${n}` });
const note = (id: string, t: string, x: number, y: number, w: number, lines = 1): DrawObject => ({ ...base, id, kind: "text", text: t, x, y, w, h: 0.035 * lines + 0.012, size: 22, fill: "#ffe680", stroke: "#22252b" });
const arrow = (id: string, x: number, y: number, w: number, h: number, down = true): DrawObject => ({ ...base, id, kind: "arrow", name: "Arrow", x, y, w, h, pts: down ? [0, 0, 1, 1] : [0, 1, 1, 0], width: 3, stroke: 1 });

/** The files a composition is placed in. */
interface Host { name: string; kind: "board" | "sketch" | "stage"; what: string; slate: { kind: "file"; glyph: "board" | "brush" | "slideshow"; color: number }; shape: number; objects: (all: Comps) => DrawObject[] }
const BOAT: DrawObject[] = [
  { ...base, id: "hull", kind: "rect", name: "Hull", x: 0.1, y: -0.2, w: 0.44, h: 0.16, fill: "#e9e6dc", width: 3 },
  { ...base, id: "cabin", kind: "rect", name: "Cabin", x: 0.36, y: -0.17, w: 0.12, h: 0.1, fill: 5, width: 2 },
  { ...base, id: "ramp", kind: "line", name: "Ramp", x: 0.1, y: -0.2, w: 0.001, h: 0.16, pts: [0, 0, 0, 1], width: 7, stroke: 2 },
  { ...base, id: "ferry", kind: "text", name: "", text: "Ferry", x: 0.17, y: -0.15, w: 0.14, h: 0.06, size: 44, stroke: "#3b3f46" },
];
const HOSTS: Record<string, Host> = {
  board: {
    name: "Pier 4, references", kind: "board", what: "board", slate: { kind: "file", glyph: "board", color: 13 }, shape: 1,
    objects: (all) => [
      photo(1, "Pier, wide", -0.66, -0.4), photo(2, "Ferry ramp", -0.33, -0.4),
      note("n1", "Both cars arrive from the ferry ramp", -0.66, -0.12, 0.42),
      put("at-car-1", "car-1", all, 0.08, -0.38, null), put("at-car-3", "car-3", all, 0.08, -0.12, null),
      put("at-plan", "plan", all, -0.66, -0.02, null),
      arrow("a1", -0.2, -0.3, 0.26, 0.02, true), note("n2", "Desk lamp is a practical", 0.08, 0.16, 0.3),
    ],
  },
  make: {
    name: "Pier 4, references", kind: "board", what: "board", slate: { kind: "file", glyph: "board", color: 13 }, shape: 1,
    objects: () => [photo(1, "Pier, wide", -0.56, -0.26), photo(2, "Ferry ramp", -0.56, 0.02), ...BOAT, note("n1", "Ferry lands at 21:10", 0.1, 0.0, 0.26)],
  },
  sketch: {
    name: "Arrival, blocking", kind: "sketch", what: "sketch", slate: { kind: "file", glyph: "brush", color: 7 }, shape: 4 / 3,
    objects: (all) => [
      put("at-car-1", "car-1", all, 0.14, 0.5, 0.3, 4 / 3), put("at-car-2", "car-2", all, 0.56, 0.6, 0.3, 4 / 3, -14),
      { ...base, id: "a1", kind: "arrow", name: "Arrow", x: 0.46, y: 0.6, w: 0.09, h: 0.06, pts: [0, 0, 1, 1], width: 4, stroke: "#ffd84a" },
      { ...base, id: "t1", kind: "text", name: "", text: "Car 2 stops at the bollard", x: 0.5, y: 0.42, w: 0.4, h: 0.06, size: 28, stroke: "#ffd84a" },
    ],
  },
  stage: {
    name: "Shot 012 · arrival", kind: "stage", what: "progression", slate: { kind: "file", glyph: "slideshow", color: 1 }, shape: 16 / 9,
    objects: (all) => [put("at-plan", "plan", all, 0.06, 0.1, 0.4, 16 / 9), put("at-car-1", "car-1", all, 0.56, 0.52, 0.28, 16 / 9)],
  },
};

export interface WinOpts {
  /** What is open: a composition or a template by its id, or a file one is placed in ("board", "make", "sketch", "stage"). */
  file: string;
  /** The Flows extension is on: lights can be placed and are shown. */
  flows?: boolean;
  /** What a composition is drawn on: the ground a board has in this theme (A), or the stage's dark ground with its squares (B). */
  ground?: "theme" | "stage";
  /** Selected at the start: objects by id, a light as "light:<id>". */
  select?: string[];
  /** The fake project as this frame begins with it. */
  comps?: (all: Comps) => Comps;
  /** The docked Files panel is open. */
  files?: boolean;
  ask?: "unexpose" | "make" | "template" | "from";
  said?: { text: string; tone?: "success" | "danger" | "info"; undo?: boolean };
  /** The placed composition's menu is open. */
  menu?: boolean;
  /** Placed compositions whose lights are switched off, by the placed object's id. */
  hidden?: string[];
  tags?: boolean;
  /** What it does first: detaches the selected one, makes a composition of the selection or a template of the composition. */
  first?: "detach" | "make" | "template";
  zoom?: number;
}

interface Doc { comps: Comps; host: DrawObject[]; hidden: string[] }
type Ask = null | "make" | "template" | { unexpose: Exposed };

/** A light as an object of the drawing: a box around where it stands, turned as it is. */
const lightObject = (l: Light): DrawObject => ({ ...base, id: `${LIGHT}${l.id}`, kind: "file", name: l.name, x: l.x - LIGHT_R, y: l.y - LIGHT_R, w: 2 * LIGHT_R, h: 2 * LIGHT_R, width: 0, file: `${LIGHT}${l.id}`, ...(l.rot ? { rot: l.rot } : {}) });
const fmt = (e: Exposed, v: Value, all: Comps): ComponentChildren =>
  e.kind === "text" ? `“${v ?? ""}”` : e.kind === "shown" ? (v === false ? "Hidden" : "Shown") : e.kind === "nested" ? (all[String(v)]?.name ?? "None")
    : e.kind === "colour" ? <span className="cmp-chip"><i style={{ background: colorCss(v as number) }} />{PAINTS.find((p) => p.value === v)?.label ?? String(v)}</span> : (deviceName(v as string | null) ?? "No device");
/** What of an object a template can leave to its compositions. */
const kindsFor = (o: Obj): ExposedKind[] => (o.kind === "text" ? ["text", "shown"] : isPlaced(o) ? ["nested", "shown"] : o.kind === "rect" || o.kind === "ellipse" ? ["colour", "shown"] : o.kind === "group" || o.kind === "file" ? [] : ["shown"]);

function begin(o: WinOpts): Doc {
  const comps = o.comps ? o.comps(COMPS) : COMPS;
  return { comps: comps[o.file] || HOSTS[o.file] ? comps : { ...comps, [o.file]: { id: o.file, name: "Composition", type: "composition", objects: [], lights: [] } }, host: HOSTS[o.file]?.objects(comps) ?? [], hidden: o.hidden ?? [] };
}

/** A drawing's window. */
export function Win(o: WinOpts) {
  const flows = o.flows ?? true, host = HOSTS[o.file];
  const first = useRef<Doc>(), d0 = (first.current ??= begin(o));
  const [doc, setDoc] = useState(d0), [sel, setSel] = useState<string[]>(o.select ?? []);
  const [ask, setAsk] = useState<Ask>(o.ask === "make" || o.ask === "template" ? o.ask : null), [name, setName] = useState(o.ask === "template" || o.first === "template" ? "Van" : "Ferry");
  const [said, setSaid] = useState(o.said ?? null), [tags, setTags] = useState(o.tags ?? true);
  const [menu, setMenu] = useState<{ x: number; y: number; items: DrawMenuEntry[] } | null>(null);
  const [layouts, setLayouts] = useState<Record<string, DockLayout>>({});
  const now = useRef(doc), hist = useRef<History<Doc> | null>(null), history = (hist.current ??= new History<Doc>());
  const show = (d: Doc | undefined) => { if (d) { now.current = d; setDoc(d); } };
  const change = (fn: (d: Doc) => Doc) => { history.record(now.current); show(fn(now.current)); };
  const undo = () => { show(history.undo(now.current)); setSel([]); }, redo = () => show(history.redo(now.current));
  const say = (text: string, more: { tone?: "success" | "danger" | "info"; undo?: boolean } = {}) => setSaid({ text, ...more });

  const all = doc.comps, cur: Comp | undefined = host ? undefined : all[o.file], tpl = cur?.from ? all[cur.from] : undefined;
  const follows = !!tpl, isTpl = cur?.type === "template", mode = host ? "host" : follows ? "from" : isTpl ? "template" : "composition";
  const shown = cur ? resolve(cur, all) : { objects: doc.host, lights: [] as Light[] };
  const objects = cur ? [...shown.objects, ...(flows ? shown.lights.map(lightObject) : [])] : doc.host;
  const stageGround = !host && o.ground === "stage", paper = host && host.kind !== "board" ? { w: 1600, h: 1600 / host.shape } : PLANE;
  const patchComp = (id: string, fn: (c: Comp) => Comp) => change((d) => ({ ...d, comps: { ...d.comps, [id]: fn(d.comps[id]) } }));

  /** What the module hands back, into the open file: a light's box is where the light stands. */
  const store = (os: DrawObject[]) => change((d) => {
    if (!cur) return { ...d, host: os };
    const c = d.comps[cur.id], moved = new Map(os.filter(isLight).map((x) => [x.file!.slice(LIGHT.length), x]));
    return { ...d, comps: { ...d.comps, [c.id]: { ...c, objects: os.filter((x) => !isLight(x)), lights: flows ? c.lights.flatMap((l) => { const at = moved.get(l.id); return at ? [{ ...l, x: at.x + at.w / 2, y: at.y + at.h / 2, rot: Math.round(at.rot ?? 0) }] : []; }) : c.lights } } };
  });
  const lightOf = (x: Pick<Obj, "file">) => shown.lights.find((l) => `${LIGHT}${l.id}` === x.file);
  const open = (id: string | null | undefined) => say(`“${all[id ?? ""]?.name ?? "The file"}” opens in its own window`, { tone: "info" });
  const hasLights = (file: string | null | undefined) => !!flat(file, all)?.lights.length;
  const toggleLights = (id: string) => change((d) => ({ ...d, hidden: d.hidden.includes(id) ? d.hidden.filter((x) => x !== id) : [...d.hidden, id] }));

  /** Detach: the placed composition's drawings stand here themselves and follow nothing. In a composition its lights become this one's; elsewhere they stay as drawings where they were shown. */
  const detach = (id: string) => {
    const list = cur ? resolve(all[cur.id], all).objects : now.current.host, p = list.find((x) => x.id === id), f = p && flat(p.file, all);
    if (!p || !f) return;
    const parts = f.objects.map((x): DrawObject => ({ ...x, id: `${id}:${x.id}`, x: p.x + x.x * p.w, y: p.y + x.y * p.h, w: x.w * p.w, h: x.h * p.h }));
    const lit = flows && !doc.hidden.includes(id) ? f.lights : [], r = (LIGHT_R / f.box.w) * p.w;
    const marks = cur ? [] : lit.flatMap((l): DrawObject[] => [
      { ...base, id: `${id}:${l.id}`, kind: "stencil", name: l.name, icon: "light-fixture", x: p.x + l.x * p.w - r, y: p.y + l.y * p.h - r * (host?.shape ?? 1), w: 2 * r, h: 2 * r * (host?.shape ?? 1), width: 2 },
    ]);
    const mine: Light[] = cur ? lit.map((l) => ({ ...l, id: `${id}-${l.id.replace("/", "-")}`, x: p.x + l.x * p.w, y: p.y + l.y * p.h })) : [];
    change((d) => (cur ? { ...d, comps: { ...d.comps, [cur.id]: { ...d.comps[cur.id], objects: d.comps[cur.id].objects.flatMap((x) => (x.id === id ? parts : [x])), lights: [...d.comps[cur.id].lights, ...mine] } } } : { ...d, host: d.host.flatMap((x) => (x.id === id ? [...parts, ...marks] : [x])) }));
    setSel([...parts, ...marks].map((x) => x.id));
    say(`“${all[p.file ?? ""]?.name}” detached: ${count(parts.length, "drawing")}${marks.length ? ` and ${count(marks.length, "light symbol")}` : mine.length ? ` and ${count(mine.length, "light")}` : ""}`, { undo: true });
  };

  /** "Make a composition of it": what is selected becomes a file, which takes its place here. */
  const make = (as: string) => {
    const picked = objects.filter((x) => sel.includes(x.id) && x.kind !== "group"), parts = picked.filter((x) => !isLight(x) && !isPhoto(x)), ls = shown.lights.filter((l) => sel.includes(`${LIGHT}${l.id}`));
    if (!parts.length) return;
    const id = `made-${as.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, box = extent(parts, ls), made: Comp = { id, name: as, type: "composition", objects: parts.map(({ group: _g, ...x }) => x), lights: ls };
    const piece = nest(`at-${id}`, id, as, box.x, box.y, box.w, box.h), gone = new Set(parts.map((x) => x.id));
    change((d) => (cur
      ? { ...d, comps: { ...d.comps, [id]: made, [cur.id]: { ...d.comps[cur.id], objects: [...d.comps[cur.id].objects.filter((x) => !gone.has(x.id)), piece], lights: d.comps[cur.id].lights.filter((l) => !ls.includes(l)) } } }
      : { ...d, comps: { ...d.comps, [id]: made }, host: [...d.host.filter((x) => !gone.has(x.id)), piece] }));
    setSel([piece.id]); setAsk(null); say(`“${as}” is a composition now`, { undo: true });
  };
  /** "Make a template of it": the drawing and the lights go to a new template; this composition is the first one made from it and keeps its devices. */
  const makeTemplate = (as: string) => {
    if (!cur) return;
    const id = `tpl-${cur.id}`, t: Comp = { id, name: as, type: "template", objects: cur.objects, lights: cur.lights.map((l) => ({ ...l, device: null })), exposed: cur.lights.map((l) => ({ id: `d-${l.id}`, kind: "device", name: l.name, target: l.id, default: null })) };
    change((d) => ({ ...d, comps: { ...d.comps, [id]: t, [cur.id]: { ...cur, objects: [], lights: [], from: id, set: Object.fromEntries(cur.lights.map((l) => [`d-${l.id}`, l.device])) } } }));
    setSel([]); setAsk(null); say(`“${as}” is a template now, and “${cur.name}” is made from it`, { undo: true });
  };
  const did = useRef(false);
  useEffect(() => {
    if (did.current || !o.first) return;
    did.current = true;
    if (o.first === "detach" && sel[0]) detach(sel[0]); else if (o.first === "make") make(name); else if (o.first === "template") makeTemplate(name);
  });

  const draw = useDraw({
    objects, onObjects: store, steps: { begin: () => history.begin(), end: () => history.end(), cancel: () => show(history.cancel()) },
    paper, ...(host && host.kind !== "board" ? {} : { endless: { near: EVERYWHERE, reach: BOARD_REACH } }), readonly: follows, selection: sel, onSelect: (ids) => setSel(ids),
    theme: stageGround || host?.kind === "stage" ? "dark" : undefined, hint: (h) => keyFor("board", h), menu: (e, items) => setMenu({ x: e.clientX, y: e.clientY, items }),
    own: {
      view: (x) => {
        const l = lightOf(x);
        if (l) return <LightMark l={l} tag={tags} size="100%" turn={x.rot} />;
        if (isPhoto(x)) return <PhotoCard name={x.name} look={Number(x.file!.slice(PHOTO.length))} />;
        return all[x.file ?? ""] ? <CompArt id={x.file} all={all} lights={flows && !doc.hidden.includes(x.id)} tags={tags} /> : <MissingArt name={x.name} />;
      },
      name: (x) => lightOf(x)?.name ?? (isPhoto(x) ? x.name : all[x.file ?? ""]?.name ?? "Missing file"),
      icon: (x) => (isLight(x) ? <Icon name="light-fixture" /> : isPhoto(x) ? <AppIcon kind="file" glyph="image" color={4} size={16} /> : <AppIcon {...SLATE[all[x.file ?? ""]?.type ?? "composition"]} size={16} />),
      open: (x) => { if (isPlaced(x)) open(x.file); },
      menu: (objs) => { const x = objs[0]; return objs.length === 1 && isPlaced(x) && all[x.file ?? ""] ? placedMenu(x) : []; },
    },
  });
  const view = useDrawView({ abort: () => draw.abort(), space: true, min: 0.1, max: 6 });
  const { z } = view.view;
  // The view begins with everything in it, a composition no larger than twice its size.
  useEffect(() => {
    const el = view.fit.current;
    if (!el || paper !== PLANE) return;
    const b = extent(objects);
    if (b.w) view.setView(viewOn({ x: b.x * 1000, y: b.y * 1000, w: b.w * 1000, h: b.h * 1000 }, { w: el.clientWidth, h: el.clientHeight }, { min: 0.1, max: o.zoom ?? (host ? 1 : 2) }, 70));
  }, []);

  function placedMenu(x: Obj): DrawMenuEntry[] {
    const c = all[x.file ?? ""];
    return [
      { id: "open-comp", label: "Open the composition", icon: "external", run: () => open(x.file) },
      ...(c?.from ? [{ id: "open-tpl", label: "Open its template", icon: "copy" as const, run: () => open(c.from) }] : []),
      ...(flows && hasLights(x.file) ? [{ id: "lights", label: doc.hidden.includes(x.id) ? "Show its lights" : "Hide its lights", icon: "light-fixture" as const, run: () => toggleLights(x.id) }] : []),
      { id: "detach", label: "Detach", icon: "scissors", run: () => detach(x.id) }, { separator: true },
    ];
  }

  // ── Properties ─────────────────────────────────────────────────────────────────────────────────────────────────
  const one = sel.length === 1 ? draw.objs.find((x) => x.id === sel[0]) : undefined, light = one && lightOf(one);
  const exposed = (isTpl ? cur?.exposed : tpl?.exposed) ?? [], made = cur && isTpl ? madeFrom(cur.id, all) : [];
  const setting = (e: Exposed) => made.filter((c) => c.set?.[e.id] !== undefined);
  const expose = (x: Obj, kind: ExposedKind) => cur && patchComp(cur.id, (c) => ({ ...c, exposed: [...(c.exposed ?? []), { id: `${kind}-${x.id}`, kind, name: kind === "shown" && draw.nameOf(x) ? draw.nameOf(x) : kind === "text" ? "Text" : kind === "nested" ? draw.nameOf(x) : `${draw.nameOf(x)} colour`, target: x.id, default: kind === "text" ? (x.text ?? "") : kind === "colour" ? ((x.fill as string | number | null | undefined) ?? null) : kind === "shown" ? true : (x.file ?? null) }] }));
  const unexpose = (e: Exposed) => { if (cur) patchComp(cur.id, (c) => ({ ...c, exposed: (c.exposed ?? []).filter((x) => x.id !== e.id) })); setAsk(null); say(`“${e.name}” is no longer exposed`, { undo: true }); };
  const askUnexpose = (e: Exposed) => (setting(e).length ? setAsk({ unexpose: e }) : unexpose(e));
  const started = useRef(false);
  if (!started.current) { started.current = true; if (o.ask === "unexpose") { const e = exposed.find((x) => x.id === "paint"); if (e) setAsk({ unexpose: e }); } }
  const patchLight = (id: string, p: Partial<Light>) => cur && patchComp(cur.id, (c) => ({ ...c, lights: c.lights.map((l) => (l.id === id ? { ...l, ...p } : l)) }));
  const devicesFor = (l: Light, lights: Light[], mine?: string) => [
    { value: "", label: "No device" },
    ...DEVICES.filter((d) => d.model === l.model && !lights.some((x) => x.id !== l.id && x.device === d.id)).map((d) => { const also = Object.values(all).filter((c) => c.id !== mine && resolve(c, all).lights.some((x) => x.device === d.id)).map((c) => c.name); return { value: d.id, label: d.name, ...(also.length ? { hint: `also ${also.join(", ")}` } : {}) }; }),
  ];
  const selParts = draw.objs.filter((x) => sel.includes(x.id) && x.kind !== "group" && !isLight(x) && !isPhoto(x)), selLights = shown.lights.filter((l) => sel.includes(`${LIGHT}${l.id}`));

  let props: JSX.Element;
  if (light && cur) {
    props = (
      <div className="fob-insp">
        <strong className="fob-insp__name"><span className="fob-dot" style={{ "--track-c": `var(--cat-${light.color + 1})` }}>{light.name}</span></strong>
        <PropertyList><PropertySection title="Light" icon="light-fixture">
          <PropertyRow label="Name"><TextInput size="sm" aria-label="Name" value={light.name} maxLength={60} required onCommit={(v: string) => { patchLight(light.id, { name: v }); }} /></PropertyRow>
          <PropertyRow label="Model" value={MODEL_NAMES[light.model]} />
          {isTpl ? <PropertyRow label="Device" value="Set in each composition" /> : <PropertyRow label="Device"><Select size="sm" aria-label="Device" value={light.device ?? ""} options={devicesFor(light, shown.lights, cur.id)} onChange={(id: string) => { patchLight(light.id, { device: id || null }); }} /></PropertyRow>}
          <PropertyRow label="Turned" value={`${light.rot}°`} />
        </PropertySection></PropertyList>
        <div className="fob-insp__acts"><Button size="sm" variant="quiet" icon="close" onClick={() => { patchComp(cur.id, (c) => ({ ...c, lights: c.lights.filter((l) => l.id !== light.id) })); setSel([]); }}>Remove the light</Button></div>
      </div>
    );
  } else if (one && isPlaced(one)) {
    const c = all[one.file ?? ""], f = flat(one.file, all);
    props = c && f ? (
      <div className="fob-insp">
        {isTpl && <PropertyList>{exposeSection(one)}</PropertyList>}
        <div className="fob-insp__art"><CompPicture id={c.id} all={all} lights={flows} /></div>
        <strong className="fob-insp__name"><AppIcon {...SLATE[c.type]} size={20} />{c.name}</strong>
        <PropertyList><PropertySection title="Placed composition">
          {c.from && <PropertyRow label="Template"><CompName id={c.from} all={all} /></PropertyRow>}
          <PropertyRow label="Size" value={`${Math.round((one.w * paper.w * 100) / (f.box.w * 1000))} %`} />
          <PropertyRow label="Turned" value={`${Math.round(one.rot ?? 0)}°`} />
          {flows && f.lights.length > 0 && <PropertyRow label="Lights"><Switch checked={!doc.hidden.includes(one.id)} onChange={() => toggleLights(one.id)}>{count(f.lights.length, "symbol")}</Switch></PropertyRow>}
        </PropertySection></PropertyList>
        {<p className="fl-note fob-pad">Its drawing{f.lights.length > 0 && flows ? " and lights are" : " is"} changed in the composition, for every place it stands.</p>}
        <div className="fob-insp__acts"><Button size="sm" icon="external" onClick={() => open(c.id)}>Open</Button><Button size="sm" variant="quiet" icon="scissors" onClick={() => detach(one.id)}>Detach</Button></div>
      </div>
    ) : (
      <div className="fob-insp">
        <strong className="fob-insp__name"><Icon name="warning" />Missing file</strong>
        <p className="fl-note fob-pad">“{one.name}” is in the recycle bin. It is back here once it is restored.</p>
        <div className="fob-insp__acts"><Button size="sm" icon="undo" onClick={() => say(`“${one.name}” restored`, { tone: "success" })}>Restore “{one.name}”</Button><Button size="sm" variant="quiet" icon="close" onClick={() => draw.remove()}>Remove from the {host?.what ?? "composition"}</Button></div>
      </div>
    );
  } else if (sel.length && !follows) {
    props = (
      <PropertyList>
        {isTpl && one && exposeSection(one)}
        <DrawInspector draw={draw} />
        {selParts.length > 0 && !(selParts.length === 1 && isPlaced(selParts[0])) && <div className="fob-make">
          <span className="fl-note">{count(selParts.length, "drawing")}{selLights.length > 0 && <> and {count(selLights.length, "light")}</>} selected</span>
          <Button size="sm" icon="puzzle" onClick={() => { setName(host ? "Ferry" : "Part"); setAsk("make"); }}>Make a composition of it…</Button>
        </div>}
      </PropertyList>
    );
  } else if (cur) {
    const b = extent(shown.objects, flows ? shown.lights : []);
    props = (
      <PropertyList><PropertySection title={isTpl ? "Template" : "Composition"}>
        {tpl && <PropertyRow label="Template"><CompName id={tpl.id} all={all} /></PropertyRow>}
        <PropertyRow label="Size" value={b.w ? `${Math.round(b.w * 1000)} × ${Math.round(b.h * 1000)} px` : "Nothing drawn"} />
        <PropertyRow label="Drawing" value={count(shown.objects.filter((x) => x.kind !== "group").length, "object")} />
        {flows && <PropertyRow label="Lights" value={shown.lights.length ? (isTpl ? String(shown.lights.length) : `${shown.lights.length} · ${shown.lights.filter((l) => l.device).length} with a device`) : "None"} />}
        {isTpl && <PropertyRow label="Made from it" value={count(made.length, "composition")} />}
      </PropertySection></PropertyList>
    );
  } else {
    const n = doc.host.filter(isPlaced).length;
    props = <PropertyList><PropertySection title={host.kind === "board" ? "Board" : host.kind === "sketch" ? "Sketch" : "Stage"}><PropertyRow label="Compositions" value={n ? String(n) : "None"} /><PropertyRow label="Drawing" value={count(doc.host.filter((x) => x.kind !== "file" && x.kind !== "group").length, "object")} /></PropertySection></PropertyList>;
  }

  /** In a template: what of the selected object each composition sets itself. */
  function exposeSection(x: Obj) {
    const kinds = kindsFor(x);
    if (!kinds.length || !cur) return null;
    return (
      <PropertySection title="Set in each composition" icon="sliders">
        {kinds.map((kind) => {
          const e = exposed.find((y) => y.target === x.id && y.kind === kind);
          return <PropertyLine key={kind} label={kind === "nested" ? "Swap" : KIND_NAMES[kind]}><Switch checked={!!e} aria-label={`${KIND_NAMES[kind]}: set in each composition`} onChange={(on: boolean) => { if (on) expose(x, kind); else if (e) askUnexpose(e); }} />{e && <TextInput size="sm" className="dr-grow" aria-label="Name of the property" value={e.name} maxLength={60} required onCommit={(v: string) => { patchComp(cur.id, (c) => ({ ...c, exposed: c.exposed!.map((y) => (y.id === e.id ? { ...y, name: v } : y)) })); }} />}</PropertyLine>;
        })}
      </PropertySection>
    );
  }

  // ── A template's exposed properties, and the form of a composition made from it ──────────────────────────────────
  const targetName = (e: Exposed) => (e.kind === "device" ? "the light" : draw.objs.find((x) => x.id === e.target) ? draw.nameOf(draw.objs.find((x) => x.id === e.target)!) : "Missing");
  const own = exposed.filter((e) => e.kind !== "device"), slots = exposed.filter((e) => e.kind === "device");
  const exposedPanel = (
    <div className="cmp-exposed">
      {own.length > 0 ? <ul>
        {own.map((e) => (
          <li key={e.id} className={cx("cmp-exp", sel.includes(e.target) && "is-selected")} onClick={(ev) => { if (!(ev.target as Element).closest("button")) setSel([e.target]); }}>
            <Icon name={KIND_ICONS[e.kind]} />
            <span className="cmp-exp__text"><b>{e.name}</b><small>{KIND_NAMES[e.kind]} of “{targetName(e)}” · default {fmt(e, e.default, all)}</small>{setting(e).length > 0 && <small>Set by {setting(e).map((c) => c.name).join(", ")}</small>}</span>
            <Button size="sm" variant="quiet" icon="close" label="Stop exposing…" onClick={() => askUnexpose(e)} />
          </li>
        ))}
      </ul> : <EmptyState icon="sliders" title="Nothing exposed yet">Select a drawing and switch on what each composition sets itself: a text, a colour, whether it is shown, or the composition placed there.</EmptyState>}
      {flows && slots.length > 0 && <>
        <h4 className="fob-palhead">Devices, always set in each composition</h4>
        <ul>{slots.map((e) => <li key={e.id} className={cx("cmp-exp", sel.includes(`${LIGHT}${e.target}`) && "is-selected")} onClick={() => setSel([`${LIGHT}${e.target}`])}><Icon name="light-fixture" /><span className="cmp-exp__text"><b>{e.name}</b><small>{MODEL_NAMES[shown.lights.find((l) => l.id === e.target)?.model ?? ""]} · default: no device</small></span></li>)}</ul>
      </>}
    </div>
  );
  const setValue = (e: Exposed, v: Value | undefined) => cur && patchComp(cur.id, (c) => { const { [e.id]: _was, ...rest } = c.set ?? {}; return { ...c, set: v === undefined ? rest : { ...rest, [e.id]: v } }; });
  const valueOf = (e: Exposed): Value => (cur?.set?.[e.id] !== undefined ? cur.set[e.id] : e.default);
  const back = (e: Exposed) => cur?.set?.[e.id] !== undefined && <Button size="sm" variant="quiet" icon="undo" label={`Back to the template’s: ${typeof fmt(e, e.default, all) === "string" ? fmt(e, e.default, all) : PAINTS.find((p) => p.value === e.default)?.label}`} onClick={() => setValue(e, undefined)} />;
  const unset = slots.filter((e) => !valueOf(e));
  const form = cur && tpl ? (
    <div className="cmp-form">
      {flows && unset.length > 0 && <Banner tone="warning" icon="warning" title={`${count(unset.length, "light")} without a device`}>{unset.map((e) => e.name).join(", ")}: not driven in a flow until a device is set.</Banner>}
      <PropertyList>
        {flows && slots.length > 0 && <PropertySection title="Devices" icon="light-fixture">
          {slots.map((e) => { const l = shown.lights.find((x) => x.id === e.target)!; return <PropertyRow key={e.id} label={<span className="fob-dot" style={{ "--track-c": `var(--cat-${l.color + 1})` }}>{e.name}</span>}><Select size="sm" aria-label={`Device of ${e.name}`} invalid={!l.device} value={l.device ?? ""} options={devicesFor(l, shown.lights, cur.id)} onChange={(id: string) => { setValue(e, id || null); }} /></PropertyRow>; })}
        </PropertySection>}
        {own.length > 0 && <PropertySection title="Set here" icon="sliders">
          {own.map((e) => (
            <PropertyRow key={e.id} label={e.name}>
              <span className="cmp-set">
                {e.kind === "text" && <TextInput size="sm" aria-label={e.name} value={String(valueOf(e) ?? "")} maxLength={120} onCommit={(v: string) => { setValue(e, v); }} />}
                {e.kind === "colour" && <div className="fl-swatches" role="radiogroup" aria-label={e.name}>{PAINTS.map((p) => <button key={p.value} type="button" role="radio" aria-checked={valueOf(e) === p.value} aria-label={p.label} title={p.label} className={cx("fl-swatch", valueOf(e) === p.value && "is-on")} style={{ background: colorCss(p.value) }} onClick={() => setValue(e, p.value)} />)}</div>}
                {e.kind === "shown" && <Switch checked={valueOf(e) !== false} aria-label={e.name} onChange={(on: boolean) => setValue(e, on)} />}
                {e.kind === "nested" && <Select size="sm" aria-label={e.name} value={String(valueOf(e) ?? "")} onChange={(id: string) => { setValue(e, id); }}
                  options={Object.values(all).filter((c) => c.type === "composition").map((c) => { const by = holds(c.id, cur.id, all); return { value: c.id, label: c.name, ...(by ? { disabled: true, hint: c.id === cur.id ? "this composition" : "holds this composition" } : {}) }; })} />}
                {back(e)}
              </span>
            </PropertyRow>
          ))}
        </PropertySection>}
        {!own.length && !(flows && slots.length) && <p className="fl-note fob-pad">“{tpl.name}” exposes nothing: this composition is the template as it is.</p>}
      </PropertyList>
      <div className="fob-insp__acts"><Button size="sm" icon="external" onClick={() => open(tpl.id)}>Open the template</Button><Button size="sm" variant="quiet" icon="scissors" onClick={() => { patchComp(cur.id, (c) => ({ id: c.id, name: c.name, type: "composition", objects: shown.objects, lights: shown.lights })); say(`“${cur.name}” is detached from “${tpl.name}”`, { undo: true }); }}>Detach from the template</Button></div>
    </div>
  ) : null;

  // ── Where it is used, the lights, Files ────────────────────────────────────────────────────────────────────────
  const places = cur ? [...heldBy(cur.id, all).map((c) => ({ id: c.id, name: c.name, slate: SLATE[c.type] as { kind: "file"; glyph: "puzzle" | "copy" | "bulb" | "board"; color: number }, what: "Composition" })), ...(PLACES[cur.id] ?? []).map((n) => ({ id: n, name: n, slate: n === "Night drive" || n === "Loading bay" ? ({ kind: "file", glyph: "bulb", color: 11 } as const) : ({ kind: "file", glyph: "board", color: 13 } as const), what: n === "Night drive" || n === "Loading bay" ? "Flow" : "Board" }))] : [];
  const usesPanel = isTpl ? (made.length ? (
    <ul className="fob-uses">{made.map((c) => <li key={c.id}><span className="cmp-thumb"><CompPicture id={c.id} all={all} lights={false} /></span><span className="fob-uses__text"><b>{c.name}</b><small>{flows ? `${resolve(c, all).lights.filter((l) => l.device).length} of ${count(resolve(c, all).lights.length, "device")} set` : "Composition"}</small></span><Button size="sm" variant="quiet" icon="external" label={`Open “${c.name}”`} onClick={() => open(c.id)} /></li>)}</ul>
  ) : <EmptyState icon="puzzle" title="No composition made from it yet" action={<Button size="sm" icon="plus" onClick={() => say("A new composition from this template opens in its own window", { tone: "info" })}>New from this template</Button>} />)
    : places.length ? <ul className="fob-uses">{places.map((p) => <li key={p.id}><AppIcon {...p.slate} size={24} /><span className="fob-uses__text"><b>{p.name}</b><small>{p.what}</small></span><Button size="sm" variant="quiet" icon="external" label={`Open “${p.name}”`} onClick={() => say(`“${p.name}” opens in its own window`, { tone: "info" })} /></li>)}</ul>
    : <EmptyState icon="puzzle" title="Placed nowhere yet">Drag it from Files into a sketch, a board or another composition{flows ? ", or onto a flow’s stage" : ""}.</EmptyState>;
  const lightsPanel = shown.lights.length ? (
    <div className="fob-lights"><ul>
      {shown.lights.map((l) => (
        <li key={l.id} className={cx("fob-light", sel.includes(`${LIGHT}${l.id}`) && "is-selected")} style={{ "--track-c": `var(--cat-${l.color + 1})` }} onClick={(e) => { if (!(e.target as Element).closest("button, input, [role=listbox], [role=option]")) setSel([`${LIGHT}${l.id}`]); }}>
          <span className="fob-light__colour" /><span className="cmp-mini"><LightMark l={l} tag={false} size="100%" /></span>
          <div className="fob-light__text"><b>{l.name}</b><small>{MODEL_NAMES[l.model]} · {isTpl ? "device set in each composition" : (deviceName(l.device) ?? "no device")}</small></div>
        </li>
      ))}
    </ul></div>
  ) : <EmptyState icon="light-fixture" title="No lights yet">{isTpl ? "Each light is a device every composition from this template sets." : "Each light is a track in the flows this composition is placed in."}</EmptyState>;
  const placeFile = (id: string) => {
    const by = cur ? holds(id, cur.id, all) : null;
    if (by) { say(id === cur!.id ? `“${cur!.name}” cannot be placed in itself` : `“${all[id].name}” cannot be placed here: it holds “${cur!.name}”${by !== all[id].name ? ` in “${by}”` : ""}`, { tone: "danger" }); return; }
    const piece = put(`at-${id}-${objects.length}`, id, all, 0, 0, null, host?.shape ?? 1);
    change((d) => (cur ? { ...d, comps: { ...d.comps, [cur.id]: { ...d.comps[cur.id], objects: [...d.comps[cur.id].objects, piece] } } } : { ...d, host: [...d.host, piece] }));
    setSel([piece.id]);
  };
  const filesPanel = (
    <div className="cmp-files">
      <p className="cmp-files__path"><Icon name="folder" size={14} />Harbour film › Compositions</p>
      <ul>
        {Object.values(all).filter((c) => c.type === "composition" && flat(c.id, all)?.box.w).map((c) => {
          const by = cur ? holds(c.id, cur.id, all) : null;
          return (
            <li key={c.id} className={cx("cmp-file", by && "is-off")}>
              <span className="cmp-thumb"><CompPicture id={c.id} all={all} lights={false} /></span>
              <span className="fob-uses__text"><b>{c.name}</b><small>{by ? (c.id === cur?.id ? "This composition" : "Holds this composition") : c.from ? `From “${all[c.from]?.name}”` : "Composition"}</small></span>
              <Button size="sm" onClick={() => placeFile(c.id)}>Place</Button>
            </li>
          );
        })}
      </ul>
    </div>
  );

  // ── The window ─────────────────────────────────────────────────────────────────────────────────────────────────
  const panels: DockPanel[] = [
    ...(follows ? [] : [{ id: "tools", title: "Tools", icon: "brush" as const, slim: true, body: <ToolRail value={draw.tool} onChange={draw.setTool} tools={draw.tools.map((t) => ({ ...t, kbd: keyFor("board", t.id as "select") }))} /> }]),
    { id: "files", title: "Files", icon: "folder", body: filesPanel },
    ...(follows ? [{ id: "set", title: "From “" + tpl!.name + "”", icon: "sliders" as const, body: form }] : [{ id: "props", title: "Properties", icon: "info" as const, body: props }, { id: "layers", title: "Layers", icon: "layers" as const, body: <PropertyList><DrawLayers draw={draw} /></PropertyList> }]),
    ...(isTpl ? [{ id: "exposed", title: "Exposed", icon: "sliders" as const, actions: <small className="fl-st__count">{own.length}{flows && slots.length > 0 && <> · {count(slots.length, "device")}</>}</small>, body: exposedPanel }] : []),
    ...(cur && flows && !follows ? [{ id: "lights", title: "Lights", icon: "light-fixture" as const, actions: <small className="fl-st__count">{shown.lights.length}</small>, body: lightsPanel }] : []),
    ...(cur ? [{ id: "uses", title: isTpl ? "Made from it" : "Placed in", icon: "puzzle" as const, actions: <small className="fl-st__count">{isTpl ? made.length : places.length}</small>, body: usesPanel }] : []),
  ];
  const left: DockLayout["left"] = follows ? { tabs: ["files"], collapsed: true } : { dir: "row", kids: [{ tabs: ["tools"] }, { tabs: ["files"], collapsed: !o.files }], sizes: [1, 1] };
  const layout0: DockLayout = mode === "from" ? { left, right: { dir: "col", kids: [{ tabs: ["set"] }, { tabs: ["uses"] }], sizes: [0.76, 0.24] } }
    : mode === "template" ? { left, right: { dir: "col", kids: [{ tabs: ["props", "layers"] }, { tabs: ["exposed", ...(flows ? ["lights"] : []), "uses"] }], sizes: [0.54, 0.46] } }
    : mode === "composition" ? { left, right: { dir: "col", kids: [{ tabs: ["props", "layers"] }, { tabs: [...(flows ? ["lights"] : []), "uses"] }], sizes: [0.58, 0.42] } }
    : { left, right: { dir: "col", kids: [{ tabs: ["props"] }, { tabs: ["layers"] }], sizes: [0.7, 0.3] } };
  const layout = layouts[mode] ?? layout0;
  const addLight = (model: string) => {
    if (!cur) return;
    const n = cur.lights.length + 1, id = `l${n}-${cur.lights.length}`, b = extent(cur.objects);
    patchComp(cur.id, (c) => ({ ...c, lights: [...c.lights, { id, name: `Light ${n}`, model, device: null, color: n % 8, x: b.x + b.w / 2, y: b.y + b.h / 2, rot: 0 }], ...(c.type === "template" ? { exposed: [...(c.exposed ?? []), { id: `d-${id}`, kind: "device" as const, name: `Light ${n}`, target: id, default: null }] } : {}) }));
    draw.setTool("select"); setSel([`${LIGHT}${id}`]);
  };
  const frameMenu: FrameMenuItem[] = [
    ...(mode === "composition" ? [{ id: "tpl", label: "Make a template of it…", icon: "copy" as const, run: () => { setName(cur!.name.replace(/\s*\d+$/, "") || cur!.name); setAsk("template"); } }, { separator: true as const }] : []),
    ...(mode === "template" ? [{ id: "new", label: "New from this template", icon: "plus" as const, run: () => say("A new composition from this template opens in its own window", { tone: "info" }) }, { separator: true as const }] : []),
    ...(mode === "from" ? [{ id: "tpl", label: "Open the template", icon: "external" as const, run: () => open(tpl!.id) }, { separator: true as const }] : []),
    { id: "dup", label: "Duplicate", icon: "copy", run: () => {} }, { id: "bin", label: "Move to the recycle bin", icon: "trash", danger: true, run: () => {} },
  ];
  const keys = (e: KeyboardEvent) => {
    if ((e.target as Element).closest("input, textarea, [contenteditable]")) return;
    if (e.key === "Delete" || e.key === "Backspace") draw.keys.remove(e);
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
  };
  const box = cur ? extent(shown.objects, flows ? shown.lights : []) : null, pct = (v: number) => `${v * 100}%`;
  const placedCount = objects.filter(isPlaced).length, asked = ask && typeof ask === "object" ? ask.unexpose : null;
  const over = <>
    {box && box.w > 0 && <span className="cmp-extent" style={{ left: pct(box.x), top: pct(box.y), width: pct(box.w), height: pct(box.h) }}><small>{Math.round(box.w * 1000)} × {Math.round(box.h * 1000)} px</small></span>}
    {isTpl && own.map((e) => { const x = draw.objs.find((y) => y.id === e.target); return x ? <i key={e.id} className="cmp-mark" title={`Exposed: ${e.name}`} style={{ left: pct(x.x + x.w), top: pct(x.y) }} /> : null; })}
  </>;
  return (
    <div className={cx("fob-win cmp-win", !tags && "is-untagged")} onKeyDown={keys}>
      <AppFrame slate={host ? host.slate : SLATE[cur!.type]} name={host ? host.name : cur!.name} onRename={(to) => { if (cur) patchComp(cur.id, (c) => ({ ...c, name: to })); }}
        lock={follows ? <Badge icon="copy">From “{tpl!.name}”</Badge> : <LockControl what={host ? host.what : isTpl ? "template" : "composition"} editing by={null} onStop={() => {}} />} saved={<SavedMark state={history.canUndo ? "changed" : "saved"} />}
        tools={<>
          <Button size="sm" variant="quiet" icon="undo" label={tip("Undo", "board", "undo")} disabled={!history.canUndo} onClick={undo} />
          <Button size="sm" variant="quiet" icon="redo" label={tip("Redo", "board", "redo")} disabled={!history.canRedo} onClick={redo} />
          {flows && <Button size="sm" variant={tags ? "secondary" : "quiet"} selected={tags} icon="tag" label="Light labels" onClick={() => setTags(!tags)} />}
          <ZoomButtons view={view} labels={{ out: tip("Zoom out", "board", "zoomOut"), fit: tip("Show everything", "board", "fit"), in: tip("Zoom in", "board", "zoomIn") }} />
        </>}
        action={follows ? <Button size="sm" icon="external" onClick={() => open(tpl!.id)}>Open the template</Button> : cur && flows ? <DropdownMenu size="sm" variant="secondary" icon="plus" label="Add a light" align="end" items={Object.entries(MODEL_NAMES).map(([id, label]) => ({ id, label, icon: "light-fixture" as const }))} onSelect={addLight} /> : undefined}
        menu={frameMenu} second={follows ? undefined : <><DrawOptions draw={draw} /><ToolbarSpacer /><SnapButton draw={draw} /></>}
        dock={{ panels, layout, onLayoutChange: (l) => setLayouts((x) => ({ ...x, [mode]: l })), onReset: () => setLayouts((x) => ({ ...x, [mode]: layout0 })), oneSide: true, zoneSizes: { left: o.files ? 340 : 56, right: mode === "from" ? 360 : 320 } }}
        status={<>
          {cur ? <>{count(shown.objects.filter((x) => x.kind !== "group").length, "drawn object")}{flows && shown.lights.length > 0 && <> · {count(shown.lights.length, "light")}</>}{isTpl && <> · {own.length} exposed · {count(made.length, "composition")} made from it</>}{follows && <> · follows “{tpl!.name}”</>}</>
            : <>{count(placedCount, "composition")} · {count(doc.host.filter((x) => x.kind !== "file" && x.kind !== "group").length, "drawn object")}</>}
          {sel.length > 0 && <> · <strong>{sel.length} selected</strong></>}
        </>}>
        <div className="cmp-mid">
          {paper === PLANE ? (
            <div ref={view.fit} className={cx("bd-view dr-view", stageGround && "cmp-stageground")} data-theme={stageGround ? "dark" : undefined} style={stageGround ? { background: STAGE_INK.paper } : undefined} {...view.props}>
              {stageGround && <span className="bd-grid" aria-hidden="true" style={{ backgroundSize: `${40 * z}px ${40 * z}px`, backgroundPosition: `calc(50% + ${view.view.x}px) calc(50% + ${view.view.y}px)`, "--bd-line": STAGE_INK.grid }} />}
              <div className="bd-zero" style={{ transform: `translate(${view.view.x}px, ${view.view.y}px) scale(${z})`, "--inv": 1 / z }}>
                <DrawObjects draw={draw} />
                <DrawOverlay draw={draw} zoom={z}>{over}</DrawOverlay>
              </div>
              {!objects.length && <div className="bd-empty"><EmptyState icon="puzzle" title="An empty composition">Draw the thing. It has no paper: it is as large as what is drawn.</EmptyState></div>}
              <StencilPicker draw={draw} />
            </div>
          ) : (
            <div className={cx("cmp-paperwrap", host?.kind === "stage" && "is-stage")}>
              <div className="cmp-paperroom">
                <div ref={view.fit} className="sk-fit dr-view" style={{ "--aspect": host!.shape }} {...view.props}>
                  <div className="sk-stage" data-theme={host!.kind === "stage" ? "dark" : undefined} style={{ transform: `translate(${view.view.x}px, ${view.view.y}px) scale(${z})`, "--inv": 1 / z, ...(host!.kind === "stage" ? { background: "#101216" } : {}) }}>
                    <DrawObjects draw={draw} className="sk-surface">{host!.kind === "sketch" && <span className="cmp-photo cmp-photo--3 cmp-under" />}</DrawObjects>
                    <DrawOverlay draw={draw} zoom={z} className="sk-surface" />
                  </div>
                  <StencilPicker draw={draw} />
                </div>
              </div>
              {host?.kind === "stage" && <div className="cmp-tracks" aria-label="The progression’s tracks, a stand-in">
                <div className="cmp-track"><b>Drawing</b><span><i className="is-on" style={{ left: "8%", width: "58%" }}><Icon name="puzzle" size={12} />Car 1</i></span></div>
                <div className="cmp-track"><b>Drawing</b><span><i style={{ left: "0%", width: "100%" }}><Icon name="puzzle" size={12} />Harbour office, floor plan</i></span></div>
                <div className="cmp-track"><b>Photos</b><span><i className="is-photo" style={{ left: "0%", width: "46%" }}>Pier, wide</i><i className="is-photo" style={{ left: "46%", width: "54%" }}>Ferry ramp</i></span></div>
              </div>}
            </div>
          )}
          {said && <div className="fob-toast"><Toast tone={said.tone ?? "success"} action={said.undo ? { label: "Undo", onClick: () => { undo(); setSaid(null); } } : undefined} onDismiss={() => setSaid(null)}>{said.text}</Toast></div>}
        </div>
      </AppFrame>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} onSelect={(id) => { setMenu(null); menu.items.forEach((i) => { if ("id" in i && i.id === id) i.run(); }); }} style={{ position: "fixed", left: menu.x, top: menu.y }} />}
      {o.menu && !menu && !said && one && isPlaced(one) && <StartMenu items={placedMenu(one)} onRun={(run) => run()} />}
      {ask === "make" && (
        <Dialog title="Make a composition of it" onClose={() => setAsk(null)} footer={<><Button variant="quiet" onClick={() => setAsk(null)}>Cancel</Button><Button variant="primary" disabled={!name.trim()} onClick={() => make(name.trim())}>Make</Button></>}>
          <div className="fob-dlg">
            <label className="hw-ctl"><small>Name</small><TextInput value={name} maxLength={120} onInput={(e) => setName(e.currentTarget.value)} /></label>
            <p className="fl-note">{count(selParts.length, "drawing")}{selLights.length > 0 && <> and {count(selLights.length, "light")}</>} leave this {host?.what ?? "composition"} and become a composition, which takes their place here. From then on they are changed in the composition, for every place it stands.</p>
          </div>
        </Dialog>
      )}
      {ask === "template" && cur && (
        <Dialog title="Make a template of it" onClose={() => setAsk(null)} footer={<><Button variant="quiet" onClick={() => setAsk(null)}>Cancel</Button><Button variant="primary" disabled={!name.trim()} onClick={() => makeTemplate(name.trim())}>Make</Button></>}>
          <div className="fob-dlg">
            <label className="hw-ctl"><small>Name of the template</small><TextInput value={name} maxLength={120} onInput={(e) => setName(e.currentTarget.value)} /></label>
            <p className="fl-note">The drawing{cur.lights.length > 0 && flows ? ` and the ${count(cur.lights.length, "light")}` : ""} go to the template. “{cur.name}” stays where it is placed, is made from the template from then on{cur.lights.length > 0 && flows ? " and keeps its devices" : ""}; its drawing is changed in the template.</p>
          </div>
        </Dialog>
      )}
      {asked && (
        <Confirm title={`Stop exposing “${asked.name}”?`} confirmLabel="Stop exposing" danger onConfirm={() => unexpose(asked)} onCancel={() => setAsk(null)}
          message={<>
            {count(setting(asked).length, "composition")} {setting(asked).length === 1 ? "sets" : "set"} it:
            <ul className="fob-asklist">{setting(asked).map((c) => <li key={c.id}><AppIcon {...SLATE.composition} size={16} /><b>{c.name}</b>{fmt(asked, c.set![asked.id], all)}</li>)}</ul>
            They show the template’s {fmt(asked, asked.default, all)} from then on.
          </>} />
      )}
    </div>
  );
}

/** The placed composition's menu, open as a frame begins: where a right click would open it. */
function StartMenu({ items, onRun }: { items: DrawMenuEntry[]; onRun: (run: () => void) => void }) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return <ContextMenu x={560} y={250} items={items.filter((i, n) => !("separator" in i && n === items.length - 1))} onClose={() => setOpen(false)} onSelect={(id) => { setOpen(false); items.forEach((i) => { if ("id" in i && i.id === id) onRun(i.run); }); }} style={{ position: "fixed", left: 560, top: 250 }} />;
}

/** A frame's component for a window with these options. */
export const win = (o: WinOpts) => () => <Win {...o} />;
