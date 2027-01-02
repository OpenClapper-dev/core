/**
 * Workspace isolation on every route, generated from the registered routes (docs/testing.md).
 *
 * Every route of routes.ts must have an entry in ROUTES below, or the first test fails: a new
 * route cannot slip through without saying how another workspace is kept out of it.
 *   - `id`: user B sends the request for user A's resource. It must answer 403/404, never show A's
 *     data, and leave every row and R2 object as it was. Then A sends the same request, which must
 *     pass (so the refusal came from the workspace check, not from a bad request). Each case gets a
 *     fresh world of A's, so destructive requests do not affect each other.
 *   - `list`: B's response never contains any of A's ids or names.
 *   - `exempt`: not workspace-scoped, with the reason (and a test of its own where it matters).
 */
import { beforeAll, describe, expect, test } from "vitest";
import { publicRouter, router } from "../../src/routes.ts";
import { api, buildWorld, folderBody, idsOf, jpeg, newUser, ok, putImage, shortcutBody, snapshot, uuid, type User, type World } from "./helpers.ts";

interface IdCase {
  kind: "id";
  /** The path for A's resource. */
  path: (a: World) => string;
  /** The body; `actor` is the sender's own world, so B's attempt can point at B's own project, photo… */
  body?: (a: World, actor: World) => unknown;
  /** What B gets (default 403/404); a row named only in the body answers 400 like a missing one (tenancy.ts assertRef). */
  refused?: number[];
  /** What A's own request answers (default 200/201): past the workspace check is all that matters. */
  ownerStatus?: number[];
}
interface ListCase { kind: "list"; paths: (a: World) => string[] }
interface Exempt { kind: "exempt"; why: string }
type Case = IdCase | ListCase | Exempt;

const named = (a: World, what: string) => `${a.mark} ${what} renamed`;

