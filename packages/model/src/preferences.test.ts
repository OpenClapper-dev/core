import { test } from "node:test";
import assert from "node:assert/strict";
import { hadPreferences, isOlderAnswer, withUnsaved } from "./preferences.ts";
import { fileType } from "./files.ts";
import "./types.ts";

const file = (updated_at: string | null, id = "a") => ({ id, created_at: "2026-01-01T00:00:00.000Z", updated_at });

test("an answer asked for before a save does not replace what the save answered", () => {
  const had = hadPreferences(file("2026-01-01T00:00:05.000Z"));
  assert.equal(isOlderAnswer(file("2026-01-01T00:00:04.000Z"), had), true);
  assert.equal(isOlderAnswer(file(null), had), true);
  assert.equal(isOlderAnswer(file("2026-01-01T00:00:05.000Z"), had), false);
  assert.equal(isOlderAnswer(file("2026-01-01T00:00:06.000Z"), had), false);
  // Nothing had yet, or another file (another account, or the older of two): it counts.
  assert.equal(isOlderAnswer(file(null), null), false);
  assert.equal(isOlderAnswer(file(null, "b"), had), false);
});

test("what comes from the account leaves the keys changed here and not saved alone", () => {
  const theirs = { theme: "dark", keyframeFieldsHidden: ["at"], lensNames: "focal" }, here = { theme: "light", keyframeFieldsHidden: [] as string[], lensNames: "phone" };
  assert.deepEqual(withUnsaved(theirs, here, ["keyframeFieldsHidden"]), { theme: "dark", keyframeFieldsHidden: [], lensNames: "focal" });
  assert.deepEqual(withUnsaved(theirs, here, []), theirs);
});

test("pins, icons and side pins are kept per place: a project, or Home", () => {
  const project = "3f2504e0-4f89-41d3-9a0c-0305e82c3301", check = (b: Record<string, unknown>) => fileType("preferences")!.check(b, []);
  for (const place of [project, "home"]) assert.equal(check({ pins: { [place]: [{ app: "files" }] }, icons: { [place]: { bin: { c: 0, r: 0 } } }, sidePins: { [place]: [project] } }), null);
  assert.match(check({ pins: { elsewhere: [] } })!, /pins/);
  assert.equal(check({ startAt: "ask", homeInFiles: true }), null);
  assert.match(check({ startAt: "nowhere" })!, /startAt/);
});
