// What five apps do today (their toolbar, second bar, panel rows and ⋯ menu, read from `apps/studio/src/apps/` and
// `ext/flows/FlowsApp.tsx` on 2026-12-29), sorted into menus: File · Edit · View · the app's own · Go · Panels. Keys come
// from the Studio's shortcut table. Nothing here does anything but change what the prototype shows.
import type { ComponentChildren } from "preact";
import { Button, PropertyList, PropertyRow, PropertySection, Segmented, SidebarNav, Switch, ToolRail, type DockLayout, type IconName } from "@openclapper/design";
import { keyFor } from "@studio/shortcuts";
import { typeLabel, typeLook } from "../fixtures/looks";
import { FilesMock, FlowMock, PhotoMock, ScriptMock, TimelineMock } from "./mock";
import type { Entry, Item, TopMenu } from "./tree";

export type State = Record<string, string | boolean>;
export interface Ctx { s: State; set: (key: string, value: string | boolean) => void; did: (what: string) => void }
/** Something the bar can show as a button: listed under View › Toolbar with a check mark. */
export interface Tool { id: string; label: string; /** The menu it is found in: its heading in View › Toolbar. */ menu: string; /** Ticked from the start. */ on?: boolean; /** After the gap, at the right. */ end?: boolean; draw: (c: Ctx) => ComponentChildren }
export interface Panel { id: string; title: string; icon: IconName; slim?: boolean; body: (c: Ctx) => ComponentChildren }
export interface AppMenu extends TopMenu { /** One of the app's own, between View and Go. */ own?: boolean }
export interface AppDef {
  id: string; name: string; glyph: IconName; color: number;
  /** The open file; without one the title bar has the app's striped slate and name. */
  file?: { name: string; glyph: IconName };
  /** The three that are always in the bar, when the app has them. */
  lock?: string; saved?: boolean; search?: string;
  init: State;
  menus: (c: Ctx) => AppMenu[];
  tools: Tool[];
  panels: Panel[]; layout: DockLayout; zoneSizes?: Partial<Record<"left" | "right" | "top" | "bottom", number>>;
  middle: (c: Ctx) => ComponentChildren;
  status: (c: Ctx) => ComponentChildren;
}

const SEP: Entry = { sep: true };
/** The builders of one menu's entries, bound to the window's state. */
const make = (c: Ctx) => ({
  a: (id: string, label: string, icon?: IconName, kbd?: string, more?: Partial<Item>): Item => ({ id, label, icon, kbd, run: () => c.did(label), ...more }),
  // A check mark takes the place of an icon, so an entry that has one has no icon: `_icon` is what its button in the bar has.
  chk: (key: string, label: string, _icon?: IconName, kbd?: string, more?: Partial<Item>): Item => ({ id: key, label, kbd, checked: !!c.s[key], run: () => c.set(key, !c.s[key]), ...more }),
  radio: (key: string, opts: [value: string, label: string, kbd?: string][]): Item[] => opts.map(([v, label, kbd]) => ({ id: `${key}.${v}`, label, kbd, radio: true, checked: c.s[key] === v, run: () => c.set(key, v) })),
  sub: (id: string, label: string, sub: Entry[], icon?: IconName, more?: Partial<Item>): Item => ({ id, label, icon, sub, ...more }),
});
const CLOSE = (c: Ctx): Item => make(c).a("close", "Close window", "close", keyFor("wm", "close"));
/** Rename, Duplicate and the recycle bin: every file's, always in the same place. */
const fileOps = (c: Ctx, more: Entry[] = []): Entry[] => { const { a } = make(c); return [a("rename", "Rename", "edit", undefined, { run: () => c.set("renaming", true) }), a("dup", "Duplicate", "copy"), ...more, SEP, a("bin", "Move to the recycle bin", "trash", undefined, { danger: true }), SEP, CLOSE(c)]; };

