import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyTracks, fileClip, stageAt, type Clip, type TracksBody } from "@openclapper/model";
import { AHEAD_MS, clipsNear, motionOf, stepsOf, type Line } from "./motion.ts";

const A = "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6b";
const clip = (id: string, at: number, ms: number, more: Partial<Clip> = {}): Clip => ({ ...fileClip(id, A, at, ms), ...more });
const body = (...tracks: Clip[][]): TracksBody => ({ ...emptyTracks(), tracks: tracks.map((clips, i) => ({ id: `t${i}`, name: `Track ${i}`, clips })) });
/** As React Native's native driver reads an interpolation that is held at its ends (InterpolationAnimatedNode). */
function read({ at, v }: Line, t: number): number {
  let i = 1;
  while (i < at.length - 1 && at[i] < t) i++;
  const [a, b, x, y] = [at[i - 1], at[i], v[i - 1], v[i]];
  return a === b ? (t <= a ? x : y) : t <= a ? x : t >= b ? y : x + ((y - x) * (t - a)) / (b - a);
}

test("what the driver plays is what is on the stage, at every whole moment", () => {
  const b = body([
    clip("a", 0, 1000, { keys: { size: [{ at: 0, v: 1 }, { at: 1000, v: 1.5 }], place: [{ at: 0, v: [0.5, 0.5] }, { at: 800, v: [0.6, 0.4] }] } }),
    clip("b", 1000, 1000, { keys: { opacity: [{ at: 300, v: 1 }, { at: 1000, v: 0 }], rot: [{ at: 200, v: 0, hold: true }, { at: 500, v: 90 }] } }),
  ], [clip("c", 700, 600, { opacity: 0.5, size: 0.4 })]);
  const all = b.tracks.flatMap((t) => t.clips).map((c) => [c, motionOf(c, 800, 600, 10)] as const);
  for (let t = 0; t < 2000; t++) {
    const on = new Map(stageAt(b, t).map((s) => [s.clip.id, s.at]));
    for (const [c, m] of all) {
      const want = on.get(c.id), near = (l: Line, x: number, by: number, what: string) => assert.ok(Math.abs(read(l, t) - x) <= by, `${c.id} ${what} at ${t}: ${read(l, t)} for ${x}`);
      near(m.opacity, want?.opacity ?? 0, 0.005, "opacity");
      if (!want) continue;
      near(m.x, want.x * 800, 0.5, "x"); near(m.y, want.y * 600, 0.5, "y"); near(m.rot, want.rot, 0.3, "turn");
      assert.ok(Math.abs(read(m.scale, t) * m.laid - want.size) < 0.005, `${c.id} size at ${t}`);
    }
  }
});

test("a clip is laid out as large as it gets, up to a limit", () => {
  const big = clip("a", 0, 1000, { keys: { size: [{ at: 0, v: 1 }, { at: 1000, v: 8 }] } });
  assert.deepEqual([motionOf(big, 100, 100, 10).laid, motionOf(big, 100, 100, 2).laid], [8, 2]);
  assert.equal(motionOf(big, 100, 100, 2).scale.v.at(-1), 4);
});

test("clips are on the stage a while before they are seen, not after; hidden tracks never", () => {
  const b = body([clip("a", 0, 1000), clip("b", 1000, 9000), clip("c", 10_000, 1000)], [clip("d", 0, 2000)]);
  const ids = (t: number) => clipsNear(b, t).map((c) => c.id).join("");
  assert.deepEqual([ids(0), ids(1000), ids(10_001 - AHEAD_MS), ids(11_000)], ["abd", "bd", "bc", "c"]);
  b.tracks[1].hidden = true;
  assert.equal(ids(0), "ab");
});

test("the pictures to step to are the files of the track at the back that has any", () => {
  const drawn = { ...clip("r", 0, 1000), kind: "drawn" as const };
  assert.deepEqual(stepsOf(body([drawn], [clip("a", 0, 1000), clip("b", 1000, 1000)])).map((c) => c.id), ["a", "b"]);
  assert.deepEqual(stepsOf(body([drawn])), []);
});
