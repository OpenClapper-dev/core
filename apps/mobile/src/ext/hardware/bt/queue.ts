/** Time for the queue and the hub; the real one in hub.ts, a fake one in the tests. */
export interface Clock {
  now(): number;
  wait(ms: number): Promise<void>;
}

interface Waiter { resolve: () => void; reject: (e: unknown) => void }
interface Entry<T> { group: string; key: string; run: () => Promise<void>; data: T | undefined; waiters: Waiter[]; pushedAt: number; rounds: number }

export interface QueueOptions<T> {
  /**
   * A command waits at least this long before it is written, so what arrives in the same moment for several
   * fixtures (a flow's tick, the Studio's messages for one keyframe) is all there when the first is taken.
   */
  gatherMs?: number;
  /**
   * One write that may serve several fixtures (#426, a mesh group): gets the command in turn and the first waiting
   * command of every other fixture, and returns those that are done. A command it leaves out stays first in its
   * line (it needs another write, or was not part of this one). Used for commands pushed with `data`.
   */
  round?: (turn: T, heads: readonly T[]) => Promise<readonly T[]>;
}

/** A command still not done after this many writes counts as done: a round that never finishes must not block the link. */
const ROUNDS_MAX = 4;

/**
 * The writes of one Bluetooth link, one at a time and at most one per `minIntervalMs`. A slider
 * sends far more than a light takes, and writes without response have no flow control, so a newer
 * command with the same key (fixture + op) replaces the queued one instead of queueing behind it.
 *
 * Fair between the fixtures sharing a link (#426: two lights on one mesh link): each fixture (`group`)
 * has its own line and the link serves the lines in turn. A replacement keeps its place in its line
 * when it is the line's last entry and otherwise moves to the line's end, so per fixture the last
 * thing asked is still the last thing sent (power off after a colour change stays off). Before, a
 * replacement moved to the back of the whole queue: with two lights updated every 0.1 s on a link
 * that takes one write per 0.12 s, the second light's entry went behind the first's on every tick
 * and was never sent.
 */
export class CommandQueue<T = unknown> {
  /** One line per group; Map order is the turn order (a served group with entries left goes to the end). */
  private lines = new Map<string, Entry<T>[]>();
  private running = false;
  private last = Number.NEGATIVE_INFINITY;
  private closed: Error | null = null;
  private lastGroup: string | undefined;

  private readonly minIntervalMs: number;
  private readonly clock: Clock;
  private readonly o: QueueOptions<T>;

  constructor(minIntervalMs: number, clock: Clock, o: QueueOptions<T> = {}) {
    this.minIntervalMs = minIntervalMs;
    this.clock = clock;
    this.o = o;
  }

  get size() { let n = 0; for (const l of this.lines.values()) n += l.length; return n; }

  /**
   * Resolves when this command, or the newer one that replaced it, was written. `group`: the fixture it is for.
   * With `data` and a `round`, the round writes it and `run` is not called.
   */
  push(group: string, key: string, run: () => Promise<void>, data?: T): Promise<void> {
    if (this.closed) return Promise.reject(this.closed);
    return new Promise<void>((resolve, reject) => {
      let line = this.lines.get(group);
      if (!line) { line = []; this.lines.set(group, line); }
      const i = line.findIndex((e) => e.key === key);
      const fresh = { group, key, run, data, rounds: 0 };
      if (i >= 0 && i === line.length - 1) {
        line[i] = { ...fresh, waiters: [...line[i].waiters, { resolve, reject }], pushedAt: line[i].pushedAt };
      } else {
        const old = i >= 0 ? line.splice(i, 1)[0] : undefined;
        line.push({ ...fresh, waiters: [...(old?.waiters ?? []), { resolve, reject }], pushedAt: old?.pushedAt ?? this.clock.now() });
      }
      void this.pump();
    });
  }

  /** Rejects everything still queued; later pushes reject at once. */
  close(reason: Error) {
    this.closed = reason;
    const dropped = [...this.lines.values()].flat();
    this.lines.clear();
    for (const e of dropped) for (const w of e.waiters) w.reject(reason);
  }

  /**
   * The next entry in turn: the head of the first line; that line then waits behind the others. The
   * group served last goes after any other, also when its line emptied and was opened again meanwhile.
   */
  private take(): Entry<T> | undefined {
    let pick: string | undefined;
    for (const [group, line] of this.lines) {
      if (!line.length) continue;
      if (pick === undefined) pick = group;
      if (group !== this.lastGroup) { pick = group; break; }
    }
    if (pick === undefined) return undefined;
    const line = this.lines.get(pick)!;
    this.lines.delete(pick);
    const e = line.shift();
    if (line.length) this.lines.set(pick, line);
    this.lastGroup = pick;
    return e;
  }

  /** How long the oldest waiting head still has to gather company. */
  private gathering(): number {
    if (!this.o.gatherMs) return 0;
    let oldest = Number.POSITIVE_INFINITY;
    for (const line of this.lines.values()) if (line.length) oldest = Math.min(oldest, line[0].pushedAt);
    return oldest + this.o.gatherMs - this.clock.now();
  }

  /** A command the round left undone goes back to the front of its line; a newer one of its key takes over its callers. */
  private putBack(e: Entry<T>) {
    const line = this.lines.get(e.group);
    if (!line) { this.lines.set(e.group, [e]); return; }
    const newer = line.find((x) => x.key === e.key);
    if (newer) newer.waiters.unshift(...e.waiters); else line.unshift(e);
  }

  private async rounds(e: Entry<T>) {
    const heads: Entry<T>[] = [];
    // The other fixtures' heads: a fixture's own next command waits for this one.
    for (const [group, line] of this.lines) if (group !== e.group && line.length && line[0].data !== undefined) heads.push(line[0]);
    const done = await this.o.round!(e.data as T, heads.map((h) => h.data as T));
    for (const h of heads) {
      if (!done.includes(h.data as T)) continue;
      const line = this.lines.get(h.group);
      // Replaced while the write ran: the newer command stays and is written in its turn.
      if (!line || line[0] !== h) continue;
      line.shift();
      if (!line.length) this.lines.delete(h.group);
      for (const w of h.waiters) w.resolve();
    }
    if (done.includes(e.data as T) || ++e.rounds >= ROUNDS_MAX || this.closed) for (const w of e.waiters) w.resolve();
    else this.putBack(e);
  }

  private async pump() {
    if (this.running) return;
    this.running = true;
    try {
      while (this.size && !this.closed) {
        const gap = Math.max(this.last + this.minIntervalMs - this.clock.now(), this.gathering());
        if (gap > 0) await this.clock.wait(gap);
        const e = this.take();
        if (!e || this.closed) break;
        this.last = this.clock.now();
        try {
          if (this.o.round && e.data !== undefined) await this.rounds(e);
          else { await e.run(); for (const w of e.waiters) w.resolve(); }
        } catch (err) {
          for (const w of e.waiters) w.reject(err);
        }
      }
    } finally {
      this.running = false;
    }
  }
}
