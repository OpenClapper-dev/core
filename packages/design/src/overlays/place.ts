/** How near a floating surface may come to the screen's edge, px. */
export const EDGE = 4;

/**
 * Where a surface of width `w` goes sideways: lined up with the wanted edge of its anchor if it fits on the screen
 * there, else with the other edge, else as far over as the screen allows. Callers never have to pick a side to keep
 * a menu on the screen.
 */
export function floatLeft(anchor: { left: number; right: number }, w: number, screen: number, align: "start" | "end"): number {
  const start = anchor.left, end = anchor.right - w;
  const fits = (x: number) => x >= EDGE && x + w <= screen - EDGE;
  const [first, second] = align === "end" ? [end, start] : [start, end];
  return fits(first) ? first : fits(second) ? second : Math.max(EDGE, Math.min(first, screen - w - EDGE));
}
