import type { LightGroup, LightState, LinkState } from "@openclapper/ext-hardware";
import { CommandQueue, type Clock } from "./queue.ts";
import type { Command, Driver, Due, Fixture, Link, Session, Telemetry } from "./types.ts";

export type { LinkState };

export interface FixtureStatus {
  link: LinkState;
  /** Failed connection attempts in a row. */
  attempt: number;
  error: string | null;
  telemetry: Telemetry | null;
  /** What the phone last set or the fixture last reported. */
  state: LightState;
}

/** Who holds a connection open: a screen showing the fixture, or a running sequence (later). */
export type Holder = "screen" | "sequence" | "proxy";

export interface Timers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

/**
 * Who is advertising nearby (#318): the hub tries only devices it has seen, so one switched off or
 * out of range does not hold up the others. Without it (tests), every device counts as near.
 */
export interface Presence {
  /** One of these addresses advertised recently. */
  near(addresses: string[]): boolean;
  /** Scan while true: the hub asks for it while a held link is missing. */
  watch(on: boolean): void;
  /** An address seen that was not near before. */
  onSeen(cb: (address: string) => void): () => void;
  /** Forget who was seen: the next scan decides afresh (Reconnect all). */
  forget?(): void;
}

export interface HubDeps {
  presence?: Presence;
  fixtures: () => Fixture[];
  driverFor: (kindId: string) => Driver | undefined;
  connect: (address: string) => Promise<Link>;
  timers: Timers;
  clock: Clock;
  log: (level: "debug" | "info" | "warn", event: string, data?: unknown) => void;
}

/** Waits between reconnect attempts; the last one repeats while the connection is still wanted. */
export const RETRY_MS = [1000, 2000, 5000, 15_000, 30_000];
/** A connection outlives its last lease this long, so going back and forth between screens does not reconnect. */
export const GRACE_MS = 2000;
/**
 * A light's own state reports are ignored this long after the phone last sent it a command: while
 * a slider moves, a report for a value already left arrives late and would pull the control back.
 */
export const REPORT_HOLD_MS = 1500;

interface LinkRec {
  key: string;
  driver: Driver;
  leases: number;
  state: LinkState;
  attempt: number;
  error: string | null;
  link: Link | null;
  session: Session | null;
  queue: CommandQueue<Item> | null;
  /** The commands still in the queue, by queue key: an intensity can join a queued white (Driver.whiteCarriesIntensity). */
  waiting: Map<string, Command>;
  offDisconnect: (() => void) | null;
  timer: unknown;
  /** Bumped by every start and stop: an attempt that finishes after it was superseded is dropped. */
  gen: number;
  /** When the link last came up (silent fixtures, Driver.answers). */
  readyAt?: number;
  /** Re-checks who is silent while ready, so a change is reported without any other event. */
  silentTimer?: unknown;
  silentSeen?: string;
}

/** A command in a link's queue: what a round (Session.round) gets, with the key it waits under. */
interface Item extends Due { key: string }

/** How often a ready link with Driver.answers re-checks which of its fixtures are silent. */
export const SILENT_CHECK_MS = 2000;

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The state a command leaves a light in, as far as the phone knows. */
export function applyCommand(s: LightState, cmd: Command): LightState {
  switch (cmd.op) {
    case "power": return { ...s, power: cmd.on };
    case "intensity": return { ...s, intensity: cmd.value };
    case "cct": return { ...s, cct: { kelvin: cmd.kelvin, gm: cmd.gm }, hsi: undefined, effect: null, ...(cmd.intensity !== undefined ? { intensity: cmd.intensity } : {}) };
    case "hsi": return { ...s, hsi: { h: cmd.h, s: cmd.s, i: cmd.i }, cct: undefined, intensity: cmd.i, effect: null };
    case "effect": return { ...s, effect: cmd.effect, ...(cmd.settings ? { effectSettings: cmd.settings } : {}) };
    case "curve": return { ...s, curve: cmd.curve };
    // Where the light ends up; it gets there by itself over cmd.ms.
    case "fade": return {
      ...s, intensity: cmd.intensity, effect: null,
      ...(cmd.colour ? { hsi: { h: cmd.colour.h, s: cmd.colour.s, i: cmd.intensity }, cct: undefined } : cmd.white ? { cct: cmd.white, hsi: undefined } : {}),
    };
    default: return s;
  }
}

