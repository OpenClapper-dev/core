// The board of the example (#774), step by step: all props placed, "Make areas of them", a folder as an area inside a
// prop's area, a picture pasted into it, a file dragged in, folders in folders, and what dragging things out does.
// Each frame is one state, drawn with the Studio's own classes for areas and placed files; nothing moves here.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { AppFrame, AppIcon, Breadcrumb, Button, ContextMenu, Icon, List, ListRow, PropertyList, PropertyRow, PropertySection, Segmented, Select, Toast, TYPE_GLYPHS, Tree, cx, typeColor, type CommandMenu, type DockLayout, type IconName, type MenuItemData } from "@openclapper/design";
import { useParam } from "../../board";
import { FILES, LANTERN, PROJECT, PROPS, file, pic, type Fake } from "./data";
import { Carried, ContentFolder, FileArt, ProjectFolder, Toasts, Win, useLook } from "./kit";

type Area = { k: "area"; x: number; y: number; w: number; h: number; label: string; folder?: boolean; plain?: boolean; does?: string; more?: number; sel?: boolean; drop?: boolean; naming?: boolean; outside?: boolean; hint?: string; problem?: string };
type Placed = { k: "file"; x: number; y: number; w?: number; f: Fake; sel?: boolean };
export type Thing = Area | Placed;

const area = (x: number, y: number, w: number, h: number, label: string, more: Partial<Area> = {}): Area => ({ k: "area", x, y, w, h, label, ...more });
const folder = (x: number, y: number, w: number, h: number, label: string, more: Partial<Area> = {}): Area => area(x, y, w, h, label, { folder: true, does: "Folder", ...more });
const placed = (x: number, y: number, id: string, more: Partial<Placed> = {}): Placed => ({ k: "file", x, y, f: FILES.find((f) => f.id === id) ?? PROPS.find((p) => p.id === id)!, ...more });
const FILE_W = 116, heightOf = (w: number) => 22 + Math.round((w - 4) * 0.75) + 4;

/** An area as the board draws it (`AreaView`): the bar with its title, the frame and the ground in the colour of what it stands for. */
function AreaThing({ a }: { a: Area }) {
  const look = useLook().value, grey = a.plain || !!a.problem, c = grey ? "var(--text-secondary)" : `var(--app-${a.folder && look === "blue" ? typeColor("folder") : typeColor("prop")})`;
  return (
    <span className={cx("cf-thing", a.sel && "is-selected", a.drop && "is-drop")} style={{ left: a.x, top: a.y, width: a.w, height: a.h }}>
      <span className="bd-area" style={{ "--c": c, "--bar": "24px", "--letters": "12px", "--edge": "2px", "--grown": 1 }}>
        <span className="bd-area__bar">
          <Icon name={grey ? "window" : a.folder ? "folder" : TYPE_GLYPHS.prop} size={14} />
          {a.naming ? <span className="cf-areaname">{a.label}</span> : <strong>{a.label}</strong>}
          {a.does && !a.naming && <small>{a.does}</small>}
          {a.outside && <Icon name="link" size={12} />}
          {a.problem && <span className="bd-area__wrong"><Icon name="warning" size={12} />{a.problem}</span>}
          {!!a.more && <button type="button" className="bd-area__more">+{a.more}{a.w >= 300 && " not placed"}</button>}
        </span>
        {a.hint && <span className="cf-areahint">{a.hint}</span>}
      </span>
    </span>
  );
}
/** A placed file as the board draws it: a frame in its type's colour, a bar with its icon and label, its picture. */
function FileThing({ p }: { p: Placed }) {
  const w = p.w ?? FILE_W;
  return (
    <span className={cx("cf-thing", p.sel && "is-selected")} style={{ left: p.x, top: p.y, width: w, height: heightOf(w) }}>
      <span className="bd-file" style={{ "--c": `var(--app-${typeColor(p.f.type)})` }}>
        <span className="bd-file__bar"><Icon name={TYPE_GLYPHS[p.f.type]} size={12} /><span>{p.f.name}</span></span>
        <span className={cx("bd-file__pic", p.f.hue === undefined && "is-clear")}>{p.f.hue === undefined ? <Icon name={TYPE_GLYPHS[p.f.type]} size={28} /> : <img className="cf-fill-pic" src={pic(p.f.hue)} alt="" />}</span>
      </span>
    </span>
  );
}
/** The surface with what stands on it, and what lies over it: a menu, what is dragged, a toast. */
export function Surface({ things, children }: { things: Thing[]; children?: ComponentChildren }) {
  return (
    <div className="bd-view cf-board">
      <div className="bd-grid" />
      {things.map((t, i) => (t.k === "area" ? <AreaThing key={i} a={t} /> : <FileThing key={i} p={t} />))}
      {children}
    </div>
  );
}

