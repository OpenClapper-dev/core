// Windows audit (#540): every Studio app window drawn by its structure (toolbar, panels, middle, status bar) from the
// design system's own Toolbar, Dock and StatusBar, with what differs from the others written in its middle. The panels
// are the real Dock: they can be dragged. Removed once the shared frame is decided and built.
import "./windows.css";
import { useState } from "preact/hooks";
import {
  AppIcon, BottomTabs, Button, Dock, Icon, List, ListRow, Screen, ScreenHeader, HeaderAction, StatusBar, TextInput, Toolbar, ToolbarSpacer,
  type DockLayout, type DockPanel, type IconName,
} from "@openclapper/design";
import { defineBoard } from "../board";

type Mark = { app: IconName; color: number } | { icon: IconName } | null;
type Name = { as: "title" | "field" | "crumb"; text: string } | null;
interface PanelSpec { id: string; title: string; icon: IconName; holds: string; slim?: boolean; fit?: boolean }
interface Spec {
  /** What stands first in the toolbar: the app's slate (24 px), a plain glyph (20 px), or nothing. */
  mark: Mark;
  /** How the file or app is named there: a fixed title, a field to rename it, or a breadcrumb. */
  name: Name;
  left?: string[];
  right?: string[];
  /** A second bar under the toolbar. */
  second?: string[];
  panels?: PanelSpec[];
  layout?: DockLayout;
  zoneSizes?: { left?: number; right?: number; bottom?: number };
  /** A fixed sidebar (no Dock). */
  sidebar?: string;
  middle: string;
  status: string | null;
  /** How the window's frame is put together in code. */
  frame: string;
  /** Where the panel arrangement is kept, and whether it can be reset. */
  kept: string;
  differs: string[];
}

const ctl = (c: string) => (c === "⋯" ? <Button size="sm" variant="quiet" icon="more" label="More" /> : <span className="wa-ctl">{c}</span>);

function Win({ s }: { s: Spec }) {
  const [layout, setLayout] = useState<DockLayout>(s.layout ?? {});
  const panels: DockPanel[] = (s.panels ?? []).map((p) => ({ id: p.id, title: p.title, icon: p.icon, slim: p.slim, fit: p.fit, body: <div className="wa-holds">{p.holds}</div> }));
  const middle = (
    <div className="wa-mid">
      <h4>{s.middle}</h4>
      <dl>
        <dt>Frame</dt><dd>{s.frame}</dd>
        <dt>Panels</dt><dd>{s.kept}</dd>
      </dl>
      {s.differs.length > 0 && <><h5>Differs</h5><ul>{s.differs.map((d) => <li key={d}>{d}</li>)}</ul></>}
    </div>
  );
  return (
    <div className="oc-app wa-win">
      <Toolbar>
        {s.mark && ("app" in s.mark ? <AppIcon glyph={s.mark.app} color={s.mark.color} size={24} /> : <Icon name={s.mark.icon} size={20} />)}
        {s.name && (s.name.as === "title" ? <strong className="wa-title">{s.name.text}</strong>
          : s.name.as === "field" ? <TextInput size="sm" value={s.name.text} aria-label="Name" readOnly />
          : <span className="wa-crumb">{s.name.text}</span>)}
        {(s.left ?? []).map(ctl)}
        <ToolbarSpacer />
        {(s.right ?? []).map(ctl)}
      </Toolbar>
      {s.second && <Toolbar>{s.second.map(ctl)}</Toolbar>}
      {s.panels
        ? <Dock panels={panels} layout={layout} onLayoutChange={setLayout} zoneSizes={s.zoneSizes}>{middle}</Dock>
        : <div className="oc-app__body">{s.sidebar && <aside className="oc-app__side oc-app__side--left wa-side">{s.sidebar}</aside>}{middle}</div>}
      {s.status !== null && <StatusBar>{s.status}</StatusBar>}
    </div>
  );
}
const win = (s: Spec) => () => <Win s={s} />;

const LOCK = "Nobody is editing · Edit";
const VIEW = "Outline | Mask | Crop | Full";