/**
 * The connection manager (#208). Connections exist only while something holds a lease on them,
 * reconnect with backoff while held, close a little after the last lease, and close all while the
 * app is in the background (Android stops Bluetooth work there anyway). Writes go through one
 * queue per link. Free of React Native so it runs under `node --test`; hub.ts wires it up.
 * Connecting (#318): one attempt at a time (Android handles them one after another anyway, and an
 * attempt at a missing device blocks for its whole timeout), and only to devices seen advertising;
 * the rest wait as "absent" until the scan sees them.
 */
export class Hub {
  private links = new Map<string, LinkRec>();
  private telemetry = new Map<string, Telemetry>();
  /** When each fixture last reported, on the hub's clock. */
  private heardAt = new Map<string, number>();
  private states = new Map<string, LightState>();
  /** When the phone last sent each fixture a command (see REPORT_HOLD_MS). */
  private sentAt = new Map<string, number>();
  private listeners = new Set<() => void>();
  private suspended = false;
  /** The one link being connected right now. */
  private connecting: LinkRec | null = null;
  private watching = false;
  /** The device sets the flows in use declare as groups (#518): given to every link that comes up. */
  private declared: string[][] = [];

  private readonly d: HubDeps;

  constructor(deps: HubDeps) {
    this.d = deps;
    deps.presence?.onSeen((address) => {
      const a = address.toUpperCase();
      for (const rec of this.links.values()) {
        if (rec.state !== "absent" || rec.leases === 0) continue;
        if (rec.driver.addressesFor(rec.key, this.onLinkFixtures(rec)).some((x) => x.toUpperCase() === a)) this.set(rec, { state: "waiting" });
      }
      this.pump();
    });
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => { this.listeners.delete(cb); };
  }

  /** Hold the connections the fixtures need; call the result to let go (idempotent). */
  acquire(fixtureIds: string[], holder: Holder): () => void {
    const keys: string[] = [];
    for (const id of fixtureIds) {
      const r = this.resolve(id);
      if (!r) continue;
      let rec = this.links.get(r.key);
      if (!rec) {
        rec = { key: r.key, driver: r.driver, leases: 0, state: "off", attempt: 0, error: null, link: null, session: null, queue: null, waiting: new Map(), offDisconnect: null, timer: null, gen: 0 };
        this.links.set(r.key, rec);
      }
      if (keys.includes(r.key)) continue;
      keys.push(r.key);
      rec.leases++;
      // Open, opening or queued: only cancel a pending close. Otherwise (off, failed, waiting to retry) queue it now.
      if (rec.state === "ready" || rec.state === "connecting" || rec.state === "waiting" || rec.state === "absent") this.clearTimer(rec);
      else if (!this.suspended) this.start(rec);
    }
    this.d.log("debug", "fixture lease", { holder, links: keys });
    let released = false;
    return () => {
      if (released) return;
      released = true;
      for (const key of keys) {
        const rec = this.links.get(key);
        if (!rec || --rec.leases > 0) continue;
        this.clearTimer(rec);
        rec.timer = this.d.timers.setTimeout(() => { if (rec.leases === 0) void this.stop(rec); }, GRACE_MS);
      }
    };
  }

  /**
   * Queued and coalesced per link; rejects when the fixture is not connected. `together`: the fixtures of a declared
   * group that get this same command now (#518), so the driver may reach them with one message.
   */
  send(fixtureId: string, cmd: Command, together?: readonly string[]): Promise<void> {
    const f = this.fixture(fixtureId);
    const r = f && this.resolve(fixtureId);
    const rec = r ? this.links.get(r.key) : undefined;
    if (!f || !rec || rec.state !== "ready" || !rec.queue) return Promise.reject(new Error("not connected"));
    if (cmd.op !== "status") this.sentAt.set(fixtureId, this.d.clock.now());
    // A white fade asks for white and intensity on every tick: where the white frame carries the intensity, it goes
    // inside a queued white, one write instead of two. A newer white replacing that one keeps the intensity it carried.
    const white = rec.driver.whiteCarriesIntensity ? rec.waiting.get(`${fixtureId}:cct`) : undefined;
    let c = cmd;
    if (white?.op === "cct" && cmd.op === "intensity") c = { ...white, intensity: cmd.value };
    else if (white?.op === "cct" && cmd.op === "cct" && cmd.intensity === undefined && white.intensity !== undefined) c = { ...cmd, intensity: white.intensity };
    // Camera messages coalesce per parameter, not per op: a zebra change must not replace a queued ISO (#318).
    const key = c.op === "ccu" ? `${fixtureId}:ccu:${c.message.category}.${c.message.parameter}` : `${fixtureId}:${c.op}`;
    const waiting = rec.waiting;
    waiting.set(key, c);
    return rec.queue.push(fixtureId, key, async () => {
      if (waiting.get(key) === c) waiting.delete(key);
      if (!rec.session) throw new Error("not connected");
      await rec.session.send(f, c);
      this.states.set(fixtureId, applyCommand(this.states.get(fixtureId) ?? {}, c));
      this.notify();
    }, { fixture: f, cmd: c, key, ...(together ? { together } : {}) });
  }

