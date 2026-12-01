import { test } from "node:test";
import assert from "node:assert/strict";
import { OP, parseAccess } from "./access.ts";
import { GROUP_FIRST, SyncGroups, type GroupTable } from "./groups.ts";

/** Lights with a subscription list each, answering the phone's configuration messages. */
function lights(o: { max?: number; lightMax?: number; off?: Set<number>; saved?: GroupTable | null; all?: number[] } = {}) {
  const lists = new Map<number, number[]>();
  const asked: string[] = [];
  const store = { saved: o.saved ?? null as GroupTable | null };
  const clock = { t: 1000 };
  const off = o.off ?? new Set<number>();
  const groups = new SyncGroups({
    store: { load: () => store.saved, save: (t) => { store.saved = JSON.parse(JSON.stringify(t)) as GroupTable; } },
    async configure(unicast, access) {
      if (off.has(unicast)) throw new Error("no answer");
      const a = parseAccess(access)!, p = a.params, list = lists.get(unicast) ?? [];
      lists.set(unicast, list);
      if (a.opcode === OP.MODEL_SUB_DELETE_ALL) { asked.push(`${unicast} clear`); list.length = 0; return 0; }
      const address = p[2] | (p[3] << 8);
      if (a.opcode === OP.MODEL_SUB_ADD) {
        asked.push(`${unicast} +${address.toString(16)}`);
        if (list.includes(address)) return 0;
        if (list.length >= (o.lightMax ?? 8)) return 0x05;
        list.push(address);
        return 0;
      }
      asked.push(`${unicast} -${address.toString(16)}`);
      if (list.includes(address)) list.splice(list.indexOf(address), 1);
      return 0;
    },
    reachable: (u) => !off.has(u),
    now: () => clock.t++,
    // The pause between two steps passes at once; a timeout never does.
    wait: (ms) => (ms >= 1000 ? new Promise<void>(() => {}) : new Promise<void>((r) => setImmediate(r))),
    max: o.max,
    ...(o.all ? { lights: () => o.all! } : {}),
  });
  const settle = async () => { for (let i = 0; i < 200; i++) await new Promise((r) => setImmediate(r)); };
  return { groups, lists, asked, store, off, settle };
}

test("only what a flow declares gets a group: lights that change together make none (#518)", async () => {
  const l = lights();
  for (let i = 0; i < 3; i++) assert.equal(l.groups.lookup(2, [5, 8]), null);
  await l.settle();
  assert.deepEqual(l.asked, [], "no guessing: nothing asked of the lights");
  l.groups.prepare([[8, 2, 5]]);
  await l.settle();
  assert.deepEqual(l.asked, ["2 clear", `2 +${GROUP_FIRST.toString(16)}`, "5 clear", `5 +${GROUP_FIRST.toString(16)}`, "8 clear", `8 +${GROUP_FIRST.toString(16)}`], "each light emptied once, then subscribed");
  assert.deepEqual(l.groups.lookup(5, [2, 8]), { address: GROUP_FIRST, listening: [2, 5, 8] }, "the same set in any order");
  assert.deepEqual(l.store.saved?.groups[0].subscribed, [2, 5, 8], "kept on the phone");
});

test("a group works for the lights that listen; one that is off keeps its own messages until it is back", async () => {
  const l = lights({ off: new Set([8]) });
  l.groups.prepare([[2, 5, 8]]);
  await l.settle();
  assert.deepEqual(l.groups.lookup(2, [5, 8]), { address: GROUP_FIRST, listening: [2, 5] });
  assert.equal(l.groups.lookup(8, [2, 5]), null, "the light in turn does not listen: it gets its own message");
  assert.equal(l.groups.ready([[2, 5, 8]]), true, "nothing left to wait for while it is off");
  l.off.delete(8);
  l.groups.heard(8);
  await l.settle();
  assert.deepEqual(l.groups.lookup(8, [2, 5]), { address: GROUP_FIRST, listening: [2, 5, 8] });
});