// Assembled by hand: <div class="oc-app"> + Toolbar + Dock + StatusBar, written out in each app.
const SHOT: Spec = {
  mark: { app: "slate", color: 1 }, name: { as: "title", text: "Shot 012" }, left: [LOCK], right: [VIEW, "⋯"],
  panels: [{ id: "props", title: "Properties", icon: "info", holds: "Shot | Entry switch, then the properties" }, { id: "prog", title: "Progression", icon: "slideshow", holds: "The progression's lane" }, { id: "content", title: "Content", icon: "files", holds: "Content cards or rows" }],
  layout: { right: { tabs: ["props"] }, bottom: { dir: "col", kids: [{ tabs: ["prog"] }, { tabs: ["content"] }] } }, zoneSizes: { left: 320, right: 340, bottom: 300 },
  middle: "Stage: the picture through its frame", status: "Counts and the playhead",
  frame: "By hand in ShotApp.tsx. Set and Location are the same component without Progression.",
  kept: "This browser, key place-shot (place-place, …-hosted). Reset in ⋯.",
  differs: ["The name can't be changed in the toolbar (it is a field inside Properties).", "Duplicate and Move to the bin sit in ⋯.", "The lock block is its own copy (sh-viewing)."],
};
const TIMELINE: Spec = {
  mark: { app: "timeline", color: 6 }, name: { as: "field", text: "Rough cut" }, left: ["No. 1 in the master", LOCK], right: [VIEW, "Source | Both | Master", "⋯"],
  panels: [{ id: "files", title: "Files", icon: "folder", holds: "Search, list or cards of the project's files" }, { id: "used", title: "In use", icon: "files", holds: "Files this timeline uses" }, { id: "chapters", title: "Chapters", icon: "bookmark", holds: "Chapters" }, { id: "clip", title: "Clip", icon: "info", holds: "The chosen clip's settings" }, { id: "strip", title: "Cut", icon: "film", holds: "The lanes" }],
  layout: { left: { tabs: ["files", "used", "chapters"] }, right: { tabs: ["clip"] }, bottom: { tabs: ["strip"] } }, zoneSizes: { left: 300, right: 320, bottom: 260 },
  middle: "Stage: Source beside Master", status: "Clips, length, chapters",
  frame: "By hand in TimelineApp.tsx.",
  kept: "This browser, key timeline. Reset in ⋯.",
  differs: ["The name is a field in the toolbar.", "The inspector is called Clip.", "⋯ holds only the panel reset; no Duplicate or Delete.", "The lock block is its own copy (tl-viewing)."],
};
const MASTER: Spec = {
  mark: { app: "film", color: 1 }, name: { as: "title", text: "Master timeline" }, right: ["⋯"],
  panels: [{ id: "timelines", title: "Timelines", icon: "timeline", holds: "The timelines in order" }, { id: "info", title: "Timeline", icon: "info", holds: "The chosen timeline" }, { id: "strip", title: "Master", icon: "film", holds: "The lane of timelines" }],
  layout: { left: { tabs: ["timelines"] }, right: { tabs: ["info"] }, bottom: { tabs: ["strip"] } }, zoneSizes: { left: 300, right: 300, bottom: 260 },
  middle: "Stage: the master played", status: "Timelines and length",
  frame: "By hand in MasterApp.tsx (a state of the Timeline app, not an app of its own).",
  kept: "This browser, key master. Reset in ⋯.",
  differs: ["Its slate is the Shot app's colour (1) with the film glyph: no app has that icon.", "The inspector is called Timeline."],
};
const LAYOUTS: Spec = {
  mark: { icon: "camera-layout" }, name: { as: "field", text: "Viewfinder copy" }, left: ["✓ Saved", "Portrait | Landscape", "As a usual phone ▾", "Sample focal lengths ▾", "Grid"], right: ["● Not previewing ▾", "Duplicate", "⋯"],
  panels: [{ id: "list", title: "Layouts", icon: "camera-layout", holds: "New layout, then the list of layouts" }, { id: "bars", title: "Bars · 3", icon: "rows", holds: "The bars and their controls" }, { id: "look", title: "Look", icon: "palette", holds: "Look" }, { id: "options", title: "Options", icon: "sliders", holds: "Options" }],
  layout: { left: { tabs: ["list"] }, right: { tabs: ["bars", "look", "options"] } }, zoneSizes: { left: 240, right: 420 },
  middle: "The phone, drawn", status: null,
  frame: "By hand in LayoutsApp.tsx. One window for all layouts; the list of files is a panel.",
  kept: "This browser, key layouts. Reset in ⋯.",
  differs: ["A plain 20 px glyph, not the app's slate.", "Shows Saved / Changed in the toolbar; most windows show nothing.", "No status bar; a sentence under the phone instead.", "Duplicate is a button, Delete is in ⋯.", "Nine controls in the toolbar."],
};
const FLOWS: Spec = {
  mark: { icon: "timeline" }, name: { as: "title", text: "Hall, night" }, left: ["12 tracks"], right: ["● Proxy: Tablet", LOCK],
  second: ["▶", "Loop", "Undo", "Redo", "Live", "Passive", "Reconnect", "Groups", "Stage", "0:04.2 / 60 s", "⏮", "Run on device", "⏭"],
  panels: [{ id: "flows", title: "Flows", icon: "timeline", holds: "New flow, the list of flows, then this flow's settings" }, { id: "view", title: "View", icon: "eye", holds: "What the stage shows", fit: true }, { id: "place", title: "Place a light", icon: "light-fixture", holds: "Devices to place" }, { id: "chosen", title: "Chosen", icon: "cursor", holds: "The chosen keyframe, track or object" }],
  layout: { left: { tabs: ["flows"] }, right: { dir: "col", kids: [{ tabs: ["view"] }, { tabs: ["place"] }, { tabs: ["chosen"] }] } }, zoneSizes: { left: 280, right: 340, bottom: 260 },
  middle: "Stage above the lanes (the lanes are part of the middle, not a panel)", status: "Tracks, keyframes, markers",
  frame: "By hand in ext/flows/FlowsApp.tsx. One window for all flows (#615); the list of files is a panel.",
  kept: "This browser, key flows. No reset offered.",
  differs: ["A plain 20 px glyph (and not the app's: the app is a bulb, this is a timeline).", "The lock block is on the right; elsewhere it follows the name.", "A second bar under the toolbar holds the transport and the tools.", "No ⋯, so the panels can't be put back.", "The name can't be changed in the toolbar.", "The inspector is called Chosen.", "The lanes are fixed in the middle; in Timeline and Shot the lanes are a panel at the bottom."],
};