/** Every route of the API router: "METHOD /pattern" → how its isolation is checked. */
const ROUTES: Record<string, Case> = {
  "GET /health": { kind: "list", paths: () => ["/health"] },
  "GET /api/me": { kind: "list", paths: () => ["/api/me"] },

  "GET /api/projects": { kind: "list", paths: () => ["/api/projects"] },
  "PUT /api/projects/:id": { kind: "id", path: (a) => `/api/projects/${a.project}`, body: (a) => ({ name: named(a, "project") }) },
  // A's project still has its files: the delete answers 409 for A, past the workspace check.
  "DELETE /api/projects/:id": { kind: "id", path: (a) => `/api/projects/${a.project}`, ownerStatus: [409] },
  "PUT /api/projects/:id/picture": { kind: "exempt", why: "the body is raw bytes, which the generic case cannot send; projects.test.ts checks another workspace's upload is refused" },
  "GET /api/projects/:id/picture": { kind: "exempt", why: "the owner's project has no picture here (404 like a refusal); projects.test.ts checks another workspace gets 404 for one that has" },
  "DELETE /api/projects/:id/picture": { kind: "id", path: (a) => `/api/projects/${a.project}/picture` },
  "GET /api/projects/:id/next-name": { kind: "id", path: (a) => `/api/projects/${a.project}/next-name?type=shot` },
  "GET /api/projects/:id/members": { kind: "id", path: (a) => `/api/projects/${a.project}/members` },
  "POST /api/projects/:id/members": { kind: "id", path: (a) => `/api/projects/${a.project}/members`, body: (a) => ({ email: a.memberEmail, role: "viewer" }) },
  "DELETE /api/projects/:id/members/:user": { kind: "id", path: (a) => `/api/projects/${a.project}/members/${a.member}` },

  "GET /api/files": { kind: "id", path: (a) => `/api/files?project_id=${a.project}` },
  "GET /api/files/:id": { kind: "id", path: (a) => `/api/files/${a.folder}` },
  "GET /api/files/:id/uses": { kind: "id", path: (a) => `/api/files/${a.folder}/uses` },
  // B names B's own project for A's file id: refused on the file (the upsert must not take it over).
  "PUT /api/files/:id": { kind: "id", path: (a) => `/api/files/${a.folder}`, body: (a, actor) => folderBody({ project_id: actor.project }, named(a, "folder")) },
  "POST /api/files/move": { kind: "id", path: () => "/api/files/move", body: (a) => ({ ids: [a.shortcut], container: null }) },
  "POST /api/files/bin": { kind: "id", path: () => "/api/files/bin", body: (a) => ({ ids: [a.folder] }) },
  "POST /api/files/restore": { kind: "id", path: () => "/api/files/restore", body: (a) => ({ ids: [a.binned] }) },
  "POST /api/files/purge": { kind: "id", path: () => "/api/files/purge", body: (a) => ({ ids: [a.binned] }) },
  "DELETE /api/bin": { kind: "id", path: (a) => `/api/bin?project_id=${a.project}` },
  "POST /api/files/:id/duplicate": { kind: "id", path: (a) => `/api/files/${a.folder}/duplicate`, body: () => ({ id: uuid() }) },
  // A file of A's home into the sender's own project: refused on the file, whatever the project.
  "GET /api/files/:id/copy-to": { kind: "id", path: (a) => `/api/files/${a.home}/copy-to` },
  "POST /api/files/:id/copy-to": { kind: "id", path: (a) => `/api/files/${a.home}/copy-to`, body: (_a, actor) => ({ id: uuid(), project_id: actor.project }) },
  "GET /api/home/next-name": { kind: "list", paths: () => ["/api/home/next-name?type=sketch"] },
  "GET /api/files/:id/checkpoints": { kind: "id", path: (a) => `/api/files/${a.script}/checkpoints` },
  "GET /api/files/:id/checkpoints/:checkpoint": { kind: "id", path: (a) => `/api/files/${a.script}/checkpoints/${a.checkpoint}` },
  "PUT /api/files/:id/checkpoints/:checkpoint": { kind: "id", path: (a) => `/api/files/${a.script}/checkpoints/${a.checkpoint}`, body: (a) => ({ name: named(a, "checkpoint") }) },
  "DELETE /api/files/:id/checkpoints/:checkpoint": { kind: "id", path: (a) => `/api/files/${a.script}/checkpoints/${a.checkpoint}` },
  "POST /api/files/:id/checkpoints/:checkpoint/restore": { kind: "id", path: (a) => `/api/files/${a.script}/checkpoints/${a.checkpoint}/restore`, body: () => ({ id: uuid() }) },
  "GET /api/files/:id/breakdown": { kind: "id", path: (a) => `/api/files/${a.script}/breakdown` },
  "POST /api/files/:id/checkpoints/:checkpoint/breakdown": { kind: "id", path: (a) => `/api/files/${a.script}/checkpoints/${a.checkpoint}/breakdown`, body: () => ({ id: uuid(), after: null, folder: null, make: [], rename: [], bin: [], restore: [], values: {}, saw: {}, state: { scenes: {}, names: {}, folder: null, skipped: [] } }) },
  // A's script was never broken down: 409 for A, past the workspace check.
  "DELETE /api/files/:id/breakdown/:breakdown": { kind: "id", path: (a) => `/api/files/${a.script}/breakdown/${uuid()}`, ownerStatus: [409] },
  "PUT /api/files/:id/properties": { kind: "id", path: (a) => `/api/files/${a.folder}/properties`, body: () => ({ values: {} }) },
  "POST /api/properties/set": { kind: "id", path: () => "/api/properties/set", body: (a) => ({ ids: [a.folder], values: {} }) },
  // A folder has no entries with values: 400 for A, past the workspace check.
  "POST /api/files/:id/content": { kind: "id", path: (a) => `/api/files/${a.prop}/content`, body: (a) => ({ ops: [{ op: "add", to: a.ideas, files: [a.photo] }] }) },
  "POST /api/files/:id/to-folder": { kind: "id", path: (a) => `/api/files/${a.ideas}/to-folder`, body: () => ({ id: uuid(), container: null }) },
  "POST /api/files/:id/entries": { kind: "id", path: (a) => `/api/files/${a.folder}/entries`, body: () => ({ changes: [{ entries: [uuid()], values: {} }] }), ownerStatus: [400] },
  "POST /api/files/:id/release": { kind: "id", path: (a) => `/api/files/${a.internal}/release`, body: () => ({}) },

  // B names B's own project for A's photo id: refused on the photo, never a takeover.
  "PUT /api/photos/:id": { kind: "id", path: (a) => `/api/photos/${a.photo}`, body: (_a, actor) => ({ project_id: actor.project, origin: "import", width: 10, height: 10 }) },
  "PUT /api/photos/:id/frames": { kind: "id", path: (a) => `/api/photos/${a.photo}/frames`, body: () => ({ frames: [] }) },
  "PUT /api/photos/:id/:part": { kind: "exempt", why: "the body is raw bytes, which the generic case cannot send; the photo tests check another workspace's upload is refused" },
  "GET /api/photos/:id/image": { kind: "id", path: (a) => `/api/photos/${a.photo}/image` },
  "POST /api/files/:id/lock": { kind: "id", path: (a) => `/api/files/${a.sketch}/lock`, body: () => ({ holder: "holder-0001" }) },
  "DELETE /api/files/:id/lock": { kind: "id", path: (a) => `/api/files/${a.sketch}/lock?holder=holder-0001`, ownerStatus: [204] },
  "PUT /api/files/:id/render/:part": { kind: "exempt", why: "the body is raw bytes, which the generic case cannot send; sketch.test.ts checks another workspace's upload is refused" },
  "GET /api/files/:id/render": { kind: "id", path: (a) => `/api/files/${a.sketch}/render` },
  "GET /api/live/root": { kind: "exempt", why: "a websocket upgrade, which the generic case does not send; projects.test.ts checks another workspace is refused and a watcher hears changes" },
  "GET /api/files/:id/live": { kind: "exempt", why: "a websocket upgrade, which the generic case does not send; sketch.test.ts checks another workspace gets 404" },
  "GET /api/web": { kind: "exempt", why: "no resource: it hands the caller's own bearer session to a web view as a cookie; sketch.test.ts checks it" },
  "POST /api/devices/register": { kind: "exempt", why: "no id: a device is found by the caller's own user and the fingerprint; devices.test.ts checks that another account with the same fingerprint gets a record of its own" },

  "GET /api/link": { kind: "exempt", why: "no id: the room is picked by the caller's own user id (link.ts)" },

  // The Hardware extension (step B9): devices are files of the account home, mesh networks rows of one user.
  "POST /api/hardware/devices": { kind: "id", path: () => "/api/hardware/devices", body: (a) => ({ id: a.light, model: "neewer-fs230b", address: "AA:BB:CC:DD:EE:09" }), refused: [409] },
  "PUT /api/hardware/devices/:id/power": { kind: "id", path: (a) => `/api/hardware/devices/${a.light}/power`, body: (a) => ({ battery: a.battery }) },
  "PUT /api/hardware/devices/:id/mesh": { kind: "id", path: (a) => `/api/hardware/devices/${a.meshLight}/mesh`, body: (a) => ({ network: a.meshNet, unicast: 2, elements: 1 }) },
  "GET /api/hardware/mesh-networks": { kind: "list", paths: () => ["/api/hardware/mesh-networks"] },
  "PUT /api/hardware/mesh-networks/:id": { kind: "id", path: (a) => `/api/hardware/mesh-networks/${a.meshNet}`, body: (a) => ({ name: named(a, "mesh") }) },
  "POST /api/hardware/mesh-networks/:id/claim": { kind: "id", path: (a) => `/api/hardware/mesh-networks/${a.meshNet}/claim`, body: () => ({ holder: uuid() }) },
  "DELETE /api/hardware/mesh-networks/:id": { kind: "id", path: (a) => `/api/hardware/mesh-networks/${a.meshNet}` },

  "GET /api/workspaces": { kind: "list", paths: () => ["/api/workspaces"] },
  "PUT /api/workspaces/:id": { kind: "id", path: (a) => `/api/workspaces/${a.workspace}`, body: (a) => ({ name: named(a, "ws") }) },
  "GET /api/workspaces/:id/members": { kind: "id", path: (a) => `/api/workspaces/${a.workspace}/members` },
  "POST /api/workspaces/:id/members": { kind: "id", path: (a) => `/api/workspaces/${a.workspace}/members`, body: (a) => ({ email: a.memberEmail, role: "viewer" }) },
  "DELETE /api/workspaces/:id/members/:user": { kind: "id", path: (a) => `/api/workspaces/${a.workspace}/members/${a.member}` },
};

