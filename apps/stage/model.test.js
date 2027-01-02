import { test } from "node:test";
import assert from "node:assert/strict";
import { bar, readDocument, prop } from "./model.js";
import lamp from "./examples/lamp.json" with { type: "json" };

test("scene and imported prop round-trip without losing placement", () => {
  const items = bar().concat(readDocument(lamp));
  const scene = { type: "scene", version: 1, items };
  const saved = readDocument(JSON.parse(JSON.stringify(scene)));
  assert.deepEqual(saved, readDocument(scene));
  assert.equal(saved.filter((o) => o.kind === "camera").length, 2);
  assert.deepEqual(saved.at(-1), lamp.item);
});

test("reject invalid dimensions, unbounded resources and missing cameras", () => {
  const camera = prop("Camera");
  for (const items of [
    [],
    [prop("Box")],
    [{ ...camera, lens: 0 }],
    [{ ...camera, aspect: Infinity }],
    [camera, { ...lamp.item, scale: [1, 0, 1] }],
    [
      camera,
      { ...lamp.item, parts: [{ ...lamp.item.parts[0], shape: "script" }] },
    ],
    [camera, ...Array(13).fill(prop("Light"))],
    [camera, { ...lamp.item, parts: Array(3001).fill(lamp.item.parts[0]) }],
  ])
    assert.throws(() => readDocument({ version: 1, type: "scene", items }));
});

import { room } from "./model.js";
import { wall, pointAt, wallParts, openingFor, snap } from "./walls.js";
test("room dimensions are clear interior spans and the corners meet", () => {
  const [, floor, roof, north, east, south, west] = room(8, 6, 3, 0.15);
  assert.equal(east.position[0] - west.position[0] - east.thickness, 8);
  assert.equal(south.position[2] - north.position[2] - north.thickness, 6);
  assert.ok(Math.abs(roof.position[1] - floor.position[1] - 0.1 - 3) < 1e-8);
  assert.deepEqual(pointAt(north, north.length), pointAt(east, 0));
  assert.deepEqual(
    snap([north], [4.1, -3.1], null, 0.1, 0.1),
    pointAt(north, north.length),
  );
});
test("diagonal endpoints and axis snapping", () => {
  const w = wall([0, 0], [3, 4]);
  assert.equal(w.length, 5);
  assert.ok(Math.abs(pointAt(w, 5)[0] - 3) < 1e-8);
  assert.deepEqual(snap([], [1.01, 2.1], [1.025, 0], 0.1, 0.1), [1.025, 2.1]);
});
test("editable openings survive JSON and leave holes in the solid wall", () => {
  const item = wall([0, 0], [8, 0]);
  for (const type of ["door", "window"])
    item.openings.push(openingFor(item, type));
  const load = () =>
    readDocument(
      JSON.parse(JSON.stringify({ version: 1, type: "object", item })),
    )[0];
  assert.deepEqual(load().openings, item.openings);
  for (const p of item.openings) {
    const x = p.offset + p.width / 2 - item.length / 2;
    const y = p.sill + p.height / 2;
    assert.ok(
      wallParts(load()).every(
        (part) =>
          Math.abs(part.position[0] - x) >= part.size[0] / 2 ||
          Math.abs(part.position[1] - y) >= part.size[1] / 2,
      ),
    );
  }
  item.openings[1].offset = item.openings[0].offset;
  assert.throws(load, /overlap/);
  item.openings[1].offset = -1;
  assert.throws(load, /fit/);
});

import { bunker, vault, steelDoor } from "./bunker.js";
test("the bunker retains all viewpoints, lighting and rotated geometry", () => {
  const scene = { type: "scene", version: 1, items: bunker() };
  const first = readDocument(JSON.parse(JSON.stringify(scene)));
  assert.equal(first.filter((o) => o.kind === "camera").length, 18);
  assert.equal(first[3].daylight, 0.28);
  assert.deepEqual(
    readDocument({ ...scene, items: JSON.parse(JSON.stringify(first)) }),
    first,
  );
  const item = vault();
  item.parts[0].rotation = [1, 2, null];
  assert.throws(() => readDocument({ type: "object", version: 1, item }));
});

test("atlas stations and the shared openings match the floor plan", () => {
  const scene = bunker();
  const cameras = scene.filter((o) => o.kind === "camera");
  assert.equal(new Set(cameras.map((o) => o.name.split(" ")[0])).size, 12);
  assert.equal(
    scene.some((o) => /tree|woodland/i.test(o.name)),
    false,
  );
  const portals = scene.filter((o) => o.kind === "wall" && o.openings.length);
  assert.deepEqual(portals.map((w) => w.name.split(" · ")[0]).sort(), [
    "A",
    "A ↔ H",
    "B ↔ C",
    "C ↔ D",
    "H",
    "H ↔ B",
  ]);
  for (const w of portals) {
    const p = w.openings[0];
    if (w.name.includes("slit")) assert.equal(p.type, "window");
    if (w.name.startsWith("H"))
      assert.ok(Math.abs(pointAt(w, p.offset + p.width / 2)[0]) < 1e-6);
  }
});