// Through a template (BrowserLayout, ViewerLayout, EditorLayout) with its `dock` option.
const FILES: Spec = {
  mark: null, name: { as: "crumb", text: "Project › Scouting › Hall" }, right: ["Search", "Filter", "Types ▾", "List | Grid | Board | Map", "Import", "New ▾", "Columns ▾", "⋯"],
  panels: [{ id: "nav", title: "Folders", icon: "folder", holds: "Quick access, the folder tree, saved filters" }, { id: "info", title: "Properties", icon: "info", holds: "The selection: name, properties, actions" }],
  layout: { left: { tabs: ["nav"] }, right: { tabs: ["info"] } }, zoneSizes: { left: 220, right: 300, bottom: 220 },
  middle: "The list, grid, board or map", status: "Counts and the selection",
  frame: "BrowserLayout with dock.",
  kept: "This browser, one key per place (files, media, shots, …). Reset in ⋯.",
  differs: ["No mark and no name: the breadcrumb stands first.", "Eight controls on the right; Columns moves to the header (#582)."],
};
const PHOTO: Spec = {
  mark: null, name: { as: "field", text: "IMG_2041" }, left: [], right: ["Make a canvas", "Download"],
  panels: [{ id: "facts", title: "Properties", icon: "info", holds: "The photo's facts and properties" }],
  layout: { right: { tabs: ["facts"] } }, zoneSizes: { right: 300 },
  middle: "Stage: the photo (‹ › before the name step through the folder)", status: "3 of 41 · 4032 × 3024",
  frame: "ViewerLayout with dock.",
  kept: "This browser, key photo. No reset offered.",
  differs: ["No mark; Previous and Next stand first, then the name as a field.", "No ⋯: no panel reset, no Delete."],
};
const CANVAS: Spec = {
  mark: null, name: { as: "title", text: "Canvas 019" }, left: [LOCK, "Undo", "Redo", "Pen ▾ · colour · width"], right: ["− 100 % +", "Snap", "Compare"],
  panels: [{ id: "tools", title: "Tools", icon: "brush", holds: "Tools", slim: true }, { id: "properties", title: "Properties", icon: "sliders", holds: "The chosen object, or the paper" }, { id: "layers", title: "Layers", icon: "layers", holds: "Objects in order" }, { id: "frames", title: "Frames · 2", icon: "frame", holds: "Frames" }, { id: "comments", title: "Comments · 1", icon: "comment", holds: "Comments" }],
  layout: { left: { tabs: ["tools"] }, right: { dir: "col", kids: [{ tabs: ["properties"] }, { tabs: ["layers", "frames", "comments"] }] } }, zoneSizes: { left: 320, right: 340, bottom: 260 },
  middle: "The canvas", status: "Objects, frames, hints",
  frame: "EditorLayout with dock (CanvasEditor.tsx; CanvasApp.tsx is the window around it).",
  kept: "This browser, key canvas.v2 (canvas-hosted.v2 inside a shot). No reset offered.",
  differs: ["No mark; the name is a title that can't be changed anywhere (#569).", "Undo and Redo are in the toolbar; Flows has them in its second bar, the others have none.", "The tool's options are in the toolbar and change with the tool.", "No ⋯.", "Properties uses the sliders glyph; elsewhere it is the info glyph."],
};

