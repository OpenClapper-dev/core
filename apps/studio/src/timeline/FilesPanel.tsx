// The Files panel of a timeline window (docs/features/timeline.md): the project's photos, canvases, shots and
// collections, as a list (a collection or a canvas opens in place to its photos or frames) or as cards (a collection
// is one card to scrub through, as in Files). A click looks at a file in the Source pane; a drag or the plus puts it
// into the cut (a collection: its photos, in its order, one clip each); a double-click opens it in its own app.
import { AppIcon, Button, FileCard, FileGrid, cx, type CollectionMark } from "@openclapper/design";
import type { CanvasBody } from "@openclapper/model";
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import type { FileRec } from "../api";
import { photosOf, tintOf } from "../collections";
import { kindOf } from "../fileKinds";
import { imageUrl } from "../media";
import { thumbOf } from "../photoParts";
import { Pic } from "../shots/Pic";
import type { Seen } from "../shots/picture";
import type { ClipRef } from "./SourcePane";

export type FilesView = "list" | "cards";
/** Cards across the panel: as many as fit, or a fixed one or two (one makes each picture as wide as the panel). */
export type FilesCols = "auto" | "1" | "2";

export function FilesPanel({ view, cols = "auto", offered, files, map, mark, shown, canAdd, thumbSeen, look, open: openOwn, add, drag }: {
  view: FilesView;
  cols?: FilesCols;
  /** The files that pass the panel's search and type filter. */
  offered: FileRec[];
  files: FileRec[]; map: ReadonlyMap<string, FileRec>; mark: CollectionMark;
  /** What the Source pane shows (marked as chosen). */
  shown: ClipRef | null;
  canAdd: boolean;
  thumbSeen: (fid: string, frame?: string) => Seen | null;
  /** A click looks at it in Source. */
  look: (r: ClipRef) => void;
  /** A double-click opens it in its own app. */
  open: (fid: string) => void;
  add: (r: ClipRef | ClipRef[]) => void;
  drag: (r: ClipRef | ClipRef[], label: string) => (e: PointerEvent) => void;
}) {
  const [open, setOpen] = useState<string[]>([]);
  const inColl = (x: FileRec) => !!x.container && map.get(x.container)?.type === "collection";
  const top = offered.filter((x) => !inColl(x)).sort((a, b) => kindOf(a.type).label.localeCompare(kindOf(b.type).label) || a.name.localeCompare(b.name, undefined, { numeric: true }));
  const framesOf = (x: FileRec) => (x.type === "canvas" ? ((x.body as unknown as CanvasBody | undefined)?.frames ?? []) : []);
  const isShown = (r: ClipRef) => shown?.file === r.file && (shown.frame ?? "") === (r.frame ?? "");
  const plus = (r: ClipRef | ClipRef[], label: string) => <Button size="sm" variant="quiet" icon="plus" label={`Add ${label} to the cut`} disabled={!canAdd} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); add(r); }} />;
  const hint = "Click to look at it in Source, double-click to open it; drag it into the cut (onto a placeholder fills it), or press its plus to add it after the chosen clip";
  const collHint = "Click to look through it in Source, double-click to open it; drag it into the cut or press its plus: its photos go in one clip each, in its order";
  const photoRefs = (kids: FileRec[]) => kids.map((c) => ({ file: c.id }));
  const many = (n: number, name: string) => `${n} photo${n === 1 ? "" : "s"} of ${name}`;
  if (!offered.length) return <p className="sh-note">Nothing matches.</p>;

  if (view === "cards") return (
    <FileGrid className={cx("tl-cards", cols !== "auto" && `tl-cards--${cols}`)}>
      {top.map((x) => {
        const r = { file: x.id }, thumb = thumbOf(x, files), frames = framesOf(x);
        // A collection goes in as all its photos; a single one is chosen in Source (or in the list).
        const coll = x.type === "collection";
        const kids = coll ? photosOf(x, files) : [];
        const what: ClipRef | ClipRef[] = coll ? photoRefs(kids) : r, label = coll ? many(kids.length, x.name) : x.name;
        return (
          <FileCard key={x.id} name={x.name} picture={!!thumb} selected={shown?.file === x.id}
            art={thumb ? <img src={thumb} alt="" draggable={false} loading="lazy" /> : <AppIcon glyph={kindOf(x.type).glyph} color={kindOf(x.type).color} size={40} />}
            meta={x.type === "collection" ? `${kids.length} photos` : frames.length ? `Canvas · ${frames.length} frame${frames.length === 1 ? "" : "s"}` : kindOf(x.type).label}
            badge={coll && !kids.length ? undefined : <span className="tl-cardadd" data-nodrag>{plus(what, label)}</span>}
            stack={x.type === "collection" ? { srcs: kids.filter((p) => p.photo?.stored.thumbnail).slice(0, 40).map((p) => imageUrl(p.id, "thumbnail")), count: kids.length } : undefined}
            tint={x.type === "collection" ? tintOf(x) : undefined} mark={mark}
            title={coll ? collHint : hint}
            onPointerDown={drag(what, label)} onClick={() => look(r)} onDblClick={() => openOwn(x.id)} />
        );
      })}
    </FileGrid>
  );

  const row = (x: FileRec, r: ClipRef, label: string, depth = 0, extra?: ComponentChildren) => (
    <li key={`${r.file}${r.frame ?? ""}`} className={cx("tl-file", isShown(r) && "is-on")} style={{ paddingLeft: 6 + depth * 18 }} onPointerDown={drag(r, label)} onClick={() => look(r)} onDblClick={() => openOwn(r.file)} title={hint}>
      <span className="sh-pickrow__art sh-box">{(() => { const s = thumbSeen(r.file, r.frame); return s ? <Pic seen={s} /> : null; })()}</span>
      <span className="sh-pickrow__name">{label}<small>{r.frame ? "One frame of the canvas" : kindOf(x.type).label}</small></span>
      {extra && <span data-nodrag onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>{extra}</span>}
      {plus(r, label)}
    </li>
  );
  const twist = (fid: string, count: number, what: string) => { const on = open.includes(fid); return <Button size="sm" variant="quiet" iconAfter={on ? "chevron-up" : "chevron-down"} onClick={() => setOpen(on ? open.filter((y) => y !== fid) : [...open, fid])}>{count} {count === 1 ? what.replace(/s$/, "") : what}</Button>; };
  return (
    <ul className="tl-files">
      {top.flatMap((x) => {
        const on = open.includes(x.id);
        if (x.type === "collection") {
          const kids = photosOf(x, files);
          return [
            <li key={x.id} className={cx("tl-file tl-file--coll", shown?.file === x.id && "is-on")} onPointerDown={drag(photoRefs(kids), many(kids.length, x.name))} onClick={() => look({ file: x.id })} onDblClick={() => openOwn(x.id)} title={collHint}>
              <AppIcon glyph="layers" color={4} size={24} /><span className="sh-pickrow__name">{x.name}<small>Collection: drag it in for all its photos</small></span>
              <span data-nodrag onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>{twist(x.id, kids.length, "photos")}</span>
              {kids.length > 0 && plus(photoRefs(kids), many(kids.length, x.name))}
            </li>,
            ...(on ? kids.map((c) => row(c, { file: c.id }, c.name, 1)) : []),
          ];
        }
        const frames = framesOf(x);
        return [row(x, { file: x.id }, x.name, 0, frames.length ? twist(x.id, frames.length, "frames") : undefined), ...(on ? frames.map((fr) => row(x, { file: x.id, frame: fr.id }, `${x.name} · ${fr.name}`, 1)) : [])];
      })}
    </ul>
  );
}

