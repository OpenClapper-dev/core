// Drag and drop audit (#539): the kinds of drag the Studio has today, each as a live frame running the real shared
// code (useSort, Table, Dock, FileCard, useMarquee, SplitView, ResizablePanel) or, where the app's own copy cannot run
// without its store, rebuilt here the way that copy works. Removed once the common cases are decided and built.
import "./drag.css";
import type { ComponentChildren, JSX } from "preact";
import { useState } from "preact/hooks";
import {
  AppIcon, Dock, FileCard, Icon, ResizablePanel, SplitView, Table, moved, useMarquee, useSort,
  type DockLayout, type IconName,
} from "@openclapper/design";
import { defineBoard } from "../board";

const SHOTS = ["Wide, hall", "Stairs, up", "Door, close", "Window light", "Corridor push", "Roof, dusk", "Yard, wide", "Insert, key"];
const MANY = Array.from({ length: 40 }, (_, i) => `Layer ${String(i + 1).padStart(2, "0")}`);
const Pad = ({ children, hint }: { children: ComponentChildren; hint: string }) => <div className="dd-pad"><p className="dd-hint">{hint}</p>{children}</div>;

// ---------- 1 · Reorder with useSort (the shared utility) ----------
function SortList() {
  const [items, set] = useState(SHOTS.slice(0, 6));
  const sort = useSort("y", (a, b) => set((l) => moved(l, a, b)));
  return (
    <Pad hint="useSort, one column. The row leaves its place, follows the pointer tilted; the others slide. Alt ↑ ↓ on the grip.">
      <div className="dd-list">
        {items.map((it, i) => <div key={it} data-sort className="dd-row" style={sort.style(i)}><i role="button" tabIndex={0} aria-label={`Move ${it}`} className="dd-grip" onPointerDown={sort.start(i)} onKeyDown={sort.keys(i, items.length)}><Icon name="grip" size={12} /></i>{it}</div>)}
        {sort.ghost((from) => <div className="dd-row dd-row--ghost"><Icon name="grip" size={12} />{items[from]}</div>)}
      </div>
    </Pad>
  );
}
function SortStrip() {
  const [items, set] = useState(SHOTS.slice(0, 5));
  const sort = useSort("x", (a, b) => set((l) => moved(l, a, b)));
  return (
    <Pad hint="useSort, one row (Timeline clips, Shot content cards, Master). The whole card is the handle.">
      <div className="dd-strip">
        {items.map((it, i) => <div key={it} data-sort className="dd-card" style={sort.style(i)} onPointerDown={sort.start(i)}>{it}</div>)}
        {sort.ghost((from) => <div className="dd-card">{items[from]}</div>)}
      </div>
    </Pad>
  );
}
function SortWrap() {
  const [items, set] = useState(SHOTS);
  const sort = useSort("x", (a, b) => set((l) => moved(l, a, b)));
  return (
    <Pad hint="useSort on cards that wrap (a collection's photos in hand order in Files today; Shot content once it wraps, #572). It only knows one axis: drag a card to the second row.">
      <div className="dd-wrap">
        {items.map((it, i) => <div key={it} data-sort className="dd-card" style={sort.style(i)} onPointerDown={sort.start(i)}>{it}</div>)}
        {sort.ghost((from) => <div className="dd-card">{items[from]}</div>)}
      </div>
    </Pad>
  );
}
function SortScroll() {
  const [items, set] = useState(MANY);
  const sort = useSort("y", (a, b) => set((l) => moved(l, a, b)));
  return (
    <Pad hint="useSort in a list that scrolls (#584). Grab a row, turn the wheel while holding it: the gap drifts away from the pointer. The list never scrolls by itself at its edges.">
      <div className="dd-list dd-list--scroll">
        {items.map((it, i) => <div key={it} data-sort className="dd-row" style={sort.style(i)} onPointerDown={sort.start(i)}><Icon name="grip" size={12} />{it}</div>)}
        {sort.ghost((from) => <div className="dd-row dd-row--ghost"><Icon name="grip" size={12} />{items[from]}</div>)}
      </div>
    </Pad>
  );
}