  /**
   * One write of a link whose driver can serve several fixtures with it (Session.round). A command stays in
   * `waiting` until it is done, so an intensity still joins a white that had only its first half written.
   */
  private async round(rec: LinkRec, waiting: Map<string, Command>, turn: Item, heads: readonly Item[]): Promise<readonly Item[]> {
    let done: readonly Due[];
    try {
      if (!rec.session?.round) throw new Error("not connected");
      done = await rec.session.round(turn, heads);
    } catch (e) {
      if (waiting.get(turn.key) === turn.cmd) waiting.delete(turn.key);
      throw e;
    }
    const items = [turn, ...heads].filter((i) => done.includes(i));
    for (const i of items) {
      if (waiting.get(i.key) === i.cmd) waiting.delete(i.key);
      this.states.set(i.fixture.id, applyCommand(this.states.get(i.fixture.id) ?? {}, i.cmd));
    }
    if (items.length) this.notify();
    return items;
  }

  /**
   * The groups the flows in use declare (#518; device sets, the whole list, empty when none): each link gets the sets
   * of its own fixtures, also when it comes up later, and gets ready to reach each at once where it can. Resolves when
   * they are, or after `timeoutMs`; sending works either way.
   */
  async prepare(sets: string[][], timeoutMs: number): Promise<void> {
    this.declared = sets.map((s) => [...s]);
    await Promise.all([...this.links.values()].filter((rec) => rec.state === "ready").map((rec) => this.prepareLink(rec, timeoutMs)));
  }

  /** The declared sets on this link: those of two or more of its fixtures. */
  private async prepareLink(rec: LinkRec, timeoutMs: number) {
    if (!rec.session?.prepare) return;
    const sets: Fixture[][] = [];
    for (const ids of this.declared) {
      const fs = ids.flatMap((id) => { const f = this.fixture(id), r = f && this.resolve(id); return f && r?.key === rec.key ? [f] : []; });
      if (fs.length > 1) sets.push(fs);
    }
    await rec.session.prepare(sets, timeoutMs).catch((e) => this.d.log("info", "fixture link: prepare failed", { link: rec.key, error: message(e) }));
  }

  /** The groups of every open link (#514), for showing them. */
  groups(): LightGroup[] {
    return [...this.links.values()].flatMap((rec) => (rec.state === "ready" ? rec.session?.groups?.() ?? [] : []));
  }

  status(fixtureId: string): FixtureStatus {
    const base = { telemetry: this.telemetry.get(fixtureId) ?? null, state: this.states.get(fixtureId) ?? {} };
    const f = this.fixture(fixtureId);
    if (!f) return { ...base, link: "off", attempt: 0, error: "unknown fixture" };
    const r = this.resolve(fixtureId);
    if (!r) return { ...base, link: "failed", attempt: 0, error: "this kind cannot be controlled yet" };
    const rec = this.links.get(r.key);
    if (!rec) return { ...base, link: "off", attempt: 0, error: null };
    if (this.silent(rec, fixtureId)) return { ...base, link: "silent", attempt: 0, error: null };
    return { ...base, link: rec.state, attempt: rec.attempt, error: rec.error };
  }

  /** Up, but this fixture has not answered in time (Driver.answers). */
  private silent(rec: LinkRec, fixtureId: string): boolean {
    const a = rec.driver.answers;
    if (!a || rec.state !== "ready" || rec.readyAt == null) return false;
    const now = this.d.clock.now();
    const heard = this.heardAt.get(fixtureId);
    return heard == null ? now - rec.readyAt >= a.firstMs : now - heard >= a.staleMs;
  }