// The bar's buttons, as the apps draw them today.
const btn = (id: string, label: string, icon: IconName, menu: string, more: { on?: boolean; end?: boolean; kbd?: string; text?: string; primary?: boolean; off?: (c: Ctx) => boolean } = {}): Tool => ({
  id, label, menu, on: more.on, end: more.end,
  draw: (c) => more.text
    ? <Button size="sm" variant={more.primary ? "primary" : "secondary"} icon={icon} title={more.kbd ? `${label} (${more.kbd})` : undefined} disabled={more.off?.(c)} onClick={() => c.did(label)}>{more.text}</Button>
    : <Button size="sm" variant="quiet" icon={icon} label={more.kbd ? `${label} (${more.kbd})` : label} disabled={more.off?.(c)} onClick={() => c.did(label)} />,
});
const tog = (key: string, label: string, icon: IconName, menu: string, more: { on?: boolean; end?: boolean; text?: boolean } = {}): Tool => ({
  id: key, label, menu, on: more.on, end: more.end,
  draw: (c) => (more.text
    ? <Button size="sm" variant="quiet" icon={icon} selected={!!c.s[key]} onClick={() => c.set(key, !c.s[key])}>{label}</Button>
    : <Button size="sm" variant="quiet" icon={icon} selected={!!c.s[key]} label={label} onClick={() => c.set(key, !c.s[key])} />),
});
const seg = (key: string, label: string, menu: string, options: { value: string; label?: string; icon?: IconName; title?: string }[], more: { on?: boolean; end?: boolean } = {}): Tool => ({
  id: key, label, menu, on: more.on, end: more.end, draw: (c) => <Segmented label={label} value={String(c.s[key])} onChange={(v) => c.set(key, v)} options={options} />,
});
const undoRedo = (scope: "tracks" | "script" | "flows" | "framing", off?: (c: Ctx) => boolean): Tool[] => [
  btn("undo", "Undo", "undo", "Edit", { on: true, kbd: keyFor(scope, "undo"), off }), btn("redo", "Redo", "redo", "Edit", { on: true, kbd: keyFor(scope, "redo"), off }),
];
const fill = (text: string) => <div className="mn-fill">{text}</div>;
const facts = (title: string, icon: IconName, rows: [string, string][]) => <PropertyList><PropertySection title={title} icon={icon}>{rows.map(([l, v]) => <PropertyRow key={l} label={l} value={v} />)}</PropertySection></PropertyList>;

// ───────────────────────────── Files ─────────────────────────────

const OWN_TYPES = [["folder"], ["shot", "set", "location"], ["sketch", "composition", "template", "board"], ["shotlist", "timeline", "script", "flow"]];
const MADE = ["scene", "character", "extra", "prop", "vehicle", "costume", "makeup", "animal", "sound", "effect", "dressing"];
/** New, nested: the types one makes oneself in groups, what a breakdown makes one step further in. `flat`: today's one list with a heading. */
export function newEntries(c: Ctx, flat = false): Entry[] {
  const { a, sub } = make(c), one = (t: string) => a(`new.${t}`, typeLabel(t), typeLook(t).studio, t === "folder" ? keyFor("files", "newFolder") : undefined, { run: () => c.did(`New ${typeLabel(t).toLowerCase()}`) });
  if (flat) return [...OWN_TYPES.flat().map(one), { heading: "Breakdown" }, ...MADE.map(one)];
  return [...OWN_TYPES.flatMap((g, i) => [...(i ? [SEP] : []), ...g.map(one)]), SEP, sub("new.breakdown", "Breakdown", MADE.map(one), "script")];
}
const QUICK: [string, string, IconName][] = [["photos", "Photos", "image"], ["shots", "Shots", "slate"], ["sets", "Sets", "home"], ["locations", "Locations", "location"], ["sketches", "Sketches", "brush"], ["boards", "Boards", "board"], ["timelines", "Timelines", "timeline"]];

