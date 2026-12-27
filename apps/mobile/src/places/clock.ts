import { useSyncExternalStore } from "react";
import { Animated, Easing } from "react-native";

/** How often what is written beside the stage follows while it runs. */
const TELL_MS = 100;

/**
 * The playhead of a progression on the phone. While it runs, `value` (the time in ms) is moved by React Native's own
 * animation driver on the UI thread, and every clip's place follows from it there (motion.ts): no picture is drawn by
 * JavaScript, so a busy app does not make it stutter. `now` is told ten times a second, for the text and the pictures to
 * have ready.
 */
export class StageClock {
  readonly value = new Animated.Value(0, { useNativeDriver: true });
  now = 0;
  playing = false;
  /** Play was pressed and the pictures are being fetched. */
  waiting = false;
  length = 0;
  /** Nobody moved it since it was set: playing starts at the beginning. */
  private fresh = true;
  private hears = new Set<() => void>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private started = 0;

  hear = (fn: () => void) => { this.hears.add(fn); return () => { this.hears.delete(fn); }; };
  private tell() { for (const fn of [...this.hears]) fn(); }
  /** At the end the last moment stays to be seen. */
  private show() { this.value.setValue(Math.min(this.now, Math.max(0, this.length - 1))); }

  /** Another progression, or another length of the same: it stands at `at`. */
  set(length: number, at: number) { this.stop(); this.length = length; this.now = Math.min(at, length); this.fresh = true; this.show(); this.tell(); }
  seek(ms: number) { this.stop(); this.fresh = false; this.now = Math.min(this.length, Math.max(0, Math.round(ms))); this.show(); this.tell(); }
  /** `ready`: what has to be there first. */
  async play(ready: () => Promise<void>) {
    if (this.playing || this.waiting || !this.length) return;
    if (this.fresh || this.now >= this.length - 1) this.now = 0;
    this.fresh = false; this.waiting = true;
    this.show(); this.tell();
    const from = this.now;
    await ready();
    // Paused, or put somewhere else, meanwhile.
    if (!this.waiting || this.now !== from) return;
    this.waiting = false; this.playing = true;
    this.started = Date.now() - this.now;
    Animated.timing(this.value, { toValue: this.length - 1, duration: Math.max(1, this.length - 1 - this.now), easing: Easing.linear, useNativeDriver: true, isInteraction: false }).start(({ finished }) => { if (finished && this.playing) { this.halt(); this.now = this.length; this.tell(); } });
    this.timer = setInterval(() => { this.now = Math.min(this.length - 1, Date.now() - this.started); this.tell(); }, TELL_MS);
    this.tell();
  }
  private halt() { clearInterval(this.timer); this.playing = false; this.waiting = false; }
  pause() {
    if (this.playing) { this.now = Math.min(this.length, Date.now() - this.started); this.halt(); this.value.stopAnimation(); this.show(); } else this.waiting = false;
    this.tell();
  }
  /** Without telling: for a view that goes. */
  stop() { if (this.playing) this.value.stopAnimation(); this.halt(); }
}

/** Something read from the clock; what uses it is drawn again only when that changes. */
export const useHeard = <T extends string | number | boolean>(clock: StageClock, read: () => T): T => useSyncExternalStore(clock.hear, read);