  private watchSilent(rec: LinkRec, gen: number) {
    if (!rec.driver.answers) return;
    const check = () => {
      if (gen !== rec.gen || rec.state !== "ready") return;
      const seen = this.onLinkFixtures(rec).filter((f) => this.silent(rec, f.id)).map((f) => f.id).join(",");
      if (seen !== rec.silentSeen) { rec.silentSeen = seen; this.notify(); }
      rec.silentTimer = this.d.timers.setTimeout(check, SILENT_CHECK_MS);
    };
    rec.silentTimer = this.d.timers.setTimeout(check, SILENT_CHECK_MS);
  }

  /**
   * Close the connection serving this fixture now, when nothing holds it (only the grace period
   * keeps it open): pairing needs the light to itself. Returns false when it is still in use.
   */
  async release(fixtureId: string): Promise<boolean> {
    const r = this.resolve(fixtureId);
    const rec = r && this.links.get(r.key);
    if (!rec) return true;
    if (rec.leases > 0) return false;
    await this.stop(rec);
    return true;
  }

  /** The app went to the background: close everything, keep the leases. */
  suspend() {
    this.suspended = true;
    for (const rec of this.links.values()) void this.stop(rec);
    this.updateWatch();
  }

  /**
   * Reconnect all (#318): drop every connection, forget presence and retry counts, then queue every
   * held link again. Unsticks links waiting out a long retry, or open but no longer answering.
   */
  reconnectAll() {
    this.d.log("info", "fixture links: reconnect all");
    this.d.presence?.forget?.();
    for (const rec of this.links.values()) void this.stop(rec);
    if (!this.suspended) for (const rec of this.links.values()) if (rec.leases > 0) this.start(rec);
  }

  /**
   * Reconnect one (#519): drop only the link that serves this fixture and queue it again when held; every other link
   * stays. A mesh link serves all lights of its network, so they all come back with it. Returns the fixtures on that
   * link (empty: none known for it).
   */
  reconnect(fixtureId: string): string[] {
    const r = this.resolve(fixtureId);
    const rec = r && this.links.get(r.key);
    if (!rec) return [];
    this.d.log("info", "fixture link: reconnect", { link: rec.key });
    void this.stop(rec);
    if (!this.suspended && rec.leases > 0) this.start(rec);
    return this.onLinkFixtures(rec).map((f) => f.id);
  }

  /** Back in the foreground: reopen what is still held. */
  resume() {
    this.suspended = false;
    for (const rec of this.links.values()) if (rec.leases > 0) this.start(rec);
  }

  private fixture(id: string) { return this.d.fixtures().find((f) => f.id === id); }

  private resolve(id: string): { key: string; driver: Driver } | null {
    const f = this.fixture(id);
    const driver = f && this.d.driverFor(f.kindId);
    return f && driver ? { key: driver.linkKey(f), driver } : null;
  }

  private notify() { for (const cb of this.listeners) cb(); }

  private set(rec: LinkRec, patch: Partial<Pick<LinkRec, "state" | "attempt" | "error">>) {
    Object.assign(rec, patch);
    this.updateWatch();
    this.notify();
  }

  /** Scan while a held link is not up (and only then: scanning costs battery and radio time). */
  private updateWatch() {
    const want = !this.suspended && [...this.links.values()].some((r) => r.leases > 0 && r.state !== "ready");
    if (want === this.watching) return;
    this.watching = want;
    this.d.presence?.watch(want);
  }

  private near(addresses: string[]) { return !this.d.presence || this.d.presence.near(addresses); }

  /** Queue a link for connecting. */
  private start(rec: LinkRec) {
    rec.gen++;
    this.clearTimer(rec);
    if (this.suspended || rec.leases === 0) return;
    this.set(rec, { state: "waiting" });
    this.pump();
  }

  /** Starts the next queued link when none is connecting; links not seen advertising wait as absent. */
  private pump() {
    if (this.suspended) return;
    const queued = [...this.links.values()].filter((r) => r.state === "waiting" && r.leases > 0);
    for (const rec of queued) if (!this.near(rec.driver.addressesFor(rec.key, this.onLinkFixtures(rec)))) this.set(rec, { state: "absent" });
    if (this.connecting) return;
    for (const rec of queued) {
      if (rec.state !== "waiting") continue;
      this.connecting = rec;
      void this.connectNow(rec).finally(() => {
        if (this.connecting === rec) this.connecting = null;
        this.pump();
      });
      return;
    }
  }

  private clearTimer(rec: LinkRec) {
    if (rec.timer != null) this.d.timers.clearTimeout(rec.timer);
    rec.timer = null;
  }

  private onLinkFixtures(rec: LinkRec) {
    return this.d.fixtures().filter((f) => { const d = this.d.driverFor(f.kindId); return d === rec.driver && d.linkKey(f) === rec.key; });
  }

