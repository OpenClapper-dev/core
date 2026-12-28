import assert from "node:assert/strict";
import { test } from "node:test";
import type { FlowTrack } from "@openclapper/ext-flows";
import { HEAD_H, laneRows } from "./rows.ts";

const t = (id: string, more: Partial<FlowTrack> = {}): FlowTrack => ({ id, name: id, model: "aputure-mc", device: null, keyframes: [], ...more });
const of = (light: string) => ({ from: { composition: "car", light } });
const body = { tracks: [t("x"), t("g1"), t("g2"), t("a", of("a")), t("b", of("b")), t("z", { ...of("z"), gone: true })], groups: [{ id: "g", name: "G", tracks: ["g1", "g2"] }] };
const said = (rows: ReturnType<typeof laneRows>) => rows.map((r) => `${r.key}${r.kind === "track" && r.bracket ? (r.bracket.last ? " ]" : " |") : ""}`);

test("heads stand over their tracks; what is gone is a line that opens; a folded composition is its head alone", () => {
  assert.deepEqual(said(laneRows(body, { folded: [], opened: [], h: 64 })), ["x", "g:g", "g1 |", "g2 ]", "c:car", "a |", "b |", "l:car"]);
  assert.deepEqual(said(laneRows(body, { folded: [], opened: ["car"], h: 64 })).slice(-2), ["l:car", "z"]);
  const shut = laneRows(body, { folded: ["car"], opened: ["car"], h: 64 });
  assert.deepEqual(said(shut).slice(-1), ["c:car"]);
  assert.equal(shut.at(-1)!.h, HEAD_H);
});
