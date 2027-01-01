import { test } from "node:test";
import assert from "node:assert/strict";
import { followers, isBehind, leftBehind, type Followed } from "./follow.ts";

const f = (id: string, type: string, at: number, drawnAt: number | null, ...refs: [string, string][]): [string, Followed] => [id, { id, type, updated_at: `2028-01-01T00:00:0${at}`, deleted_at: null, ...(drawnAt === null ? {} : { rendered_at: `2028-01-01T00:00:0${drawnAt}` }), refs: refs.map(([kind, to]) => ({ kind, to })) }];
const drawn = (type: string) => type !== "shot";
// A bar in the car's template; car 1 is an instance, in a set, which is on a board with a shot; a sketch shows none of them.
const all = (bar = 1) => new Map([f("bar", "composition", bar, bar), f("car", "template", 1, 1, ["placed", "bar"]), f("car1", "composition", 1, 1, ["target", "car"]), f("set", "composition", 1, 1, ["placed", "car1"], ["placed", "bar"]), f("board", "board", 1, 1, ["placed", "set"], ["placed", "shot"]), f("shot", "shot", 9, null), f("sketch", "sketch", 9, null)]);

test("what shows a composition is drawn again from the inside out", () => {
  const ids = followers("bar", all(), drawn).map((x) => x.id);
  assert.deepEqual(ids, ["car", "car1", "set", "board"]);
  assert.deepEqual(followers("board", all(), drawn), []);
});

test("a picture is behind once anything in it changed, however deep", () => {
  assert.ok(!isBehind(all().get("board")!, all()));
  assert.ok(isBehind(all(5).get("board")!, all(5)));
  const gone = all(); gone.get("car")!.deleted_at = "2028-01-01T00:00:07";
  assert.ok(isBehind(gone.get("set")!, gone));
});

test("what was left behind: compositions and what shows them, each after what it shows, nothing else", () => {
  assert.deepEqual(leftBehind(all(), drawn), []);
  assert.deepEqual(leftBehind(all(5), drawn).map((x) => x.id), ["car", "car1", "set", "board"]);
  const files = new Map([...all()].reverse()); files.get("bar")!.updated_at = "2028-01-01T00:00:05";
  assert.deepEqual(leftBehind(files, drawn).map((x) => x.id), ["bar", "car", "car1", "set", "board"]);
});

test("pictures from before lights were left out of them are drawn once more", () => {
  const files = new Map([...all()].map(([id, x]) => [id, { ...x, updated_at: "2026-01-01T00:00:01", ...(x.rendered_at ? { rendered_at: "2026-01-01T00:00:02" } : {}) }]));
  assert.deepEqual(leftBehind(files, drawn).map((x) => x.id), ["bar", "car", "car1", "set", "board"]);
});