  private async connectNow(rec: LinkRec) {
    const gen = ++rec.gen;
    this.clearTimer(rec);
    const fixtures = this.onLinkFixtures(rec);
    // Near addresses only (a mesh can be reached through any of its lights).
    const addresses = rec.driver.addressesFor(rec.key, fixtures).filter((a) => this.near([a]));
    if (!addresses.length) { this.set(rec, { state: "failed", error: "no address to connect to" }); return; }
    this.set(rec, { state: "connecting" });
    let lastError: unknown = null;
    for (const address of addresses) {
      let link: Link | null = null;
      try {
        link = await this.d.connect(address);
        if (gen !== rec.gen) { void link.close().catch(() => {}); return; }
        const session = await rec.driver.open(link, fixtures, (id, t) => this.onTelemetry(id, t));
        if (gen !== rec.gen) { void session.close().catch(() => {}); void link.close().catch(() => {}); return; }
        rec.link = link;
        rec.session = session;
        const waiting = rec.waiting;
        rec.queue = new CommandQueue<Item>(rec.driver.rate.minIntervalMs, this.d.clock, session.round
          ? { gatherMs: rec.driver.rate.gatherMs, round: (turn, heads) => this.round(rec, waiting, turn, heads) }
          : {});
        rec.offDisconnect = link.onDisconnect((e) => this.onDisconnect(rec, gen, e));
        this.d.log("info", "fixture link ready", { link: rec.key, address, mtu: link.mtu });
        rec.readyAt = this.d.clock.now();
        rec.silentSeen = "";
        this.set(rec, { state: "ready", attempt: 0, error: null });
        this.watchSilent(rec, gen);
        void this.prepareLink(rec, 0);
        return;
      } catch (e) {
        lastError = e;
        if (link) void link.close().catch(() => {});
        if (gen !== rec.gen) return;
      }
    }
    this.retry(rec, lastError);
  }

  private retry(rec: LinkRec, error: unknown) {
    const attempt = rec.attempt + 1;
    this.d.log("warn", "fixture link failed", { link: rec.key, attempt, error: message(error) });
    if (rec.leases === 0 || this.suspended) { this.set(rec, { state: "off", attempt, error: message(error) }); return; }
    this.set(rec, { state: "retrying", attempt, error: message(error) });
    const gen = rec.gen;
    rec.timer = this.d.timers.setTimeout(() => { if (gen === rec.gen) this.start(rec); }, RETRY_MS[Math.min(attempt - 1, RETRY_MS.length - 1)]);
  }

  private onDisconnect(rec: LinkRec, gen: number, error: unknown) {
    if (gen !== rec.gen) return;
    this.teardown(rec, new Error("disconnected"));
    rec.gen++;
    this.retry(rec, error ?? new Error("disconnected"));
  }

  private teardown(rec: LinkRec, reason: Error) {
    // A battery or camera readout is only true while connected: none is kept across a drop.
    for (const f of this.onLinkFixtures(rec)) { this.telemetry.delete(f.id); this.heardAt.delete(f.id); }
    if (rec.silentTimer != null) this.d.timers.clearTimeout(rec.silentTimer);
    rec.silentTimer = undefined;
    rec.readyAt = undefined;
    rec.queue?.close(reason);
    rec.waiting = new Map();
    rec.offDisconnect?.();
    const { session, link } = rec;
    Object.assign(rec, { queue: null, offDisconnect: null, session: null, link: null });
    void (async () => {
      await session?.close().catch(() => {});
      await link?.close().catch(() => {});
    })();
  }

  private async stop(rec: LinkRec) {
    rec.gen++;
    this.clearTimer(rec);
    if (rec.link || rec.state !== "off") this.d.log("info", "fixture link closed", { link: rec.key });
    this.teardown(rec, new Error("closed"));
    this.set(rec, { state: "off", attempt: 0, error: null });
  }

  private onTelemetry(fixtureId: string, t: Telemetry) {
    this.telemetry.set(fixtureId, { ...this.telemetry.get(fixtureId), ...t });
    this.heardAt.set(fixtureId, this.d.clock.now());
    const quiet = this.d.clock.now() - (this.sentAt.get(fixtureId) ?? Number.NEGATIVE_INFINITY) >= REPORT_HOLD_MS;
    if (t.state && quiet) this.states.set(fixtureId, { ...this.states.get(fixtureId), ...t.state });
    this.notify();
  }
}
