// The sample board (#526): shows what a board can hold. Delete it when the first real board lands.
import "./sample.css";
import "@studio/ext/hardware/hardware.css";
import "@studio/ext/flows/flows.css";
import { useState } from "preact/hooks";
import {
  BottomTabs, BrowserLayout, Button, DropdownMenu, List, ListRow, Popover, Screen, ScreenHeader, Segmented, Select, SidebarNav,
  StatusBar, Switch, Table, ThumbnailTile, Toolbar, ToolbarSpacer, type IconName,
} from "@openclapper/design";
import { LightKeyframe } from "@studio/ext/flows/inspect";
import type { FileRec } from "@studio/api";
import { defineBoard, useParam } from "../board";
import { DURATION_MS, TRACK, type Keyframe } from "./fixtures/flow";
import { FILES, PROJECT, fixtureErrors } from "./fixtures/project";

const ICONS: Record<string, IconName> = { photo: "image", collection: "folder", shot: "film", progression: "film", set: "building", location: "pin" };
const listed = FILES.filter((f) => !f.internal_of);
const kindLabel = (f: FileRec) => f.type[0].toUpperCase() + f.type.slice(1);

function Buttons() {
  return (
    <div className="smp-pad">
      <div className="smp-row"><Button variant="primary" icon="plus">Primary</Button><Button>Secondary</Button><Button variant="quiet">Quiet</Button><Button variant="danger" icon="trash">Danger</Button></div>
      <div className="smp-row"><Button disabled>Disabled</Button><Button loading>Loading</Button><Button selected icon="grid">Selected</Button><Button icon="settings" label="Settings" /></div>
    </div>
  );
}

/** Overlays inside a frame: they open in the frame's own page, at 100 %, as in the app. */
function Overlays() {
  const [v, setV] = useState("24");
  const [on, setOn] = useState(true);
  return (
    <div className="smp-pad smp-stack">
      <DropdownMenu label="Menu" items={[{ id: "a", label: "Rename", icon: "edit" }, { id: "b", label: "Duplicate", icon: "copy" }, { separator: true }, { id: "c", label: "Move to bin", icon: "trash" }]} />
      <Select aria-label="Focal length" value={v} onChange={setV} options={["18", "24", "35", "50", "85"].map((x) => ({ value: x, label: `${x} mm` }))} />
      <Popover trigger={<Button icon="info">Popover</Button>}><p className="smp-pop">A popover in a frame: Escape closes it first, the next Escape leaves the frame.</p></Popover>
      <Switch checked={on} onChange={setOn}>A switch</Switch>
    </div>
  );
}

/** The fake project's files in a browser window; the layout is a variant kept in the link (`?layout=grid`). */
function FilesWindow() {
  const [layout, setLayout] = useParam("layout", "list");
  const [sel, setSel] = useState<string[]>([]);
  const errors = fixtureErrors();
  return (
    <BrowserLayout sidebarWidth={180} style={{ height: "100%" }}
      toolbar={<Toolbar>
        <strong>{PROJECT.name}</strong><ToolbarSpacer />
        <Segmented label="Layout" value={layout} onChange={(v) => setLayout(v === "list" ? null : v)} options={[{ value: "list", icon: "list", title: "List" }, { value: "grid", icon: "grid", title: "Grid" }]} />
        <DropdownMenu size="sm" label="Sort" align="end" items={[{ id: "name", label: "By name" }, { id: "time", label: "By time" }]} />
      </Toolbar>}
      sidebar={<SidebarNav value="all" sections={[{ items: [{ id: "all", label: "All files", icon: "files", count: listed.length }, { id: "shots", label: "Shots", icon: "film" }, { id: "places", label: "Sets and locations", icon: "pin" }] }]} />}
      statusBar={<StatusBar>{listed.length} files · {errors.length ? <strong>{errors.length} not valid for the model: {errors.join("; ")}</strong> : "every body valid for the model"}</StatusBar>}>
      {layout === "grid"
        ? <div className="smp-grid">{listed.map((f) => <ThumbnailTile key={f.id} name={f.name} meta={kindLabel(f)} selected={sel.includes(f.id)} onClick={() => setSel([f.id])}><span className="smp-ph" /></ThumbnailTile>)}</div>
        : <Table selectable selected={sel} onSelect={setSel} columns={[{ key: "name", label: "Name" }, { key: "kind", label: "Kind" }, { key: "refs", label: "Holds", numeric: true }]}
            rows={listed.map((f) => ({ id: f.id, name: f.name, kind: kindLabel(f), refs: String(f.refs?.length ?? 0) }))} />}
    </BrowserLayout>
  );
}

