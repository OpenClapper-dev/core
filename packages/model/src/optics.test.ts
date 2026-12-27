import { test } from "node:test";
import assert from "node:assert/strict";
import { focalsOf, presetChangeError, presetError, type PresetBody } from "./optics.ts";

const preset: PresetBody = { format: [36, 24], formatName: "Full frame (135)", multiplier: 1, squeeze: 1, delivery: null, lenses: { kind: "primes", primes: [24, 35, 50] }, archived: false };

test("presets: valid shapes, focal lengths", () => {
  assert.equal(presetError(preset as unknown as Record<string, unknown>), null);
  assert.match(presetError({ ...preset, lenses: { kind: "zoom", from: 35, to: 18 } } as unknown as Record<string, unknown>)!, /shorter to a longer/);
  assert.match(presetError({ ...preset, lenses: { kind: "primes", primes: [24, 24] } } as unknown as Record<string, unknown>)!, /twice/);
  assert.deepEqual(focalsOf({ kind: "zoom", from: 18, to: 21 }), [18, 19, 20, 21]);
});

test("presets change additively only", () => {
  assert.equal(presetChangeError(preset, { ...preset, lenses: { kind: "primes", primes: [24, 35, 50, 85] } }, [35]), null);
  assert.equal(presetChangeError(preset, { ...preset, archived: true }, [35]), null);
  assert.match(presetChangeError(preset, { ...preset, lenses: { kind: "primes", primes: [24, 50] } }, [35])!, /35 mm is used/);
  assert.equal(presetChangeError(preset, { ...preset, lenses: { kind: "primes", primes: [24, 35] } }, [35]), null);
  assert.match(presetChangeError(preset, { ...preset, squeeze: 2 }, [])!, /cannot change/);
  assert.match(presetChangeError(preset, { ...preset, format: [24.89, 18.66], formatName: null }, [])!, /format/);
  const zoom: PresetBody = { ...preset, lenses: { kind: "zoom", from: 18, to: 35 } };
  assert.equal(presetChangeError(zoom, { ...zoom, lenses: { kind: "zoom", from: 16, to: 50 } }, [18, 35]), null);
  assert.match(presetChangeError(zoom, { ...zoom, lenses: { kind: "zoom", from: 20, to: 35 } }, [18])!, /18 mm/);
});
