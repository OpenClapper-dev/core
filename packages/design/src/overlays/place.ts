/** How near a floating surface may come to the screen's edge, px. */
export const EDGE = 4;

/** How far a submenu lies over its menu's edge, and above its item, so that its first entry stands level with the item: px. */
const LAP = 4;
/**
 * Where a submenu goes beside its item: at the right (`on`: the side its own menu went to, so a chain does not turn back
 * over itself), on the other side when only that fits, else on the side with more room and over its menu as far as it
 * must; level with the item, higher when it would leave the screen below.
 */
export function floatBeside(item: { left: number; right: number; top: number }, size: { w: number; h: number }, screen: { w: number; h: number }, on: "left" | "right" = "right"): { left: number; top: number; side: "left" | "right" } {
  const x = { right: item.right + LAP, left: item.left - LAP - size.w }, fits = { right: x.right + size.w + EDGE <= screen.w, left: x.left >= EDGE }, other = on === "right" ? "left" : "right";
  const side = fits[on] ? on : fits[other] ? other : screen.w - item.right >= item.left ? "right" : "left";
  return { side, left: Math.max(EDGE, Math.min(x[side], screen.w - size.w - EDGE)), top: Math.max(EDGE, Math.min(item.top - LAP, screen.h - size.h - EDGE)) };
}

/**
 * Which entry of a menu a key goes to, by the entries' labels, `now` being the one it is on (-1: none); -1 when the key
 * goes nowhere. The arrows go round; a letter goes to the next entry that starts with it (`letters`: while the keyboard is in the menu).
 */
export function nextEntry(key: string, now: number, labels: readonly string[], letters: boolean): number {
  const n = labels.length;
  if (!n) return -1;
  if (key === "ArrowDown") return (now + 1) % n;
  if (key === "ArrowUp") return (now <= 0 ? n : now) - 1;
  if (key === "Home") return 0;
  if (key === "End") return n - 1;
  if (!letters || key.length !== 1 || key === " ") return -1;
  const k = key.toLowerCase();
  for (let i = 1; i <= n; i++) { const at = (now + i + n) % n; if (labels[at].toLowerCase().startsWith(k)) return at; }
  return -1;
}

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