/** The docked Files panel beside the board, rebuilt: the path, and the files of the open folder. */
function FilesSide({ at, sel = [] }: { at: "props" | "photos"; sel?: string[] }) {
  const list = at === "props" ? PROPS : FILES.filter((f) => f.type === "photo");
  return (
    <div className="cf-side">
      <Breadcrumb items={at === "props" ? [{ id: "b", label: "Breakdown" }, { id: "x", label: "Props" }] : [{ id: "p", label: PROJECT }, { id: "x", label: "Photos" }]} />
      <List>{list.map((f) => <ListRow key={f.id} size="lg" selected={sel.includes(f.id)} leading={<FileArt f={f} />}>{f.name}</ListRow>)}</List>
      <p className="cf-quiet cf-side__foot">{sel.length > 1 ? `${sel.length} selected` : `${list.length} files`}</p>
    </div>
  );
}

const MENUS: CommandMenu[] = [
  { id: "file", label: "File", entries: [{ id: "rename", label: "Rename", icon: "edit" }] },
  { id: "edit", label: "Edit", entries: [{ id: "undo", label: "Undo", icon: "undo" }, { id: "redo", label: "Redo", icon: "redo" }, "-", { id: "files", label: "Add files", icon: "plus", button: { text: true } }] },
  { id: "view", label: "View", entries: [] },
];
export interface Scene { title?: string; things: Thing[]; side?: { at: "props" | "photos"; sel?: string[] }; over?: ComponentChildren; panel?: ComponentChildren; status: ComponentChildren; above?: ComponentChildren }
/** A board's window in one state. */
export const scene = (s: Scene | (() => Scene)) => function BoardWindow() {
  const { title = "Prop brainstorm", things, side, over, panel, status, above } = typeof s === "function" ? s() : s;
  const start: DockLayout = { ...(side ? { left: { tabs: ["files"] } } : {}), ...(panel ? { right: { tabs: ["info"] } } : {}) }, [layout, setLayout] = useState(start);
  return (
    <Win title={title}>
      <AppFrame slate={{ kind: "file", glyph: TYPE_GLYPHS.board, color: typeColor("board") }} name={title} menus={MENUS} toolbar={{ first: ["undo", "redo", "|", "files"], choice: {}, onChange: () => {} }} status={status}
        dock={{ layout, onLayoutChange: setLayout, onReset: () => setLayout(start), zoneSizes: { left: 250, right: 300 }, panels: [...(side ? [{ id: "files", title: "Files", icon: "folder" as IconName, body: <FilesSide {...side} /> }] : []), ...(panel ? [{ id: "info", title: "Properties", icon: "info" as IconName, body: panel }] : [])] }}>
        <div className="cf-stage">{above}<Surface things={things}>{over}</Surface></div>
      </AppFrame>
    </Win>
  );
};

// ---------- The states ----------

