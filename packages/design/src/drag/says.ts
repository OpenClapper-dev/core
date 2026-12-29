// What a drag says of its drop: how the keys held change it, and where the card with the label hangs. Apart from the DOM, so it can be tested.

/** What the keys make of a drop: plain moves the thing, Ctrl copies it, Alt makes a link to it. Read all through the drag, so pressing or releasing one changes the drop. */
export type DropMode = "move" | "copy" | "link";
export const modeOf = (e: { ctrlKey: boolean; metaKey: boolean; altKey: boolean }): DropMode => (e.ctrlKey || e.metaKey ? "copy" : e.altKey ? "link" : "move");

/** What a drop does that puts an item back where it is, and one that gives it another place in its own list. */
export const STAYS = "Stays here", MOVES = "Move here";
/** What the label says over a place that takes nothing. */
export const NOWHERE = "Not here";

interface Size { w: number; h: number }
/** Where what hangs at the pointer stands: right below it; at the window's edges on the pointer's other side, so it is read there too (the taskbar). */
export function hangAt(p: { x: number; y: number }, size: Size, page: Size): { x: number; y: number } {
  const beside = (at: number, long: number, all: number, gap: number) => (at + gap + long <= all ? at + gap : Math.max(0, at - gap - long));
  return { x: Math.max(0, Math.min(p.x + 12, page.w - size.w)), y: beside(p.y, size.h, page.h, 10) };
}
/** Where the label of a lifted item stands: under it, above it where there is no room, and never far from the pointer along a wide row. */
export function underAt(p: { x: number }, item: { left: number; top: number; width: number; height: number }, size: Size, page: Size): { x: number; y: number } {
  const below = item.top + item.height + 6;
  return { x: Math.max(0, Math.min(Math.max(item.left, p.x - size.w / 2), page.w - size.w)), y: below + size.h <= page.h ? below : Math.max(0, item.top - 6 - size.h) };
}