const FILES: AppDef = {
  id: "files", name: "Files", glyph: "folder", color: 5, search: "Search", init: { view: "list", group: "none", coll: "stack", q: "" },
  menus: (c) => {
    const { a, radio, sub } = make(c);
    return [
      { id: "file", label: "File", entries: [
        sub("new", "New", newEntries(c, !!c.s.newFlat), "plus"), a("import", "Import photos or a script…", "upload"), SEP,
        a("open", "Open", "external", keyFor("files", "open")), a("window", "Open in a new window", "window", keyFor("files", "newWindow")), SEP,
        a("rename", "Rename", "edit", keyFor("files", "rename")), a("dup", "Duplicate", "copy"), a("move", "Move to…", "folder"), a("short", "New shortcut on the desktop", "shortcut"), a("pin", "Pin to the taskbar", "pin"), a("orig", "Download the original", "download", undefined, { disabled: true }), SEP,
        a("bin", "Move to the recycle bin", "trash", keyFor("files", "remove"), { danger: true }), SEP, CLOSE(c),
      ] },
      { id: "edit", label: "Edit", entries: [a("all", "Select everything listed", undefined, keyFor("files", "all")), SEP, a("group", "Group into a collection…", "layers"), a("addto", "Add to collection…", "plus"), a("out", "Remove from the collection", "arrow-up", undefined, { disabled: true })] },
      { id: "view", label: "View", entries: [
        ...radio("view", [["list", "List"], ["cards", "Cards"], ["lanes", "Lanes"], ["map", "Map"]]), SEP,
        sub("groupby", "Group by", radio("group", [["none", "Nothing"], ["type", "Type"], ["day", "Day taken"], ["location", "Location"]]), "rows"),
        sub("colls", "Collections", radio("coll", [["stack", "As one card"], ["spread", "Spread out"]]), "layers"),
        a("filter", "Filter…", "filter"),
      ] },
      { id: "go", label: "Go", entries: [a("up", "Up to the folder above", "arrow-up", keyFor("files", "parent")), a("search", "Search", "search", keyFor("files", "search")), SEP, { heading: "Quick access" }, ...QUICK.map(([id, label, icon]) => a(`go.${id}`, label, icon)), SEP, a("go.bin", "Recycle bin", "trash")] },
    ];
  },
  tools: [
    btn("up", "Up to the folder above", "arrow-up", "Go", { kbd: keyFor("files", "parent") }),
    btn("filter", "Filter", "filter", "View", { on: true, text: "Filter" }),
    btn("all", "Select everything listed", "check", "Edit", { kbd: keyFor("files", "all") }),
    btn("rename", "Rename", "edit", "File", { kbd: keyFor("files", "rename") }), btn("dup", "Duplicate", "copy", "File"), btn("bin", "Move to the recycle bin", "trash", "File", { kbd: keyFor("files", "remove") }),
    seg("group", "Group by", "View", [{ value: "none", label: "No groups" }, { value: "type", label: "By type" }], { end: true }),
    seg("coll", "Collections", "View", [{ value: "stack", icon: "layers", title: "Collections as one card" }, { value: "spread", icon: "image", title: "Collections spread out" }], { on: true, end: true }),
    seg("view", "View", "View", [{ value: "list", icon: "list", title: "List" }, { value: "cards", icon: "grid", title: "Cards" }, { value: "lanes", icon: "columns", title: "Lanes" }, { value: "map", icon: "map", title: "Map" }], { on: true, end: true }),
    btn("import", "Import", "upload", "File", { on: true, end: true, text: "Import" }),
    { id: "new", label: "New", menu: "File", on: true, end: true, draw: () => null /* drawn by the window: it opens File › New */ },
  ],
  panels: [
    { id: "nav", title: "Folders", icon: "folder", body: () => <SidebarNav value="harbour" sections={[{ label: "Quick access", items: QUICK.slice(0, 4).map(([id, label, icon]) => ({ id, label, icon })) }, { label: "Folders", items: [{ id: "harbour", label: "Harbour", icon: "folder" }, { id: "roof", label: "Rooftops", icon: "folder" }, { id: "desk", label: "Desktop", icon: "desktop" }] }]} /> },
    { id: "info", title: "Properties", icon: "info", body: () => facts("Harbour", "folder", [["Holds", "6 files"], ["Changed", "28 Dec 2026"]]) },
  ],
  layout: { left: { tabs: ["nav"] }, right: { tabs: ["info"] } }, zoneSizes: { left: 190, right: 220 },
  middle: (c) => <FilesMock view={String(c.s.view)} q={String(c.s.q)} />, status: () => <>6 files · <strong>1 selected</strong></>,
};

// ───────────────────────────── Photo ─────────────────────────────

