import assert from "node:assert/strict";
import { test } from "node:test";
import { drive, driveIfFree, getDriver, letGo, tellDriver } from "./driving.ts";

const flow = (id: string, log: string[]) => ({ id, name: id, playing: false, stop: () => { log.push(`stop ${id}`); } });

test("the first flow opened drives; another one only when told to, and the one before is stopped", () => {
  const log: string[] = [];
  driveIfFree(flow("a", log));
  driveIfFree(flow("b", log));
  assert.equal(getDriver()?.id, "a");
  tellDriver("b", { playing: true });
  assert.equal(getDriver()?.playing, false, "one that does not drive says nothing");
  tellDriver("a", { playing: true });
  assert.equal(getDriver()?.playing, true);
  drive(flow("b", log));
  assert.equal(getDriver()?.id, "b");
  drive(flow("b", log));
  assert.deepEqual(log, ["stop a"]);
});

test("the window of the flow that drives closes: none drives until one is told to", () => {
  const log: string[] = [];
  letGo("a");
  assert.equal(getDriver()?.id, "b", "another window's closing changes nothing");
  letGo("b");
  assert.equal(getDriver(), null);
  driveIfFree(flow("c", log));
  assert.equal(getDriver()?.id, "c");
});