const grid = (i: number, w: number, h: number, x0: number, y0: number, gap: number) => ({ x: x0 + (i % 4) * (w + gap), y: y0 + Math.floor(i / 4) * (h + gap) });
const MANY: MenuItemData[] = [
  { id: "areas", label: "Make areas of them", icon: "window" }, { separator: true },
  { id: "group", label: "Group", icon: "group" }, { id: "dup", label: "Duplicate", icon: "copy" }, { id: "lock", label: "Lock", icon: "lock" }, { separator: true },
  { id: "remove", label: "Remove from the board", icon: "close" },
];
const IN_AREA: MenuItemData[] = [
  { id: "folder", label: "New folder", icon: "folder-plus" }, { id: "place", label: "Place what is not placed", icon: "plus" }, { separator: true },
  { id: "open", label: "Open", icon: "external" }, { id: "show", label: "Show in Files", icon: "folder-open" }, { separator: true },
  { id: "remove", label: "Remove from the board", icon: "close" },
];

/** 1. Every prop of the breakdown dragged in from Files: laid out in rows, all selected, the menu open. */
export const placedProps = scene({
  things: PROPS.map((p, i) => placed(grid(i, FILE_W, 110, 90, 90, 40).x, grid(i, FILE_W, 110, 90, 90, 40).y, p.id, { sel: true })),
  side: { at: "props", sel: PROPS.map((p) => p.id) },
  over: <ContextMenu x={420} y={210} items={MANY} cursor="areas" />,
  status: <>8 files · <strong>8 selected</strong></>,
});
/** 2. Each prop is an area that stands for its content, laid out in rows in the order they stood. */
export const areas = scene({
  things: PROPS.map((p, i) => area(grid(i, 215, 170, 30, 50, 18).x, grid(i, 215, 170, 30, 50, 18).y, 215, 170, p.name, { does: "Content", more: i === 0 ? 8 : undefined, sel: true })),
  side: { at: "props" },
  over: <Toasts><Toast tone="success" action={{ label: "Undo" }} onDismiss={() => {}}>8 props are areas now</Toast></Toasts>,
  status: <>8 areas · <strong>8 selected</strong></>,
});

/** The prop's area seen from near, with the next one beside it. */
const near = (inside: Thing[], more: Partial<Area> = {}): Thing[] => [area(40, 40, 700, 560, LANTERN.name, { does: "Content", ...more }), area(770, 40, 400, 560, PROPS[1].name, { does: "Content" }), ...inside];
const brain = (more: Partial<Area> = {}) => folder(64, 88, 400, 300, "Brainstorming", more);

/** 3. A right click in the prop's area. */
export const newFolder = scene({ things: near([], { sel: true }), over: <ContextMenu x={250} y={170} items={IN_AREA} cursor="folder" />, status: <>8 areas · <strong>1 selected</strong></> });
/** 4. The folder is an area inside the prop's, named in place. */
export const naming = scene({ things: near([brain({ sel: true, naming: true, label: "New folder", hint: "Drop files here, or paste a picture" })]), status: <>9 areas · <strong>1 selected</strong></> });