const framing = (c: Ctx) => c.s.mode === "framing";
const PHOTO: AppDef = {
  id: "photo", name: "Photo", glyph: "image", color: 4, file: { name: "Pier, wide", glyph: "image" }, saved: true, init: { mode: "photo", shown: "outline", compare: false },
  menus: (c) => {
    const { a, chk, radio, sub } = make(c), off = { disabled: !framing(c) };
    return [
      { id: "file", label: "File", entries: [a("sketch", "Make a sketch", "brush"), a("orig", "Download the original", "download"), SEP, a("rename", "Rename", "edit", undefined, { run: () => c.set("renaming", true) }), SEP, CLOSE(c)] },
      { id: "edit", label: "Edit", entries: [a("undo", "Undo", "undo", keyFor("framing", "undo"), off), a("redo", "Redo", "redo", keyFor("framing", "redo"), off)] },
      { id: "view", label: "View", entries: [
        ...radio("mode", [["photo", "Photo"], ["framing", "Framing", keyFor("photo", "framing")]]), SEP,
        a("zin", "Zoom in", "zoom-in", keyFor("photo", "zoomIn")), a("zout", "Zoom out", "zoom-out", keyFor("photo", "zoomOut")), a("fit", "Fit the photo", "collapse", keyFor("photo", "fit")), a("full", "100 %", "expand", keyFor("photo", "full")), SEP,
        sub("shown", "Frames shown as", radio("shown", [["outline", "Outline"], ["mask", "Mask"], ["crop", "Crop"], ["full", "Full"]]), "frame", off),
        chk("compare", "Compare", "columns", keyFor("framing", "compare"), off),
      ] },
      { id: "frame", label: "Frame", own: true, entries: [
        sub("frame.new", "New frame", [a("frame.rect", "Draw a rectangle", "square", keyFor("framing", "rect")), SEP, { heading: "Optics presets" }, a("frame.p1", "Alexa 35 · 32 mm"), a("frame.p2", "Alexa 35 · 50 mm"), a("frame.p3", "FX3 · 35 mm")], "plus", off),
        a("frame.dup", "Duplicate", "copy", keyFor("framing", "duplicate"), off), a("frame.rename", "Rename", "edit", keyFor("framing", "rename"), off), a("frame.del", "Delete", "trash", undefined, { ...off, danger: true }),
      ] },
      { id: "go", label: "Go", entries: [a("prev", "Previous photo", "chevron-left", keyFor("photo", "prev")), a("next", "Next photo", "chevron-right", keyFor("photo", "next"))] },
    ];
  },
  tools: [
    btn("prev", "Previous photo", "chevron-left", "Go", { on: true, kbd: keyFor("photo", "prev") }), btn("next", "Next photo", "chevron-right", "Go", { on: true, kbd: keyFor("photo", "next") }),
    btn("zout", "Zoom out", "minus", "View", { on: true, kbd: keyFor("photo", "zoomOut") }), btn("fit", "Fit the photo", "collapse", "View", { on: true, kbd: keyFor("photo", "fit") }), btn("zin", "Zoom in", "plus", "View", { on: true, kbd: keyFor("photo", "zoomIn") }), btn("full", "100 %", "expand", "View", { kbd: keyFor("photo", "full") }),
    ...undoRedo("framing", (c) => !framing(c)).map((t) => ({ ...t, on: false })),
    tog("compare", "Compare", "columns", "View", { text: true }),
    btn("orig", "Download the original", "download", "File"),
    seg("mode", "Mode", "View", [{ value: "photo", label: "Photo", icon: "image" }, { value: "framing", label: "Framing", icon: "frame" }], { on: true, end: true }),
    btn("sketch", "Make a sketch", "brush", "File", { on: true, end: true, text: "Make a sketch" }),
  ],
  panels: [
    { id: "frames", title: "Frames", icon: "frame", body: (c) => (framing(c) ? facts("Frames", "frame", [["Alexa 35 · 32 mm", "1.85:1"], ["FX3 · 35 mm", "16:9"]]) : fill("Frames show in Framing.")) },
    { id: "facts", title: "Properties", icon: "info", body: () => facts("Photo", "image", [["Taken", "10 Nov 2026, 21:04"], ["Camera", "Pixel 8"], ["Size", "4080 × 3072"]]) },
  ],
  layout: { right: { dir: "col", kids: [{ tabs: ["frames"] }, { tabs: ["facts"] }] } }, zoneSizes: { right: 250 },
  middle: (c) => <PhotoMock framing={framing(c)} shown={String(c.s.shown)} />, status: (c) => <>1 of 3 · in “Pier at night”{framing(c) ? " · 2 frames" : ""}</>,
};

