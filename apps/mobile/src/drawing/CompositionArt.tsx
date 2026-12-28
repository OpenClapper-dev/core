import { BOARD_UNIT, everything, type Drawing, type Marking } from "@openclapper/model";
import type { Box } from "./box";
import { runsOf } from "./compositions";
import { Shapes, Stencil, type Ink } from "./Drawing";

/** A part of a composition's plane (`room`, in its units), drawn natively into a view of its shape, `w` × `h` dp. */
export function CompositionArt({ d, how, room, w, h, ink }: { d: Drawing; /** How its lights are drawn; null: not at all. */ how: Marking | null; room: Box; w: number; h: number; ink: Ink }) {
  const part = { x: room.x * BOARD_UNIT, y: room.y * BOARD_UNIT, w: room.w * BOARD_UNIT, h: room.h * BOARD_UNIT };
  return <>{runsOf(everything(d, how)).map((x) => (Array.isArray(x) ? <Shapes key={x[0].id} shapes={x} w={w} h={h} W={BOARD_UNIT} H={BOARD_UNIT} ink={ink} part={part} />
    : <Stencil key={x.id} o={{ ...x, x: (x.x - room.x) / room.w, y: (x.y - room.y) / room.h, w: x.w / room.w, h: x.h / room.h }} w={w} h={h} ink={ink} />))}</>;
}