// A template without Dock: a fixed sidebar.
const PRESETS: Spec = {
  mark: null, name: { as: "title", text: "Optics presets" }, right: ["Archived too", "New preset"],
  sidebar: "All presets, then one entry per preset", middle: "The chosen preset, or all as a table", status: "Counts",
  frame: "BrowserLayout with a fixed sidebar.", kept: "No panels: the sidebar only changes its width, and that isn't kept.",
  differs: ["No mark.", "The list of files is a fixed sidebar; in Camera layouts and Flows it is a panel."],
};
const SHOTLIST: Spec = {
  mark: null, name: { as: "field", text: "Day 1" }, left: ["📅 22 Dec 2026", "Crew call 10:00", "Location ▾"], right: ["Add block ▾", "Add shots", "⋯"],
  sidebar: "The shot lists, by date", middle: "The day's head, then the rows", status: "Date, shots done, wrap",
  frame: "BrowserLayout with a fixed sidebar (interim, #617).", kept: "No panels.",
  differs: ["No mark.", "Toolbar controls at the normal size; every other window uses the small size.", "The file's own data (date, crew call, location) is edited in the toolbar; elsewhere that is the Properties panel.", "No inspector."],
};

// Built without a template and without panels.
const DEVICES: Spec = {
  mark: { icon: "mobile" }, name: { as: "title", text: "Devices" }, left: ["7 registered"], right: ["Reconnect all", "● 2 connected now", "Cards | Table"],
  second: ["Search", "Connected", "Not connected", "Awake", "Asleep", "All | Phones | Lights | Cameras"],
  middle: "Cards or a table, grouped by kind of device", status: null,
  frame: "By hand in DevicesApp.tsx (own body, dev-body).", kept: "No panels: a device's settings open inside its card.",
  differs: ["A plain 20 px glyph.", "A second bar for search and filters; Files has them in the one toolbar.", "No status bar.", "No inspector: the chosen device is edited in place."],
};
const REMOTES: Spec = {
  mark: { icon: "sliders" }, name: { as: "field", text: "Key lights" }, left: ["Saved"], right: ["Add a pane", "Export ▾", "Delete…"],
  sidebar: "The remotes (own markup, hw-remotes)", middle: "The panes side by side, each a device with its controls", status: null,
  frame: "By hand in ext/hardware/RemotesApp.tsx: a list beside a <main>, the toolbar inside the <main>.", kept: "No panels.",
  differs: ["A plain 20 px glyph.", "The toolbar starts right of the list, not across the window.", "Delete is a red button in the toolbar; elsewhere it is in ⋯.", "Shows Saved / Changed, as Camera layouts does.", "No status bar."],
};
const BIN: Spec = {
  mark: null, name: { as: "title", text: "Recycle bin" }, right: ["Search", "Restore", "Delete permanently", "Empty the bin"],
  middle: "A table", status: "Counts",
  frame: "By hand: BinApp.tsx wraps BinView.tsx (a fragment) in oc-app.", kept: "No panels.",
  differs: ["No mark."],
};
const START: Spec = {
  mark: { app: "slate", color: 1 }, name: { as: "title", text: "Shots" }, right: ["Search shots", "New shot"],
  middle: "Cards; one click opens (list, inspector, delete: #573)", status: null,
  frame: "By hand in StartScreen.tsx, shared by Shot, Set, Location, Canvas, Photo, Timeline.", kept: "No panels.",
  differs: ["The title has its own class and size (st-start__title).", "No status bar.", "Flows and Camera layouts have no start screen: their list is a panel of the one window."],
};
const SETTINGS: Spec = {
  mark: null, name: null,
  sidebar: "You · Workspaces · This project · All projects", middle: "A heading, then one form column", status: null,
  frame: "SettingsLayout.", kept: "No panels.",
  differs: ["No toolbar and no status bar, on purpose: a form."],
};