// ───────────────────────────── Timeline ─────────────────────────────

const LENGTHS = ["1", "2", "3", "5"];
const TIMELINE: AppDef = {
  id: "timeline", name: "Timeline", glyph: "timeline", color: 6, file: { name: "First cut", glyph: "timeline" }, lock: "timeline", saved: true, init: { stage: "master", together: true, snap: true, loop: false, clip: "3" },
  menus: (c) => {
    const { a, chk, radio, sub } = make(c);
    return [
      { id: "file", label: "File", entries: [a("master", "Open the master timeline", "film"), SEP, ...fileOps(c)] },
      { id: "edit", label: "Edit", entries: [
        a("undo", "Undo", "undo", keyFor("tracks", "undo")), a("redo", "Redo", "redo", keyFor("tracks", "redo")), SEP,
        a("cut", "Cut", "scissors", keyFor("tracks", "cut")), a("copy", "Copy", "copy", keyFor("tracks", "copy")), a("paste", "Paste at the playhead", "clipboard", keyFor("tracks", "paste")), a("clip.dup", "Duplicate the clips", "copy", keyFor("tracks", "duplicate")), a("del", "Delete", "trash", keyFor("tracks", "remove")), SEP,
        a("all", "Select every clip", undefined, keyFor("tracks", "all")),
      ] },
      { id: "view", label: "View", entries: [
        sub("stage", "Stage", radio("stage", [["source", "Source"], ["both", "Both"], ["master", "Master"]]), "slideshow"), SEP,
        a("szin", "Zoom the stage in", "zoom-in"), a("szout", "Zoom the stage out", "zoom-out"), a("sfit", "Fit the stage", "collapse"), SEP,
        a("fitw", "Fit everything into the width", "arrows-horizontal"),
      ] },
      { id: "clip", label: "Clip", own: true, entries: [
        a("split", "Split at the playhead", "scissors", keyFor("tracks", "split")), a("hole", "Placeholder", "hourglass", keyFor("tracks", "placeholder")), a("chapter", "A chapter starts here", "bookmark", keyFor("tracks", "chapter")), SEP,
        sub("order", "Order", [a("fwd", "Bring forward", "arrow-up", keyFor("tracks", "forward")), a("bwd", "Send backward", "arrow-down", keyFor("tracks", "backward")), a("front", "Bring to the front", undefined, keyFor("tracks", "front")), a("back", "Send to the back", undefined, keyFor("tracks", "back"))]), SEP,
        chk("together", "Keep together", "link"), chk("snap", "Snap", "crosshair"),
        sub("length", "Length of new clips", [...radio("clip", LENGTHS.map((n): [string, string] => [n, `${n} s`])), SEP, a("length.other", "Other…")], "clock"),
      ] },
      { id: "play", label: "Playback", own: true, entries: [
        a("play", "Play or pause", "play", keyFor("tracks", "play")), a("start", "To the start", "skip-back", keyFor("tracks", "start")), a("end", "To the end", "skip-forward", keyFor("tracks", "end")), SEP,
        a("pedge", "To the edge before", undefined, keyFor("tracks", "prevEdge")), a("nedge", "To the next edge", undefined, keyFor("tracks", "nextEdge")), a("pkey", "To the keyframe before", undefined, keyFor("tracks", "prevKey")), a("nkey", "To the next keyframe", undefined, keyFor("tracks", "nextKey")), SEP,
        chk("loop", "Loop", "repeat"),
      ] },
    ];
  },
  tools: [
    ...undoRedo("tracks"),
    btn("szout", "Zoom the stage out", "minus", "View", { on: true }), btn("sfit", "Fit the stage", "collapse", "View", { on: true }), btn("szin", "Zoom the stage in", "plus", "View", { on: true }),
    btn("split", "Split at the playhead", "scissors", "Clip", { kbd: keyFor("tracks", "split") }), btn("hole", "Placeholder", "hourglass", "Clip", { kbd: keyFor("tracks", "placeholder") }), btn("chapter", "A chapter starts here", "bookmark", "Clip", { kbd: keyFor("tracks", "chapter") }),
    tog("together", "Keep together", "link", "Clip"), tog("snap", "Snap", "crosshair", "Clip"),
    btn("play", "Play or pause", "play", "Playback", { kbd: keyFor("tracks", "play") }), tog("loop", "Loop", "repeat", "Playback"),
    btn("dup", "Duplicate", "copy", "File"),
    seg("stage", "Stage", "View", [{ value: "source", label: "Source" }, { value: "both", label: "Both" }, { value: "master", label: "Master" }], { on: true, end: true }),
    btn("master", "Open the master timeline", "film", "File", { on: true, end: true, text: "No. 2 in the master" }),
  ],
  panels: [
    { id: "tools", title: "Tools", icon: "brush", slim: true, body: () => <ToolRail value="select" tools={[{ id: "select", icon: "cursor", label: "Move" }, { id: "pen", icon: "pencil", label: "Pen" }, { id: "rect", icon: "square", label: "Rectangle" }, { id: "text", icon: "text", label: "Text" }]} /> },
    { id: "files", title: "Files", icon: "folder", body: () => fill("The docked Files panel") },
    { id: "used", title: "In use", icon: "files", body: () => fill("What the clips show") },
    { id: "chapters", title: "Chapters", icon: "bookmark", body: () => fill("Arrival · The ramp") },
    { id: "props", title: "Properties", icon: "info", body: () => facts("Clip", "film", [["Shows", "Pier, wide"], ["Starts", "0:03.0"], ["Lasts", "3.0 s"]]) },
    { id: "tracks", title: "Tracks", icon: "film", body: () => <TimelineMock part="tracks" /> },
  ],
  layout: { left: { dir: "row", kids: [{ tabs: ["tools"] }, { tabs: ["files", "used", "chapters"], collapsed: true }] }, right: { tabs: ["props"] }, bottom: { tabs: ["tracks"] } }, zoneSizes: { right: 230, bottom: 170 },
  middle: (c) => <TimelineMock part="stage" stage={String(c.s.stage)} />, status: () => <>12 clips · 0:41.5 · <strong>1 selected</strong></>,
};

