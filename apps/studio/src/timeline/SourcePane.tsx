// The Source pane of a timeline window (docs/features/timeline.md): a file from the Files panel looked at large,
// beside the cut (Master), before it goes in. A collection, a canvas with frames and a shot with a progression
// show a filmstrip of what they hold; the picture shown is what Add and a drag put into the cut.
import { AppIcon, Button, EmptyState, cx } from "@openclapper/design";
import type { CanvasBody } from "@openclapper/model";
import { useState } from "preact/hooks";
import type { FileRec } from "../api";
import { photosOf } from "../collections";
import { fileSlate, kindOf } from "../fileKinds";
import { Pic } from "../shots/Pic";
import { see, type Mode, type PicCtx, type Seen } from "../shots/picture";
import { labelOf } from "../props";
import { blocksOf } from "./cut";

/** What goes into the cut: a file, or one frame of a canvas. */
export type ClipRef = { file: string; frame?: string };

interface Member { key: string; label: string; seen: Seen | null; overlay?: string | null; add: ClipRef | null }

/** The pictures a file holds, in order: a collection's photos, a canvas and its frames, a shot's progression. */
function membersOf(x: FileRec, files: FileRec[], map: ReadonlyMap<string, FileRec>, ctx: PicCtx, overlaySrc: (id: string | null | undefined) => string | null): Member[] {
  if (x.type === "collection") return photosOf(x, files).map((p) => ({ key: p.id, label: labelOf(p), seen: see({ to: p.id }, ctx), add: { file: p.id } }));
  if (x.type === "shot") {
    // As the cut plays it: one segment per picture of its progression (or its first picture); the shot goes in whole.
    const segs = blocksOf([{ id: "source", file: x.id, ms: 1 }], map)[0]?.segs ?? [];
    return segs.map((s, i) => ({ key: String(i), label: segs.length > 1 ? `Picture ${i + 1}` : labelOf(x), seen: s.ref ? see(s.ref, ctx, s.def ?? null) : null, overlay: overlaySrc(s.overlay), add: { file: x.id } }));
  }
  const whole: Member = { key: "", label: labelOf(x), seen: see({ to: x.id }, ctx), add: { file: x.id } };
  if (x.type !== "canvas") return [whole];
  const frames = (x.body as unknown as CanvasBody | undefined)?.frames ?? [];
  return [whole, ...frames.map((fr) => ({ key: fr.id, label: `${labelOf(x)} · ${fr.name}`, seen: see({ to: x.id, frame: fr.id }, ctx), add: { file: x.id, frame: fr.id } }))];
}

export function SourcePane({ x, frame, files, map, ctx, mode, overlaySrc, canAdd, onAdd, drag }: {
  x: FileRec | undefined; frame?: string; files: FileRec[]; map: ReadonlyMap<string, FileRec>; ctx: PicCtx; mode: Mode;
  overlaySrc: (id: string | null | undefined) => string | null;
  /** False while the timeline is read-only or the cut is locked. */
  canAdd: boolean;
  onAdd: (r: ClipRef) => void;
  /** Starts the same drag as a row of the Files panel. */
  drag: (r: ClipRef, label: string) => (e: PointerEvent) => void;
}) {
  const members = x && !x.deleted_at ? membersOf(x, files, map, ctx, overlaySrc) : [];
  const [at, setAt] = useState(() => Math.max(0, members.findIndex((m) => m.key === (frame ?? ""))));
  const i = Math.min(at, Math.max(0, members.length - 1));
  const m = members[i];
  const step = (d: number) => setAt(Math.min(members.length - 1, Math.max(0, i + d)));
  const head = (
    <div className="tl-panehead">
      <b>Source</b>
      {x && <><AppIcon {...fileSlate(x)} size={16} /><span className="tl-panehead__name">{m?.label ?? labelOf(x)}</span></>}
      {members.length > 1 && <span className="oc-num tl-panehead__count">{i + 1} / {members.length}</span>}
      <span style={{ flex: 1 }} />
      {m?.add && <Button size="sm" variant="quiet" icon="plus" disabled={!canAdd} title="After the selected clip" onClick={() => onAdd(m.add!)}>Add to the timeline</Button>}
    </div>
  );
  if (!x) return <div className="tl-source">{head}<div className="sh-stage is-empty"><EmptyState icon="image" title="Nothing to look at yet">Click a file in the Files panel to look at it here.</EmptyState></div></div>;
  return (
    <div className="tl-source" tabIndex={0} onKeyDown={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); step(e.key === "ArrowLeft" ? -1 : 1); } }}>
      {head}
      <div className={cx("sh-stage", !m?.seen && "is-empty")} onPointerDown={m?.add && canAdd ? drag(m.add, m.label) : undefined}>
        {!m ? <EmptyState icon={kindOf(x.type).glyph} title={x.deleted_at ? "In the recycle bin" : "Nothing in it yet"} />
          : m.seen ? <div className="sh-box"><Pic seen={m.seen} mode={mode} overlay={m.overlay} label /></div>
            : <EmptyState icon="slate" title="No picture yet" />}
      </div>
      {members.length > 1 && (
        <div className="tl-source__strip" role="listbox" aria-label={`What ${labelOf(x)} holds`}>
          {members.map((y, k) => (
            <button type="button" key={y.key} role="option" aria-selected={k === i} className={cx("tl-source__cell", k === i && "is-on")} title={y.label} onClick={() => setAt(k)}>
              <span className="sh-box">{y.seen ? <Pic seen={y.seen} overlay={y.overlay} /> : null}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