// The frame proposed for every window.
const PROPOSED: Spec = {
  mark: { app: "slate", color: 1 }, name: { as: "field", text: "Shot 012" }, left: [LOCK, "✓ Saved", "the app's tools"], right: ["view switches", "the main action", "⋯"],
  panels: [{ id: "list", title: "Files", icon: "folder", holds: "Where an app lists files beside its work (optional)" }, { id: "props", title: "Properties", icon: "info", holds: "What is chosen: always called Properties" }, { id: "lanes", title: "Lanes", icon: "film", holds: "Things over time, when the app has them (optional)" }],
  layout: { left: { tabs: ["list"] }, right: { tabs: ["props"] }, bottom: { tabs: ["lanes"] } }, zoneSizes: { left: 260, right: 320, bottom: 240 },
  middle: "The middle: what the panels are about", status: "Counts and the selection: always there",
  frame: "One component in the design system; an app passes its parts and never writes oc-app itself.",
  kept: "One place for every app, one reset: always in ⋯.",
  differs: [],
};

function PhoneTab() {
  const [tab, setTab] = useState("shots");
  return (
    <Screen header={<ScreenHeader title="Shots" subtitle="Lost place" actions={<HeaderAction icon="plus" label="New shot" />} />}
      footer={<BottomTabs value={tab} onChange={setTab} tabs={[{ id: "camera", label: "Camera", icon: "camera" }, { id: "shots", label: "Shots", icon: "slate" }, { id: "media", label: "Media", icon: "image" }, { id: "setup", label: "Setup", icon: "settings" }]} />}>
      <div className="wa-phone">
        <h4>A tab's first screen</h4>
        <p>Screen + Header from <code>src/ui/chrome.tsx</code>: title, one line under it, up to two icon actions. Used by Media, Shots, Sets, Locations, Canvas, Shot list, Hardware, Remotes, Flows, Setup.</p>
        <h5>The line under the title says</h5>
        <ul><li>the project: Shots, Sets, Locations, Canvas, Shot list, Flows</li><li>a count: Hardware ("7 devices")</li><li>the arrangement: Remotes</li><li>nothing: Setup</li></ul>
      </div>
    </Screen>
  );
}
function PhoneDetail() {
  return (
    <Screen header={<ScreenHeader title="Shot 012" subtitle="Shot" onBack={() => {}} />}>
      <div className="wa-phone">
        <h4>A screen one step in</h4>
        <p>The same Screen + Header with Back. 29 of the phone's screens are built this way.</p>
        <h5>The line under the title says</h5>
        <ul><li>the type: a shot, a canvas</li><li>a state: Uploads ("3 waiting"), This device, a photo</li><li>a hint: Project ("New photos go into the chosen one"), Camera, Tabs on this device</li><li>the model: a device</li></ul>
        <h5>Built outside Screen</h5>
      </div>
      <List>
        <ListRow size="touch" icon="camera" meta="Own full-screen layout, by design">Camera</ListRow>
        <ListRow size="touch" icon="timeline" meta="Header, then its own stage, lanes and sheets">Flows editor</ListRow>
        <ListRow size="touch" icon="brush" meta="Header, then the Studio's editor in a web view">Canvas editor</ListRow>
        <ListRow size="touch" icon="image" meta="A black modal, no header">Photo viewer</ListRow>
      </List>
    </Screen>
  );
}

