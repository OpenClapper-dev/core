import { CONFIG_STATUS, GENERIC_ONOFF_SERVER, LIGHT_LIGHTNESS_SERVER, modelSubscriptionAdd, modelSubscriptionDelete, modelSubscriptionDeleteAll } from "./access.ts";

/**
 * Groups of lights that act at the same moment (#426). A mesh message to a light's own address reaches one light;
 * the phone sends one per write, so N lights changing together lit up one after the other. A message to a group
 * address reaches every light subscribed to it at once: this is how the maker's app moves several lights with one
 * slider (Sidus Link 2.0.50: group addresses 0xC000–0xC0FF, 0xC000 its "All"; each light subscribed when it is
 * paired or put into a group).
 *
 * The groups are declared in the flows (#518): the phone makes exactly the sets it is told the flows in use need
 * (`prepare`), and nothing from lights that merely changed together. A light is taken out of a group it is no longer
 * in. A group is used only for a message all of its lights get (`lookup` with the whole set), and works from its second
 * listening light on and for those that listen; the others still get their own message until they are subscribed. The table (which
 * address is for which lights, who listens) is kept on the phone. A light the phone has no record of has its list
 * emptied first, so after a lost table (a reinstall and a key restore) nothing stale answers a reused address.
 *
 * The table is what the phone believes, not what a light does: a light that lost its list while the table still named
 * it got no group message and so no flow, though it answered its own (found on 12 lights, #514). So a group is sent
 * to only for the lights that confirmed it in this connection: after every connect, and when a light is heard again
 * after a silence (switched off and on), each is asked once more (adding a subscription it has changes nothing) and
 * gets its own messages until it answered.
 *
 * And a light the phone has no record of may still listen to addresses from before (the table is dropped on Reconnect
 * all, a key restore, a key import): with 12 lights and a flow of 5, lights outside the flow followed its group
 * (#518), because only a new group's own lights were emptied and the group took the lowest address again. So every
 * light of the network is emptied when it is first heard, whether or not a group wants it; no group is sent to while
 * a light in reach is still not emptied; and addresses go round the range instead of starting at the first again.
 */
export interface SyncGroup {
  address: number;
  /** The lights it is for, by primary address, ascending. */
  members: number[];
  /** Those of them the phone subscribed (they confirmed it then); whether they still listen is asked again per connection. */
  subscribed: number[];
  usedAt: number;
  /** Given up for a newer set: not sent to any more; kept until every light confirmed it left. */
  retired?: boolean;
}

export interface GroupTable {
  groups: SyncGroup[];
  /** Lights whose list the phone emptied, so it knows everything they listen to; `model`: whose list (0: the light has none). */
  nodes: Record<string, { model: number }>;
  /** Where the search for a new group's address starts: one after the last given, kept when the table is dropped. */
  next?: number;
}

export interface GroupStore { load(): GroupTable | null; save(t: GroupTable): void }

/** The maker's range for groups; 0xC000 is its "All" and is left alone. */
export const GROUP_FIRST = 0xc001, GROUP_LAST = 0xc0ff;
/**
 * Groups kept per network. How many addresses one light can hold is not known (the maker's app does not say); a
 * light that answers "insufficient resources" makes the least recently used of its groups give way.
 */
export const GROUPS_MAX = 8;

export interface GroupsOptions {
  store: GroupStore;
  /** A configuration message to a light, with its device key: resolves with the status (0: done), rejects when it does not answer. */
  configure(unicast: number, access: Uint8Array): Promise<number>;
  /** Whether the light answered lately: one that is off is not asked. */
  reachable(unicast: number): boolean;
  /** Every light of the network: those the phone has no record of are emptied when they are in reach. */
  lights?(): number[];
  now(): number;
  wait(ms: number): Promise<void>;
  log?: (level: "debug" | "info" | "warn", event: string, data?: unknown) => void;
  max?: number;
  /** Pause between two configuration messages: they share the link with the light commands. */
  gapMs?: number;
  /** A light that did not answer is left alone this long, or until it is heard again. */
  retryMs?: number;
}

const keyOf = (members: number[]) => members.join(",");
const normal = (members: number[]) => [...new Set(members)].sort((a, b) => a - b);

