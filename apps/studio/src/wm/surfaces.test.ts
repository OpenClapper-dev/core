import test from "node:test";
import assert from "node:assert/strict";
import * as wm from "./wm.ts";

const fresh = () => { wm.reset(); wm.setViewport({ w: 1280, h: 768 }); };
const openApp = (app: string, extra: Partial<wm.OpenIntent> = {}) => wm.open({ app, title: app, ...extra });
const get = (id: string) => wm.getAllWindows().find((w) => w.id === id)!;
/** An extra OS window that is open, as the shell makes one. */
const extra = (size = { w: 800, h: 600 }) => { const id = wm.addSurface(size); wm.setShown(id, true); return id; };

test("a window moved to an extra OS window has the focus there, and fits it", () => {
  fresh();
  const a = openApp("files"), b = openApp("shot", { bounds: { x: 900, y: 500, w: 1000, h: 700 } });
  const s = extra();
  wm.moveToSurface(b, s);
  assert.equal(get(b).surface, s);
  assert.equal(wm.getFront(), s);
  assert.equal(wm.getFocusedId(), b);
  assert.ok(get(b).bounds.w <= 800 && get(b).bounds.h <= 600);
  assert.deepEqual(wm.getWindows(wm.MAIN).map((w) => w.id), [a]);
  assert.deepEqual(wm.getWindows().map((w) => w.id), [b]);
  assert.equal(wm.surfaceName(s), "OS window 2");
});

test("each surface keeps its own focus, split and snapping", () => {
  fresh();
  const a = openApp("files"), s = extra();
  const b = openApp("shot"), c = openApp("photo");
  wm.moveToSurface(b, s); wm.moveToSurface(c, s, { x: 10, y: 20 });
  assert.deepEqual([get(c).bounds.x, get(c).bounds.y], [10, 20]);
  wm.setSnap(b, "left"); wm.setSplit(0.7, s);
  assert.equal(wm.getSplit(s), 0.7);
  assert.equal(wm.getSplit(wm.MAIN), wm.SPLIT_DEFAULT);
  wm.enterSurface(wm.MAIN);
  assert.equal(wm.getFocusedId(), a);
  assert.equal(wm.getMainFocused(), a);
  wm.enterSurface(s);
  assert.equal(wm.getFocusedId(), b);
  assert.equal(wm.getMainFocused(), a, "the address bar stays with the main window");
  wm.cycle(1);
  assert.equal(wm.getFocusedId(), c, "cycling stays on the surface in use");
  wm.toggleDesktop();
  assert.equal(get(a).mode, "normal");
  assert.equal(get(b).mode, "min");
});

test("what is opened goes to the surface in use; what is open there comes to the front there", () => {
  fresh();
  const s = extra();
  const f = openApp("shot", { resource: { type: "shot", id: "1" } });
  wm.enterSurface(s);
  const g = openApp("files", { multi: true });
  assert.equal(get(g).surface, s);
  openApp("shot", { resource: { type: "shot", id: "1" } });
  assert.equal(wm.getFront(), wm.MAIN);
  assert.equal(wm.getFocusedId(), f);
});

test("closed, an extra OS window gives its windows to the main one; what lies in front has the focus", () => {
  fresh();
  const a = openApp("files"), b = openApp("shot"), s = extra({ w: 3000, h: 2000 });
  wm.moveToSurface(b, s, { x: 2000, y: 1500 });
  wm.removeSurface(s);
  assert.equal(get(b).surface, wm.MAIN);
  assert.ok(get(b).bounds.x < 1280 && get(b).bounds.y < 768);
  assert.equal(wm.getFocusedId(), b);
  assert.equal(wm.getSurfaces().length, 0);
  assert.notEqual(a, b);
});

test("a surface that is not shown keeps its windows; asked for, one comes to where it was asked", () => {
  fresh();
  const a = openApp("files"), b = openApp("shot", { resource: { type: "shot", id: "1" } }), s = extra();
  wm.moveToSurface(b, s);
  wm.setShown(s, false);
  assert.equal(get(b).surface, s);
  assert.equal(wm.getFocusedId(), a);
  assert.equal(openApp("shot", { resource: { type: "shot", id: "1" } }), b);
  assert.equal(get(b).surface, wm.MAIN);
});

test("surfaces follow the desk: another one's are asked for on the switch, before anybody hears of it", () => {
  fresh();
  const first = wm.getActiveDesk(), a = openApp("files"), s = extra();
  wm.moveToSurface(a, s);
  const asked: string[] = [], off = wm.onDesk(() => { asked.push(wm.getActiveDesk()); for (const x of wm.getSurfaces()) wm.setShown(x.id, true); });
  const second = wm.addDesk({ go: true });
  assert.deepEqual(wm.getSurfaces(), []);
  assert.equal(wm.getFront(), wm.MAIN);
  assert.equal(wm.isShown(s), false, "another desk's is not to be seen");
  // Opening what stands there goes back, and finds its OS window.
  wm.focus(a);
  assert.deepEqual(asked, [second, first]);
  assert.equal(get(a).surface, s);
  assert.equal(wm.getFocusedId(), a);
  off();
});

