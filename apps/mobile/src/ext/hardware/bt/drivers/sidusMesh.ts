import { genericLevelSet, lightnessGet, lightnessSet, OP } from "../mesh/access.ts";
import { hexOf } from "../mesh/crypto.ts";
import { bytes } from "../mesh/crypto.ts";
import { SyncGroups, type GroupStore } from "../mesh/groups.ts";
import { MeshSession, type NetworkKeys } from "../mesh/session.ts";
import type { SeqAllocator } from "../mesh/seq.ts";
import { batteryRequest, cct, curve, effect, effectOff, hsi, intensity, parseBattery, parseEffect, parseStatus, power, programFade, statusRequest, TELINK_OPCODE } from "../codecs/sidus.ts";
import type { Command, Driver, Due, Fixture, Link, Session, Telemetry } from "../types.ts";
import type { EffectId, EffectSettings, LightState } from "@openclapper/ext-hardware";

/** What the driver needs of a network, supplied by the app (fixtures/meshNetworks.ts) or a test. */
export interface MeshAccess {
  /** `groups`: where the network's groups are kept (mesh/groups.ts); without it every light gets its own message. */
  keysFor(networkId: string): { keys: NetworkKeys; seq: SeqAllocator; onIvIndex(iv: number): void; groups?: GroupStore } | null;
}

export interface SidusOptions {
  access: () => MeshAccess | null;
  log?: (level: "debug" | "info" | "warn", event: string, data?: unknown) => void;
  /**
   * How often each command goes out. Commands are unacknowledged and lights farther away get them
   * relayed over the air, where one can be lost; the reference client sends three.
   */
  repeats?: number;
  repeatGapMs?: number;
  wait?: (ms: number) => Promise<void>;
  now?: () => number;
  setupWaitMs?: number;
  /** How often lights with a built-in battery are asked for it while connected (#293). */
  batteryPollMs?: number;
  setInterval?: (fn: () => void, ms: number) => unknown;
  clearInterval?: (h: unknown) => void;
}

/**
 * What a light shows, as far as the phone knows: what it last wrote, or the light last said. The intensity is part of
 * white and colour commands. `look`: the white or colour written while the light was on; null when that is not
 * known (nothing written yet, an effect ran, the light was off and may not have taken it).
 */
interface Shown { intensity: number; kelvin: number; gm: number; look: string | null; on: boolean | null }

/** A light not heard for this long is asked for its status this often. */
const SILENT_ASK_MS = 10_000;
/** A light heard within this long can be asked to join a group (the driver's `answers.staleMs`). */
const REACHABLE_MS = 150_000;
/** A light's report does not change what the phone thinks it shows this soon after a write to it: it may be of a value already left. */
const REPORT_HOLD_MS = 1500;

/** One message for a light: the payload, how often it goes out, whether the command is done with it, and what the light shows after. */
interface Frame { payload: Uint8Array; times: number; done: boolean; apply(): void; after?(): Promise<void> }
/**
 * What a command needs, given what the light shows. `v`: the brightness it goes to, when that changes and a plain
 * intensity message could carry it. `split`: white or colour and the brightness both change, so they can also go as
 * two messages (#426).
 */
interface Plan { full: Frame; v?: number; split?: { brighter: boolean; look: Frame; level: Frame }; share: boolean }

const level = (i: number) => Math.round(Math.min(1, Math.max(0, i)) * 1000);
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
const whiteKey = (kelvin: number, gm: number) => `w${Math.trunc((kelvin + 5) / 10)}/${Math.round(gm)}`;
const colourKey = (h: number, sat: number) => `c${Math.round(h)}/${Math.round(sat * 100)}`;

/**
 * Aputure lights over the phone's mesh (#213): one session per network through whichever light is
 * reached first, which relays for the others. Commands are Telink 0x26 messages with the network's
 * application key, to the light's primary address or, for lights that get the same message at the same
 * moment, to a group they listen to (#426, mesh/groups.ts); the lights' status reports come back as
 * telemetry, so the screen shows what the light really does.
 */
