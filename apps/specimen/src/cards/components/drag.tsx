// Dragging, the common cases (docs/design.md, "Drag and drop"): another order in a column, a row, a grid and a list that
// scrolls, and things dragged onto targets.
import { useState } from "preact/hooks";
import { AppIcon, FileCard, Icon, cx, dragKind, dragThing, insertAt, layerOf, moved, useDropTargets, useSort, type Dragged, type SortAxis } from "@openclapper/design";
import { createPortal } from "preact/compat";
import { L, Pair } from "../../kit";

const SHOTS = ["Wide, hall", "Stairs, up", "Door, close", "Window light", "Corridor push", "Roof, dusk", "Yard, wide", "Insert, key"];
const LAYERS = Array.from({ length: 30 }, (_, i) => `Layer ${i + 1}`);

function Sorted({ axis, start, className }: { axis: SortAxis; start: string[]; className: string }) {
  const [items, setItems] = useState(start);
  const sort = useSort(axis, (from, to) => setItems((l) => moved(l, from, to)));
  return (
    <div className={className}>
      {items.map((it, i) => <div key={it} data-sort role="button" tabIndex={0} aria-label={`Move ${it}`} className="sd-item" style={sort.style(i)} onPointerDown={sort.start(i)} onKeyDown={sort.keys(i)}><Icon name="grip" size={12} />{it}</div>)}
      {sort.ghost((from) => <div className="sd-item"><Icon name="grip" size={12} />{items[from]}</div>)}
    </div>
  );
}

const SHOT = dragKind<string[]>("specimen-shots");

/** Files onto folders (a locked one takes nothing), and into a lane where a line marks the gap. Ctrl-click selects several. */
function Onto() {
  const [where, setWhere] = useState<Record<string, string>>({});
  const [lane, setLane] = useState(["Establishing", "Close-up"]);
  const [sel, setSel] = useState<string[]>([]);
  const [line, setLine] = useState<{ at: ReturnType<typeof insertAt>["line"]; layer: Element } | null>(null);
  const drops = useDropTargets();
  const files = SHOTS.slice(0, 4).filter((f) => !where[f]);
  const folder = (name: string, locked = false) => (
    <FileCard key={name} name={name} meta={locked ? "Takes nothing" : `${Object.values(where).filter((x) => x === name).length} shots`} art={<AppIcon kind="folder" glyph={locked ? "lock" : "folder"} color={locked ? 12 : 5} size={36} />} dropTarget={drops.over === name}
      {...drops.target(name, { takes: (d, mode) => (locked || !SHOT.in(d) ? null : `${{ move: "Move to", copy: "Copy to", link: "Link in" }[mode]} ${name}`), onDrop: (d) => { setWhere((w) => ({ ...w, ...Object.fromEntries(SHOT.in(d)!.map((id) => [id, name])) })); setSel([]); } })} />
  );
  const gap = (host: HTMLElement, e: PointerEvent) => insertAt(host, [...host.querySelectorAll(".sd-item")], e, "x");
  const thing = (f: string): Dragged => { const ids = sel.includes(f) ? sel : [f]; return SHOT.of(ids, { icon: ids.length > 1 ? <Icon name="files" /> : <AppIcon kind="file" glyph="film-frame" color={1} size={20} />, name: ids.length > 1 ? `${ids.length} files` : f, count: ids.length }); };
  return (
    <>
      <div className="sd-files">
        {folder("Hall")}{folder("Locked", true)}
        {files.map((f) => <FileCard key={f} name={f} meta="Shot" selected={sel.includes(f)} art={<AppIcon kind="file" glyph="film-frame" color={1} size={36} />}
          onClick={(e) => setSel((s) => (e.ctrlKey || e.metaKey ? (s.includes(f) ? s.filter((x) => x !== f) : [...s, f]) : [f]))} onPointerDown={(e) => dragThing(e, () => thing(f))} />)}
      </div>
      <div className={cx("sd-lane", drops.over === "lane" && "is-drop")} {...drops.target("lane", {
        takes: (d) => (SHOT.in(d) ? "Add to the lane" : null),
        onOver: (_, e, host) => setLine(e && { at: gap(host, e).line, layer: layerOf(host) }),
        onDrop: (d, e, host) => { const at = gap(host, e).index; setLane((l) => [...l.slice(0, at), ...SHOT.in(d)!, ...l.slice(at)]); },
      })}>{lane.map((x, i) => <span key={`${x}${i}`} className="sd-item">{x}</span>)}</div>
      {line && createPortal(<i className="oc-drop-line" style={line.at} />, line.layer)}
    </>
  );
}

function Demo() {
  return (
    <div>
      <L>useSort · a column: drag a row, or focus it and press Alt ↑ ↓ · Esc puts it back</L>
      <Sorted axis="y" start={SHOTS.slice(0, 4)} className="sd-col" />
      <L>useSort · a row: Alt ← →</L>
      <Sorted axis="x" start={SHOTS.slice(0, 3)} className="sd-row" />
      <L>useSort · a grid, items that wrap: Alt and all four arrows</L>
      <Sorted axis="grid" start={SHOTS} className="sd-grid" />
      <L>useSort · in a list that scrolls: near an edge it scrolls by itself, the wheel works too</L>
      <Sorted axis="y" start={LAYERS} className="sd-col sd-col--scroll" />
      <L>dragThing, useDropTargets · onto a folder, or into a lane where a line marks the gap · the label says what a drop does, Ctrl and Alt change it (the demo moves all the same) · Ctrl-click for several</L>
      <Onto />
    </div>
  );
}

export default function Card() { return <Pair Demo={Demo} />; }
