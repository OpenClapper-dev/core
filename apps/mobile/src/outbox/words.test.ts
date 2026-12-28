import { test } from "node:test";
import assert from "node:assert/strict";
import type { Named } from "@openclapper/model";
import { opLine, replacedLine } from "./words.ts";

const defs = [{ id: "int", name: "Interior", def: { field: "yesno", types: ["shot"], order: 1 } }] as unknown as Named[];
const look = { defs, nameOf: (id: string) => ({ s1: "Rain on the roof", loc: "Harbour" })[id] };

test("what waits is said in the words of the app", () => {
  assert.equal(opLine({ kind: "make", type: "shotlist" }, look), "New shot list");
  assert.equal(opLine({ kind: "remove", type: "device" }, look), "Device · to the recycle bin");
  assert.equal(opLine({ kind: "edit", type: "shot", fields: { name: 1, "value:int": 1 } }, look), "Shot · Name, Interior");
  assert.equal(opLine({ kind: "edit", type: "shotlist", fields: { "entry:s1:state": 1, "entry:block:m:minutes": 1, call: 1, date: 1, rows: 1 } }, look), "Shot list · State of “Rain on the roof”, Duration of a block, Crew call and 2 more");
});

test("what was replaced names both contents where words can", () => {
  const line = (field: string, theirs: unknown, mine: unknown) => replacedLine({ field, theirs, mine }, look);
  assert.equal(line("name", "A", "B"), "Name: A → B");
  assert.equal(line("entry:s1:state", "skipped", null), "State of “Rain on the roof”: Skipped → Left");
  assert.equal(line("entry:block:m:minutes", null, 20), "Duration of a block: No duration → 20 min");
  assert.equal(line("value:int", true, null), "Interior: Yes → No value");
  assert.equal(line("location", "loc", null), "Location: Harbour → No location");
  assert.equal(line("rows", ["a"], ["b"]), "Order of the shots: this device's version counts");
  assert.equal(line("body:keepOn", null, true), "Keep on: Off → On");
});
