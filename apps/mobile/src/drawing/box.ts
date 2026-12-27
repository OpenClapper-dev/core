import { PENS, STROKE_UNIT, TEXT_SIZE, textDrawing, type DrawObject } from "@openclapper/model";

export interface Box { x: number; y: number; w: number; h: number }

/**
 * The room a drawn object takes with its strokes, on a paper of `W` × `H` units, not turned: its middle is the point the
 * object turns around, so a view of this size can be moved, sized and turned as the object is. A stroke, an arrow's head
 * and a letter reach over the object's own box; a border lies inside it.
 */
export function roomOf(o: DrawObject, W: number, H: number): Box {
  // A text's box is as high as its lines, whatever was stored.
  const b = o.kind === "text" ? textDrawing(o, W, H) : { x: o.x * W, y: o.y * H, w: o.w * W, h: o.h * H }, sw = o.width * STROKE_UNIT;
  const over = 1 + (o.kind === "pen" ? (sw * PENS[o.pen ?? "pen"].scale) / 2 : o.kind === "line" ? sw / 2 : o.kind === "arrow" ? sw * 5 : o.kind === "text" ? (o.size ?? TEXT_SIZE) * 0.3 : 0);
  return { x: b.x - over, y: b.y - over, w: b.w + 2 * over, h: b.h + 2 * over };
}
