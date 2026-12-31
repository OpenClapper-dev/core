/**
 * The file store's reads (#599): what it reads after a change it heard or made, against a server and a socket
 * that stand in for the real ones (`fetch`, `WebSocket`, the debounce timer).
 */
import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import type { FileRec } from "./api.ts";

// ---------- The server: its files, every request it got, and answers that can be held back ----------
const server = new Map<string, FileRec>();
let calls: string[] = [];
let hold: Promise<void> | null = null;
/** Called with every write before it is answered: the room tells the sockets first, as the Worker does. */
let onWrite: (method: string, path: string) => void = () => {};
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const listed = (project: string, binned: boolean) => [...server.values()].filter((f) => f.project_id === project && !!f.deleted_at === binned).sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.id.localeCompare(b.id));

globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
  const url = new URL(String(input), "http://studio.test"), method = init.method ?? "GET";
  calls.push(`${method} ${url.pathname}${url.searchParams.has("bin") ? "?bin" : url.search ? "?list" : ""}`);
  if (method === "GET") {
    // What a read finds is fixed when it is asked; a held read is only answered later.
    const found = url.pathname === "/api/files"
      ? answer(200, { files: listed(url.searchParams.get("project_id")!, url.searchParams.has("bin")) })
      : server.has(url.pathname.split("/")[3]) ? answer(200, { file: server.get(url.pathname.split("/")[3]) }) : answer(404, { error: "file not found" });
    if (hold) await hold;
    return found;
  }
  const id = url.pathname.split("/")[3];
  if (method === "PUT") server.set(id, { ...(server.get(id) ?? file(id, "", String((JSON.parse(String(init.body)) as { project_id?: string }).project_id))), ...(JSON.parse(String(init.body)) as Partial<FileRec>), updated_at: `t${calls.length}` });
  if (url.pathname === "/api/files/bin") for (const x of (JSON.parse(String(init.body)) as { ids: string[] }).ids) server.set(x, { ...server.get(x)!, deleted_at: "now" });
  onWrite(method, url.pathname);
  return answer(200, method === "PUT" ? { file: server.get(id) } : {});
}) as typeof fetch;

class Socket {
  static open: Socket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  url: string;
  constructor(url: string) { this.url = url; Socket.open.push(this); }
  close() { Socket.open = Socket.open.filter((s) => s !== this); }
  say(m: unknown) { this.onmessage?.({ data: JSON.stringify(m) }); }
}
Object.defineProperty(globalThis, "WebSocket", { value: Socket, configurable: true, writable: true });
Object.defineProperty(globalThis, "location", { value: { origin: "http://studio.test" }, configurable: true, writable: true });
mock.timers.enable({ apis: ["setTimeout"] });

const store = await import("./files.ts");

function file(id: string, name: string, project: string, more: Partial<FileRec> = {}): FileRec {
  return { id, project_id: project, home: false, type: "folder", name, container: null, internal_of: null, fixed: null, created_at: "t0", updated_at: "t0", created_by: null, deleted_at: null, lock: null, body_version: 1, ...more };
}
/** Lets every request that is on its way be answered and put into the store. */
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
/** The debounce after a message passes; what it starts is answered. */
const later = async () => { mock.timers.tick(250); await settle(); };
const names = (project: string) => store.getRoot({ project }).files?.map((f) => f.name);

let n = 0;
/** A project of three folders, read once and watched; `calls` starts empty. */
async function watched() {
  const project = `p${++n}`;
  for (const [id, name] of [["a", "Alpha"], ["b", "beta"], ["c", "Gamma"]]) server.set(`${project}-${id}`, file(`${project}-${id}`, name, project));
  await store.loadRoot({ project });
  const stop = store.watch({ project });
  const socket = Socket.open.at(-1)!;
  calls = [];
  return { project, root: { project }, socket, stop, id: (x: string) => `${project}-${x}` };
}
beforeEach(() => { server.clear(); calls = []; hold = null; onWrite = () => {}; });

