import { test } from "node:test";
import assert from "node:assert/strict";
import type { HardwareBody } from "@openclapper/ext-hardware";
import { applyEdit, refusedText, settled, withEdit, type DeviceEdits } from "./edits.ts";

const light: HardwareBody = { kind: "light", model: "m", address: "a", mesh: null, poweredBy: "bat", asleep: false };

test("Keep on lies over the server's device until it is sent; off is stored as absent", () => {
  const on = applyEdit(light, { keepOn: true });
  assert.deepEqual(on, { ...light, keepOn: true });
  assert.deepEqual(applyEdit(on, { keepOn: false }), light);
  assert.equal("keepOn" in applyEdit(on, { keepOn: false }), false);
});

test("a change touches only its own switch: what the server has for the other one stays", () => {
  assert.deepEqual(applyEdit({ ...light, asleep: true }, { keepOn: true }), { ...light, asleep: true, keepOn: true });
  assert.deepEqual(applyEdit({ ...light, keepOn: true }, { asleep: true }), { ...light, asleep: true, keepOn: true });
});

test("nothing waiting, or a value the server has already: the same body", () => {
  assert.equal(applyEdit(light, undefined), light);
  assert.equal(applyEdit(light, { keepOn: false, asleep: false }), light);
});

test("Keep on and Sleep of one device wait together, the last value of each counts", () => {
  let all: DeviceEdits = withEdit({}, "a", { keepOn: true });
  all = withEdit(all, "a", { asleep: true });
  all = withEdit(all, "b", { keepOn: true });
  all = withEdit(all, "a", { keepOn: false });
  assert.deepEqual(all, { a: { keepOn: false, asleep: true }, b: { keepOn: true } });
});

test("once sent a change leaves, unless it was changed again on the way", () => {
  const all: DeviceEdits = { a: { keepOn: true }, b: { asleep: true } };
  assert.deepEqual(settled(all, "a", { keepOn: true }), { b: { asleep: true } });
  assert.deepEqual(settled(withEdit(all, "a", { keepOn: false }), "a", { keepOn: true }), { a: { keepOn: false }, b: { asleep: true } });
  assert.deepEqual(settled(withEdit(all, "a", { asleep: true }), "a", { keepOn: true }), { a: { asleep: true }, b: { asleep: true } });
  assert.deepEqual(settled(all, "gone", { keepOn: true }), all);
});

test("a refusal names the switch and the device", () => {
  assert.equal(refusedText("Key light", { keepOn: true }, false), "Keep on not saved for Key light, it is set back. Try again.");
  assert.equal(refusedText("Key light", { asleep: false }, true), "Key light is gone: Wake not saved");
  assert.equal(refusedText("Key light", { keepOn: false, asleep: true }, true), "Key light is gone: Keep on and Sleep not saved");
});
