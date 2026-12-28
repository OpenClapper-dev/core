import { controlCommand, fixtureKind, modelOf, type LightCommand, type Value } from "@openclapper/ext-hardware";
import { commandsFor, inFade, nativeStep, playedKeyframes, prerolled, sampleControls, sendsAsOne, stepChange, FLOW_TICK_MS, NATIVE_FADES, type Flow, type SequenceSample } from "./flow.ts";
import { driven } from "./drive.ts";
import { groupTracks } from "./groups.ts";

/**
 * Playing a flow (docs/features/flows.md; #304, shared since #321): the Studio's preview through the proxy and the
 * phone's own run use this one implementation, so a flow plays the same wherever it runs.
 */

/**
 * One command for one light. `together`: the lights of a declared group (#518, groups.ts) that all get this same
 * change now, so the device holding the connections may reach them with one message; absent: this light alone.
 */
export type SendLight = (device: string, cmd: LightCommand, together?: readonly string[]) => void;

/**
 * Samples every track that drives a device (drive.ts) at t and sends the difference to what its light last got. A light that is
 * dark before a jump already gets the next keyframe's white or colour (`prerolled`, #426).
 * While playing with NATIVE_FADES on, a light that fades by itself gets one native fade per tile and nothing in between;
 * a light with switchable smoothing (NEEWER) jumps at keyframes and smooths inside fades. The lights of a declared
 * group (#518) whose steps are the same change are sent with `together`; every other command goes for its light alone.
 */
export class FlowEmitter {
  private sent = new Map<string, SequenceSample | null>();
  private fadeKeys = new Map<string, string | null>();
  private smoothSent = new Map<string, boolean>();
  private controlsSent = new Map<string, Record<string, Value>>();

  /** Forget what was sent: the next emit sends every value again. `smoothing` too unless false (a loop keeps it). */
  reset(smoothing = true) {
    this.sent.clear();
    this.fadeKeys.clear();
    this.controlsSent.clear();
    if (smoothing) this.smoothSent.clear();
  }

  emit(seq: Flow, t: number, playback: boolean, send: SendLight) {
    const lights: { id: string; device: string; smooth: boolean | null; commands: LightCommand[]; change: string | null }[] = [];
    const on = driven(seq.tracks), ids = new Set(on.map((t) => t.id));
    // One that drives nothing now starts afresh when it does again: its device showed something else meanwhile.
    for (const m of [this.sent, this.fadeKeys, this.smoothSent, this.controlsSent]) for (const id of m.keys()) if (!ids.has(id)) m.delete(id);
    for (const tr of on) {
      const model = modelOf(tr.model);
      if (model?.type === "camera") {
        // A camera track: the controls its keyframes hold, sent when they change (they jump). Recording starts and
        // stops only while the flow plays: scrubbing with Live on must not start a take.
        const now = sampleControls(tr.keyframes, t), before = this.controlsSent.get(tr.id) ?? {};
        if (!playback) { delete now.record; if ("record" in before) now.record = before.record; }
        for (const [id, v] of Object.entries(now)) {
          if (before[id] === v) continue;
          const c = model.controls.find((x) => x.id === id);
          const cmd = c && controlCommand(model, c, v, undefined);
          if (cmd) send(tr.device, cmd);
        }
        this.controlsSent.set(tr.id, now);
        continue;
      }
      const caps = fixtureKind(tr.model)?.caps;
      const prev = this.sent.get(tr.id) ?? null;
      // Locked parameters play the start keyframe's value (#426).
      const ks = playedKeyframes(tr);
      const native = playback && NATIVE_FADES && !!caps?.fade;
      const sample = prerolled(ks, t);
      const step = native ? nativeStep(ks, t, prev, this.fadeKeys.get(tr.id) ?? null) : { ...commandsFor(prev, sample), key: null };
      let smooth: boolean | null = null;
      if (caps?.smoothing) {
        const on = !playback || inFade(ks, t);
        if (this.smoothSent.get(tr.id) !== on) { this.smoothSent.set(tr.id, on); smooth = on; }
      }
      this.sent.set(tr.id, step.sent);
      this.fadeKeys.set(tr.id, step.key);
      // A light that fades by itself is told its own fade: never one message with others.
      lights.push({ id: tr.id, device: tr.device, smooth, commands: step.commands, change: native ? null : stepChange(prev, sample) });
    }
    // A declared group whose lights all change the same way now gets its commands as one (#518).
    const together = new Map<string, string[]>();
    for (const g of seq.groups ?? []) {
      const members = groupTracks(seq, g).flatMap((tr) => lights.filter((l) => l.id === tr.id));
      const devices = [...new Set(members.map((m) => m.device))].sort();
      if (devices.length >= 2 && sendsAsOne(members.map((m) => m.change))) for (const m of members) together.set(m.id, devices);
    }
    for (const l of lights) {
      if (l.smooth !== null) send(l.device, { op: "smooth", on: l.smooth });
      const with_ = together.get(l.id);
      for (const c of l.commands) if (with_) send(l.device, c, with_); else send(l.device, c);
    }
  }
}

export interface PlayerClock {
  now(): number;
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(h: unknown): void;
}

/**
 * Plays a sequence from a position on a clock: a tick every FLOW_TICK_MS; at the end it loops
 * (sending everything again) or stops after sending the last state. `sequence` is read on every tick,
 * so the Studio's edits while playing take effect at once.
 */
export class FlowPlayer {
  readonly emitter = new FlowEmitter();
  private timer: unknown = null;
  private running = false;
  private start = 0;

  private readonly sequence: () => Flow | null;
  private readonly send: SendLight;
  private readonly clock: PlayerClock;
  private readonly on: { tick?: (t: number) => void; end?: (t: number) => void };

  constructor(sequence: () => Flow | null, send: SendLight, clock: PlayerClock, on: { tick?: (t: number) => void; end?: (t: number) => void } = {}) {
    this.sequence = sequence;
    this.send = send;
    this.clock = clock;
    this.on = on;
  }

  get playing() { return this.running; }

  /** Where it is now, in ms from the start of the sequence (0 when stopped). */
  position(): number {
    const s = this.sequence();
    if (!this.playing || !s) return 0;
    return Math.min(s.durationMs, this.clock.now() - this.start);
  }

  play(fromMs: number) {
    this.stop();
    this.emitter.reset();
    this.start = this.clock.now() - fromMs;
    this.running = true;
    this.tick();
    if (this.running) this.timer = this.clock.setInterval(() => this.tick(), FLOW_TICK_MS);
  }

  stop() {
    if (this.timer != null) this.clock.clearInterval(this.timer);
    this.timer = null;
    this.running = false;
  }

  private tick() {
    const s = this.sequence();
    if (!s) { this.stop(); return; }
    let t = this.clock.now() - this.start;
    if (t >= s.durationMs) {
      if (s.loop && s.durationMs > 0) {
        const n = Math.floor(t / s.durationMs);
        this.start += n * s.durationMs;
        t -= n * s.durationMs;
        this.emitter.reset(false);
      } else {
        this.emitter.emit(s, s.durationMs, true, this.send);
        this.stop();
        this.on.end?.(s.durationMs);
        return;
      }
    }
    this.emitter.emit(s, t, true, this.send);
    this.on.tick?.(t);
  }
}
