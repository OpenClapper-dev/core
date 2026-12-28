import { useRef, useState } from "preact/hooks";
import { main } from "./pages.ts";

/**
 * Saves of one thing go out one at a time (#593; docs/design.md, "Fields that save"): two requests under way at once
 * can reach the server in either order, and the older one would win. While one is under way the next waits, and what
 * comes after joins it: the newest value of each part replaces the one that waits.
 */
interface Waiting { change: object; send: (change: never) => Promise<unknown>; done: Promise<unknown>; resolve: (v: unknown) => void; reject: (e: unknown) => void }
const lines = new Map<string, { next: Waiting | null }>();
// The page is going away: nothing can wait for an answer any more.
let leaving = false;

/** Sends a change of the thing `key` names, in line. The answer is that of the request that carried it. */
export function saveInOrder<C extends object, R>(key: string, change: C, send: (change: C) => Promise<R>): Promise<R> {
  const line = lines.get(key);
  if (line && !leaving) {
    if (line.next) { line.next.change = { ...line.next.change, ...change }; line.next.send = send as Waiting["send"]; }
    else {
      let resolve!: Waiting["resolve"], reject!: Waiting["reject"];
      const done = new Promise<unknown>((a, b) => { resolve = a; reject = b; });
      line.next = { change, send: send as Waiting["send"], done, resolve, reject };
    }
    return line.next.done as Promise<R>;
  }
  const mine: { next: Waiting | null } = { next: null };
  lines.set(key, mine);
  const out = send(change);
  const after = () => {
    if (lines.get(key) === mine) lines.delete(key);
    const n = mine.next;
    mine.next = null;
    if (n) saveInOrder(key, n.change, n.send as (c: object) => Promise<unknown>).then(n.resolve, n.reject);
  };
  out.then(after, after);
  return out;
}
/** Whether a save of the thing is under way: what the server says about it now may be older than what is on its way. */
export const saveUnderWay = (key: string): boolean => lines.has(key);

if (main) {
  main.addEventListener("pagehide", () => {
    leaving = true;
    for (const [key, line] of [...lines]) {
      const n = line.next;
      line.next = null;
      if (n) saveInOrder(key, n.change, n.send as (c: object) => Promise<unknown>).then(n.resolve, n.reject);
    }
  });
  main.addEventListener("pageshow", () => { leaving = false; });
}

/**
 * What a window edits of something stored: a change shows at once and builds on the one before it, and stays until
 * every save has settled, so a reload in between never puts an older value back. `save` reads the store again
 * before it settles, and says itself what went wrong.
 */
export function usePending<T>(stored: T): [T, (change: (now: T) => T, save: (next: T) => Promise<unknown>) => Promise<void>] {
  const [pending, setPending] = useState<{ v: T } | null>(null);
  const s = useRef({ now: stored, saving: 0 }).current;
  if (!s.saving) s.now = stored;
  const change = async (fn: (now: T) => T, save: (next: T) => Promise<unknown>) => {
    const next = fn(s.now);
    s.now = next;
    s.saving++;
    setPending({ v: next });
    try { await save(next); } finally { if (--s.saving === 0) setPending(null); }
  };
  return [pending ? pending.v : stored, change];
}