const W = { w: 1180, h: 700 }, S = { w: 900, h: 520 };

export default defineBoard({
  name: "Windows audit",
  issue: 540,
  rows: [
    {
      heading: "How the Studio's windows are built today",
      note: <>
        <p>One frame per app window. Each is drawn from the design system's real Toolbar, Dock and StatusBar with the window's own first toolbar items, panels (real: drag their tabs), default arrangement and widths. The middle says how the frame is put together, where the arrangement is kept, and what <strong>differs</strong> from the other windows. Panel bodies and toolbar controls are labels, not the real parts.</p>
        <p>Three ways a frame is put together, one per row below; then the windows without panels, the phone, and the frame proposed for all.</p>
      </>,
    },
    {
      heading: "1 · Dock, assembled by hand in the app",
      note: <p>Each of these writes <code>oc-app</code>, the Toolbar, the Dock and the StatusBar itself. Set and Location are the Shot window without Progression.</p>,
      frames: [
        { id: "shot", title: "Shot (Set, Location)", size: W, Component: win(SHOT) },
        { id: "timeline", title: "Timeline", size: W, Component: win(TIMELINE) },
        { id: "master", title: "Master timeline", size: W, Component: win(MASTER) },
        { id: "layouts", title: "Camera layouts", size: W, Component: win(LAYOUTS) },
        { id: "flows", title: "Flows", size: W, Component: win(FLOWS) },
      ],
    },
    {
      heading: "2 · Dock, through a template",
      note: <p>BrowserLayout, ViewerLayout and EditorLayout take a <code>dock</code> option and then draw the same thing as row 1. Their other half (a fixed sidebar or inspector) is used only by the two windows of row 3. TableLayout and TrackLayout are used by no app.</p>,
      frames: [
        { id: "files", title: "Files", size: W, Component: win(FILES) },
        { id: "photo", title: "Photo", size: W, Component: win(PHOTO) },
        { id: "canvas", title: "Canvas", size: W, Component: win(CANVAS) },
      ],
    },
    {
      heading: "3 · A fixed sidebar, no Dock",
      frames: [
        { id: "presets", title: "Optics presets", size: S, Component: win(PRESETS) },
        { id: "shotlist", title: "Shot list (interim)", size: S, Component: win(SHOTLIST) },
      ],
    },
    {
      heading: "4 · No panels",
      frames: [
        { id: "devices", title: "Devices", size: S, Component: win(DEVICES) },
        { id: "remotes", title: "Remotes", size: S, Component: win(REMOTES) },
        { id: "bin", title: "Recycle bin", size: S, Component: win(BIN) },
        { id: "start", title: "Start screen (Shot, Set, Location, Canvas, Photo, Timeline)", size: S, Component: win(START) },
        { id: "settings", title: "Settings", size: S, Component: win(SETTINGS) },
      ],
    },
    {
      heading: "What differs, in one list",
      note: <>
        <ol>
          <li><strong>The frame</strong> is written three ways (by hand, a template with <code>dock</code>, a template without) plus single cases (a fragment, a <code>&lt;main&gt;</code> beside a list).</li>
          <li><strong>What stands first in the toolbar:</strong> the app's slate at 24 px (Shot, Timeline, Master, start screens), a plain glyph at 20 px (Camera layouts, Flows, Devices, Remotes), nothing (Files, Photo, Canvas, Presets, Shot list, Bin). Flows and Master show a mark that isn't their app's.</li>
          <li><strong>The name:</strong> a field in the toolbar (Timeline, Camera layouts, Remotes, Photo, Shot list), a fixed title (Shot, Flows, Canvas), a breadcrumb (Files).</li>
          <li><strong>The edit lock</strong> ("Nobody is editing · Edit"): the same block copied into Shot, Timeline, Canvas and Flows under three class names; after the name in three, at the right end in Flows.</li>
          <li><strong>Saved / Changed</strong> is shown in Camera layouts and Remotes only.</li>
          <li><strong>⋯</strong> exists in Shot, Timeline, Master, Files, Camera layouts, Shot list; not in Photo, Canvas, Flows, Remotes, Devices, Bin. Delete is in ⋯ (Shot, Camera layouts, Shot list), a red toolbar button (Remotes), or missing (Timeline, Canvas, Photo, Flows).</li>
          <li><strong>Panels back to their places</strong> is missing where there is no ⋯: Photo, Canvas, Flows.</li>
          <li><strong>The arrangement</strong> is kept in this browser under a key each app invents (<code>timeline</code>, <code>canvas.v2</code>, <code>place-shot-hosted</code>, one per Files place). Dock's own comment says it should be an account preference.</li>
          <li><strong>The inspector</strong> is called Properties (Shot, Files, Photo, Canvas), Clip (Timeline), Timeline (Master), Chosen (Flows), and has two glyphs.</li>
          <li><strong>A list of the app's files</strong> is a panel (Camera layouts, Flows), a fixed sidebar (Presets, Shot list, Remotes) or a start screen (Shot, Set, Location, Canvas, Photo, Timeline).</li>
          <li><strong>Lanes</strong> are a bottom panel (Shot, Timeline, Master) or fixed in the middle (Flows).</li>
          <li><strong>A second bar</strong> under the toolbar: Flows (transport and tools), Devices (search and filters).</li>
          <li><strong>The status bar</strong> is missing in Camera layouts, Devices, Remotes, the start screens.</li>
          <li><strong>Undo and Redo</strong> buttons: Canvas (toolbar), Flows (second bar); Shot and Timeline have undo on keys only.</li>
          <li><strong>Starting widths</strong> of the side zones run from 220 to 420 px without a rule.</li>
        </ol>
      </>,
    },
    {
      heading: "The phone",
      note: <p>The phone is already built one way: 29 screens are Screen + Header from <code>src/ui/chrome.tsx</code>. What varies is what the line under the title is used for. Drawn here with the design system's web phone parts, not the app's React Native ones.</p>,
      frames: [
        { id: "phone-tab", title: "A tab's first screen", size: "phone", device: true, Component: PhoneTab },
        { id: "phone-detail", title: "One step in, and the exceptions", size: "phone", device: true, Component: PhoneDetail },
      ],
    },
    {
      heading: "Proposed: one frame for every window",
      note: <>
        <p>To settle here, before anything is built:</p>
        <ol>
          <li><strong>One frame component</strong> in the design system (toolbar, Dock, status bar). The three templates and the hand-written frames go; Settings keeps its form layout.</li>
          <li><strong>The toolbar has fixed places:</strong> the file's slate (24 px) and its name, a field wherever the file can be renamed · the edit lock · Saved / Changed · the app's tools · spacer · view switches · the main action · ⋯.</li>
          <li><strong>⋯ is always there</strong> and always holds Panels back to their places; Duplicate and Delete live there, never as toolbar buttons.</li>
          <li><strong>One lock block</strong> and one Saved / Changed mark as components, the same place in every window.</li>
          <li><strong>The inspector is always "Properties"</strong> with one glyph; lanes are always a bottom panel.</li>
          <li><strong>A status bar in every window.</strong></li>
          <li><strong>The arrangement</strong> is kept with the account under the app's id, so it follows you to another browser.</li>
          <li><strong>A second bar</strong> is allowed for transport or filters, as a named part of the frame, not ad hoc.</li>
        </ol>
      </>,
      frames: [{ id: "proposed", title: "The proposed frame", size: W, Component: win(PROPOSED) }],
    },
  ],
});