test("a group is used for exactly its set: never for a part of its lights, nor for a larger set", async () => {
  const l = lights();
  l.groups.prepare([[2, 5, 8]]);
  await l.settle();
  assert.equal(l.groups.lookup(2, [5]), null, "8 would move too");
  assert.equal(l.groups.lookup(2, [5, 8, 9]), null, "a larger set: each its own message");
  assert.deepEqual(l.groups.lookup(2, [5, 8])?.address, GROUP_FIRST);
});

test("the flow's groups change: a light leaves the group it is no longer in; other flows' groups stay", async () => {
  const l = lights();
  l.groups.prepare([[2, 5, 8], [3, 4]]);
  await l.settle();
  // Now 8 is out of the group, and the group of 3 and 4 belongs to a flow not in use.
  l.groups.prepare([[2, 5]]);
  await l.settle();
  assert.deepEqual([l.lists.get(2), l.lists.get(5), l.lists.get(8)], [[GROUP_FIRST + 2], [GROUP_FIRST + 2], []]);
  assert.deepEqual(l.groups.groups.map((g) => [g.address, g.members.join("+")]), [[GROUP_FIRST + 1, "3+4"], [GROUP_FIRST + 2, "2+5"]]);
  assert.equal(l.groups.lookup(2, [5, 8]), null);
  assert.deepEqual(l.groups.lookup(3, [4])?.listening, [3, 4], "the other flow's group is kept for when it is used again");
});

test("prepared sets are ready when every reachable light listens; waiting ends then or at the timeout", async () => {
  const l = lights();
  l.groups.prepare([[2, 5], [5, 8, 9]]);
  assert.equal(l.groups.ready([[2, 5], [5, 8, 9]]), false);
  assert.equal(await l.groups.whenReady([[2, 5], [5, 8, 9]], 60_000), true);
  assert.deepEqual(l.lists.get(5), [GROUP_FIRST, GROUP_FIRST + 1]);
  assert.deepEqual(l.asked.filter((a) => a.endsWith("clear")), ["2 clear", "5 clear", "8 clear", "9 clear"], "once per light");
});

test("more sets than groups: the least recently used gives way and its lights leave it", async () => {
  const l = lights({ max: 2 });
  l.groups.prepare([[2, 5]]);
  await l.settle();
  l.groups.prepare([[7, 8]]);
  await l.settle();
  l.groups.lookup(2, [5]); // used now: [7, 8] is the older one
  l.groups.prepare([[3, 9]]);
  await l.settle();
  // The new group took the next address while the old one still had listeners; that one is free now.
  assert.deepEqual(l.groups.groups.map((g) => [g.address, g.members.join("+")]), [[GROUP_FIRST, "2+5"], [GROUP_FIRST + 2, "3+9"]]);
  assert.deepEqual([l.lists.get(2), l.lists.get(7), l.lists.get(8), l.lists.get(9)], [[GROUP_FIRST], [], [], [GROUP_FIRST + 2]]);
});

test("a group given up keeps its address until a light that is off has left it", async () => {
  const l = lights({ max: 1 });
  l.groups.prepare([[2, 5]]);
  await l.settle();
  l.off.add(5);
  l.groups.prepare([[2, 8]]);
  await l.settle();
  assert.deepEqual(l.groups.groups.map((g) => [g.address, !!g.retired, g.subscribed.join("+")]), [[GROUP_FIRST, true, "5"], [GROUP_FIRST + 1, false, "2+8"]]);
  assert.equal(l.groups.lookup(5, [2]), null, "a group given up is not sent to");
  l.off.delete(5);
  l.groups.heard(5);
  await l.settle();
  assert.deepEqual(l.groups.groups.map((g) => g.address), [GROUP_FIRST + 1]);
  assert.deepEqual(l.lists.get(5), []);
});

test("a light whose list is full: its least recently used group gives way", async () => {
  const l = lights({ lightMax: 1 });
  // Two flows in use with a light in both.
  l.groups.prepare([[2, 5], [2, 8]]);
  await l.settle();
  assert.deepEqual(l.lists.get(2), [GROUP_FIRST + 1]);
  assert.deepEqual(l.groups.lookup(2, [8]), { address: GROUP_FIRST + 1, listening: [2, 8] });
  assert.equal(l.groups.lookup(2, [5]), null);
});

