// A file placed on a board (#576, docs/features/board.md): what stands for it, and how it looks. It is read from the
// project's files every time it is drawn, so it follows its file. The board's picture (render.ts) draws the same thing.
import { colorCss, cx, Icon, type IconName } from "@openclapper/design";
import { BOARD_REACH, BOARD_UNIT, fileLayout, MARK_LETTERS, markingAt, pictureIn, roomOf, type Marking, throughFrame, type Drawing, type FileLayout, type FrameRect, type PhotoFrame, type PresetBody, type DrawObject, type Through } from "@openclapper/model";
import { newId, toEdit, toStore, type Obj } from "@openclapper/draw";
import type { FileRec } from "../api";
import { DrawingArt } from "../composition/Art";
import { readerIn } from "../composition/read";
import { fileSlate } from "../fileKinds";
import { imageUrl } from "../media";
import { isClear } from "../sketch/base";
import { see, small as smaller } from "../shots/picture";
import { coverOf } from "../shots/progression";
import { labelOf, type Definition } from "../props";
import { renderUrl } from "../api";

/** What the placed files are read from. */
export interface Placing { map: ReadonlyMap<string, FileRec>; bin: ReadonlyMap<string, FileRec>; presets: ReadonlyMap<string, PresetBody>; /** The project's properties, for its areas. */ defs: readonly Definition[] }

export interface Placed {
  /** The file while it is there. */
  file?: FileRec;
  label: string; glyph: IconName; color: number;
  /** Its picture's width over its height; null when there is no picture to go by: the box stays as it is. */
  aspect: number | null;
  /** The picture small (a thumbnail, 400 px) and large; none for a file without one. */
  small?: string; large?: string;
  /** Drawn on nothing: it needs a ground. */
  clear?: boolean;
  /** A composition: drawn as it is, not by a picture; null: its template is missing. */
  drawing?: Drawing | null;
  /** The part of the picture that is shown, where it is cut to a frame. */
  crop?: FrameRect;
  /** The frame over the whole picture. */
  outline?: { frame: PhotoFrame; rect: FrameRect };
}

/** The file whose picture stands for a file: itself, or the cover of a shot, a set or a location (a progression by its stage). */
const pictureOf = (f: FileRec, map: ReadonlyMap<string, FileRec>): string | null => (f.type === "photo" || f.type === "sketch" ? f.id : coverOf(f, map)?.to ?? null);

function through(f: FileRec, t: Through | undefined, presets: Placing["presets"]): Pick<Placed, "crop" | "outline"> & { aspect?: number } {
  const seen = t && f.photo ? throughFrame(f.photo, t.frame, presets) : null;
  if (!seen) return {};
  return t!.as === "crop" ? { crop: seen.crop, aspect: seen.aspect } : { outline: { frame: seen.frame, rect: seen.crop } };
}

/** What an object of a placed file shows now. */
export function placedOf(o: Pick<Obj, "file" | "through">, { map, bin, presets }: Placing): Placed {
  const f = o.file ? map.get(o.file) : undefined;
  if (!f || f.deleted_at) {
    const was = f ?? (o.file ? bin.get(o.file) : undefined);
    return { label: was ? `${labelOf(was)} · in the recycle bin` : "Missing file", glyph: "warning", color: 0, aspect: null };
  }
  if (f.type === "composition") {
    const drawing = readerIn(map).of(f.id), box = drawing && roomOf(drawing), slate = fileSlate(f);
    return { file: f, label: labelOf(f), glyph: slate.glyph, color: slate.color, clear: true, drawing, aspect: box ? box[2] / box[3] : drawing ? 4 / 3 : null };
  }
  const { glyph, color } = fileSlate(f), from = pictureOf(f, map), pic = from ? map.get(from) : undefined, seen = from ? see(from, map) : null;
  const has = pic?.photo?.stored;
  const small = !seen?.src ? undefined : pic?.type === "photo" ? (has?.thumbnail ? imageUrl(pic.id, "thumbnail") : seen.src) : pic?.rendered ? renderUrl(pic, "thumbnail") : smaller(seen).src;
  const cut = f.type === "photo" ? through(f, o.through, presets) : {};
  return { file: f, label: labelOf(f), glyph, color, small, large: seen?.src, clear: !!pic && isClear(pic), ...cut, aspect: cut.aspect ?? seen?.aspect ?? 4 / 3 };
}