export class SyncGroups {
  private table: GroupTable;
  private readonly o: GroupsOptions;
  private readonly notBefore = new Map<number, number>();
  private readonly waiters = new Set<() => void>();
  /** "address:light" confirmed in this connection: only these count as listening. */
  private readonly confirmed = new Set<string>();
  private working = false;
  private closed = false;

  constructor(o: GroupsOptions) {
    this.o = o;
    const t = o.store.load();
    this.table = t && Array.isArray(t.groups) && t.nodes && typeof t.nodes === "object" ? { groups: t.groups.map((g) => ({ ...g })), nodes: { ...t.nodes }, ...(t.next ? { next: t.next } : {}) } : { groups: [], nodes: {} };
  }

  /** The groups as stored (the tests and the debug log read them). */
  get groups(): readonly SyncGroup[] { return this.table.groups; }

  /** The lights of a group that listen to it for sure: subscribed and confirmed in this connection. */
  private listening(g: SyncGroup): number[] { return g.subscribed.filter((m) => this.confirmed.has(`${g.address}:${m}`)); }

  /** The groups in use, for showing them: their lights and which of them listen now. */
  view(): { address: number; members: number[]; listening: number[] }[] {
    return this.table.groups.filter((g) => !g.retired).map((g) => ({ address: g.address, members: [...g.members], listening: this.listening(g) }));
  }

  /**
   * The address of the group made for exactly `primary` (the light in turn) and `others` (a declared group, all of whose
   * lights get this message now), with the lights that listen to it; null when there is none yet, or `primary` does not
   * listen yet. Never a group for a part of its lights, nor one serving a larger set.
   */
  lookup(primary: number, others: number[]): { address: number; listening: number[] } | null {
    const members = normal([primary, ...others]);
    if (members.length < 2) return null;
    // A light in reach that may still listen to an address from before: no group until it is emptied (#518).
    if (this.unknown() !== undefined) { this.kick(); return null; }
    const g = this.table.groups.find((x) => !x.retired && keyOf(x.members) === keyOf(members));
    if (!g) return null;
    const l = this.listening(g);
    // Not confirmed yet (just connected): ask on; meanwhile each light gets its own message.
    if (l.length < 2 || !l.includes(primary)) { this.kick(); return null; }
    g.usedAt = this.o.now();
    if (l.length < g.members.length) this.kick();
    return { address: g.address, listening: l };
  }

  /**
   * The sets the flows in use declare (#518; the first the most important): their groups are made now, and a light is
   * taken out of every other group that has one of these lights, so it listens only to the groups it is in. Groups of
   * other lights stay for a flow used again (GROUPS_MAX, the least recently used giving way).
   */
  prepare(sets: number[][]) {
    const seen = new Set<string>();
    const wanted = sets.map(normal).filter((s) => s.length >= 2 && !seen.has(keyOf(s)) && !!seen.add(keyOf(s))).slice(0, this.o.max ?? GROUPS_MAX);
    const keys = new Set(wanted.map(keyOf)), lights = new Set(wanted.flat());
    for (const g of this.table.groups) if (!g.retired && !keys.has(keyOf(g.members)) && g.members.some((m) => lights.has(m))) this.retire(g);
    // Later sets count as used longer ago: they are made after the first and give way before it.
    const now = this.o.now();
    wanted.forEach((set, i) => this.make(set, now - i));
    this.save();
    this.kick();
  }

  /** Whether every light of every set that can be reached listens to its group: nothing left to wait for. */
  ready(sets: number[][]): boolean {
    return sets.every((s) => {
      const set = normal(s);
      if (set.length < 2) return true;
      const g = this.table.groups.find((x) => !x.retired && keyOf(x.members) === keyOf(set));
      return !!g && g.members.every((m) => this.confirmed.has(`${g.address}:${m}`) || !this.askable(m));
    });
  }

  /** Resolves when `ready(sets)` or after `timeoutMs`, whichever comes first. */
  whenReady(sets: number[][], timeoutMs: number): Promise<boolean> {
    if (this.ready(sets)) return Promise.resolve(true);
    return new Promise((resolve) => {
      let over = false;
      const check = () => { if (over || !(this.ready(sets) || this.closed)) return; over = true; this.waiters.delete(check); resolve(this.ready(sets)); };
      this.waiters.add(check);
      void this.o.wait(timeoutMs).then(() => { if (over) return; over = true; this.waiters.delete(check); resolve(this.ready(sets)); });
    });
  }

