// What the stage shows (docs/features/timeline.md, "Source and programme"): one item looked at (Source), what is cut from
// them (the programme: a timeline's Master, a shot's Progression), or both beside each other. A collection, and a shot with a
// progression, have a strip of what they hold.
import type { ComponentChildren } from "preact";
import { useRef, useState } from "preact/hooks";
import { AppIcon, Button, cx, EmptyState, useGrip, type Command } from "@openclapper/design";
import { allClips, tracksOf } from "@openclapper/model";
import type { FileRec } from "../api";
import { photosOf } from "../collections";
import { fileSlate, kindOf } from "../fileKinds";
import { dragFiles } from "../fileOps";
import { useAppView } from "../prefs";
import { labelOf } from "../props";
import { progressionsOf } from "../shots/progression";
import { Pic } from "../shots/Pic";
import { see } from "../shots/picture";

export type StageMode = "source" | "both" | "programme";
/** Which of them the stage shows, kept with the account per app, and View › Stage. `programme`: what it is called there; `off`: there is none, or something else has the stage. */
export function useStageMode(app: string, programme: string, off: boolean): { mode: StageMode; setMode: (m: StageMode) => void; command: Command } {
  const [mode, setMode] = useAppView<StageMode>(app, "stage", "programme");
  return { mode, setMode, command: { id: "stage", label: "Stage", icon: "columns", disabled: off, value: mode, pick: (m) => setMode(m as StageMode), options: [{ value: "source", label: "Source" }, { value: "both", label: "Both" }, { value: "programme", label: programme }] } };
}

interface Held { id: string; label: string; /** What adding it adds. */ adds: string }
/** What a file holds, in its order: a collection's photos, what a shot's progression shows. One thing, for any other. */
function heldBy(x: FileRec, files: readonly FileRec[], map: ReadonlyMap<string, FileRec>): Held[] {
  if (x.type === "collection") return photosOf(x, files as FileRec[]).map((p) => ({ id: p.id, label: labelOf(p), adds: p.id }));
  const prog = x.type === "shot" ? progressionsOf(x, map)[0] : undefined;
  // A shot goes in whole, whichever of its pictures is looked at.
  const seen = prog ? [...new Set(allClips(tracksOf(prog.body)).sort((a, b) => a.at - b.at).flatMap((c) => (c.file && map.has(c.file) ? [c.file] : [])))] : [];
  return seen.length ? seen.map((id) => ({ id, label: labelOf(map.get(id)!), adds: x.id })) : [{ id: x.id, label: labelOf(x), adds: x.id }];
}

/** The item looked at. `add`: puts it into the programme, as a drag does; `instead`: what shows where there is no picture of it. */
export function Source({ x, files, map, add, into, acts, instead, onOpen }: { x: FileRec | null; files: readonly FileRec[]; map: ReadonlyMap<string, FileRec>; add?: (id: string) => void; /** What it is added to. */ into: string; acts?: ComponentChildren; instead?: ComponentChildren; onOpen: (x: FileRec) => void }) {
  const [at, setAt] = useState(0), held = x ? heldBy(x, files, map) : [], i = Math.min(at, held.length - 1), one = held[i], file = one && map.get(one.id);
  const step = (d: 1 | -1) => setAt(Math.min(held.length - 1, Math.max(0, i + d)));
  return (
    <div className="src-pane" tabIndex={-1} onKeyDown={(e) => { if (held.length > 1 && (e.key === "ArrowLeft" || e.key === "ArrowRight") && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); step(e.key === "ArrowRight" ? 1 : -1); } }}>
      <header className="src-head"><b>Source</b>{x && <><AppIcon {...fileSlate(x)} size={16} /><span className="src-head__name">{labelOf(x)}{held.length > 1 && one && <small> · {one.label}</small>}</span></>}
        {held.length > 1 && <span className="oc-num">{i + 1} / {held.length}</span>}
        <span className="src-head__acts">{acts}{add && one && <Button size="sm" variant="quiet" icon="plus" title={`Into ${into}; or drag the picture there`} onClick={() => add(one.adds)}>Add</Button>}</span>
      </header>
      {instead ?? (!x ? <div className="sh-stage is-empty"><EmptyState icon="image" title="Nothing to look at yet">Click an item of the list to look at it here.</EmptyState></div>
        : <div className="sh-stage" onPointerDown={add && one ? (e) => { if (e.button === 0) dragFiles(e, map, () => { const f = map.get(one.adds); return f ? [f] : []; }); } : undefined} onDblClick={() => onOpen(x)}>
            {file ? <div className="sh-box"><Pic seen={see(file.id, map)} /></div> : <EmptyState icon={kindOf(x.type).glyph} title="Nothing in it yet" />}
          </div>)}
      {held.length > 1 && <div className="src-strip" role="listbox" aria-label={`What ${labelOf(x!)} holds`}>
        {held.map((h, k) => <button key={h.id} type="button" role="option" aria-selected={k === i} className={cx("src-cell", k === i && "is-on")} title={h.label} onClick={() => setAt(k)}><span className="sh-box"><Pic seen={see(h.id, map)} lazy /></span></button>)}
      </div>}
    </div>
  );
}

/** The stage in the mode it is in: Source and the programme beside each other with a grip between, or one of them. */
export function StageSplit({ mode, name, source, children }: { mode: StageMode; name: string; source: ComponentChildren; children: ComponentChildren }) {
  const box = useRef<HTMLDivElement>(null), [px, setPx] = useState<number | null>(null), wide = box.current?.clientWidth ?? 800;
  const grip = useGrip(box, px ?? wide / 2, setPx, { min: 200, max: Math.max(220, wide - 220) });
  // The programme stays the same element in every mode: its editor keeps the zoom and what is selected.
  return (
    <div ref={box} className={cx("src-split", `is-${mode}`)}>
      {mode !== "programme" && <div key="source" className="src-side" style={mode === "both" && px !== null ? { flex: `0 0 ${px}px` } : undefined}>{source}</div>}
      {mode === "both" && <button key="grip" type="button" role="separator" aria-orientation="vertical" aria-label="Resize Source" title="Drag to resize, double-click for halves" className={cx("oc-grip", grip.dragging && "is-dragging")} {...grip.props} onDblClick={() => setPx(null)} />}
      {mode !== "source" && <div key="programme" className="src-side">{mode === "both" && <header className="src-head"><b>{name}</b></header>}{children}</div>}
    </div>
  );
}
