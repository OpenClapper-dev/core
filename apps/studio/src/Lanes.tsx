// The Lanes view of the file browser (docs/rewrite/07-organisation.md, "Finding and bulk editing"): the
// files listed, in lanes by the value of one single-choice property; dragging a file (or the selected ones)
// to another lane sets it. It works on every file type and has the layouts of the first app's Metadata board:
// lanes as columns or rows, S · M · L, or Fit (every lane shares the room, nothing scrolls).
import { colorCss, cx, Segmented, Select, useDropTargets, type Dragged } from "@openclapper/design";
import { allowedOptions, type PropertyDef } from "@openclapper/model";
import type { FileRec } from "./api";
import { count } from "./count";
import * as ops from "./fileOps";
import { toastError } from "./hosts";
import { labelOf, readerOf, setValues, type Definition } from "./props";

export type LanesLayout = { by: string | null; dir: "columns" | "rows"; size: "s" | "m" | "l" | "fit" };
export const LANES_DEFAULT: LanesLayout = { by: null, dir: "columns", size: "m" };

interface Props {
  projectId: string;
  items: readonly FileRec[];
  /** The project's files. */
  files: readonly FileRec[] | null;
  defs: readonly Definition[];
  layout: LanesLayout;
  onLayout: (l: LanesLayout) => void;
  selected: readonly string[];
  /** A file as a card (the browser's own, with its picture and menu). */
  card: (f: FileRec) => preact.ComponentChildren;
}

/** The single choices that can make lanes: shown on at least one of the listed files' types. */
export const laneProperties = (defs: readonly Definition[], items: readonly FileRec[]) => {
  const types = new Set(items.map((f) => f.type));
  return defs.filter((d) => d.def.field === "choice" && d.def.attached.some((a) => types.has(a.type) && !a.hidden));
};

export function Lanes({ projectId, items, files, defs, layout, onLayout, selected, card }: Props) {
  const lanesFrom = laneProperties(defs, items);
  const by = lanesFrom.find((d) => d.id === layout.by) ?? lanesFrom[0] ?? null;
  const drops = useDropTargets();
  if (!by) return <p className="st-note st-lanes__none">Lanes need a single-choice property on these files. Add one in Settings › Properties.</p>;
  const def: PropertyDef = by.def;
  const carries = (f: FileRec) => def.attached.some((a) => a.type === f.type);
  const shown = items.filter(carries);
  const lanes = [...(def.options ?? []).map((o) => ({ id: o.id, label: o.label, color: o.color })), { id: "", label: "No value", color: 0 }];
  const read = readerOf(files), laneOf = (f: FileRec) => read.value(f, by) ?? "", parent = defs.find((d) => d.id === def.dependsOn?.property);
  const inLane = (id: string) => shown.filter((f) => laneOf(f) === id);
  /** The dragged files that are in a lane, in another one than this one. */
  const forLane = (lane: string, d: Dragged) => (ops.FILES.in(d) ?? []).filter((id) => shown.some((f) => f.id === id && laneOf(f) !== lane));
  const drop = (lane: string, d: Dragged) => {
    const moving = forLane(lane, d);
    // A lane a dependent choice does not allow for a file's parent value is refused by the server, with the reason.
    if (def.dependsOn && lane) {
      const bad = moving.find((id) => !allowedOptions(def, parent && read.value(shown.find((f) => f.id === id)!, parent)).some((o) => o.id === lane));
      if (bad) { toastError(new Error(`“${labelOf(shown.find((f) => f.id === bad)!)}”: this ${by.name.toLowerCase()} does not fit the property it depends on`)); return; }
    }
    void setValues(projectId, moving, { [by.id]: lane || null }).catch(toastError);
  };
  return (
    <div className="st-lanes-wrap">
      <div className="st-lanes__bar">
        <span className="st-note">Lanes by</span>
        <Select size="sm" value={by.id} onChange={(v) => onLayout({ ...layout, by: v })} options={lanesFrom.map((d) => ({ value: d.id, label: d.name }))} aria-label="Lanes by" />
        <span style={{ flex: 1 }} />
        <Segmented label="Lanes" value={layout.dir} onChange={(v) => onLayout({ ...layout, dir: v as LanesLayout["dir"] })} options={[{ value: "columns", icon: "columns", title: "Lanes side by side" }, { value: "rows", icon: "rows", title: "Lanes stacked" }]} />
        <Segmented label="Size" value={layout.size} onChange={(v) => onLayout({ ...layout, size: v as LanesLayout["size"] })} options={[{ value: "s", label: "S" }, { value: "m", label: "M" }, { value: "l", label: "L" }, { value: "fit", label: "Fit" }]} />
      </div>
      {shown.length < items.length && <p className="st-note st-lanes__note">{count(items.length - shown.length, "file")} without “{by.name}” {items.length - shown.length === 1 ? "is" : "are"} not shown.</p>}
      <div className={cx("st-lanes", `st-lanes--${layout.dir}`, `st-lanes--${layout.size}`)}>
        {lanes.map((l) => {
          const list = inLane(l.id);
          return (
            <section key={l.id || "none"} className={cx("st-lane", drops.over === `lane:${l.id}` && "is-drop")}
              {...drops.target(`lane:${l.id}`, { accepts: (d) => forLane(l.id, d).length > 0, onDrop: (d) => drop(l.id, d) })}>
              <header className="st-lane__head"><i style={{ background: colorCss(l.color) }} /><strong>{l.label}</strong><span className="st-note">{list.length}</span>{selected.length > 0 && list.some((f) => selected.includes(f.id)) && <span className="st-note">· {list.filter((f) => selected.includes(f.id)).length} selected</span>}</header>
              <div className="st-lane__cards">{list.map((f) => card(f))}</div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