/** The routes that run before sign-in (index.ts isPublic): covered by sessions.test.ts, registration.test.ts and second-factor.test.ts. */
const PUBLIC = ["GET /api/ping", "POST /api/auth/login", "POST /api/auth/password", "POST /api/auth/logout",
  "GET /api/auth/options", "POST /api/auth/register", "POST /api/auth/forgot", "POST /api/auth/again", "POST /api/auth/confirm/check", "POST /api/auth/confirm", "POST /api/auth/reset/check", "POST /api/auth/reset",
  "POST /api/auth/step", "POST /api/auth/step/send", "POST /api/auth/step/app", "POST /api/auth/step/app/confirm", "POST /api/auth/step/passkey/options", "POST /api/auth/step/passkey", "POST /api/auth/passkey/options", "POST /api/auth/passkey",
  // These ask for the session themselves.
  "GET /api/auth/security", "PUT /api/auth/security/mail", "POST /api/auth/security/app", "POST /api/auth/security/app/confirm", "DELETE /api/auth/security/app", "POST /api/auth/security/recovery", "POST /api/auth/prove", "POST /api/auth/prove/send", "POST /api/auth/prove/passkey",
  "POST /api/auth/passkeys/options", "POST /api/auth/passkeys", "PATCH /api/auth/passkeys/:id", "DELETE /api/auth/passkeys/:id", "POST /api/auth/open", "POST /api/auth/open/check", "POST /api/auth/open/use"];