test("sloping turf stays outside the front rooms", () => {
  const items = bunker();
  const facade = items.find((o) => o.name === "A · Exterior slit");
  for (const bank of items.filter((o) => o.name === "E · Turf bank")) {
    for (const p of bank.parts) {
      const angle = ((p.rotation?.[0] ?? 0) * Math.PI) / 180;
      const extent =
        (p.size[2] * Math.cos(angle) + p.size[1] * Math.abs(Math.sin(angle))) /
        2;
      assert.ok(
        bank.position[2] + p.position[2] - extent >= facade.position[2],
      );
    }
  }
});

import { detailedParts, recipes } from "./detail.js";
import { metrics } from "./metrics.js";

test("detail stays deterministic across edits, renaming and file round trips", () => {
  const scene = { type: "scene", version: 1, items: bunker() };
  const before = JSON.stringify(scene);
  const restored = readDocument(JSON.parse(before));
  const seen = new Set();
  scene.items.forEach((o, i) => {
    if (!o.detail && o.kind !== "wall") return;
    if (o.detail) seen.add(o.detail);
    const parts = detailedParts(o);
    assert.deepEqual(
      parts,
      detailedParts({ ...restored[i], name: "Renamed", position: [1, 2, 3] }),
    );
    for (const p of parts) {
      assert.ok(p.position.every(Number.isFinite));
      assert.ok(p.size.every((n) => Number.isFinite(n) && n > 0));
      assert.ok(!p.rotation || p.rotation.every(Number.isFinite));
    }
  });
  assert.deepEqual(seen, new Set(recipes));
  assert.equal(JSON.stringify(scene), before);
  assert.throws(() =>
    readDocument({
      type: "object",
      version: 1,
      item: { ...vault(), detail: "other" },
    }),
  );
});

test("performance samples delivered frames and stops when hidden", () => {
  const output = { hidden: true };
  const stats = metrics(
    { info: { render: { calls: 10, triangles: 230 } } },
    output,
  );
  stats.toggle(true);
  for (let t = 10; t <= 510; t += 20)
    assert.equal(
      stats.report(t, "Detailed", { mapSize: { x: 1024, y: 1024 } }),
      true,
    );
  assert.match(output.textContent, /50.0 fps.*20.0 ms/);
  assert.match(output.textContent, /230 triangles.*10 calls/);
  assert.match(output.textContent, /4.0 MiB/);
  stats.toggle(false);
  assert.equal(stats.report(600, "Detailed"), false);
});

import { decals, finishFor, finishes, tile } from "./surfaces.js";
test("Bunker texture references survive save without embedding images", () => {
  const items = bunker();
  const saved = JSON.stringify({ version: 1, type: "scene", items });
  assert.ok(!saved.includes("base64"));
  const restored = readDocument(JSON.parse(saved));
  assert.deepEqual(
    new Set(restored.map((o) => o.decal).filter(Boolean)),
    new Set(Object.keys(decals)),
  );
  for (const o of restored) assert.ok(finishes.includes(finishFor(o)));
  const item = restored.find((o) => o.decal);
  for (const key of ["decal", "finish"])
    assert.throws(() =>
      readDocument({
        type: "object",
        version: 1,
        item: { ...item, [key]: "unknown" },
      }),
    );
  const w = restored.find((o) => o.kind === "wall");
  assert.equal(
    readDocument({
      version: 1,
      type: "object",
      item: { ...w, finish: "Steel" },
    })[0].finish,
    "Steel",
  );
});
test("surface generation is repeatable and distinguishes masonry from steel", () => {
  const concrete = tile("Concrete", 64);
  assert.equal(concrete.length, 64 * 64 * 4);
  assert.deepEqual(concrete, tile("Concrete", 64));
  assert.notDeepEqual(concrete, tile("Steel", 64));
});

import { looks, lightDepths, readLook } from "./cinema.js";
test("lighting presets and custom settings round-trip within control bounds", () => {
  for (const preset of Object.keys(looks)) {
    const data = readLook({ preset, exposure: -0.65 });
    assert.deepEqual(readLook(JSON.parse(JSON.stringify(data))), data);
  }
  assert.throws(() => readLook({ preset: "__proto__" }));
  assert.throws(() => readLook({ preset: "Late sun", haze: 99 }));
  assert.throws(() => readLook({ preset: "Late sun", azimuth: null }));
});
test("point lights respect walls, open doorways, window sills and hinged leaves", () => {
  const light = { ...prop("Light"), position: [0, 1, 0] };
  const w = wall([2, -1], [2, 1]);
  const towardX = 64 * 512 + 256;
  const shade = () => lightDepths([w, light])[towardX];
  assert.ok(shade() < 80);
  w.openings.push({
    type: "window",
    width: 1,
    offset: 0.5,
    sill: 1.4,
    height: 0.6,
  });
  assert.ok(shade() < 80);
  w.openings[0].sill = 0.7;
  assert.equal(shade(), 255);
  w.openings = [{ type: "door", width: 1, offset: 0.5, sill: 0, height: 2 }];
  const door = steelDoor(1);
  door.position = [2, 0, -0.5];
  door.rotation[1] = -90;
  assert.ok(lightDepths([light, w, door])[towardX] < 80);
  door.rotation[1] = 0;
  assert.equal(lightDepths([light, w, door])[towardX], 255);
});
