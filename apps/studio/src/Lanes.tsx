// The Lanes view of the file browser (docs/rewrite/07-organisation.md, "Finding and bulk editing"): the
// files listed, in lanes by the value of one property, a single choice or a reference to one file (#579);
// dragging a file (or the selected ones) to another lane sets it. It works on every file type and has the
// layouts of the first app's Metadata board: lanes as columns or rows, S · M · L, or Fit (every lane shares
// the room, nothing scrolls).
import { Button, colorCss, cx, Segmented, Select, Switch, useDropTargets, type Dragged } from "@openclapper/design";
import { allowedOptions, attachedTo, editTargets, FIELD_LABELS, lanesOf, type Lane } from "@openclapper/model";
import type { ComponentChildren } from "preact";
import type { FileRec } from "./api";
import { launch } from "./apps/registry";
import { count } from "./count";
import * as ops from "./fileOps";
import { toastError } from "./hosts";
import { FileLabel } from "./labels";
import { labelOf, readerOf, setValues, type Definition } from "./props";

export type LanesLayout = { by: string | null; dir: "columns" | "rows"; size: "s" | "m" | "l" | "fit"; hideEmpty?: boolean };
export const LANES_DEFAULT: LanesLayout = { by: null, dir: "columns", size: "m" };

interface Props {
  projectId: string;
  items: readonly FileRec[];
  /** The project's files. */
  files: readonly FileRec[] | null;
  map: ReadonlyMap<string, FileRec>;
  /** The property the lanes are by, and those that can make lanes here. */
  by: Definition;
  from: readonly Definition[];
  /** The file whose value counts for another: a collection's photo. */
  standsFor: (f: FileRec, d: Definition) => FileRec;
  photosOf: (collection: FileRec) => FileRec[];
  layout: LanesLayout;
  onLayout: (l: LanesLayout) => void;
  selected: readonly string[];
  /** The mark of a file in a lane's head. */
  icon: (f: FileRec, size: number) => ComponentChildren;
  onOpen: (f: FileRec) => void;
  /** A file as a card (the browser's own, with its picture and menu). */
  card: (f: FileRec) => ComponentChildren;
}

/** In place of the lanes where no property of the files can make them: what can, and why those that come close do not. */
export function NoLanes({ defs, types }: { defs: readonly Definition[]; types: ReadonlySet<string> }) {
  const here = defs.filter((d) => d.def.attached.some((a) => types.has(a.type) && !a.hidden));
  const why = (list: Definition[], what: string) => list.length > 0 && <> {list.map((d, i) => <>{i > 0 && (i === list.length - 1 ? " and " : ", ")}<em>{d.name}</em></>)} {list.length === 1 ? "holds" : "hold"} several {what} and cannot make lanes.</>;
  return (
    <div className="st-lanes__none">
      <p className="st-note">Lanes come from a single choice or a reference to one file.{why(here.filter((d) => d.def.field === "reference"), "files")}{why(here.filter((d) => d.def.field === "multi"), "options")}</p>
      <Button size="sm" icon="tag" onClick={() => { launch({ app: "settings", state: { tab: "properties" } }); }}>Settings › Properties</Button>
    </div>
  );
}

export function Lanes({ projectId, items, files, map, by, from, standsFor, photosOf, layout, onLayout, selected, icon, onOpen, card }: Props) {
  const drops = useDropTargets();
  const def = by.def, read = readerOf(files), parent = read.defs.find((d) => d.id === def.dependsOn?.property);
  const lanes = lanesOf(items, by, read, files ?? [], { as: (f) => standsFor(f, by), hideEmpty: layout.hideEmpty });
  const without = items.filter((f) => !attachedTo(def, standsFor(f, by).type)).length;
  const valueOf = (f: FileRec) => { const v = read.value(f, by); return (Array.isArray(v) ? v[0] : v) ?? null; };
  /** The dragged files that would get another value here; a collection stands for its photos where those carry the property. */
  const forLane = (lane: Lane<FileRec>, d: Dragged): FileRec[] => {
    // A file that is gone cannot be set.
    if (def.field === "reference" && lane.value && !lane.target) return [];
    const list = (ops.FILES.in(d) ?? []).map((id) => map.get(id)).filter((f): f is FileRec => !!f);
    return (attachedTo(def, "photo") ? editTargets(list, photosOf).files : list).filter((f) => attachedTo(def, f.type) && valueOf(f) !== lane.value);
  };
  const drop = (lane: Lane<FileRec>, d: Dragged) => {
    const moving = forLane(lane, d);
    // A lane a dependent choice does not allow for a file's parent value is refused by the server, with the reason.
    if (def.dependsOn && lane.value) {
      const bad = moving.find((f) => !allowedOptions(def, parent && read.value(f, parent)).some((o) => o.id === lane.value));
      if (bad) { toastError(new Error(`“${labelOf(bad)}”: this ${by.name.toLowerCase()} does not fit the property it depends on`)); return; }
    }
    void setValues(projectId, moving.map((f) => f.id), { [by.id]: lane.value && def.field === "reference" ? [lane.value] : lane.value }).catch(toastError);
  };
  return (
    <div className="st-lanes-wrap">
      <div className="st-lanes__bar">
        <span className="st-note">Lanes by</span>
        <Select size="sm" value={by.id} onChange={(v) => onLayout({ ...layout, by: v })} options={from.map((d) => ({ value: d.id, label: d.name, hint: FIELD_LABELS[d.def.field] }))} aria-label="Lanes by" />
        <Switch checked={!!layout.hideEmpty} onChange={(hideEmpty) => onLayout({ ...layout, hideEmpty })}>Hide empty lanes</Switch>
        <span style={{ flex: 1 }} />
        <Segmented label="Lanes" value={layout.dir} onChange={(v) => onLayout({ ...layout, dir: v as LanesLayout["dir"] })} options={[{ value: "columns", icon: "columns", title: "Lanes side by side" }, { value: "rows", icon: "rows", title: "Lanes stacked" }]} />
        <Segmented label="Size" value={layout.size} onChange={(v) => onLayout({ ...layout, size: v as LanesLayout["size"] })} options={[{ value: "s", label: "S" }, { value: "m", label: "M" }, { value: "l", label: "L" }, { value: "fit", label: "Fit" }]} />
      </div>
      {without > 0 && <p className="st-note st-lanes__note">{count(without, "file")} without “{by.name}” {without === 1 ? "is" : "are"} not shown.</p>}
      <div className={cx("st-lanes", `st-lanes--${layout.dir}`, `st-lanes--${layout.size}`)}>
        {lanes.map((l) => {
          const chosen = l.files.filter((f) => selected.includes(f.id)).length, target = l.target;
          return (
            <section key={l.id} className={cx("st-lane", drops.over === `lane:${l.id}` && "is-drop")}
              {...drops.target(`lane:${l.id}`, { takes: (d) => (forLane(l, d).length ? `Move to ${target ? labelOf(target) : l.label}` : null), onDrop: (d) => drop(l, d) })}>
              <header className={cx("st-lane__head", target && "st-lane__head--file")} onDblClick={target && (() => onOpen(target))}>
                {target ? icon(target, 20) : def.field === "choice" && <i style={{ background: colorCss(l.color ?? 0) }} />}
                <strong>{target ? <FileLabel f={target} /> : l.label}</strong><span className="st-note">{l.files.length}</span>{chosen > 0 && <span className="st-note">· {chosen} selected</span>}
              </header>
              <div className="st-lane__cards">{l.files.map((f) => card(f))}</div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