// ---------- 2 · Reorder, other ways ----------
function Columns() {
  const [keys, setKeys] = useState(["name", "set", "size", "light"]);
  const [w, setW] = useState<Record<string, number>>({ name: 180, set: 120, size: 110, light: 110 });
  const label: Record<string, string> = { name: "Name", set: "Set", size: "Shot size", light: "Daylight" };
  return (
    <Pad hint="Table: its own code. Drag a header: no ghost, nothing slides; an accent line marks the gap. Drag a header's right edge to resize.">
      <Table columns={keys.map((k) => ({ key: k, label: label[k], width: w[k] }))} onReorder={setKeys} onResize={(k, width) => setW((x) => ({ ...x, [k]: width }))}
        rows={SHOTS.slice(0, 5).map((s, i) => ({ id: s, name: s, set: i % 2 ? "Hall" : "Yard", size: i % 3 ? "Wide" : "Close-up", light: i % 2 ? "Day" : "Dusk" }))} />
    </Pad>
  );
}
/** The browser's own drag and drop, as the taskbar's pins and tasks use it: the browser draws the ghost, a line marks the gap. */
function NativeBar() {
  const [items, set] = useState<[string, IconName, number][]>([["Files", "folder", 5], ["Shot", "slate", 1], ["Canvas", "brush", 7], ["Timeline", "timeline", 6], ["Devices", "mobile", 9]]);
  const [at, setAt] = useState<number | null>(null);
  const indexAt = (e: DragEvent) => { const kids = [...(e.currentTarget as HTMLElement).querySelectorAll("[data-i]")].map((k) => k.getBoundingClientRect()); return kids.filter((r) => r.left + r.width / 2 < e.clientX).length; };
  return (
    <Pad hint="The browser's drag and drop (taskbar pins and tasks, windows onto a desk in the task view). The browser draws the ghost: a faded copy, no tilt. Nothing slides; a line marks the gap.">
      <div className="dd-bar" onDragOver={(e) => { e.preventDefault(); setAt(indexAt(e)); }} onDragLeave={() => setAt(null)}
        onDrop={(e) => { e.preventDefault(); const from = Number(e.dataTransfer?.getData("text/plain")); const to = at ?? from; setAt(null); set((l) => moved(l, from, to > from ? to - 1 : to)); }}>
        {items.map(([name, glyph, color], i) => <span key={name} data-i={i} draggable className={`dd-pin${at === i ? " is-before" : ""}${at === items.length && i === items.length - 1 ? " is-after" : ""}`} onDragStart={(e) => e.dataTransfer?.setData("text/plain", String(i))}><AppIcon glyph={glyph} color={color} size={28} /></span>)}
      </div>
    </Pad>
  );
}
/** The canvas's Layers list as its own copy works: a gap opens (no sliding rows), the ghost stays straight and lands with a move. */
function Layers() {
  const [items, set] = useState(["Text", "Arrow", "Rectangle", "Photo", "Light", "Pen stroke"]);
  const [d, setD] = useState<{ from: number; to: number; y: number; h: number; x: number; w: number; grab: number; mids: number[] } | null>(null);
  const start = (i: number) => (e: JSX.TargetedPointerEvent<HTMLElement>) => {
    const row = e.currentTarget, list = row.parentElement!, rects = [...list.querySelectorAll(".dd-row")].map((c) => c.getBoundingClientRect()), r = rects[i];
    let cur = { from: i, to: i, y: e.clientY, h: r.height, x: r.left, w: r.width, grab: e.clientY - r.top, mids: rects.map((q) => q.top + q.height / 2) };
    const move = (m: PointerEvent) => { const mid = m.clientY - cur.grab + cur.h / 2; cur = { ...cur, y: m.clientY, to: cur.mids.filter((x, k) => k !== cur.from && x < mid).length }; setD(cur); };
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); setD(null); if (cur.to !== cur.from) set((l) => moved(l, cur.from, cur.to)); };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  };
  const shown = d ? moved(items.map((x, i) => [x, i] as const), d.from, d.to) : items.map((x, i) => [x, i] as const);
  return (
    <Pad hint="Canvas Layers: its own copy (rebuilt here). The list is redrawn with a hole where the row will land; the ghost is straight, not tilted. Flows' tracks and Remotes' controls have a third and fourth copy.">
      <div className="dd-list">
        {shown.map(([it, i]) => <div key={it} className={`dd-row${d && i === d.from ? " dd-row--hole" : ""}`} onPointerDown={start(i)}><Icon name="grip" size={12} />{it}</div>)}
        {d && <div className="dd-row dd-row--flat" style={{ position: "fixed", left: d.x, width: d.w, top: d.y - d.grab }}><Icon name="grip" size={12} />{items[d.from]}</div>}
      </div>
    </Pad>
  );
}
function Panels() {
  const [layout, setLayout] = useState<DockLayout>({ left: { tabs: ["files", "used"] }, right: { tabs: ["props"] }, bottom: { tabs: ["lanes"] } });
  const body = (t: string) => <div className="dd-fill">{t}</div>;
  return (
    <div className="dd-dock">
      <Dock layout={layout} onLayoutChange={setLayout} zoneSizes={{ left: 200, right: 200, bottom: 120 }} panels={[
        { id: "files", title: "Files", icon: "folder", body: body("Files") }, { id: "used", title: "In use", icon: "files", body: body("In use") },
        { id: "props", title: "Properties", icon: "info", body: body("Properties") }, { id: "lanes", title: "Lanes", icon: "film", body: body("Lanes") },
      ]}><div className="dd-fill"><p className="dd-hint">Dock: its own code. Drag a panel's grip: a small label follows the pointer, the half or tab row it would take lights up. Tabs reorder the same way; nothing slides.</p></div></Dock>
    </div>
  );
}