  /**
   * A light answered again: what waited for it goes on. `back`: after a silence (it was off): what it listens to is
   * not taken for granted any more; it is asked again and gets its own messages meanwhile.
   */
  heard(unicast: number, back = false) {
    this.notBefore.delete(unicast);
    if (back) {
      let had = false;
      for (const key of [...this.confirmed]) if (key.endsWith(`:${unicast}`)) { this.confirmed.delete(key); had = true; }
      if (had) this.o.log?.("info", "mesh groups: a light is back, asking it again", { unicast });
    }
    this.kick();
  }

  close() { this.closed = true; for (const w of [...this.waiters]) w(); }

  /** Not after close: a step that was on its way must not bring back a table the app has dropped since. */
  private save() { if (this.closed) return; this.o.store.save({ groups: this.table.groups.map((g) => ({ ...g })), nodes: { ...this.table.nodes }, ...(this.table.next ? { next: this.table.next } : {}) }); }

  /** A light in reach whose list the phone has not emptied yet. */
  private unknown(): number | undefined {
    return this.o.lights?.().find((u) => !this.table.nodes[String(u)] && this.o.reachable(u) && (this.notBefore.get(u) ?? 0) <= this.o.now());
  }

  private make(set: number[], now = this.o.now()) {
    const key = keyOf(set);
    const have = this.table.groups.find((g) => !g.retired && keyOf(g.members) === key);
    if (have) { have.usedAt = now; this.kick(); return; }
    const active = this.table.groups.filter((g) => !g.retired);
    if (active.length >= (this.o.max ?? GROUPS_MAX)) this.retire(active.reduce((a, b) => (b.usedAt < a.usedAt ? b : a)));
    const address = this.freeAddress();
    if (address == null) { this.o.log?.("warn", "mesh groups: no free address", { members: set }); return; }
    this.table.groups.push({ address, members: set, subscribed: [], usedAt: now });
    this.o.log?.("info", "mesh groups: new group", { address: address.toString(16), members: set });
    this.save();
    this.kick();
  }

  private retire(g: SyncGroup) {
    this.o.log?.("info", "mesh groups: group given up", { address: g.address.toString(16), members: g.members });
    if (g.subscribed.length) g.retired = true;
    else this.table.groups = this.table.groups.filter((x) => x !== g);
  }

  /** The next free address after the last one given: an address is used again only once the range has gone round. */
  private freeAddress(): number | null {
    const n = GROUP_LAST - GROUP_FIRST + 1, from = this.table.next && this.table.next >= GROUP_FIRST && this.table.next <= GROUP_LAST ? this.table.next : GROUP_FIRST;
    for (let i = 0; i < n; i++) {
      const a = GROUP_FIRST + ((from - GROUP_FIRST + i) % n);
      if (!this.table.groups.some((g) => g.address === a)) { this.table.next = a === GROUP_LAST ? GROUP_FIRST : a + 1; return a; }
    }
    return null;
  }

  private askable(unicast: number) {
    if (this.table.nodes[String(unicast)]?.model === 0) return false;
    return this.o.reachable(unicast) && (this.notBefore.get(unicast) ?? 0) <= this.o.now();
  }

  /** The next thing to do: a subscription a newer group waits for, else a light to take out of a group given up. */
  private next(): { g: SyncGroup | null; unicast: number; add: boolean } | null {
    const stale = this.unknown();
    if (stale !== undefined) return { g: null, unicast: stale, add: false };
    const byUse = [...this.table.groups].sort((a, b) => b.usedAt - a.usedAt);
    for (const g of byUse) {
      if (g.retired) continue;
      const unicast = g.members.find((m) => !this.confirmed.has(`${g.address}:${m}`) && this.askable(m));
      if (unicast !== undefined) return { g, unicast, add: true };
    }
    for (const g of byUse) {
      if (!g.retired) continue;
      const unicast = g.subscribed.find((m) => this.askable(m));
      if (unicast !== undefined) return { g, unicast, add: false };
    }
    return null;
  }

  private kick() {
    if (this.working || this.closed || !this.next()) return;
    this.working = true;
    // Something may have become possible while the last step ran (a light heard again): look once more.
    void this.work().finally(() => { this.working = false; for (const w of [...this.waiters]) w(); this.kick(); });
  }

