import { BOARD_UNIT, type DrawObject } from "@openclapper/model";
import type { Box } from "./box";
import { runsOf } from "./compositions";
import { Shapes, Stencil, type Ink } from "./Drawing";

/** Objects on a part of a composition's plane (`room`, in its units), drawn natively into a view of its shape, `w` × `h` dp. */
export function CompositionArt({ objects, room, w, h, ink }: { objects: readonly DrawObject[]; room: Box; w: number; h: number; ink: Ink }) {
  const part = { x: room.x * BOARD_UNIT, y: room.y * BOARD_UNIT, w: room.w * BOARD_UNIT, h: room.h * BOARD_UNIT };
  return <>{runsOf(objects).map((x) => (Array.isArray(x) ? <Shapes key={x[0].id} shapes={x} w={w} h={h} W={BOARD_UNIT} H={BOARD_UNIT} ink={ink} part={part} />
    : <Stencil key={x.id} o={{ ...x, x: (x.x - room.x) / room.w, y: (x.y - room.y) / room.h, w: x.w / room.w, h: x.h / room.h }} w={w} h={h} ink={ink} />))}</>;
}