// ───────────────────────────── Script ─────────────────────────────

const ELEMENTS: [string, string][] = [["toScene", "Scene heading"], ["toAction", "Action"], ["toCharacter", "Character"], ["toParenthetical", "Parenthetical"], ["toDialogue", "Dialogue"], ["toTransition", "Transition"], ["toShot", "Shot"], ["toSection", "Section"], ["toSynopsis", "Synopsis"], ["toNote", "Note"]];
const TAGS: [string, string][] = [["tagCharacter", "character"], ["tagExtra", "extra"], ["tagProp", "prop"], ["tagVehicle", "vehicle"], ["tagCostume", "costume"], ["tagMakeup", "makeup"], ["tagAnimal", "animal"], ["tagSound", "sound"], ["tagEffect", "effect"], ["tagDressing", "dressing"]];
type ScriptKey = Parameters<typeof keyFor<"script">>[1];
const SCRIPT: AppDef = {
  id: "script", name: "Script", glyph: "script", color: 14, file: { name: "Night ferry", glyph: "script" }, lock: "script", saved: true, search: "Find", init: { paper: "white", element: "toAction", numbers: false, q: "" },
  menus: (c) => {
    const { a, chk, radio, sub } = make(c);
    return [
      { id: "file", label: "File", entries: [a("title", "Title page…", "file-text"), a("checkpoint", "Set a checkpoint", "flag", keyFor("script", "checkpoint")), a("save", "Save now", "save", keyFor("script", "save")), SEP, ...fileOps(c)] },
      { id: "edit", label: "Edit", entries: [a("undo", "Undo", "undo", keyFor("script", "undo")), a("redo", "Redo", "redo", keyFor("script", "redo")), SEP, a("find", "Find", "search", keyFor("script", "find")), a("findnext", "Next match", undefined, keyFor("script", "findNext"))] },
      { id: "view", label: "View", entries: [sub("paper", "Paper", radio("paper", [["white", "White always"], ["theme", "Follow the theme"]]), "file")] },
      { id: "format", label: "Format", own: true, entries: [
        sub("element", "Element", radio("element", ELEMENTS.map(([k, label]): [string, string, string] => [k, label, keyFor("script", k as ScriptKey)])), "text"),
        sub("tag", "Tag as", TAGS.map(([k, t]) => a(k, typeLabel(t), typeLook(t).studio, keyFor("script", k as ScriptKey))), "tag"),
        a("tagopen", "What the tag stands for", undefined, keyFor("script", "tagOpen")), SEP,
        chk("numbers", "Lock the scene numbers", "lock"),
      ] },
      { id: "go", label: "Go", entries: [a("prev", "To the scene before", "arrow-up", keyFor("script", "prevScene")), a("next", "To the next scene", "arrow-down", keyFor("script", "nextScene"))] },
    ];
  },
  tools: [
    ...undoRedo("script"),
    { id: "element", label: "Element", menu: "Format", on: true, draw: (c) => <Segmented label="Element" value={String(c.s.element)} onChange={(v) => c.set("element", v)} options={ELEMENTS.slice(0, 5).map(([value, label]) => ({ value, label }))} /> },
    tog("numbers", "Lock the scene numbers", "lock", "Format"),
    btn("title", "Title page", "file-text", "File"), btn("prev", "To the scene before", "arrow-up", "Go", { kbd: keyFor("script", "prevScene") }), btn("next", "To the next scene", "arrow-down", "Go", { kbd: keyFor("script", "nextScene") }),
    btn("checkpoint", "Set a checkpoint", "flag", "File", { on: true, end: true, text: "Set a checkpoint", primary: true, kbd: keyFor("script", "checkpoint") }),
  ],
  panels: [
    { id: "scenes", title: "Scenes", icon: "scene", body: () => <SidebarNav value="2" sections={[{ items: [{ id: "1", label: "1 · EXT. HARBOUR – NIGHT" }, { id: "2", label: "2 · INT. FERRY – NIGHT" }, { id: "3", label: "3 · EXT. RAMP – DAWN" }] }]} /> },
    { id: "checkpoints", title: "Checkpoints", icon: "flag", body: () => fill("Second draft · 27 Dec") },
    { id: "elements", title: "Elements", icon: "tag", body: () => fill("Characters, props and the rest, by tag") },
    { id: "props", title: "Properties", icon: "info", body: () => facts("Script", "script", [["Scenes", "3"], ["Pages", "2 4/8"]]) },
  ],
  layout: { left: { tabs: ["scenes", "checkpoints"] }, right: { tabs: ["elements", "props"], active: "props" } }, zoneSizes: { left: 230, right: 220 },
  middle: (c) => <ScriptMock paper={String(c.s.paper)} q={String(c.s.q)} />, status: () => <>3 scenes · 412 words</>,
};