const PASTED = { photos: "Photos", sub: "Photos › Pasted", own: "The prop itself" } as const;
/** 5. A picture copied on a web page, pasted with the pointer over the folder. Where it then lies is a setting; the switch shows each. */
export const pasted = scene(() => {
  const [v, pick] = useParam("pasted", "photos"), where = (v in PASTED ? v : "photos") as keyof typeof PASTED;
  return {
    things: near([brain(), placed(88, 128, "p1", { sel: true })]),
    above: <div className="cf-switch"><span>A picture pasted into a file's content lies in</span><Segmented label="Where a pasted picture lies" value={where} onChange={pick} options={(Object.keys(PASTED) as (keyof typeof PASTED)[]).map((k) => ({ value: k, label: PASTED[k] }))} /></div>,
    over: <Toasts>{where === "own"
      ? <Toast tone="success" action={{ label: "Make it a project file" }} onDismiss={() => {}}>“Pasted image 1” is in Brainstorming, only in {LANTERN.name}</Toast>
      : <Toast tone="success" action={{ label: "Show in Files" }} onDismiss={() => {}}>“Pasted image 1” is in {PASTED[where]}, linked in Brainstorming</Toast>}</Toasts>,
    status: <>9 areas, 1 file · <strong>1 selected</strong></>,
  };
});
/** 6. A photo dragged from the Files panel over the folder. */
export const dragIn = scene({
  things: near([brain({ drop: true }), placed(88, 128, "p1")]),
  side: { at: "photos", sel: ["storm"] },
  over: <Carried icon={<FileArt f={file("storm")} size={20} />} name="Storm lantern" says="Add to Brainstorming" x={250} y={250} />,
  status: <>9 areas, 1 file</>,
});
const NESTED: Thing[] = [
  folder(56, 80, 430, 500, "Brainstorming"),
  folder(72, 120, 280, 300, "Shapes"), placed(88, 158, "p1"), placed(218, 158, "p2"), placed(88, 284, "storm"), placed(218, 284, "front"),
  folder(366, 120, 106, 150, "Light", { does: undefined, hint: "Empty" }),
  placed(88, 446, "p3"), placed(218, 446, "moods"),
  folder(500, 80, 224, 330, "Final design"), placed(516, 118, "front"), placed(516, 244, "sk"),
  placed(516, 440, "set"),
];
/** 7. Folders in folders: an area for a folder inside another one is a folder in it. */
export const nested = scene({ things: near(NESTED), status: <>12 areas, 9 files</> });

/** The Properties of an area that stands for a folder of a file's content. */
function AreaProps() {
  const [on, setOn] = useState("f:brain");
  return (
    <PropertyList>
      <PropertySection title="Area" icon="window">
        <PropertyRow label="Stands for"><span className="cf-name"><FileArt f={LANTERN} size={20} />{LANTERN.name}</span></PropertyRow>
        <PropertyRow label="On drop"><Select size="sm" aria-label="On drop" value={on} onChange={setOn} options={[{ value: "content", label: "Content" }, { value: "f:brain", label: "Content › Brainstorming" }, { value: "f:shapes", label: "Content › Brainstorming › Shapes" }, { value: "f:light", label: "Content › Brainstorming › Light" }, { value: "f:final", label: "Content › Final design" }, { value: "new", label: "A new folder…" }, { value: "prop", label: "Props (of a scene)" }]} /></PropertyRow>
        <PropertyRow label="Linked" value="2 folders · 6 files" /><PropertyRow label="Not placed" value="4 files" />
      </PropertySection>
      <div className="cf-block"><Button size="sm" variant="quiet" icon="plus">Place what is not placed</Button><Button size="sm" variant="quiet" icon="external">Open {LANTERN.name}</Button></div>
    </PropertyList>
  );
}
/** 8. The folder on another board, without its prop around it: the title says whose it is. */
export const elsewhere = scene({
  title: "Art department, week 1",
  things: [folder(50, 50, 430, 330, `${LANTERN.name} › Brainstorming`, { sel: true, more: 4 }), placed(72, 96, "p3"), placed(202, 96, "moods"), area(520, 50, 300, 330, "To buy", { plain: true }), placed(540, 96, "glass")],
  panel: <AreaProps />,
  status: <>2 areas, 3 files · <strong>1 selected</strong></>,
});

// ---------- Dragging out ----------