  private async work() {
    for (let job = this.next(); job && !this.closed; job = this.next()) {
      try {
        if (!job.g) await this.modelOf(job.unicast);
        else if (job.add) await this.subscribe(job.g, job.unicast); else await this.leave(job.g, job.unicast);
      } catch (e) {
        // No answer: the light is off or out of reach. Its own messages still reach it when it is back.
        this.notBefore.set(job.unicast, this.o.now() + (this.o.retryMs ?? 20_000));
        this.o.log?.("debug", "mesh groups: no answer", { unicast: job.unicast, error: e instanceof Error ? e.message : String(e) });
      }
      for (const w of [...this.waiters]) w();
      await this.o.wait(this.o.gapMs ?? 150);
    }
  }

  /** Whose list the phone uses on this light, after emptying it once: the on/off server's, else the lightness server's. */
  private async modelOf(unicast: number): Promise<number> {
    const known = this.table.nodes[String(unicast)];
    if (known) return known.model;
    let model = 0;
    for (const m of [GENERIC_ONOFF_SERVER, LIGHT_LIGHTNESS_SERVER]) {
      const st = await this.o.configure(unicast, modelSubscriptionDeleteAll(unicast, { sig: m }));
      if (st === CONFIG_STATUS.SUCCESS) { model = m; break; }
    }
    this.table.nodes[String(unicast)] = { model };
    // Its list is empty now, whatever the table said.
    for (const g of this.table.groups) g.subscribed = g.subscribed.filter((x) => x !== unicast);
    for (const key of [...this.confirmed]) if (key.endsWith(`:${unicast}`)) this.confirmed.delete(key);
    this.dropEmpty();
    if (!model) this.o.log?.("warn", "mesh groups: this light takes no subscription; it keeps its own messages", { unicast });
    this.save();
    return model;
  }

  private async subscribe(g: SyncGroup, unicast: number) {
    const model = await this.modelOf(unicast);
    if (!model) return;
    let st = await this.o.configure(unicast, modelSubscriptionAdd(unicast, g.address, { sig: model }));
    if (st === CONFIG_STATUS.INSUFFICIENT_RESOURCES) {
      // The light's list is full: its least recently used other group gives way, here first.
      const old = this.table.groups.filter((x) => x !== g && x.subscribed.includes(unicast)).reduce<SyncGroup | null>((a, b) => (!a || b.usedAt < a.usedAt ? b : a), null);
      if (old) {
        old.retired = true;
        await this.leave(old, unicast);
        st = await this.o.configure(unicast, modelSubscriptionAdd(unicast, g.address, { sig: model }));
      }
    }
    if (st !== CONFIG_STATUS.SUCCESS) {
      this.notBefore.set(unicast, this.o.now() + 10 * (this.o.retryMs ?? 20_000));
      this.o.log?.("warn", "mesh groups: subscription refused", { unicast, address: g.address.toString(16), status: st });
      return;
    }
    const again = g.subscribed.includes(unicast);
    if (!again) g.subscribed = normal([...g.subscribed, unicast]);
    this.confirmed.add(`${g.address}:${unicast}`);
    this.o.log?.("debug", again ? "mesh groups: confirmed" : "mesh groups: subscribed", { unicast, address: g.address.toString(16), listening: this.listening(g).length, of: g.members.length });
    this.save();
  }

  private async leave(g: SyncGroup, unicast: number) {
    const model = this.table.nodes[String(unicast)]?.model || GENERIC_ONOFF_SERVER;
    const st = await this.o.configure(unicast, modelSubscriptionDelete(unicast, g.address, { sig: model }));
    if (st !== CONFIG_STATUS.SUCCESS) this.o.log?.("warn", "mesh groups: unsubscribing refused", { unicast, address: g.address.toString(16), status: st });
    g.subscribed = g.subscribed.filter((x) => x !== unicast);
    this.confirmed.delete(`${g.address}:${unicast}`);
    this.dropEmpty();
    this.save();
  }

  /** A group given up that nobody listens to any more is gone; its address is free again. */
  private dropEmpty() { this.table.groups = this.table.groups.filter((g) => !g.retired || g.subscribed.length > 0); }
}