// ───────────────────────────── Flows ─────────────────────────────

// The view switches of a flow and the steps of its intensity snap, as `packages/ext-flows/src/look.ts` and `edit.ts` have them.
const VIEW_LABELS = { graph: "Intensity graph", fill: "Light colour", labels: "Value labels", badges: "Effect and power badges", tags: "Light labels on the stage", tagsSelected: "Those of a composition only while it is selected" };
const LEVEL_STEPS = [1, 5, 10];
const VIEW_KEYS = Object.keys(VIEW_LABELS) as (keyof typeof VIEW_LABELS)[];
const FLOWS: AppDef = {
  id: "flows", name: "Flows", glyph: "bulb", color: 11, file: { name: "Car chase, night", glyph: "bulb" }, lock: "flow", saved: true,
  init: { click: "select", live: true, passive: false, stage: true, loop: false, kf: "m", step: "5", focus: "none", fill: true, badges: true, tags: true, graph: false, labels: false, tagsSelected: false },
  menus: (c) => {
    const { a, chk, radio, sub } = make(c);
    return [
      { id: "file", label: "File", entries: fileOps(c) },
      { id: "edit", label: "Edit", entries: [
        a("undo", "Undo", "undo", keyFor("flows", "undo")), a("redo", "Redo", "redo", keyFor("flows", "redo")), SEP,
        a("all", "Select every keyframe and marker", undefined, keyFor("flows", "all")), a("marker", "Marker at the playhead", "bookmark", keyFor("flows", "marker")), SEP,
        sub("click", "A click on a lane", radio("click", [["select", "Selects", keyFor("flows", "selectMode")], ["insert", "Adds a keyframe", keyFor("flows", "insertMode")]]), "cursor"),
        sub("step", "Intensity snaps to", radio("step", LEVEL_STEPS.map((n): [string, string] => [String(n), `${n} %`])), "crosshair"),
      ] },
      { id: "view", label: "View", entries: [
        chk("stage", "Stage", "frame", keyFor("flows", "stageToggle")), SEP,
        ...VIEW_KEYS.map((k) => chk(k, VIEW_LABELS[k], undefined, undefined, { disabled: k === "tagsSelected" && !c.s.tags })), SEP,
        sub("kf", "Keyframes", radio("kf", [["s", "Small"], ["m", "Medium"], ["l", "Large"]])),
        sub("tracks", "Tracks", [a("wider", "Wider", "plus"), a("narrower", "Narrower", "minus"), a("fitw", "Fit width", "arrows-horizontal"), SEP, a("taller", "Taller", "plus"), a("lower", "Lower", "minus"), a("fith", "Fit height", "arrows-vertical")]),
        sub("focus", "Focus", radio("focus", [["none", "Both"], ["time", "Time"], ["level", "Intensity"]])),
        a("customize", "Customize the lanes…", "sliders"),
      ] },
      { id: "lights", label: "Lights", own: true, entries: [chk("live", "Live", "wifi"), chk("passive", "Passive", "moon"), a("drive", "Drive from here", "bulb"), SEP, a("reconnect", "Reconnect all devices", "refresh"), a("groups", "Light groups…", "group")] },
      { id: "play", label: "Playback", own: true, entries: [a("play", "Play from the playhead", "play", keyFor("flows", "play")), a("stop", "Stop here", "stop", keyFor("flows", "stopHere")), a("start", "To the start", "skip-back"), chk("loop", "Loop", "repeat"), SEP, a("run", "Run on device", "mobile"), a("runhere", "Run on the device from the playhead", "skip-forward")] },
    ];
  },
  tools: [
    ...undoRedo("flows"),
    seg("click", "A click on a lane", "Edit", [{ value: "select", icon: "cursor", title: "Selects" }, { value: "insert", icon: "plus", title: "Adds a keyframe" }], { on: true }),
    { id: "live", label: "Live", menu: "Lights", on: true, draw: (c) => <Switch checked={!!c.s.live} onChange={(on) => c.set("live", on)}>Live</Switch> },
    tog("passive", "Passive", "moon", "Lights", { on: true }),
    btn("reconnect", "Reconnect all devices", "refresh", "Lights"), btn("groups", "Light groups", "group", "Lights"), btn("marker", "Marker at the playhead", "bookmark", "Edit", { kbd: keyFor("flows", "marker") }),
    tog("loop", "Loop", "repeat", "Playback"), btn("customize", "Customize the lanes", "sliders", "View"),
    tog("stage", "Stage", "frame", "View", { on: true, end: true }),
    btn("start", "To the start", "skip-back", "Playback", { on: true, end: true }),
    btn("run", "Run on device", "mobile", "Playback", { on: true, end: true, text: "Run on device" }),
    btn("runhere", "Run on the device from the playhead", "skip-forward", "Playback", { end: true }),
    btn("play", "Play from the playhead", "play", "Playback", { on: true, end: true, text: "Play", primary: true, kbd: keyFor("flows", "play") }),
  ],
  panels: [
    { id: "place", title: "Place a light", icon: "light-fixture", body: () => fill("Lights to place on the stage") },
    { id: "files", title: "Files", icon: "folder", body: () => fill("The docked Files panel") },
    { id: "layers", title: "Layers", icon: "layers", body: () => fill("What is drawn on the stage") },
    { id: "properties", title: "Properties", icon: "info", body: () => facts("Flow", "bulb", [["Length", "0:24.0"], ["Tracks", "4"], ["Loop", "No"]]) },
  ],
  layout: { left: { tabs: ["files", "place", "layers"], collapsed: true }, right: { tabs: ["properties"] } }, zoneSizes: { right: 220 },
  middle: (c) => <FlowMock stage={!!c.s.stage} graph={!!c.s.graph} fill={!!c.s.fill} />, status: (c) => <>4 tracks · 0:24.0{c.s.live ? " · Live" : ""}</>,
};

export const APPS: Record<string, AppDef> = { files: FILES, photo: PHOTO, timeline: TIMELINE, script: SCRIPT, flows: FLOWS };
