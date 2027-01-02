/** Whether two stored contents are the same, and how two orders of one list come together. Apart from fields.ts and content.ts, which both build on it. */

/** Equal as stored: nothing, null and undefined are the same, and the order of an object's keys says nothing. */
export function sameContent(a: unknown, b: unknown): boolean {
  if (a === b || (a == null && b == null)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === (b as unknown[]).length && a.every((x, i) => sameContent(x, (b as unknown[])[i]));
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => sameContent(x[k], y[k]));
}

/**
 * Two orders of one list brought together: what either side added is in it, what either side removed is not, and the
 * order is that of the side that changed it. `clash`: both did, and mine counts.
 */
export function mergeOrder(base: readonly string[], mine: readonly string[], theirs: readonly string[]): { list: string[]; clash: boolean } {
  if (sameContent(theirs, base) || sameContent(mine, theirs)) return { list: [...mine], clash: false };
  if (sameContent(mine, base)) return { list: [...theirs], clash: false };
  const b = new Set(base), m = new Set(mine), t = new Set(theirs);
  const kept = (l: readonly string[]) => l.filter((x) => b.has(x) && m.has(x) && t.has(x)), was = kept(base);
  const iMoved = !sameContent(kept(mine), was), theyMoved = !sameContent(kept(theirs), was);
  const [lead, other, led] = theyMoved && !iMoved ? [theirs, mine, m] : [mine, theirs, t];
  // Gone on the other side stays gone; what is new there comes in after what stands before it there.
  const list = lead.filter((x) => led.has(x) || !b.has(x));
  other.forEach((x, i) => {
    if (b.has(x) || list.includes(x)) return;
    let at = 0;
    for (let k = i - 1; k >= 0; k--) { const j = list.indexOf(other[k]); if (j >= 0) { at = j + 1; break; } }
    list.splice(at, 0, x);
  });
  return { list, clash: iMoved && theyMoved && !sameContent(kept(mine), kept(theirs)) };
}
