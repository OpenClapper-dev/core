// The playhead of a window (docs/features/timeline.md): a time that is set, or runs. While it runs only what listens to
// it is drawn again (`useNow`), not the editor around it, which hears of it when it stands still (`useRest`).
import { useEffect, useRef, useState } from "preact/hooks";
import { STEP_MS } from "./time";

export class Clock {
  now = 0;
  playing = false;
  loop = false;
  /** Where it ends. */
  length = 0;
  private hears = new Set<() => void>();
  private raf = 0;

  hear(fn: () => void): () => void { this.hears.add(fn); return () => { this.hears.delete(fn); }; }
  private tell() { for (const fn of [...this.hears]) fn(); }
  /** The playhead put somewhere, on a step; playing goes on from there. */
  seek(ms: number) { this.now = Math.min(this.length, Math.max(0, Math.round(ms / STEP_MS) * STEP_MS)); this.tell(); }
  play() {
    if (this.playing || !this.length) return;
    if (this.now >= this.length - 1) this.now = 0;
    this.playing = true;
    let last = performance.now();
    const tick = (at: number) => {
      if (!this.playing) return;
      this.now += Math.max(0, at - last); last = at;
      if (this.now >= this.length) { if (this.loop) this.now %= this.length; else { this.now = this.length; this.playing = false; } }
      this.tell();
      if (this.playing) this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
    this.tell();
  }
  pause() { if (!this.playing) return; cancelAnimationFrame(this.raf); this.playing = false; this.seek(this.now); }
  toggle() { if (this.playing) this.pause(); else this.play(); }
  setLoop(on: boolean) { this.loop = on; this.tell(); }
  stop() { cancelAnimationFrame(this.raf); this.playing = false; }
}

/** A clock for as long as the window is there; `length`: how long it runs. */
export function useClock(length: number, start = 0): Clock {
  const ref = useRef<Clock | null>(null);
  if (!ref.current) { ref.current = new Clock(); ref.current.now = start; }
  const c = ref.current;
  c.length = length;
  if (c.now > length && !c.playing && length) c.now = length;
  useEffect(() => () => c.stop(), []);
  return c;
}
function useHeard<T>(c: Clock, read: () => T): T {
  const [v, set] = useState<{ v: T }>(() => ({ v: read() })), now = useRef(v.v);
  useEffect(() => { const hear = () => { const n = read(); if (n !== now.current) { now.current = n; set({ v: n }); } }; hear(); return c.hear(hear); }, [c]);
  return v.v;
}
/** The time as it runs. */
export const useNow = (c: Clock) => useHeard(c, () => c.now);
export const usePlaying = (c: Clock) => useHeard(c, () => c.playing);
/** The time where it stands; while it runs, where it started. */
export function useRest(c: Clock): number { const at = useRef(c.now); return useHeard(c, () => (c.playing ? at.current : (at.current = c.now))); }