/** A new object for a file, in its place. */
export const placedObject = (at: { file: string; x: number; y: number; w: number; h: number }): DrawObject =>
  toStore(toEdit({ id: newId("f"), kind: "file", name: "", ...at, stroke: 0, width: 0, opacity: 1, visible: true, locked: false }), BOARD_REACH);

/** The box a missing file keeps: its picture's shape as it was, worked out from the box. */
const shapeOf = (o: Pick<Obj, "w" | "h">): FileLayout => { const l = fileLayout(o.w * BOARD_UNIT, o.w / o.h), h = o.h * BOARD_UNIT; return { ...l, h, picture: { ...l.picture, h: h - l.bar - l.edge } }; };
export const layoutOf = (o: Pick<Obj, "w" | "h">, p: Placed): FileLayout => (p.aspect === null ? shapeOf(o) : fileLayout(o.w * BOARD_UNIT, p.aspect));

/** Wider than this on the screen a thumbnail is not sharp any more. */
const SMALL = 480;
/** Whether a picture is drawn from its large image at `scale` screen px to a px of the board. A cut to a frame shows a part of it, larger. */
export const needsLarge = (l: FileLayout, p: Placed, scale: number) => (l.picture.w * scale) / (p.crop?.w ?? 1) > SMALL;

const pct = (v: number) => `${v * 100}%`;
export const boxIn = (r: FrameRect) => ({ left: pct(r.x), top: pct(r.y), width: pct(r.w), height: pct(r.h) });

/** How the lights of a composition are drawn in its frame; null: hidden. */
export function boardMarking(o: Pick<Obj, "rot" | "bare">, p: Placed, l: FileLayout): Marking | null { const view = p.drawing && roomOf(p.drawing); return view ? markingAt({ w: l.picture.w / BOARD_UNIT, rot: o.rot, bare: o.bare }, view, MARK_LETTERS) : null; }

/** A placed file in its box: a frame in its type's colour, a bar with its icon and label, its picture. Sizes are px of the board, so it zooms with it.
 * `unlinked`: it lies in an area it is not linked to; `outside`: it is linked to one it lies outside of; both in words. */
export function FileView({ o, p, scale, unlinked, outside }: { o: Obj; p: Placed; scale: number; unlinked?: string; outside?: string }) {
  const l = layoutOf(o, p), at = p.crop ? pictureIn(p.crop) : { x: 0, y: 0, w: 1, h: 1 }, large = p.large && p.large !== p.small && needsLarge(l, p, scale);
  return (
    <span className={cx("bd-file", unlinked && "is-unlinked")} title={unlinked ?? outside} style={{ "--c": `var(--app-${p.color})`, padding: `${l.edge}px` }}>
      <span className="bd-file__bar" style={{ height: `${l.bar - l.edge}px`, fontSize: `${l.letters}px`, padding: `0 ${l.letters * 0.5}px`, gap: `${l.letters * 0.45}px` }}>
        <Icon name={p.glyph} size={l.letters * 1.25} /><span>{p.label}</span>{!unlinked && outside && <Icon name="link" size={l.letters * 1.15} />}
      </span>
      <span className={cx("bd-file__pic", p.clear && "is-clear", p.drawing && "is-drawn")}>
        {p.drawing !== undefined ? <DrawingArt d={p.drawing} label="Its template is missing" how={boardMarking(o, p, l)} /> : p.small ? <img src={p.small} alt="" draggable={false} decoding="async" style={boxIn(at)} /> : <Icon name={p.file ? p.glyph : "file"} size={Math.min(l.picture.w, l.picture.h) * 0.3} />}
        {/* Over the small one, which stays until it is there. */}
        {large && <img key={p.large} src={p.large} alt="" draggable={false} decoding="async" style={boxIn(at)} />}
        {/* Over a photo the frames have the colours of a dark ground, as in the framing. */}
        {p.outline && <i data-theme="dark" style={{ ...boxIn(p.outline.rect), borderColor: colorCss(p.outline.frame.color), borderWidth: `${l.edge}px` }} />}
      </span>
    </span>
  );
}