/** The same without the folder “Final design” and what stood in and under it. */
const OUT = NESTED.filter((t) => !(t.k === "area" && t.label === "Final design") && !(t.k === "file" && (t.x >= 500)));
const LESS = NESTED.filter((t) => !(t.k === "file" && t.f.id === "storm"));
/** A file dragged out of the folder's area, onto the bare board. */
export const fileOut = scene({
  things: [...near(LESS).filter((t) => t.k !== "area" || t.label !== PROPS[1].name), placed(890, 250, "storm", { sel: true })],
  over: <Toasts><Toast tone="success" action={{ label: "Undo" }} onDismiss={() => {}}>“Storm lantern” is removed from Shapes</Toast></Toasts>,
  status: <>12 areas, 9 files · <strong>1 selected</strong> · “Storm lantern” lies in Photos</>,
});
/** The same file let go inside the prop's area, in no folder. */
export const fileUp = scene({
  things: [...near(LESS), placed(620, 410, "storm", { sel: true })],
  over: <Toasts><Toast tone="success" action={{ label: "Undo" }} onDismiss={() => {}}>“Storm lantern” is in {LANTERN.name}, in no folder</Toast></Toasts>,
  status: <>12 areas, 9 files · <strong>1 selected</strong></>,
});
/** A folder's area dragged out of the prop's area: it is still that folder. */
export const folderOut = scene({
  things: [...near(OUT).filter((t) => t.k !== "area" || t.label !== PROPS[1].name),
    folder(776, 200, 290, 200, `${LANTERN.name} › Final design`, { sel: true, outside: true, does: undefined }), placed(796, 240, "front"), placed(926, 240, "sk")],
  status: <>12 areas, 8 files · <strong>1 selected</strong> · Nothing changed in {LANTERN.name}</>,
});
/** A folder's area let go in another prop's area: the folder is that prop's now. */
export const folderOther = scene({
  things: [...near(OUT), folder(790, 88, 290, 200, "Final design", { sel: true }), placed(810, 126, "front"), placed(940, 126, "sk")],
  over: <Toasts><Toast tone="success" action={{ label: "Undo" }} onDismiss={() => {}}>“Final design” is moved to {PROPS[1].name}, with its 2 files</Toast></Toasts>,
  status: <>12 areas, 8 files · <strong>1 selected</strong></>,
});

/** A content folder dragged from the prop's window over the project in the Folders panel of Files. */
export function ToFiles() {
  const v = useParam("tofiles", "shortcuts")[0], refuse = v === "refuse";
  return (
    <div className="cf-panel">
      <Tree nodes={[{ id: "root", label: PROJECT, icon: "reel", children: [
        { id: "photos", label: "Photos", icon: <ProjectFolder fixed="photo" size={16} /> }, { id: "sketches", label: "Sketches", icon: <ProjectFolder fixed="sketch" size={16} /> },
        { id: "breakdown", label: "Breakdown", icon: <ProjectFolder fixed="script" size={16} /> }, { id: "own", label: "Art department", icon: <ProjectFolder size={16} />, apart: true },
      ] }]} defaultExpanded={["root"]} rowProps={(id) => (id === "root" && !refuse ? { className: "is-drop" } : undefined)} />
      <Carried icon={<ContentFolder size={20} />} name="Brainstorming" says={refuse ? null : `Make a folder of shortcuts in ${PROJECT}`} x={150} y={24} />
    </div>
  );
}

/** Dragged over things that take it or do not: the card with what a drop does. */
export const DragIcons = { folder: <ContentFolder size={20} />, storm: <FileArt f={file("storm")} size={20} />, props: <Icon name="files" />, project: <AppIcon kind="folder" glyph="folder" color={typeColor("folder")} size={20} /> };

/** What somebody who can only look gets on a board: the areas and files, and a short menu. */
export const viewer = scene({
  things: near(NESTED),
  over: <ContextMenu x={300} y={330} items={[{ id: "open", label: "Open", icon: "external" }, { id: "show", label: "Show in Files", icon: "folder-open" }, { id: "next", label: "Go to the next place", icon: "arrow-right", kbd: "N" }]} />,
  status: <>12 areas, 9 files · <strong>You can look, not change</strong></>,
});
/** An empty folder, and a folder that was deleted in the prop's window while its area stands here. */
export function EmptyAreas() {
  return <div className="cf-fill"><Surface things={[area(24, 24, 560, 300, LANTERN.name, { does: "Content" }), folder(44, 68, 250, 230, "Light", { hint: "Drop files here, or paste a picture" }), area(310, 68, 254, 230, "Shapes", { problem: "Its folder is gone" })]} /></div>;
}