test("a removed desk takes its surfaces along; a window moved to another desk stands in the main window there", () => {
  fresh();
  const home = wm.getActiveDesk(), other = wm.addDesk({ go: true }), a = openApp("files"), b = openApp("shot"), s = extra();
  wm.moveToSurface(a, s); wm.moveToSurface(b, s);
  wm.moveToDesk(b, home);
  assert.equal(get(b).surface, wm.MAIN);
  wm.removeDesk(other);
  assert.deepEqual([get(a).desk, get(a).surface], [home, wm.MAIN]);
  assert.equal(wm.getSurfaces().length, 0);
});

test("stored and restored, windows stay on their surfaces and none is shown; one whose surface is gone comes home", () => {
  fresh();
  const a = openApp("files"), b = openApp("shot"), s = extra();
  wm.moveToSurface(b, s);
  const snap = structuredClone(wm.snapshot());
  assert.equal(snap.focusedId, a);
  wm.hydrate(snap);
  assert.equal(get(b).surface, s);
  assert.equal(wm.isShown(s), false);
  assert.equal(wm.getFocusedId(), a);
  wm.hydrate({ ...snap, surfaces: [] });
  assert.equal(get(b).surface, wm.MAIN);
});

test("OS windows are numbered from 2, the lowest free number first", () => {
  fresh();
  const [a, b] = [extra(), extra()];
  wm.removeSurface(a);
  assert.deepEqual([wm.surfaceName(b), wm.surfaceName(extra())], ["OS window 3", "OS window 2"]);
});

// ---------- Detached dock panels ----------

test("a detached panel is a window of its window: on any surface, over it, closed with it", () => {
  fresh();
  const s = extra(), t = openApp("timeline", { resource: { type: "timeline", id: "1" }, title: "First cut" });
  const p = wm.openPanel(t, { id: "files", title: "Files" }, { w: 300, h: 400 }, { surface: s, x: 20, y: 30 })!, q = wm.openPanel(t, { id: "props", title: "Properties" }, { w: 300, h: 400 })!;
  assert.equal(get(p).title, "Files – First cut");
  assert.deepEqual([get(p).surface, get(p).bounds.x, get(q).surface], [s, 20, wm.MAIN]);
  assert.equal(wm.openPanel(t, { id: "files", title: "Files" }, { w: 1, h: 1 }), p, "one of each");
  wm.focus(t);
  assert.ok(get(q).z > get(t).z, "its window never covers it");
  assert.equal(wm.ownerOf(p), t);
  wm.close(t);
  assert.equal(wm.getAllWindows().length, 0);
});

test("a panel is no window of its app: a start window opens beside it, and it goes to another desk only with its own", () => {
  fresh();
  const t = openApp("layouts", { singleton: true }), p = wm.openPanel(t, { id: "list", title: "Layouts" }, { w: 300, h: 400 })!, desk = wm.addDesk();
  assert.equal(openApp("layouts", { singleton: true }), t);
  wm.moveToDesk(p, desk);
  assert.notEqual(get(p).desk, desk);
  wm.moveToDesk(t, desk);
  assert.deepEqual([get(t).desk, get(p).desk], [desk, desk]);
});

test("a panel nobody draws is not to be seen; restored, it waits for its window, and without that it is dropped", () => {
  fresh();
  const t = openApp("timeline"), p = wm.openPanel(t, { id: "files", title: "Files" }, { w: 300, h: 400 })!;
  wm.setOff(p, true);
  assert.deepEqual(wm.getWindows().map((w) => w.id), [t]);
  assert.equal(wm.getFocusedId(), t);
  wm.setOff(p, false);
  const snap = structuredClone(wm.snapshot());
  wm.hydrate(snap);
  assert.equal(get(p).off, true);
  wm.hydrate({ ...snap, windows: snap.windows.filter((w) => w.id !== t) });
  assert.equal(wm.getAllWindows().length, 0);
});

test("moved from afar a window leaves the focus where it is, and a minimised one stays so (#742)", () => {
  fresh();
  const a = openApp("files"), b = openApp("shot"), tm = openApp("tasks"), s = extra();
  wm.minimize(b);
  wm.moveToSurface(a, s, undefined, true); wm.moveToSurface(b, s, undefined, true);
  assert.deepEqual([get(a).surface, get(b).surface, get(b).mode, wm.getFocusedId(), wm.getFront()], [s, s, "min", tm, wm.MAIN]);
  wm.restore(b);
  assert.deepEqual([get(b).mode, wm.getFocusedId()], ["normal", tm]);
});

test("a window that is asked for where one is comes along, from another desktop and OS window", () => {
  fresh();
  const tm = openApp("tasks"), s = extra();
  wm.moveToSurface(tm, s);
  const d = wm.addDesk({ go: true });
  wm.bringTo(tm);
  assert.deepEqual([get(tm).desk, get(tm).surface, wm.getActiveDesk(), wm.getFocusedId()], [d, wm.MAIN, d, tm]);
});