test("a root is read with its bin; a read that waits for its turn answers every call", async () => {
  const w = await watched();
  assert.deepEqual(names(w.project), ["Alpha", "beta", "Gamma"]);
  let free = () => {};
  hold = new Promise((r) => { free = r; });
  const reads = [store.loadRoot(w.root)];
  await settle();
  reads.push(store.loadRoot(w.root), store.loadRoot(w.root), store.loadRoot(w.root));
  await settle();
  free(); hold = null;
  await Promise.all(reads);
  // The one under way, and one for everything asked meanwhile.
  assert.deepEqual(calls, ["GET /api/files?list", "GET /api/files?bin", "GET /api/files?list", "GET /api/files?bin"]);
  w.stop();
});

test("a change that names its files reads those files only, and puts them in the list's order", async () => {
  const w = await watched();
  server.set(w.id("c"), { ...server.get(w.id("c"))!, name: "aardvark" });
  server.set(w.id("d"), file(w.id("d"), "Beta 2", w.project));
  w.socket.say({ type: "changed", files: [w.id("c"), w.id("d")] });
  await later();
  assert.deepEqual(calls.sort(), [`GET /api/files/${w.id("c")}`, `GET /api/files/${w.id("d")}`]);
  assert.deepEqual(names(w.project), ["aardvark", "Alpha", "beta", "Beta 2"]);
  w.stop();
});

test("a burst of changes is read once", async () => {
  const w = await watched();
  for (let i = 0; i < 5; i++) { w.socket.say({ type: "changed", files: [w.id("a")] }); mock.timers.tick(100); }
  await later();
  assert.deepEqual(calls, [`GET /api/files/${w.id("a")}`]);
  w.stop();
});

test("who only listens to a root hears what changed, and nothing of it is read", async () => {
  const heard: (string[] | null)[] = [], stop = store.watch({ project: "quiet" }, (files) => heard.push(files));
  const socket = Socket.open.at(-1)!;
  calls = [];
  socket.onopen?.();
  socket.say({ type: "changed", files: ["x"] });
  await later();
  socket.say({ type: "changed", files: ["x"] });
  socket.say({ type: "changed" });
  await later();
  // Null when the socket opens (what was missed before) and for a change that names no files.
  assert.deepEqual(heard, [null, ["x"], null]);
  assert.deepEqual(calls, []);
  stop();
  assert.equal(Socket.open.includes(socket), false);
});

test("a change that names no files reads the root, and covers the named ones heard with it", async () => {
  const w = await watched();
  w.socket.say({ type: "changed", files: [w.id("a")] });
  w.socket.say({ type: "changed" });
  await later();
  assert.deepEqual(calls, ["GET /api/files?list", "GET /api/files?bin"]);
  w.stop();
});

test("the window's own change of one file is read once: the message about it is covered by the read after it", async () => {
  const w = await watched();
  onWrite = () => w.socket.say({ type: "changed", files: [w.id("a")] });
  await store.rename(server.get(w.id("a"))!, "Omega");
  await later();
  assert.deepEqual(calls, [`PUT /api/files/${w.id("a")}`, `GET /api/files/${w.id("a")}`]);
  assert.deepEqual(names(w.project), ["beta", "Gamma", "Omega"]);
  w.stop();
});

test("the window's own wide change reads the root once", async () => {
  const w = await watched();
  onWrite = () => w.socket.say({ type: "changed" });
  await store.bin(w.root, [w.id("b")]);
  await later();
  assert.deepEqual(calls, ["POST /api/files/bin", "GET /api/files?list", "GET /api/files?bin"]);
  assert.deepEqual(names(w.project), ["Alpha", "Gamma"]);
  assert.deepEqual(store.getRoot(w.root).bin?.map((f) => f.name), ["beta"]);
  w.stop();
});

