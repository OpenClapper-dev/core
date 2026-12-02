import { test } from "node:test";
import assert from "node:assert/strict";
import { GRACE_MS, Hub, REPORT_HOLD_MS, RETRY_MS } from "./hubCore.ts";
import type { Command, Driver, Fixture, Link } from "./types.ts";

const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };

/** Timers and clock that move only on advance(). */
function fakeTime() {
  let seq = 0;
  const tasks = new Map<number, { at: number; fn: () => void }>();
  const t = {
    now: 0,
    setTimeout: (fn: () => void, ms: number) => { const id = ++seq; tasks.set(id, { at: t.now + ms, fn }); return id; },
    clearTimeout: (h: unknown) => { tasks.delete(h as number); },
    pending: () => [...tasks.values()].map((x) => x.at - t.now).sort((a, b) => a - b),
    async advance(ms: number) {
      const target = t.now + ms;
      for (;;) {
        await settle();
        const next = [...tasks.entries()].filter(([, x]) => x.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        tasks.delete(next[0]);
        t.now = next[1].at;
        next[1].fn();
      }
      t.now = target;
      await settle();
    },
  };
  return t;
}

class FakeLink implements Link {
  mtu = 23;
  writes: string[] = [];
  closed = false;
  private drop = new Set<(e: unknown) => void>();
  readonly address: string;
  constructor(address: string) { this.address = address; }
  async write(_s: string, _c: string, bytes: Uint8Array) { this.writes.push(Array.from(bytes).join(",")); }
  async notify() { return () => {}; }
  onDisconnect(cb: (e: unknown) => void) { this.drop.add(cb); return () => { this.drop.delete(cb); }; }
  async close() { this.closed = true; }
  lose() { for (const cb of [...this.drop]) cb(new Error("link lost")); }
}

const fixture = (id: string, address: string, kindId = "fake"): Fixture => ({ id, label: id, kindId, address, mesh: null, createdAt: "", synced: true });

function world(opts: { fail?: number } = {}) {
  const time = fakeTime();
  const links: FakeLink[] = [];
  const connects: number[] = [];
  let failures = opts.fail ?? 0;
  const driver: Driver = {
    id: "fake",
    linkKey: (f) => f.address,
    rate: { minIntervalMs: 0 },
    addressesFor: (key) => [key],
    open: async (link) => ({
      send: async (_f, cmd: Command) => { await link.write("s", "c", Uint8Array.of(cmd.op.length), false); },
      close: async () => {},
    }),
  };
  const fixtures = [fixture("a", "AA:00:00:00:00:01"), fixture("b", "AA:00:00:00:00:02"), fixture("x", "AA:00:00:00:00:03", "unsupported")];
  const hub = new Hub({
    fixtures: () => fixtures,
    driverFor: (k) => (k === "fake" ? driver : undefined),
    connect: async (address) => {
      connects.push(time.now);
      if (failures > 0) { failures--; throw new Error("gatt 133"); }
      const l = new FakeLink(address);
      links.push(l);
      return l;
    },
    timers: time,
    clock: { now: () => time.now, wait: (ms) => new Promise((r) => time.setTimeout(r, ms)) },
    log: () => {},
  });
  return { hub, time, links, connects };
}

test("a lease connects; the link closes a grace period after the last release", async () => {
  const { hub, time, links } = world();
  const release = hub.acquire(["a"], "screen");
  await time.advance(0);
  assert.equal(hub.status("a").link, "ready");
  release();
  release(); // idempotent
  await time.advance(GRACE_MS - 1);
  assert.equal(hub.status("a").link, "ready");
  await time.advance(1);
  assert.equal(hub.status("a").link, "off");
  assert.equal(links[0].closed, true);
});

test("coming back within the grace period keeps the same connection", async () => {
  const { hub, time, links } = world();
  hub.acquire(["a"], "screen")();
  await time.advance(GRACE_MS / 2);
  const again = hub.acquire(["a"], "screen");
  await time.advance(GRACE_MS * 2);
  assert.equal(links.length, 1);
  assert.equal(hub.status("a").link, "ready");
  again();
});

test("two holders: the link stays until both let go", async () => {
  const { hub, time } = world();
  const screen = hub.acquire(["a", "b"], "screen");
  const sequence = hub.acquire(["a"], "sequence");
  await time.advance(0);
  screen();
  await time.advance(GRACE_MS * 2);
  assert.equal(hub.status("a").link, "ready");
  assert.equal(hub.status("b").link, "off");
  sequence();
});

test("failed connects retry with the backoff, the last wait repeating", async () => {
  const { hub, time, connects } = world({ fail: 7 });
  hub.acquire(["a"], "screen");
  await time.advance(0);
  assert.equal(hub.status("a").link, "retrying");
  assert.equal(hub.status("a").error, "gatt 133");
  await time.advance(200_000);
  const waits = connects.slice(1).map((t, i) => t - connects[i]);
  assert.deepEqual(waits, [...RETRY_MS, 30_000, 30_000]);
  assert.equal(hub.status("a").link, "ready");
  assert.equal(hub.status("a").attempt, 0);
});

test("a lost link reconnects while held", async () => {
  const { hub, time, links } = world();
  hub.acquire(["a"], "screen");
  await time.advance(0);
  links[0].lose();
  assert.equal(hub.status("a").link, "retrying");
  await assert.rejects(hub.send("a", { op: "power", on: true }), /not connected/);
  await time.advance(RETRY_MS[0]);
  assert.equal(hub.status("a").link, "ready");
  assert.equal(links.length, 2);
});

test("background closes everything; foreground reopens what is still held", async () => {
  const { hub, time, links } = world();
  hub.acquire(["a"], "screen");
  hub.acquire(["b"], "screen")();
  await time.advance(0);
  hub.suspend();
  await time.advance(0);
  assert.equal(hub.status("a").link, "off");
  assert.ok(links.every((l) => l.closed));
  hub.resume();
  await time.advance(0);
  assert.equal(hub.status("a").link, "ready");
  assert.equal(hub.status("b").link, "off");
});

test("sends go through the link and update the known state", async () => {
  const { hub, time, links } = world();
  hub.acquire(["a"], "screen");
  await time.advance(0);
  await hub.send("a", { op: "intensity", value: 0.4 });
  await hub.send("a", { op: "cct", kelvin: 3200, gm: 0 });
  assert.equal(links[0].writes.length, 2);
  assert.deepEqual(hub.status("a").state, { intensity: 0.4, cct: { kelvin: 3200, gm: 0 }, hsi: undefined, effect: null });
});

test("a kind without a driver says so instead of connecting", async () => {
  const { hub, time, connects } = world();
  hub.acquire(["x"], "screen");
  await time.advance(0);
  assert.equal(hub.status("x").link, "failed");
  assert.equal(connects.length, 0);
  assert.equal(hub.status("nope").error, "unknown fixture");
});

test("release closes a link that only the grace period keeps, not one still held", async () => {
  const { hub, time, links } = world();
  const held = hub.acquire(["a"], "screen");
  await time.advance(0);
  assert.equal(await hub.release("a"), false);
  held();
  assert.equal(await hub.release("a"), true);
  assert.equal(hub.status("a").link, "off");
  assert.equal(links[0].closed, true);
});

test("a light's late report does not pull the control back while the phone is still sending", async () => {
  const time = fakeTime();
  let sink: ((id: string, t: { at: number; state?: object }) => void) | null = null;
  const driver: Driver = {
    id: "fake", linkKey: (f) => f.address, rate: { minIntervalMs: 0 }, addressesFor: (k) => [k],
    open: async (_l, _f, s) => { sink = s; return { send: async () => {}, close: async () => {} }; },
  };
  const hub = new Hub({
    fixtures: () => [fixture("a", "AA:00:00:00:00:01")], driverFor: () => driver,
    connect: async (address) => new FakeLink(address), timers: time,
    clock: { now: () => time.now, wait: async () => {} }, log: () => {},
  });
  hub.acquire(["a"], "screen");
  await time.advance(0);
  await hub.send("a", { op: "intensity", value: 0.9 });
  sink!("a", { at: time.now, state: { intensity: 0.4 } }); // the report for an earlier value
  assert.equal(hub.status("a").state.intensity, 0.9);
  await time.advance(REPORT_HOLD_MS);
  sink!("a", { at: time.now, state: { intensity: 0.85 } }); // the light changed on its own later
  assert.equal(hub.status("a").state.intensity, 0.85);
});

test("connecting (#318): one attempt at a time; devices not seen advertising wait as absent until the scan sees them", async () => {
  const time = fakeTime();
  const pending: { address: string; resolve: (l: Link) => void }[] = [];
  const near = new Set(["AA:00:00:00:00:01", "AA:00:00:00:00:02"]);
  let seenCb: ((a: string) => void) | null = null;
  const watched: boolean[] = [];
  const driver: Driver = { id: "fake", linkKey: (f) => f.address, rate: { minIntervalMs: 0 }, addressesFor: (k) => [k], open: async () => ({ send: async () => {}, close: async () => {} }) };
  const fixtures = [fixture("a", "AA:00:00:00:00:01"), fixture("b", "AA:00:00:00:00:02"), fixture("c", "AA:00:00:00:00:03")];
  const hub = new Hub({
    fixtures: () => fixtures,
    driverFor: () => driver,
    connect: (address) => new Promise<Link>((resolve) => pending.push({ address, resolve })),
    presence: { near: (as) => as.some((a) => near.has(a)), watch: (on) => watched.push(on), onSeen: (cb) => { seenCb = cb; return () => {}; } },
    timers: time,
    clock: { now: () => time.now, wait: async () => {} },
    log: () => {},
  });
  hub.acquire(["a", "b", "c"], "proxy");
  await settle();
  // Only a is being connected; b waits its turn; c is not around and is not tried.
  assert.deepEqual(pending.map((p) => p.address), ["AA:00:00:00:00:01"]);
  assert.deepEqual(["a", "b", "c"].map((id) => hub.status(id).link), ["connecting", "waiting", "absent"]);
  assert.equal(watched.at(-1), true);
  pending[0].resolve(new FakeLink("AA:00:00:00:00:01"));
  await settle();
  assert.equal(hub.status("a").link, "ready");
  assert.deepEqual(pending.map((p) => p.address), ["AA:00:00:00:00:01", "AA:00:00:00:00:02"]);
  pending[1].resolve(new FakeLink("AA:00:00:00:00:02"));
  await settle();
  // c shows up in the scan: it is tried now; once everything is up, scanning stops.
  near.add("AA:00:00:00:00:03");
  seenCb!("aa:00:00:00:00:03");
  await settle();
  assert.equal(pending[2]?.address, "AA:00:00:00:00:03");
  pending[2].resolve(new FakeLink("AA:00:00:00:00:03"));
  await settle();
  assert.deepEqual(["a", "b", "c"].map((id) => hub.status(id).link), ["ready", "ready", "ready"]);
  assert.equal(watched.at(-1), false);
});

test("reconnect all (#318): every link closes, presence is forgotten, held links queue again one by one", async () => {
  const time = fakeTime();
  const pending: { address: string; resolve: (l: Link) => void }[] = [];
  const near = new Set(["AA:00:00:00:00:01", "AA:00:00:00:00:02"]);
  let forgotten = 0;
  const driver: Driver = { id: "fake", linkKey: (f) => f.address, rate: { minIntervalMs: 0 }, addressesFor: (k) => [k], open: async () => ({ send: async () => {}, close: async () => {} }) };
  const fixtures = [fixture("a", "AA:00:00:00:00:01"), fixture("b", "AA:00:00:00:00:02")];
  const hub = new Hub({
    fixtures: () => fixtures,
    driverFor: () => driver,
    connect: (address) => new Promise<Link>((resolve) => pending.push({ address, resolve })),
    presence: { near: (as) => as.some((a) => near.has(a)), watch: () => {}, onSeen: () => () => {}, forget: () => { forgotten++; } },
    timers: time,
    clock: { now: () => time.now, wait: async () => {} },
    log: () => {},
  });
  hub.acquire(["a", "b"], "proxy");
  await settle();
  pending[0].resolve(new FakeLink("AA:00:00:00:00:01"));
  await settle();
  pending[1].resolve(new FakeLink("AA:00:00:00:00:02"));
  await settle();
  assert.deepEqual(["a", "b"].map((id) => hub.status(id).link), ["ready", "ready"]);
  hub.reconnectAll();
  await settle();
  assert.equal(forgotten, 1);
  assert.deepEqual(["a", "b"].map((id) => hub.status(id).link), ["connecting", "waiting"]);
  assert.equal(pending.length, 3);
  pending[2].resolve(new FakeLink("AA:00:00:00:00:01"));
  await settle();
  pending[3].resolve(new FakeLink("AA:00:00:00:00:02"));
  await settle();
  assert.deepEqual(["a", "b"].map((id) => hub.status(id).link), ["ready", "ready"]);
});

test("a readout is only shown while connected: a dropped link clears it (#318)", async () => {
  const time = fakeTime();
  let sink: ((id: string, t: { at: number; battery?: number }) => void) | null = null;
  const driver: Driver = { id: "fake", linkKey: (f) => f.address, rate: { minIntervalMs: 0 }, addressesFor: (k) => [k], open: async (_l, _f, s) => { sink = s; return { send: async () => {}, close: async () => {} }; } };
  const links: FakeLink[] = [];
  const hub = new Hub({
    fixtures: () => [fixture("a", "AA:00:00:00:00:01")],
    driverFor: () => driver,
    connect: async (address) => { const l = new FakeLink(address); links.push(l); return l; },
    timers: time,
    clock: { now: () => time.now, wait: async () => {} },
    log: () => {},
  });
  hub.acquire(["a"], "proxy");
  await settle();
  sink!("a", { at: 0, battery: 76 });
  assert.equal(hub.status("a").telemetry?.battery, 76);
  links[0].lose();
  assert.equal(hub.status("a").telemetry, null);
});

test("a mesh light that does not answer shows as silent while the link is up, until it reports (#318)", async () => {
  const time = fakeTime();
  let sink: ((id: string, t: { at: number; battery?: number }) => void) | null = null;
  const driver: Driver = {
    id: "fake", linkKey: () => "mesh:n", rate: { minIntervalMs: 0 }, addressesFor: () => ["AA:00:00:00:00:01"], answers: { firstMs: 8000, staleMs: 150_000 },
    open: async (_l, _f, s) => { sink = s; return { send: async () => {}, close: async () => {} }; },
  };
  let reports = 0;
  const hub = new Hub({
    fixtures: () => [fixture("a", "AA:00:00:00:00:01"), fixture("b", "AA:00:00:00:00:02")],
    driverFor: () => driver,
    connect: async (address) => new FakeLink(address),
    timers: time,
    clock: { now: () => time.now, wait: async () => {} },
    log: () => {},
  });
  hub.subscribe(() => reports++);
  hub.acquire(["a", "b"], "proxy");
  await time.advance(0);
  sink!("a", { at: 0, battery: 70 });
  assert.deepEqual(["a", "b"].map((id) => hub.status(id).link), ["ready", "ready"]);
  const before = reports;
  await time.advance(8000);
  assert.deepEqual(["a", "b"].map((id) => hub.status(id).link), ["ready", "silent"]);
  assert.ok(reports > before, "the change is reported without another event");
  sink!("b", { at: 0, battery: 76 });
  assert.equal(hub.status("b").link, "ready");
  await time.advance(150_000);
  assert.deepEqual(["a", "b"].map((id) => hub.status(id).link), ["silent", "silent"]);
});

/** Two lights on one mesh link that takes one write per 120 ms, white frames carrying the intensity (Sidus). */
function meshWorld() {
  const time = fakeTime();
  const sent: { at: number; id: string; cmd: Command }[] = [];
  const driver: Driver = {
    id: "mesh",
    linkKey: () => "mesh:1",
    rate: { minIntervalMs: 120 },
    whiteCarriesIntensity: true,
    addressesFor: (_key, fs) => fs.map((f) => f.address),
    open: async () => ({ send: async (f, cmd) => { sent.push({ at: time.now, id: f.id, cmd }); }, close: async () => {} }),
  };
  const fixtures = [fixture("a", "AA:00:00:00:00:01", "mc"), fixture("b", "AA:00:00:00:00:02", "mc")];
  const hub = new Hub({
    fixtures: () => fixtures,
    driverFor: (k) => (k === "mc" ? driver : undefined),
    connect: async (address) => new FakeLink(address),
    timers: time,
    clock: { now: () => time.now, wait: (ms) => new Promise((r) => time.setTimeout(r, ms)) },
    log: () => {},
  });
  return { hub, time, sent };
}

test("an intensity joins its light's queued white: one write per light (#426)", async () => {
  const { hub, time, sent } = meshWorld();
  hub.acquire(["a", "b"], "sequence");
  await time.advance(0);
  // One tick of a white fade on both lights, as the flow player sends it.
  const all = ["a", "b"].flatMap((id) => [hub.send(id, { op: "cct", kelvin: 4000, gm: 0 }), hub.send(id, { op: "intensity", value: 0.3 })]);
  await time.advance(1000);
  await Promise.all(all);
  // a's white went out at once, alone; its intensity followed. b's white waited and took its intensity along.
  assert.deepEqual(sent.map((s) => [s.at, s.id, s.cmd]), [
    [0, "a", { op: "cct", kelvin: 4000, gm: 0 }],
    [120, "b", { op: "cct", kelvin: 4000, gm: 0, intensity: 0.3 }],
    [240, "a", { op: "intensity", value: 0.3 }],
  ]);
  assert.equal(hub.status("b").state.intensity, 0.3);
  // The next tick: a newer white replaces b's queued one and keeps the intensity it carried.
  sent.length = 0;
  const next = [hub.send("a", { op: "cct", kelvin: 4100, gm: 0 }), hub.send("b", { op: "cct", kelvin: 4100, gm: 0 }), hub.send("b", { op: "intensity", value: 0.35 }), hub.send("b", { op: "cct", kelvin: 4200, gm: 0 })];
  await time.advance(1000);
  await Promise.all(next);
  assert.deepEqual(sent.map((s) => [s.id, s.cmd]), [
    ["a", { op: "cct", kelvin: 4100, gm: 0 }],
    ["b", { op: "cct", kelvin: 4200, gm: 0, intensity: 0.35 }],
  ]);
});

/** Three lights on one mesh link whose driver can serve several with one write (Session.round): equal commands go together. */
function sharingWorld() {
  const time = fakeTime();
  const writes: { at: number; ids: string[]; cmd: Command }[] = [];
  const prepared: string[][][] = [];
  const driver: Driver = {
    id: "mesh",
    linkKey: (f) => (f.kindId === "mc" ? "mesh:1" : f.address),
    rate: { minIntervalMs: 120, gatherMs: 10 },
    whiteCarriesIntensity: true,
    addressesFor: (_key, fs) => fs.map((f) => f.address),
    open: async () => ({
      send: async () => { throw new Error("not through send"); },
      round: async (turn, heads) => {
        const same = heads.filter((h) => JSON.stringify(h.cmd) === JSON.stringify(turn.cmd));
        writes.push({ at: time.now, ids: [turn.fixture.id, ...same.map((h) => h.fixture.id)], cmd: turn.cmd });
        return [turn, ...same];
      },
      prepare: async (sets) => { prepared.push(sets.map((s) => s.map((f) => f.id))); },
      close: async () => {},
    }),
  };
  const fixtures = [fixture("a", "AA:00:00:00:00:01", "mc"), fixture("b", "AA:00:00:00:00:02", "mc"), fixture("c", "AA:00:00:00:00:03", "mc"), fixture("x", "AA:00:00:00:00:09", "other")];
  const hub = new Hub({
    fixtures: () => fixtures,
    driverFor: (k) => (k === "mc" || k === "other" ? driver : undefined),
    connect: async (address) => new FakeLink(address),
    timers: time,
    clock: { now: () => time.now, wait: (ms) => new Promise((r) => time.setTimeout(r, ms)) },
    log: () => {},
  });
  return { hub, time, writes, prepared };
}

test("a driver that serves several lights with one write: the commands of one moment go out together (#426)", async () => {
  const { hub, time, writes } = sharingWorld();
  hub.acquire(["a", "b", "c"], "sequence");
  await time.advance(0);
  // One keyframe on three lights, as the flow player sends it: a and b the same white and brightness, c another white.
  const all = [
    hub.send("a", { op: "cct", kelvin: 4000, gm: 0 }), hub.send("a", { op: "intensity", value: 0.3 }),
    hub.send("b", { op: "cct", kelvin: 4000, gm: 0 }), hub.send("b", { op: "intensity", value: 0.3 }),
    hub.send("c", { op: "cct", kelvin: 5600, gm: 0 }), hub.send("c", { op: "intensity", value: 0.3 }),
  ];
  await time.advance(1000);
  await Promise.all(all);
  // The first write waits 10 ms: a's intensity joins its white, and b's command is there to go along.
  assert.deepEqual(writes, [
    { at: 10, ids: ["a", "b"], cmd: { op: "cct", kelvin: 4000, gm: 0, intensity: 0.3 } },
    { at: 130, ids: ["c"], cmd: { op: "cct", kelvin: 5600, gm: 0, intensity: 0.3 } },
  ]);
  assert.deepEqual(["a", "b", "c"].map((id) => hub.status(id).state), [4000, 4000, 5600].map((kelvin) => ({ cct: { kelvin, gm: 0 }, hsi: undefined, effect: null, intensity: 0.3 })));
});

test("prepare (#518): every link gets the declared sets of its own lights, the whole list each time, and again when it comes up", async () => {
  const { hub, time, prepared } = sharingWorld();
  await hub.prepare([["a", "b", "c"], ["a", "x"], ["b", "c", "gone"], ["x"]], 0);
  assert.deepEqual(prepared, [], "nothing is up yet");
  hub.acquire(["a", "b", "c", "x"], "sequence");
  await time.advance(0);
  // Each link as it came up: the mesh with its two sets, the light alone on its link with none.
  assert.deepEqual(prepared.filter((x) => x.length), [[["a", "b", "c"], ["b", "c"]]]);
  prepared.length = 0;
  await hub.prepare([], 500);
  assert.deepEqual(prepared, [[], []], "no flow in use: every link is told");
});

test("a command sent with its group goes to the driver with it (#518)", async () => {
  const { hub, time } = sharingWorld();
  const seen: (readonly string[] | undefined)[] = [];
  hub.acquire(["a", "b"], "sequence");
  await time.advance(0);
  const session = (hub as unknown as { links: Map<string, { session: { round: (t: { together?: readonly string[] }, h: unknown[]) => Promise<unknown[]> } }> }).links.get("mesh:1")!.session;
  const round = session.round;
  session.round = (t, h) => { seen.push(t.together); return round(t, h); };
  const all = [hub.send("a", { op: "power", on: true }, ["a", "b"]), hub.send("b", { op: "power", on: false })];
  await time.advance(300);
  await Promise.all(all);
  assert.deepEqual(seen, [["a", "b"], undefined]);
});

test("reconnect one (#519): only the link serving that device drops and queues again; the others stay up", async () => {
  const time = fakeTime();
  const links: FakeLink[] = [];
  let forgotten = 0;
  const driver: Driver = { id: "fake", linkKey: (f) => (f.kindId === "mc" ? "mesh:1" : f.address), rate: { minIntervalMs: 0 }, addressesFor: (k) => [k === "mesh:1" ? "AA:00:00:00:00:09" : k], open: async () => ({ send: async () => {}, close: async () => {} }) };
  const fixtures = [fixture("a", "AA:00:00:00:00:01"), fixture("b", "AA:00:00:00:00:02"), fixture("m1", "AA:00:00:00:00:09", "mc"), fixture("m2", "AA:00:00:00:00:08", "mc")];
  const hub = new Hub({
    fixtures: () => fixtures,
    driverFor: () => driver,
    connect: async (address) => { const l = new FakeLink(address); links.push(l); return l; },
    presence: { near: () => true, watch: () => {}, onSeen: () => () => {}, forget: () => { forgotten++; } },
    timers: time,
    clock: { now: () => time.now, wait: async () => {} },
    log: () => {},
  });
  hub.acquire(["a", "b", "m1", "m2"], "proxy");
  await settle();
  assert.equal(links.length, 3);
  assert.deepEqual(["a", "b", "m1", "m2"].map((id) => hub.status(id).link), ["ready", "ready", "ready", "ready"]);

  // A device with a link of its own: only that one.
  assert.deepEqual(hub.reconnect("b"), ["b"]);
  await settle();
  assert.equal(links.length, 4);
  assert.deepEqual(links.map((l) => l.closed), [false, true, false, false]);
  assert.equal(links[3].address, "AA:00:00:00:00:02");
  assert.deepEqual(["a", "b", "m1", "m2"].map((id) => hub.status(id).link), ["ready", "ready", "ready", "ready"]);

  // A mesh light: its network's link, so every light of it, and nothing else.
  assert.deepEqual(hub.reconnect("m2"), ["m1", "m2"]);
  await settle();
  assert.equal(links.length, 5);
  assert.deepEqual(links.map((l) => l.closed), [false, true, true, false, false]);
  assert.equal(links[4].address, "AA:00:00:00:00:09");
  assert.deepEqual(["a", "b", "m1", "m2"].map((id) => hub.status(id).link), ["ready", "ready", "ready", "ready"]);
  assert.equal(forgotten, 0);

  // Unknown, or not held: nothing is reconnected.
  assert.deepEqual(hub.reconnect("nope"), []);
  assert.equal(links.length, 5);
});