// ---------- 3 · Dropping a file onto something ----------
function NativeFiles() {
  const [where, setWhere] = useState<Record<string, string>>({});
  const [over, setOver] = useState<string | null>(null);
  const folders = ["Hall", "Yard"], files = SHOTS.slice(0, 4).filter((f) => !where[f]);
  return (
    <Pad hint="The browser's drag and drop (Files: onto folders, the tree, the breadcrumb, board lanes, desktop icons, the bin, the taskbar; the progression's track). The browser draws the ghost; the target gets an accent border.">
      <div className="dd-grid">
        {folders.map((f) => <FileCard key={f} name={f} meta={`${Object.values(where).filter((x) => x === f).length} shots`} art={<AppIcon glyph="folder" color={5} size={40} />} dropTarget={over === f}
          onDragOver={(e) => { e.preventDefault(); setOver(f); }} onDragLeave={() => setOver(null)} onDrop={(e) => { e.preventDefault(); const id = e.dataTransfer?.getData("text/plain"); setOver(null); if (id) setWhere((w) => ({ ...w, [id]: f })); }} />)}
        {files.map((f) => <FileCard key={f} name={f} meta="Shot" art={<AppIcon glyph="slate" color={1} size={40} />} draggable onDragStart={(e) => e.dataTransfer?.setData("text/plain", f)} />)}
      </div>
    </Pad>
  );
}
/** The Timeline's Files panel as it works: a pointer drag with a label that follows and a line where the clip goes in. */
function PointerFiles() {
  const [clips, setClips] = useState(["Wide, hall", "Stairs, up"]);
  const [d, setD] = useState<{ x: number; y: number; label: string; line: [number, number, number] | null; at: number | null } | null>(null);
  const grab = (label: string) => (e: JSX.TargetedPointerEvent<HTMLElement>) => {
    const track = document.querySelector<HTMLElement>(".dd-track")!;
    let live: typeof d = null;
    const move = (m: PointerEvent) => {
      const box = track.getBoundingClientRect(), inside = m.clientY > box.top - 30 && m.clientY < box.bottom + 16;
      const rs = [...track.querySelectorAll(".dd-card")].map((c) => c.getBoundingClientRect()), at = inside ? rs.filter((r) => r.left + r.width / 2 < m.clientX).length : null;
      live = { x: m.clientX, y: m.clientY, label, at, line: at === null ? null : [at < rs.length ? rs[at].left - 3 : (rs[rs.length - 1]?.right ?? box.left) + 2, box.top, box.height] }; setD(live);
    };
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); setD(null); if (live?.at != null) { const at = live.at; setClips((c) => [...c.slice(0, at), label, ...c.slice(at)]); } };
    e.preventDefault(); addEventListener("pointermove", move); addEventListener("pointerup", up);
  };
  return (
    <Pad hint="A pointer drag of our own (Timeline: a file from its Files panel onto the lane; Shot: a content card onto the progression; Camera layouts: a control into a bar). A label follows the pointer, a line marks the gap.">
      <div className="dd-list dd-list--short">{SHOTS.slice(2, 6).map((f) => <div key={f} className="dd-row" onPointerDown={grab(f)}><AppIcon glyph="slate" color={1} size={20} />{f}</div>)}</div>
      <div className="dd-track">{clips.map((c, i) => <div key={c + i} className="dd-card">{c}</div>)}</div>
      {d && <>{d.line && <i className="dd-insert" style={{ left: d.line[0], top: d.line[1], height: d.line[2] }} />}<div className="oc-dock__ghost" style={{ left: d.x + 12, top: d.y + 12 }}>{d.label}</div></>}
    </Pad>
  );
}

