// Times on the tracks: the step everything set by hand falls on, and how a time is written.
/** The playhead, clips and keyframes set by hand fall on tenths of a second. */
export const STEP_MS = 100;
export const onStep = (ms: number) => Math.round(ms / STEP_MS) * STEP_MS;
/** A time in ms as "2.0 s", or "1:05.0" from a minute on. */
export function clock(ms: number): string {
  const s = ms / 1000;
  return s < 60 ? `${s.toFixed(1)} s` : `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
}