/** The same files on the phone, in the drawn device. */
function PhoneList() {
  const [tab, setTab] = useState("files");
  return (
    <Screen header={<ScreenHeader title={PROJECT.name} subtitle={`${listed.length} files`} />}
      footer={<BottomTabs value={tab} onChange={setTab} tabs={[{ id: "camera", label: "Camera", icon: "camera" }, { id: "files", label: "Files", icon: "files" }, { id: "map", label: "Map", icon: "map" }]} />}>
      <List>{listed.map((f) => <ListRow key={f.id} size="touch" icon={ICONS[f.type] ?? "file"} meta={kindLabel(f)} chevron>{f.name}</ListRow>)}</List>
    </Screen>
  );
}

/** A Studio part on fixture data: the keyframe panel of the Flows editor, its colour swatch a real popover. */
function KeyframePanel() {
  const [track, setTrack] = useState(TRACK);
  const [which, setWhich] = useState("kf-blue");
  const kf = track.keyframes.find((k) => k.id === which) ?? track.keyframes[0];
  const change = (k: Keyframe) => setTrack((t) => ({ ...t, keyframes: t.keyframes.map((x) => (x.id === k.id ? k : x)) }));
  return (
    <div className="smp-pad smp-stack">
      <Segmented label="Keyframe" value={which} onChange={setWhich} options={[{ value: "start", label: "Start" }, { value: "kf-blue", label: "At 4 s" }]} />
      <LightKeyframe kf={kf} track={track} durationMs={DURATION_MS} onChange={change} onDelete={() => setWhich("start")}
        onLock={(p, on) => setTrack((t) => ({ ...t, locked: on ? [...(t.locked ?? []), p] : (t.locked ?? []).filter((x) => x !== p) }))} />
    </div>
  );
}

export default defineBoard({
  name: "Sample board",
  issue: 526,
  rows: [
    {
      heading: "A sample board",
      note: <>
        <p>What a board can hold: frames of any size running real code, rows with headings and notes, Light and Dark per frame (the sun or moon in a frame's title bar) and for the whole board (top right), a link to every frame.</p>
        <p>Pan with the wheel or by dragging the ground (or anywhere with Space held), zoom with Ctrl or ⌘ and the wheel, or a pinch. Click a frame to use it; Escape or a click outside gives the board its pointer back.</p>
      </>,
    },
    {
      heading: "Small things",
      note: "Rows of small frames: states side by side, overlays opening inside their frame.",
      frames: [
        { id: "buttons", title: "Buttons and their states", size: { w: 520, h: 120 }, Component: Buttons },
        { id: "overlays", title: "Menu, select, popover", size: { w: 300, h: 320 }, Component: Overlays },
      ],
    },
    {
      heading: "A window, and a variant in the link",
      note: <p>The fake project (<code>boards/fixtures/</code>, typed against <code>@openclapper/model</code>) in a desktop window. Its layout is a variant kept in the link by <code>useParam("layout")</code>: switch it and the board's address carries <code>?layout=grid</code>.</p>,
      frames: [{ id: "files", title: "Files, desktop window", size: "desktop", Component: FilesWindow }],
    },
    {
      heading: "On the phone, and a Studio part",
      note: <p>A phone frame in the drawn device, and the Studio's own keyframe panel of the Flows editor (<code>@studio/ext/flows/inspect</code>) on a fixture track.</p>,
      frames: [
        { id: "phone", title: "Files on the phone", size: "phone", device: true, Component: PhoneList },
        { id: "keyframe", title: "Flows: keyframe panel (Studio part)", size: { w: 340, h: 760 }, Component: KeyframePanel },
      ],
    },
  ],
});