// ---------- 4 · Selecting with a rectangle, borders ----------
function Marquee() {
  const [sel, setSel] = useState<string[]>([]);
  const m = useMarquee({ items: "[data-id]", attr: "data-id", selected: sel, onSelect: setSel });
  return (
    <div className="dd-marquee" onPointerDown={m.onPointerDown}>
      <p className="dd-hint">useMarquee (Files, the progression's lane): press on the empty part and drag. The desktop, the canvas and the Flows stage each have their own copy.</p>
      <div className="dd-grid">{SHOTS.map((f) => <FileCard key={f} data-id={f} name={f} meta="Shot" selected={sel.includes(f)} art={<AppIcon glyph="slate" color={1} size={40} />} onClick={() => setSel([f])} />)}</div>
      {m.band}
    </div>
  );
}
function Borders() {
  return (
    <div className="dd-borders">
      <ResizablePanel side="left" defaultSize={180} min={120} max={320} collapsible><div className="dd-fill">ResizablePanel: drag its border; pull far to close it.</div></ResizablePanel>
      <SplitView defaultSize={200} min={100} max={400} style={{ flex: 1 }}><div className="dd-fill">SplitView: drag the grip; arrow keys move it.</div><div className="dd-fill">Dock borders, table columns, window edges and the split between two snapped windows are four more border drags, each its own code.</div></SplitView>
    </div>
  );
}

const M = { w: 420, h: 360 };

export default defineBoard({
  name: "Drag and drop audit",
  issue: 539,
  rows: [
    {
      heading: "Drag and drop in the Studio today",
      note: <>
        <p>Click a frame, then drag in it. Every frame runs the real shared code where there is some; where an app has its own copy that only runs with its data, the frame is rebuilt to behave like that copy and says so.</p>
        <p>There are <strong>six kinds of drag</strong>: putting things in another order, dropping a thing onto a target, moving a thing freely on a surface, dragging a border, selecting with a rectangle, and scrubbing a value. The first two are where the Studio is inconsistent; they fill most of this board.</p>
      </>,
    },
    {
      heading: "1 · Another order, with the shared utility (useSort)",
      note: <p>Used by Shot content (cards and rows), Timeline clips, the Master timeline, Shot list rows, Devices' tabs, and a collection's photos in Files. The same feel everywhere it is used; two known faults, in the last two frames.</p>,
      frames: [
        { id: "sort-list", title: "A column", size: M, Component: SortList },
        { id: "sort-strip", title: "A row", size: { w: 760, h: 200 }, Component: SortStrip },
        { id: "sort-wrap", title: "Cards that wrap (#572)", size: { w: 520, h: 360 }, Component: SortWrap },
        { id: "sort-scroll", title: "A list that scrolls (#584)", size: M, Component: SortScroll },
      ],
    },
    {
      heading: "2 · Another order, done other ways",
      note: <p>Five more implementations of the same thing, each with a different feel: what follows the pointer, whether the others make room, and what marks the place.</p>,
      frames: [
        { id: "layers", title: "Canvas Layers (own copy, rebuilt)", size: M, Component: Layers },
        { id: "columns", title: "Table columns", size: { w: 620, h: 300 }, Component: Columns },
        { id: "native-bar", title: "Taskbar pins (browser drag and drop, rebuilt)", size: { w: 460, h: 200 }, Component: NativeBar },
        { id: "panels", title: "Panels and their tabs (Dock)", size: { w: 860, h: 420 }, Component: Panels },
      ],
    },
    {
      heading: "3 · Dropping a file onto something",
      note: <p>Two technologies for one idea. The browser's own drag and drop can leave the page (files from the computer come in this way) but we cannot style its ghost or animate neighbours. Our pointer drag looks like the rest of the app but stays inside one window.</p>,
      frames: [
        { id: "native-files", title: "Browser drag and drop (Files)", size: { w: 620, h: 420 }, Component: NativeFiles },
        { id: "pointer-files", title: "Our own pointer drag (Timeline, rebuilt)", size: { w: 620, h: 420 }, Component: PointerFiles },
      ],
    },
    {
      heading: "4 · A rectangle, and borders",
      frames: [
        { id: "marquee", title: "Selecting with a rectangle", size: { w: 620, h: 420 }, Component: Marquee },
        { id: "borders", title: "Borders", size: { w: 760, h: 300 }, Component: Borders },
      ],
    },
    {
      heading: "Every drag, by kind",
      note: <table className="dd-table">
        <thead><tr><th>Kind</th><th>Where</th><th>What follows the pointer</th><th>What marks the place</th><th>Code</th></tr></thead>
        <tbody>
          <tr><td rowSpan={7}>Another order</td><td>Shot content, Timeline clips, Master, Shot list rows, Devices' tabs, a collection's photos</td><td>The item, tilted, with a shadow</td><td>The others slide apart</td><td><code>useSort</code></td></tr>
          <tr><td>Canvas Layers</td><td>The row, straight</td><td>A hole in the list; the ghost glides into it on release</td><td>own, <code>CanvasEditor.tsx</code></td></tr>
          <tr><td>Flows tracks and groups</td><td>The row itself (no ghost)</td><td>The others slide, measured after each change</td><td>own, <code>ext/flows/lanes.tsx</code></td></tr>
          <tr><td>Remotes' controls (rows of one or two halves)</td><td>Nothing</td><td>A line at the row or half</td><td>own, <code>RemotesApp.tsx</code></td></tr>
          <tr><td>Table columns</td><td>Nothing</td><td>An accent line on the header</td><td>own, <code>Table.tsx</code></td></tr>
          <tr><td>Panels' tabs</td><td>A small label</td><td>The tab row or half lights up</td><td>own, <code>Dock.tsx</code></td></tr>
          <tr><td>Taskbar pins and tasks</td><td>The browser's faded copy</td><td>A line</td><td>browser drag and drop, <code>wm/Taskbar.tsx</code></td></tr>
          <tr><td rowSpan={4}>Onto a target</td><td>Files: rows and cards onto folders, the tree, the breadcrumb, board lanes, desktop icons, the bin, the taskbar; onto the progression's track; files from the computer</td><td>The browser's faded copy (of one item, also when several are dragged)</td><td>The target's border or background; a line on the track</td><td>browser drag and drop, <code>fileOps.tsx</code></td></tr>
          <tr><td>Timeline: a file from the Files panel onto the lane or into a placeholder</td><td>A small label</td><td>A line, or the placeholder</td><td>own, <code>TimelineApp.tsx</code></td></tr>
          <tr><td>Shot: a content card onto the progression</td><td>The card, tilted</td><td>The track</td><td><code>useSort</code>'s <code>out</code></td></tr>
          <tr><td>Camera layouts: a control into a bar; windows onto a desk in the task view</td><td>A label; the browser's copy</td><td>A line; the desk</td><td>own, <code>LayoutsApp.tsx</code>; browser, <code>TaskView.tsx</code></td></tr>
          <tr><td>Moving freely</td><td>Desktop icons (to a grid cell), windows (with snap previews), canvas objects, stage objects and lights, the map's pin</td><td>The thing itself</td><td>Snap lines or a preview where there are any</td><td>each its own; canvas and stage converge in #558</td></tr>
          <tr><td>A border</td><td>Panels (ResizablePanel, Dock), SplitView, table columns, window edges, two snapped windows, the canvas's paper</td><td>The border</td><td>Live</td><td><code>useGrip</code> for two of them, the rest own</td></tr>
          <tr><td>A rectangle</td><td>Files, the progression's lane · the desktop · the canvas · the Flows stage</td><td>The rectangle</td><td>What it touches is selected, live</td><td><code>useMarquee</code> for the first two, the rest own</td></tr>
          <tr><td>Scrubbing a value</td><td>Sliders, colour fields, the time ruler and playheads, a clip's length, keyframes</td><td>The handle</td><td>Live</td><td>each its own; consistent enough, not part of this</td></tr>
        </tbody>
      </table>,
    },
    {
      heading: "The phone",
      note: <>
        <p>The phone and tablet have few drags, all touch gestures written on the system's own responder: reordering the shot list's rows by a grip (<code>shotlist/reorder.tsx</code>, the only reorder), pulling a sheet taller, sliders and the colour field, pan and zoom in the photo viewer, the divider and keyframes in the Flows editor, the playhead on the stage. Tabs on this device are ordered with arrow buttons, not by dragging.</p>
        <p>Proposed for the phone: the shot list's <code>ReorderList</code> moves into <code>src/ui</code> as the one way to reorder a list (a grip, the row lifts, the others make room, the list scrolls near its edges), and Tabs on this device uses it. Nothing else changes.</p>
      </>,
    },
    {
      heading: "Proposed: the common cases",
      note: <ol>
        <li><strong>Another order</strong> always feels the same: the item lifts and follows the pointer (tilted, shadow), the others slide apart, release drops it in. One utility (<code>useSort</code>) with a column, a row and a <strong>grid</strong> mode (#572), correct while the list scrolls and scrolling by itself near its edges (#584), Alt + arrows from the keyboard, Esc cancels. Layers, Flows tracks, Remotes' controls, table columns, panel tabs and the taskbar's pins move onto it.</li>
        <li><strong>Onto a target</strong> always looks the same: what you drag follows the pointer as a small card with its icon and name, and a count when it is several; a target that takes it gets the accent border, one that doesn't shows nothing; in a list or lane a line marks the gap. One utility for "a thing dragged onto targets", used by Files, the desktop, the taskbar, the board lanes, the Timeline, the Shot app and Camera layouts.</li>
        <li><strong>Which technology:</strong> our own pointer drag inside the Studio, for the look and the animation. The browser's drag and drop only for what crosses the page's edge: files coming in from the computer. (To settle: with extra OS windows, #567, a drag between two of our windows needs the browser's drag or a hand-over; that is decided when #567 is built.)</li>
        <li><strong>A rectangle:</strong> <code>useMarquee</code> everywhere; the desktop moves onto it now, canvas and stage with #558.</li>
        <li><strong>Borders:</strong> one grip (<code>useGrip</code>) for panels, splits and table columns; windows keep their own.</li>
        <li><strong>Always:</strong> a drag starts after 5 px; Esc cancels and puts everything back; the release of a drag is never a click; no text gets selected while dragging; a drag that cannot drop here shows the not-allowed cursor.</li>
        <li><strong>Not now:</strong> moving freely on a surface (canvas, stage: #558) and scrubbing values.</li>
      </ol>,
    },
  ],
});