test("a table from the phone's store is asked again before it is used; a light it does not know is emptied first", async () => {
  const saved: GroupTable = { groups: [{ address: GROUP_FIRST, members: [2, 5], subscribed: [2, 5], usedAt: 1 }], nodes: { "2": { model: 0x1000 }, "5": { model: 0x1000 } } };
  const l = lights({ saved });
  // #514: the lights lost their lists (here: never had them); the table alone must not make the phone send to the group.
  assert.equal(l.groups.lookup(2, [5]), null);
  await l.settle();
  assert.deepEqual(l.asked, [`2 +${GROUP_FIRST.toString(16)}`, `5 +${GROUP_FIRST.toString(16)}`], "each asked again, not emptied");
  assert.deepEqual(l.lists.get(5), [GROUP_FIRST], "the lost subscription is back");
  assert.deepEqual(l.groups.lookup(2, [5]), { address: GROUP_FIRST, listening: [2, 5] });
  l.asked.length = 0;
  l.groups.prepare([[2, 9]]);
  await l.settle();
  assert.deepEqual(l.asked, [`2 +${(GROUP_FIRST + 1).toString(16)}`, "9 clear", `9 +${(GROUP_FIRST + 1).toString(16)}`, `2 -${GROUP_FIRST.toString(16)}`, `5 -${GROUP_FIRST.toString(16)}`], "2 is known: not emptied again; 2 and 5 leave the group 2 is no longer in");
});

test("a light heard again after a silence is asked again and gets its own messages meanwhile", async () => {
  const l = lights();
  l.groups.prepare([[2, 5, 7]]);
  await l.settle();
  assert.deepEqual(l.groups.lookup(2, [5, 7])?.listening, [2, 5, 7]);
  // 7 was switched off and on and lost its list.
  l.lists.set(7, []);
  l.off.add(7);
  l.groups.heard(7, true);
  await l.settle();
  assert.deepEqual(l.groups.lookup(2, [5, 7])?.listening, [2, 5], "not counted while it has not answered");
  assert.deepEqual(l.groups.view(), [{ address: GROUP_FIRST, members: [2, 5, 7], listening: [2, 5] }]);
  l.off.delete(7);
  l.groups.heard(7);
  await l.settle();
  assert.deepEqual(l.lists.get(7), [GROUP_FIRST]);
  assert.deepEqual(l.groups.lookup(2, [5, 7])?.listening, [2, 5, 7]);
});

test("a light outside every group is emptied too, and no group is used before (#518)", async () => {
  // The table was dropped (Reconnect all); 7 and 9 still listen to the first address from a larger group before.
  const l = lights({ all: [2, 5, 7, 9], off: new Set([9]) });
  l.lists.set(7, [GROUP_FIRST]);
  l.lists.set(9, [GROUP_FIRST]);
  l.groups.prepare([[2, 5]]);
  assert.equal(l.groups.lookup(2, [5]), null, "not while a light in reach may still listen");
  await l.settle();
  assert.deepEqual(l.lists.get(7), [], "7 is in no group, and emptied all the same");
  assert.deepEqual(l.groups.lookup(2, [5])?.listening, [2, 5]);
  // 9 was off: emptied as soon as it is heard, and the group waits for that.
  l.off.delete(9);
  l.groups.heard(9);
  assert.equal(l.groups.lookup(2, [5]), null);
  await l.settle();
  assert.deepEqual(l.lists.get(9), []);
  assert.deepEqual(l.groups.lookup(2, [5])?.listening, [2, 5]);
});

test("a dropped table does not hand out the same address again", async () => {
  const l = lights();
  l.groups.prepare([[2, 5]]);
  await l.settle();
  assert.equal(l.store.saved!.next, GROUP_FIRST + 1);
  // What forgetGroups leaves: nothing but where to go on.
  const again = lights({ saved: { groups: [], nodes: {}, next: l.store.saved!.next } });
  again.groups.prepare([[2, 5]]);
  await again.settle();
  assert.equal(again.groups.groups[0].address, GROUP_FIRST + 1);
});