const key = (r: { method: string; pattern: string }) => `${r.method} ${r.pattern}`;

test("every registered route has a tenancy case, and every case a route", () => {
  const registered = router.list().map(key);
  const missing = registered.filter((k) => !(k in ROUTES));
  expect(missing, "routes without a tenancy case: add them to ROUTES in test/routes/tenancy.test.ts").toEqual([]);
  expect(Object.keys(ROUTES).filter((k) => !registered.includes(k)), "cases for routes that no longer exist").toEqual([]);
  expect(publicRouter.list().map(key).sort(), "a new public route runs without a user: add it to PUBLIC deliberately").toEqual([...PUBLIC].sort());
});

describe("another workspace's resources", () => {
  let a: User, b: User, bWorld: World;
  const aIds = new Set<string>();
  const aMarks: string[] = [];
  let listWorld: World;

  /** B's response must not carry anything of A's: no id (except those B itself sent) and no name. */
  const leaks = (text: string, sent = "") => [...aIds].filter((id) => text.includes(id) && !sent.includes(id)).concat(aMarks.filter((m) => text.includes(m)));

  const fresh = async () => {
    const w = await buildWorld(a);
    idsOf(w).forEach((id) => aIds.add(id));
    aMarks.push(w.mark);
    return w;
  };

  beforeAll(async () => {
    [a, b] = await Promise.all([newUser(), newUser()]);
    bWorld = await buildWorld(b);
    listWorld = await fresh();
  });

  const idCases = Object.entries(ROUTES).filter((e): e is [string, IdCase] => e[1].kind === "id");
  test.each(idCases)("%s: refused for another workspace, allowed for its own", async (route, c) => {
    const [method] = route.split(" ");
    const w = await fresh();
    const path = c.path(w);
    const before = await snapshot();
    const res = await api(b.token, method, path, c.body?.(w, bWorld));
    const text = await res.text();
    expect(c.refused ?? [403, 404], `${res.status} ${text}`).toContain(res.status);
    expect(leaks(text, path), "the refusal shows A's data").toEqual([]);
    expect(await snapshot(), "a refused request changed rows or R2 objects").toBe(before);
    const own = await api(a.token, method, path, c.body?.(w, w));
    const ownText = own.headers.get("content-type")?.includes("json") ? await own.text() : `(${(await own.arrayBuffer()).byteLength} bytes)`;
    expect(c.ownerStatus ?? [200, 201], `the owner's own request: ${own.status} ${ownText}`).toContain(own.status);
  });

  /**
   * The same requests by people who know the workspace but not this project (#748): one world each, since a refused
   * request changes nothing. Left out are the routes about the workspace itself, which a member of it may ask, and what
   * is an account's own (covered above: nobody else's membership matters there).
   */
  const ofProject = idCases.filter(([route]) => !/\/api\/(workspaces|hardware)|copy-to/.test(route));
  let c: User;
  /** Somebody new for each case, so that no case lets them into another one's world. */
  const someone = async () => { c = await newUser(); };
  const member = (w: World, role: string, extra = {}) => ok(api(a.token, "POST", `/api/workspaces/${w.workspace}/members`, { email: c.email, role, ...extra }));
  const inProject = (project: string, role: string) => ok(api(a.token, "POST", `/api/projects/${project}/members`, { email: c.email, role }));
  const KEPT_OUT: [string, (w: World) => Promise<unknown>][] = [
    ["an editor of the workspace without access to the project", async (w) => { await member(w, "editor"); await inProject(w.project, "none"); }],
    ["an editor who reaches only the projects they are added to", (w) => member(w, "editor", { all_projects: false })],
    ["someone let into another project of the workspace", async (w) => {
      const other = uuid();
      await ok(api(a.token, "PUT", `/api/projects/${other}`, { name: `Other ${other}`, workspace_id: w.workspace }), 201);
      await inProject(other, "admin");
    }],
    ["a member who was removed, with a role in the project until then", async (w) => {
      await member(w, "viewer"); await inProject(w.project, "editor");
      await ok(api(c.token, "GET", `/api/files/${w.folder}`));
      await ok(api(a.token, "DELETE", `/api/workspaces/${w.workspace}/members/${c.id}`));
    }],
  ];
  test.each(KEPT_OUT)("every route of a project: refused for %s", async (_who, make) => {
    const w = await fresh();
    await someone();
    await make(w);
    const before = await snapshot();
    for (const [route, r] of ofProject) {
      const path = r.path(w), res = await api(c.token, route.split(" ")[0], path, r.body?.(w, bWorld)), text = await res.text();
      expect(r.refused ?? [404], `${route}: ${res.status} ${text}`).toContain(res.status);
      expect(leaks(text, path), route).toEqual([]);
    }
    // The workspace they may know; nothing of the project.
    expect(leaks(await (await api(c.token, "GET", "/api/projects")).text(), w.workspace)).toEqual([]);
    expect(await snapshot(), "a refused request changed rows or R2 objects").toBe(before);
  }, 30_000);

  const LOOKING: [string, (w: World) => Promise<unknown>][] = [
    ["a viewer of the workspace", (w) => member(w, "viewer")],
    ["an editor of the workspace who is a viewer here", async (w) => { await member(w, "editor"); await inProject(w.project, "viewer"); }],
    ["someone let in as a viewer", (w) => inProject(w.project, "viewer")],
  ];
  test.each(LOOKING)("every route of a project: reads answer and changes are refused for %s", async (_who, make) => {
    const w = await fresh();
    await someone();
    await make(w);
    const before = await snapshot();
    for (const [route, r] of ofProject) {
      // Letting go of a lock one does not hold changes nothing and is open to whoever may look.
      if (route === "DELETE /api/files/:id/lock") continue;
      const [method] = route.split(" "), res = await api(c.token, method, r.path(w), r.body?.(w, bWorld)), text = await res.text();
      // The next name is for who makes the file.
      expect(method === "GET" && !route.endsWith("next-name") ? r.ownerStatus ?? [200] : [403], `${route}: ${res.status} ${text}`).toContain(res.status);
    }
    expect(await snapshot(), "a refused request changed rows or R2 objects").toBe(before);
  }, 30_000);

  const listCases = Object.entries(ROUTES).filter((e): e is [string, ListCase] => e[1].kind === "list");
  test.each(listCases)("%s: lists nothing of another workspace", async (_route, c) => {
    for (const path of c.paths(listWorld)) {
      const res = await api(b.token, "GET", path);
      const text = await res.text();
      expect(res.status, text).toBe(200);
      expect(leaks(text, path), `${path} lists A's data`).toEqual([]);
    }
  });

  test("lists do show the owner's own resources (the leak check can fail)", async () => {
    for (const path of ["/api/projects", "/api/workspaces", `/api/files?project_id=${listWorld.project}`, "/api/files?home=1", `/api/files?project_id=${listWorld.project}&bin=1`]) {
      const text = await (await api(a.token, "GET", path)).text();
      expect(text, path).toContain(listWorld.mark);
    }
  });

  test("another workspace's photo takes no image of B's", async () => {
    const w = await fresh();
    const other = uuid();
    await ok(api(a.token, "PUT", `/api/photos/${other}`, { project_id: w.project, origin: "import", width: 10, height: 10 }), 201);
    const before = await snapshot();
    await ok(putImage(b.token, other, "preview", jpeg("b's")), 404);
    expect(await snapshot()).toBe(before);
  });

  test("an account home is its owner's alone", async () => {
    const w = await fresh();
    // B's home is listed once first: the first listing makes its Settings folder and pages (#426).
    await ok(api(b.token, "GET", "/api/files?home=1"));
    const before = await snapshot();
    const refused: [string, string, unknown?][] = [
      ["GET", `/api/files/${w.home}`], ["GET", `/api/files/${w.home}/uses`], ["PUT", `/api/files/${w.home}`, folderBody({ home: true }, "taken")],
      ["POST", "/api/files/bin", { ids: [w.home] }], ["POST", "/api/files/move", { ids: [w.home], container: null }], ["POST", `/api/files/${w.home}/duplicate`, { id: uuid() }],
    ];
    for (const [method, path, body] of refused) {
      const res = await api(b.token, method, path, body);
      const text = await res.text();
      expect(res.status, `${method} ${path}: ${text}`).toBe(404);
      expect(leaks(text, path)).toEqual([]);
    }
    expect(leaks(await (await api(b.token, "GET", "/api/files?home=1")).text())).toEqual([]);
    // A file of B's home cannot go into A's home folder, nor a project's file into a home.
    await ok(api(b.token, "PUT", `/api/files/${uuid()}`, folderBody({ home: true }, "x", { container: w.home })), 400);
    await ok(api(a.token, "POST", "/api/files/move", { ids: [w.folder], container: w.home }), 400);
    expect(await snapshot()).toBe(before);
  });

  describe("references in a body to another workspace's rows", () => {
    const cases: [string, string, string, (a: World) => unknown][] = [
      ["a new project in A's workspace", "PUT", "/api/projects/{new}", (w) => ({ name: "x", workspace_id: w.workspace })],
      ["a new file in A's project", "PUT", "/api/files/{new}", (w) => folderBody({ project_id: w.project }, "x")],
      ["a new photo in A's project", "PUT", "/api/photos/{new}", (w) => ({ project_id: w.project, origin: "import", width: 10, height: 10 })],
      ["B's new file in A's folder", "PUT", "/api/files/{new}", (w) => folderBody({ project_id: bWorld.project }, "x", { container: w.folder })],
      ["B's file put into A's folder", "PUT", "/api/files/{b.shortcut}", (w) => ({ container: w.folder })],
      ["B's new internal file of A's file", "PUT", "/api/files/{new}", (w) => shortcutBody(bWorld.project, "x", { internal_of: w.link })],
      ["B's file moved into A's folder", "POST", "/api/files/move", (w) => ({ ids: [bWorld.shortcut], container: w.folder })],
      ["A's file moved along with B's", "POST", "/api/files/move", (w) => ({ ids: [bWorld.shortcut, w.shortcut], container: null })],
      ["A's file binned along with B's", "POST", "/api/files/bin", (w) => ({ ids: [bWorld.shortcut, w.shortcut] })],
      ["A's binned file restored along with B's", "POST", "/api/files/restore", (w) => ({ ids: [bWorld.binned, w.binned] })],
      ["A's binned file purged along with B's", "POST", "/api/files/purge", (w) => ({ ids: [bWorld.binned, w.binned] })],
      ["B's file copied into A's folder", "POST", "/api/files/{b.folder}/duplicate", (w) => ({ id: uuid(), container: w.folder })],
      ["B's copy under the id of A's file", "POST", "/api/files/{b.folder}/duplicate", (w) => ({ id: w.folder })],
      ["B's home file copied into A's project", "POST", "/api/files/{b.home}/copy-to", (w) => ({ id: uuid(), project_id: w.project })],
      ["B's home file copied into A's folder", "POST", "/api/files/{b.home}/copy-to", (w) => ({ id: uuid(), project_id: bWorld.project, container: w.folder })],
      ["B's home file copied under the id of A's file", "POST", "/api/files/{b.home}/copy-to", (w) => ({ id: w.folder, project_id: bWorld.project })],
      ["B's photo in A's home", "PUT", "/api/photos/{new}", (w) => ({ home: true, project_id: w.project, origin: "import", width: 10, height: 10 })],
      ["B's folder of a content moved into A's prop", "POST", "/api/files/{b.prop}/content", (w) => ({ ops: [{ op: "move", from: bWorld.prop, to: w.prop, files: [bWorld.ideas] }] })],
      ["B's folder of a content copied into A's prop", "POST", "/api/files/{b.ideas}/duplicate", (w) => ({ id: uuid(), into: w.prop })],
      ["B's folder of a content made one of A's folder", "POST", "/api/files/{b.ideas}/to-folder", (w) => ({ id: uuid(), container: w.folder })],
      ["B's internal file released into A's folder", "POST", "/api/files/{b.internal}/release", (w) => ({ container: w.folder })],
    ];
    test.each(cases)("%s: refused, nothing changes", async (_name, method, pattern, body) => {
      const w = await fresh();
      const path = pattern.replace("{new}", uuid()).replace(/\{b\.(\w+)\}/, (_m, k: string) => bWorld[k as keyof World] as string);
      const before = await snapshot();
      const res = await api(b.token, method, path, body(w));
      const text = await res.text();
      expect([400, 403, 404], `${res.status} ${text}`).toContain(res.status);
      expect(leaks(text, path)).toEqual([]);
      expect(await snapshot()).toBe(before);
    });

    test("a reference of B's to A's file is kept as it was sent, shows as missing, and is no use of A's file", async () => {
      const w = await fresh();
      const link = uuid();
      const made = await ok<{ file: { refs: { to: string; missing: boolean }[] } }>(
        api(b.token, "PUT", `/api/files/${link}`, shortcutBody(bWorld.project, "x", { body: { app: null }, refs: [{ kind: "target", to: w.folder }] })), 201);
      expect(made.file.refs).toEqual([{ kind: "target", to: w.folder, data: null, missing: true }]);
      const uses = await ok<{ uses: { id: string }[] }>(api(a.token, "GET", `/api/files/${w.folder}/uses`));
      expect(uses.uses.map((x) => x.id)).toEqual([w.link]);
    });
  });
});