test("a change heard after a read began is read again", async () => {
  const w = await watched();
  await store.loadFiles(w.root, [w.id("a")]);
  server.set(w.id("a"), { ...server.get(w.id("a"))!, name: "Later" });
  w.socket.say({ type: "changed", files: [w.id("a")] });
  await later();
  assert.deepEqual(calls, [`GET /api/files/${w.id("a")}`, `GET /api/files/${w.id("a")}`]);
  assert.deepEqual(names(w.project), ["beta", "Gamma", "Later"]);
  w.stop();
});

test("an earlier read that is answered late never replaces what a later read found", async () => {
  const w = await watched();
  let free = () => {};
  hold = new Promise((r) => { free = r; });
  const whole = store.loadRoot(w.root);
  await settle();
  // The root's read is on its way with the old name; the file changes and is read after it.
  server.set(w.id("a"), { ...server.get(w.id("a"))!, name: "Newest" });
  // Only the root's read is held back: asked out of line, the file's answer would come first and be replaced.
  hold = null;
  const one = store.loadFiles(w.root, [w.id("a")]);
  await settle();
  free();
  await Promise.all([whole, one]);
  assert.deepEqual(names(w.project), ["beta", "Gamma", "Newest"]);
  w.stop();
});

test("a named file that is gone, or in the bin now, reads the root instead", async () => {
  const w = await watched();
  server.delete(w.id("a"));
  await store.loadFiles(w.root, [w.id("a")]);
  assert.deepEqual(calls, [`GET /api/files/${w.id("a")}`, "GET /api/files?list", "GET /api/files?bin"]);
  assert.deepEqual(names(w.project), ["beta", "Gamma"]);
  calls = [];
  server.set(w.id("b"), { ...server.get(w.id("b"))!, deleted_at: "now" });
  await store.loadFiles(w.root, [w.id("b")]);
  assert.deepEqual(calls, [`GET /api/files/${w.id("b")}`, "GET /api/files?list", "GET /api/files?bin"]);
  assert.deepEqual(names(w.project), ["Gamma"]);
  w.stop();
});

test("a binned file that was not listed changes nothing; another root's file reads the root", async () => {
  const w = await watched();
  server.set(w.id("x"), file(w.id("x"), "In the bin", w.project, { deleted_at: "now" }));
  await store.loadFiles(w.root, [w.id("x")]);
  assert.deepEqual(calls, [`GET /api/files/${w.id("x")}`]);
  assert.deepEqual(names(w.project), ["Alpha", "beta", "Gamma"]);
  calls = [];
  server.set("elsewhere", file("elsewhere", "Not ours", "another-project"));
  await store.loadFiles(w.root, ["elsewhere"]);
  assert.deepEqual(calls, ["GET /api/files/elsewhere", "GET /api/files?list", "GET /api/files?bin"]);
  assert.deepEqual(names(w.project), ["Alpha", "beta", "Gamma"]);
  w.stop();
});

test("more files than are read one by one, and a root not read yet, read the root", async () => {
  const w = await watched();
  await store.loadFiles(w.root, Array.from({ length: 17 }, (_, i) => `${w.project}-n${i}`));
  assert.deepEqual(calls, ["GET /api/files?list", "GET /api/files?bin"]);
  calls = [];
  server.set("fresh-a", file("fresh-a", "Only", "fresh"));
  await store.loadFiles({ project: "fresh" }, ["fresh-a"]);
  assert.deepEqual(calls, ["GET /api/files?list", "GET /api/files?bin"]);
  assert.deepEqual(names("fresh"), ["Only"]);
  w.stop();
});

test("after a drop the socket comes back and the root is read for what was missed", async () => {
  const w = await watched();
  w.socket.onclose?.();
  mock.timers.tick(3000);
  const again = Socket.open.at(-1)!;
  assert.notEqual(again, w.socket);
  again.onopen?.();
  await settle();
  assert.deepEqual(calls, ["GET /api/files?list", "GET /api/files?bin"]);
  w.stop();
});