export function sidusMesh(o: SidusOptions): Driver {
  const wait = o.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = o.now ?? (() => Date.now());
  const repeats = Math.max(1, o.repeats ?? 2);
  return {
    id: "sidus-mesh",
    linkKey: (f) => (f.mesh ? `mesh:${f.mesh.networkId}` : `unpaired:${f.id}`),
    // A command waits 10 ms for those of the other lights at the same moment: they may share one message.
    rate: { minIntervalMs: 120, gatherMs: 10 },
    whiteCarriesIntensity: true,
    // Every light is asked at once and its battery every minute: one that never answers is off (#318).
    answers: { firstMs: 8000, staleMs: REACHABLE_MS },
    // Any light of the network can be the proxy; unpaired ones cannot.
    addressesFor: (_key, fixtures) => fixtures.filter((f) => f.mesh).map((f) => f.address),
    async open(link: Link, fixtures: Fixture[], sink: (id: string, t: Telemetry) => void): Promise<Session> {
      const networkId = fixtures.find((f) => f.mesh)?.mesh?.networkId;
      const net = networkId ? o.access()?.keysFor(networkId) : null;
      if (!networkId || !net) throw new Error("this light's network keys are not on this device, or another device controls it (Setup → Lights → Key backup)");
      const session = new MeshSession(link, net.keys, net.seq, { log: o.log, onIvIndex: net.onIvIndex, setupWaitMs: o.setupWaitMs });
      await session.start();
      const byUnicast = new Map(fixtures.filter((f) => f.mesh).map((f) => [f.mesh!.unicast, f]));
      const shown = new Map<string, Shown>();
      const heard = new Map<string, number>();
      const wroteAt = new Map<string, number>();
      /** Lights whose last message was the first half of a split: their next one finishes the command, whatever it has become. */
      const halfway = new Set<string>();
      /** The effect each light runs (#291): intensity changes re-send it rather than a plain intensity. */
      const running = new Map<string, { id: EffectId; settings?: EffectSettings } | null>();
      const shownOf = (f: Fixture): Shown => shown.get(f.id) ?? { intensity: 0.5, kelvin: 5600, gm: 0, look: null, on: null };
      const app = { kind: "app" as const, key: net.keys.appKey, aid: net.keys.aid };

      // Groups: the phone subscribes the lights with their device keys, in the background (#426).
      const groups = net.groups ? new SyncGroups({
        store: net.groups, now, wait, log: o.log,
        reachable: (unicast) => { const f = byUnicast.get(unicast); return !!f && now() - (heard.get(f.id) ?? Number.NEGATIVE_INFINITY) < REACHABLE_MS; },
        async configure(unicast, access) {
          const key = net.keys.devKeyOf(unicast);
          if (!key) throw new Error("no device key for this light");
          const r = await session.request({ dst: unicast, access, key: { kind: "device", key } }, (m) => m.src === unicast && m.access.opcode === OP.MODEL_SUB_STATUS, 1500, 2);
          return r.access.params[0];
        },
      }) : null;

      // The test of standard transitions (#426): what the light answers to them goes to the debug log.
      const stopSigLog = session.onMessage((r) => {
        if (r.access.opcode === OP.LIGHTNESS_STATUS || r.access.opcode === OP.GENERIC_LEVEL_STATUS) o.log?.("info", "mesh: standard lightness status", { src: r.src, opcode: r.access.opcode.toString(16), params: hexOf(r.access.params) });
      });
      let tid = 0;
      const stopListening = session.onMessage((r) => {
        const f = byUnicast.get(r.src);
        if (!f || r.access.opcode !== TELINK_OPCODE) return;
        heard.set(f.id, now());
        groups?.heard(r.src);
        const bat = parseBattery(r.access.params);
        if (bat) { sink(f.id, { at: Date.now(), battery: bat.charge, volts: bat.volts, minutesLeft: bat.minutesLeft, plugged: bat.plugged }); return; }
        const quiet = now() - (wroteAt.get(f.id) ?? Number.NEGATIVE_INFINITY) >= REPORT_HOLD_MS;
        const fx = parseEffect(r.access.params);
        if (fx) {
          running.set(f.id, fx.effect ? { id: fx.effect, settings: fx.settings } : null);
          if (quiet) shown.set(f.id, { ...shownOf(f), look: null });
          sink(f.id, { at: Date.now(), state: fx.effect ? { power: fx.on, intensity: fx.intensity, effect: fx.effect, ...(fx.settings ? { effectSettings: fx.settings } : {}) } : { effect: null } });
          return;
        }
        const st = parseStatus(r.access.params);
        if (!st) return;
        const state: LightState = { power: st.on, intensity: st.intensity };
        if (st.mode === "cct") state.cct = { kelvin: st.kelvin!, gm: st.gm! };
        else state.hsi = { h: st.hue!, s: st.saturation!, i: st.intensity };
        state.effect = null;
        running.set(f.id, null);
        if (quiet) {
          const was = shownOf(f);
          shown.set(f.id, {
            intensity: st.intensity, kelvin: st.kelvin ?? was.kelvin, gm: st.gm ?? was.gm, on: st.on,
            look: !st.on ? null : st.mode === "cct" ? whiteKey(st.kelvin!, st.gm!) : colourKey(st.hue!, st.saturation!),
          });
        }
        sink(f.id, { at: Date.now(), state });
      });

      const write = async (dst: number, payload: Uint8Array, times: number) => {
        for (let i = 0; i < times; i++) {
          if (i) await wait(o.repeatGapMs ?? 40);
          await session.send({ dst, access: bytes([TELINK_OPCODE], payload), key: app });
        }
      };
      const toLight = async (f: Fixture, payload: Uint8Array, times = repeats) => {
        if (!f.mesh) throw new Error("this light is not on the device's mesh");
        await write(f.mesh.unicast, payload, times);
      };

      /** The messages a command needs for this light now; null when there is nothing to send. */
      const planOf = (f: Fixture, cmd: Command): Plan | null => {
        const s = shownOf(f), fx = running.get(f.id) ?? null;
        const set = (patch: Partial<Shown>) => { shown.set(f.id, { ...shownOf(f), ...patch }); };
        const frame = (payload: Uint8Array, apply: () => void = () => {}, more: Partial<Frame> = {}): Frame => ({ payload, times: repeats, done: true, apply, ...more });
        switch (cmd.op) {
          // A light that is off may not take a white or colour: what it shows is not known after.
          case "power": return { share: true, full: frame(power(cmd.on), () => set({ on: cmd.on, ...(cmd.on ? {} : { look: null }) })) };
          case "intensity":
            return fx
              ? { share: true, full: frame(effect(fx.id, cmd.value, fx.settings), () => set({ intensity: cmd.value })) }
              : { share: true, v: cmd.value, full: frame(intensity(cmd.value), () => set({ intensity: cmd.value })) };
          // White or colour leaves a running effect, as in the maker's app.
          case "cct": case "hsi": {
            const v = cmd.op === "cct" ? cmd.intensity ?? s.intensity : cmd.i;
            const key = cmd.op === "cct" ? whiteKey(cmd.kelvin, cmd.gm) : colourKey(cmd.h, cmd.s);
            const build = (i: number) => (cmd.op === "cct" ? cct(cmd.kelvin, i, cmd.gm) : hsi(cmd.h, cmd.s, i));
            const look = (): Partial<Shown> => ({ look: shownOf(f).on === false ? null : key, ...(cmd.op === "cct" ? { kelvin: cmd.kelvin, gm: cmd.gm } : {}) });
            const lookChanges = s.look !== key || !!fx;
            const levelChanges = level(v) !== level(s.intensity) && (cmd.op === "hsi" || cmd.intensity !== undefined);
            // The same white or colour at another brightness: the brightness alone, which lights of any look can share.
            if (!lookChanges && levelChanges) return { share: true, v, full: frame(intensity(v), () => set({ intensity: v })) };
            const full = frame(build(v), () => { running.set(f.id, null); set({ ...look(), intensity: v }); });
            if (!levelChanges || fx) return { share: true, full };
            return {
              share: true, v, full,
              split: {
                brighter: v > s.intensity,
                look: frame(build(s.intensity), () => { running.set(f.id, null); set(look()); }, { done: false }),
                level: frame(intensity(v), () => set({ intensity: v }), { done: false }),
              },
            };
          }
          case "effect":
            if (cmd.effect) { const id = cmd.effect; return { share: true, full: frame(effect(id, s.intensity, cmd.settings), () => { running.set(f.id, { id, settings: cmd.settings }); set({ look: null }); }) }; }
            // The light returns to white: ask what it shows now.
            return { share: true, full: frame(effectOff(), () => { running.set(f.id, null); set({ look: null }); }, { after: () => toLight(f, statusRequest(), 1) }) };
          case "status": return { share: false, full: frame(statusRequest(), () => {}, { times: 1 }) };
          case "curve": return { share: true, full: frame(curve(cmd.curve)) };
          // The light fades by itself and holds (#289). Sent once: a repeat would restart the fade.
          case "fade": {
            const white = cmd.colour ? undefined : cmd.white ?? { kelvin: s.kelvin ?? 5600, gm: s.gm ?? 0 };
            return { share: true, full: frame(programFade({ intensity: cmd.intensity, fadeInMs: cmd.ms, curve: cmd.curve, white, colour: cmd.colour }), () => {
              running.set(f.id, null);
              set({ intensity: cmd.intensity, ...(white ? { kelvin: white.kelvin, gm: white.gm, look: whiteKey(white.kelvin, white.gm) } : { look: colourKey(cmd.colour!.h, cmd.colour!.s) }) });
            }, { times: 1 }) };
          }
          // The test of standard transitions: the same transaction id on the repeat, so the light counts it once; then ask the level.
          case "meshFade": {
            const id = tid = (tid + 1) & 0xff;
            const m = cmd;
            return { share: false, full: { payload: new Uint8Array(0), times: 0, done: true, apply: () => {}, after: async () => {
              const access = m.via === "lightness" ? lightnessSet(m.level, id, m.ms) : genericLevelSet(m.level, id, m.ms);
              o.log?.("info", "mesh: standard transition sent", { dst: f.mesh!.unicast, via: m.via, level: m.level, ms: m.ms, access: hexOf(access) });
              for (let i = 0; i < repeats; i++) { if (i) await wait(o.repeatGapMs ?? 40); await session.send({ dst: f.mesh!.unicast, access, key: app }); }
              await session.send({ dst: f.mesh!.unicast, access: lightnessGet(), key: app });
            } } };
          }
          // Once only: a repeat would strike twice.
          case "trigger": return fx ? { share: true, full: frame(effect(fx.id, s.intensity, fx.settings, true), () => {}, { times: 1 }) } : null;
          default: throw new Error("unknown command");
        }
      };

      /**
       * One write (#426): the command in turn, and with it every other light whose next message is the same and
       * that listens to a group with it. Lights going to the same brightness with different whites or colours get
       * the brightness as one message for all and their looks one by one, the looks first when getting brighter
       * and after when getting darker, so in between a light shows the darker of the two. Only where a group
       * carries the brightness: without one, two messages per light would only be slower.
       */
      const round = async (turn: Due, heads: readonly Due[]): Promise<Due[]> => {
        if (!turn.fixture.mesh) throw new Error("this light is not on the device's mesh");
        const mine = planOf(turn.fixture, turn.cmd);
        if (!mine) return [turn];
        const lights = [{ due: turn, plan: mine }];
        for (const h of heads) {
          if (!h.fixture.mesh || h.fixture.id === turn.fixture.id) continue;
          const plan = planOf(h.fixture, h.cmd);
          if (plan?.share) lights.push({ due: h, plan });
        }
        const unicast = (d: Due) => d.fixture.mesh!.unicast;
        const pick = (me: { due: Due; plan: Plan }): Frame => {
          const p = me.plan;
          // A command that changed again after its first half (a fade of colour and brightness) goes whole: no half is ever left waiting.
          if (!p.split || !groups || halfway.has(me.due.fixture.id)) return p.full;
          const peers = lights.filter((x) => x !== me && x.plan.v !== undefined && level(x.plan.v) === level(p.v!) && !same(x.plan.full.payload, p.full.payload));
          if (!peers.length || !groups.lookup(unicast(me.due), peers.map((x) => unicast(x.due)))) return p.full;
          return p.split.brighter ? p.split.look : p.split.level;
        };
        const picked = lights.map((l) => ({ due: l.due, frame: pick(l) }));
        const first = picked[0];
        const mates = mine.share ? picked.slice(1).filter((x) => x.frame.times === first.frame.times && same(x.frame.payload, first.frame.payload)) : [];
        let dst = unicast(turn), served = [first];
        const group = mates.length && groups ? groups.lookup(dst, mates.map((m) => unicast(m.due))) : null;
        if (group) { dst = group.address; served = [first, ...mates.filter((m) => group.listening.includes(unicast(m.due)))]; }
        await write(dst, first.frame.payload, first.frame.times);
        const at = now();
        for (const x of served) {
          wroteAt.set(x.due.fixture.id, at);
          x.frame.apply();
          if (x.frame.done) halfway.delete(x.due.fixture.id); else halfway.add(x.due.fixture.id);
        }
        for (const x of served) await x.frame.after?.();
        return served.filter((x) => x.frame.done).map((x) => x.due);
      };

      // Ask every light of the network what it shows, and its battery; the battery again every minute.
      for (const f of byUnicast.values()) await toLight(f, statusRequest(), 1);
      const askBatteries = async () => { for (const f of byUnicast.values()) await toLight(f, batteryRequest(), 1).catch((e) => o.log?.("debug", "mesh: battery request failed", { fixture: f.id, error: e })); };
      await askBatteries();
      const every = o.setInterval ?? ((fn: () => void, ms: number) => setInterval(fn, ms));
      const stopEvery = o.clearInterval ?? ((h: unknown) => clearInterval(h as ReturnType<typeof setInterval>));
      const timer = every(() => { void askBatteries(); }, o.batteryPollMs ?? 60_000);
      // A light that has not answered for a while (switched off) is asked again more often, so it shows up soon after it is switched on.
      const askSilent = async () => {
        for (const f of byUnicast.values()) if (now() - (heard.get(f.id) ?? 0) >= SILENT_ASK_MS) await toLight(f, statusRequest(), 1).catch(() => {});
      };
      const silentTimer = every(() => { void askSilent(); }, SILENT_ASK_MS);

      return {
        round,
        /** One light alone: its command in as many writes as it needs. */
        async send(f: Fixture, cmd: Command) {
          const due = { fixture: f, cmd };
          for (let i = 0; i < 3; i++) if ((await round(due, [])).includes(due)) return;
        },
        async prepare(sets: Fixture[][], timeoutMs: number) {
          if (!groups) return;
          const wanted = sets.map((s) => s.flatMap((f) => (f.mesh && byUnicast.has(f.mesh.unicast) ? [f.mesh.unicast] : [])));
          groups.prepare(wanted);
          await groups.whenReady(wanted, timeoutMs);
        },
        async close() { stopEvery(timer); stopEvery(silentTimer); stopListening(); stopSigLog(); groups?.close(); await session.close(); },
      };
    },
  };
}
