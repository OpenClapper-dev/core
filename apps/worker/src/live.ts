import { DurableObject } from "cloudflare:workers";
import { assertUuid, HttpError, type Router } from "@openclapper/service-kit";
import { fileType, isCompositionType, shutFor, withoutShut, type Body, type Shut } from "@openclapper/model";
import { accessFile } from "./files.ts";
import { hiddenAmong } from "./gate.ts";
import { assertProject, loadTenant } from "./tenancy.ts";
import type { Ctx, Env } from "./index.ts";

/**
 * A file watched live (docs/features/sketch.md, "Live updates"): one Durable Object per lockable file (a sketch,
 * a board, a shot, a timeline) that is
 * open in a project set to realtime. The window that holds the edit lock connects as the editor and sends
 * what it changes; every other window connects as a viewer and gets it. Nothing is stored here: saves
 * still go to D1 through the lock, a viewer that connects reads the sketch from the API, and the room
 * sleeps (hibernation) between messages.
 *
 * Editor → room: `{ type: "doc", body, base?, refs? }` (the file after a change, throttled by the editor),
 * `{ type: "draft", draft }` (a stroke being drawn; null when it ends), `{ type: "held" }` (after each renewal),
 * `{ type: "saved" }` (after a save, when the sketch was too large to send).
 * Room → viewers: the same `doc`, `draft` and `saved`, and `{ type: "editor", by, until?, holder? }` when an editor
 * connects, renews or leaves (by: a user id, or null; until: the lock's end when known; holder: the window's token, so
 * a window whose lock another window of the same person took over learns it at once, #556).
 *
 * The lock itself is live in every project (#426): the lock routes tell the room when it is taken, renewed or let
 * go, a save tells it `saved`, and an alarm at the lock's end says when it ran out, so who edits is never stale on
 * any client, the device's Flows editor included. Only the content (`doc`, `draft`) waits for a realtime project.
 *
 * Who may listen is not settled by connecting (#748): whoever loses access while connected hears nothing more. A change
 * of members tells the rooms (`accessChanged`), which ask again at once; whatever else takes access away (the admin
 * plane, a project in another workspace, a room that could not be told) is noticed within ACCESS_MS, before the next message goes out. A socket whose
 * account lost access, or may not edit any more, is closed with 4003. What is not there for a listener without a feature
 * (gate.ts) is left out for them: changed files are not named, a composition comes without its lights, a body without its
 * references to such files.
 */

/** Larger messages are dropped: the editor then sends none and viewers read the sketch from the API after each save. */
export const MAX_LIVE_BYTES = 1024 * 1024;

const readHolder = (v: string | null) => {
  if (!v || !/^[\w-]{8,64}$/.test(v)) throw new HttpError(400, "holder must be the editing window's token");
  return v;
};

export function registerLiveRoutes(r: Router<Ctx>) {
  /**
   * A root's live socket (#426): `?project_id=` or `?home=1`. It hears `changed` whenever a write changed a file of
   * the root, from any client, so open file lists read it again instead of waiting for a reload. With `files` (ids)
   * nothing but those files' own records changed, and reading them is enough (#599).
   */
  r.on("GET", "/api/live/root", async (ctx) => {
    const { env, request, url, tenant } = ctx;
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") throw new HttpError(426, "websocket upgrade expected");
    const project = url.searchParams.get("project_id");
    let key: string;
    if (url.searchParams.get("home") === "1") key = `home:${tenant.userId}`;
    else if (project) { const pid = assertUuid(project, "project_id"); await assertProject(ctx, pid, "viewer"); key = pid; }
    else throw new HttpError(400, "name a root: project_id, or home");
    const to = new URL(request.url);
    to.search = new URLSearchParams({ role: "viewer", user: tenant.userId, holder: "root-watcher", root: key, features: tenant.features.join() }).toString();
    return env.LIVE.get(env.LIVE.idFromName(`root:${key}`)).fetch(new Request(to, request));
  });

  /** The live socket of a lockable file (`?holder=`): the editor when this window holds the lock, else a viewer. */
  r.on("GET", "/api/files/:id/live", async (ctx, { id }) => {
    const { env, request, url, tenant } = ctx;
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") throw new HttpError(426, "websocket upgrade expected");
    const f = await accessFile(ctx, assertUuid(id, "id"), "viewer");
    if (!fileType(f.type)?.lockable) throw new HttpError(400, "only a file edited under a lock is watched live");
    const holder = readHolder(url.searchParams.get("holder"));
    const row = await env.DB.prepare("SELECT lock_by, lock_holder, lock_until FROM files WHERE id = ?1")
      .bind(f.id).first<{ lock_by: string | null; lock_holder: string | null; lock_until: string | null }>();
    if (!row) throw new HttpError(404, "file not found");
    const editor = row.lock_by === tenant.userId && row.lock_holder === holder && !!row.lock_until && row.lock_until > new Date().toISOString();
    const to = new URL(request.url);
    to.search = new URLSearchParams({ role: editor ? "editor" : "viewer", user: tenant.userId, holder, file: f.id, type: f.type, features: tenant.features.join() }).toString();
    return env.LIVE.get(env.LIVE.idFromName(f.id)).fetch(new Request(to, request));
  });
}

/**
 * Tells a file's room what changed outside it: the lock (who holds it now, and until when) or a save. Never fails
 * the request that changed it: the room is a convenience, the database is the truth.
 */
export async function tellRoom(env: Env, fileId: string, msg: { type: "lock"; by: string | null; until: string | null; holder?: string } | { type: "saved" }) {
  try {
    await env.LIVE.get(env.LIVE.idFromName(fileId)).fetch(new Request("https://room/notify", { method: "POST", body: JSON.stringify({ file: fileId, ...msg }) }));
  } catch (e) { console.warn("live: room not told", fileId, e); }
}

/** More changed files than this are not named: the watchers read the root once instead of that many files. */
export const MAX_NAMED = 16;

/**
 * A root's files changed (#426): its room ("root:<project id>" or "root:home:<user id>") tells every open client.
 * `files`: the only files whose records changed, when the write knows that (#599); null: anything may have. `quiet`: those
 * of them that are named only to who has every feature.
 */
export async function rootChanged(env: Env, root: string, files: string[] | null = null, quiet: string[] = []) {
  try {
    await env.LIVE.get(env.LIVE.idFromName(`root:${root}`)).fetch(new Request("https://room/notify", { method: "POST", body: JSON.stringify({ type: "changed", ...(files ? { files } : {}), ...(quiet.length ? { quiet } : {}) }) }));
  } catch (e) { console.warn("live: root not told", root, e); }
}

/** So many rooms are told at the same time that members changed; all of them are, one lot after the other. */
const TOLD_AT_ONCE = 40;
/**
 * Who may do what in these projects changed: the projects' own rooms, first and every one, and those of the files being
 * edited there (what is drawn goes through them) ask again who may listen.
 */
export async function accessChanged(env: Env, projects: readonly string[]) {
  if (!projects.length) return;
  const { results } = await env.DB.prepare("SELECT id FROM files WHERE lock_until > ?2 AND project_id IN (SELECT value FROM json_each(?1))")
    .bind(JSON.stringify(projects), new Date().toISOString()).all<{ id: string }>();
  const rooms = [...projects.map((p) => `root:${p}`), ...results.map((f) => f.id)];
  for (let i = 0; i < rooms.length; i += TOLD_AT_ONCE) await Promise.all(rooms.slice(i, i + TOLD_AT_ONCE).map(async (room) => {
    try { await env.LIVE.get(env.LIVE.idFromName(room)).fetch(new Request("https://room/notify", { method: "POST", body: JSON.stringify({ type: "access" }) })); }
    catch (e) { console.warn("live: room not told of new members", room, e); }
  }));
}

type Role = "editor" | "viewer";
/** A socket: whose it is, with which features, and what it watches, a file (of a type) or a root. */
interface Who { user: string; holder: string; features: string[]; file?: string; type?: string; root?: string }
/** How long a room goes by what it found out about who may listen. */
export const ACCESS_MS = 10_000;

/** Whether the account may still be on this socket, as the routes would decide it now: with the features it has, or null when not. */
async function mayStay(env: Env, who: Who, role: Role): Promise<string[] | null> {
  const a = { env, tenant: await loadTenant(env, who.user) };
  if (!a.tenant.active) return null;
  try {
    if (who.file) await accessFile(a, who.file, role);
    else if (who.root?.startsWith("home:")) { if (who.root !== `home:${who.user}`) return null; }
    else if (who.root) await assertProject(a, who.root, "viewer");
    else return null;
    return a.tenant.features;
  } catch (e) { if (e instanceof HttpError) return null; throw e; }
}

export class LiveRoom extends DurableObject<Env> {
  /** When the room last asked who may listen; 0: it has to before anything goes out (also after it slept). */
  private asked = 0;
  /** Which of the references last sent are to files that are not there for everybody; asked again with other references, or after ACCESS_MS. */
  private quiet: { at: number; of: string; ids: Set<string> } = { at: 0, of: "", ids: new Set() };

  /** The references for a listener for whom something is shut, without those to what is not there for them. */
  private async openRefs(refs: unknown[]): Promise<unknown[]> {
    if (!this.open("viewer").some((w) => shutFor((w.deserializeAttachment() as Who).features))) return refs;
    const to = (r: unknown) => String((r as { to?: unknown } | null)?.to ?? "").toLowerCase(), ids = [...new Set(refs.map(to))].filter(Boolean), of = ids.join();
    if (this.quiet.of !== of || Date.now() - this.quiet.at > ACCESS_MS) await this.ctx.blockConcurrencyWhile(async () => {
      // Not known: none goes out to them, which a viewer reads as missing until the next save.
      try { this.quiet = { at: Date.now(), of, ids: new Set(await hiddenAmong(this.env, ids, shutFor([]))) }; }
      catch (e) { console.warn("live: references not checked", e); this.quiet = { at: 0, of, ids: new Set(ids) }; }
    });
    return refs.filter((r) => !this.quiet.ids.has(to(r)));
  }

  /** Closes every socket whose account may not be on it any more; before each message, and at once when members changed. */
  private async admit(now = false): Promise<void> {
    if (!now && Date.now() - this.asked < ACCESS_MS) return;
    // Nothing else is handled meanwhile, so messages keep their order and none slips out before the answer.
    await this.ctx.blockConcurrencyWhile(async () => {
      if (!now && Date.now() - this.asked < ACCESS_MS) return;
      const known = new Map<string, Promise<string[] | null>>();
      await Promise.all((["editor", "viewer"] as const).flatMap((role) => this.open(role).map(async (w) => {
        const who = w.deserializeAttachment() as Who, key = `${role} ${who.user}`;
        if (!known.has(key)) known.set(key, mayStay(this.env, who, role).catch((e) => { console.warn("live: access not checked", e); return null; }));
        const features = await known.get(key);
        if (!features) { try { w.close(4003, "no access any more"); } catch { /* gone */ } }
        else w.serializeAttachment({ ...who, features } satisfies Who);
      })));
      this.asked = Date.now();
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/notify") return this.notify(await request.json());
    const q = url.searchParams;
    const role = q.get("role") === "editor" ? "editor" : "viewer";
    const who: Who = { user: q.get("user") ?? "", holder: q.get("holder") ?? "", features: (q.get("features") ?? "").split(",").filter(Boolean), ...(q.get("file") ? { file: q.get("file")!, type: q.get("type") ?? "" } : {}), ...(q.get("root") ? { root: q.get("root")! } : {}) };
    const { 0: client, 1: server } = new WebSocketPair();
    await this.admit();
    // One lock, one editor: a socket left from an editor that lost the lock is closed.
    if (role === "editor") for (const w of this.open("editor")) { try { w.close(4000, "another window edits now"); } catch { /* gone */ } }
    this.ctx.acceptWebSocket(server, [role]);
    server.serializeAttachment(who);
    if (role === "editor") this.send("viewer", { type: "editor", by: who.user });
    else {
      // Who edits: the editor's socket, else the lock as the routes last told it (one taken without a socket: the device).
      const ed = this.open("editor")[0];
      const lock = await this.ctx.storage.get<{ by: string; until: string }>("lock");
      const held = lock && new Date(lock.until).getTime() > Date.now() ? lock.by : null;
      server.send(JSON.stringify({ type: "editor", by: ed ? (ed.deserializeAttachment() as Who).user : held, ...(held ? { until: lock!.until } : {}) }));
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (this.ctx.getTags(ws)[0] !== "editor") return;
    await this.admit();
    if (ws.readyState !== WebSocket.OPEN) return;
    const text = typeof raw === "string" ? raw : new TextDecoder().decode(raw);
    if (text.length > MAX_LIVE_BYTES) return;
    let msg: { type?: unknown; body?: unknown; base?: unknown; refs?: unknown; draft?: unknown };
    try { msg = JSON.parse(text) as typeof msg; } catch { return; }
    // The room checks the shape only: what a viewer shows is drawn by the editor's own code, and nothing is stored.
    if (msg.type === "doc" && msg.body && typeof msg.body === "object" && (msg.base === undefined || msg.base === null || typeof msg.base === "string") && (msg.refs === undefined || Array.isArray(msg.refs))) {
      const who = ws.deserializeAttachment() as Who, body = msg.body as Body, type = who.type ?? "";
      // An editor who does not see all of a composition sends it without the rest (`partial`): who has that keeps what they show of it.
      const partial = isCompositionType(type) && shutFor(who.features) ? { partial: true } : {};
      const refs = msg.refs as unknown[] | undefined, open = refs && (await this.openRefs(refs));
      this.send("viewer", (shut) => ({ type: "doc", body: withoutShut(type, body, shut), ...partial, ...(msg.base !== undefined ? { base: msg.base } : {}), ...(refs ? { refs: shut ? open : refs } : {}) }));
    }
    else if (msg.type === "draft" && (msg.draft === null || typeof msg.draft === "object")) this.send("viewer", { type: "draft", draft: msg.draft });
    else if (msg.type === "saved") this.send("viewer", { type: "saved" });
    else if (msg.type === "held") this.send("viewer", { type: "editor", by: (ws.deserializeAttachment() as Who).user });
  }

  async webSocketClose(ws: WebSocket, code: number) {
    try { ws.close(code === 1005 ? 1000 : code); } catch { /* already closed */ }
    if (this.ctx.getTags(ws)[0] === "editor" && this.open("editor", ws).length === 0) this.send("viewer", { type: "editor", by: null });
  }

  /** From the lock routes and saves: every socket hears who edits now; a lock's end is watched with an alarm. */
  private async notify(m: { file: string; type: string; by?: string | null; until?: string | null; holder?: string; files?: string[]; quiet?: string[] }): Promise<Response> {
    await this.admit(m.type === "access");
    if (m.type === "access") return new Response(null, { status: 204 });
    if (m.type === "saved") { this.sendAll({ type: "saved" }); return new Response(null, { status: 204 }); }
    if (m.type === "changed") {
      this.send("viewer", (shut) => { const files = shut && m.files ? m.files.filter((f) => !m.quiet?.includes(f)) : m.files; return files && !files.length ? null : { type: "changed", ...(files ? { files } : {}) }; });
      return new Response(null, { status: 204 });
    }
    await this.ctx.storage.put("file", m.file);
    this.sendAll({ type: "editor", by: m.by ?? null, ...(m.by && m.until ? { until: m.until } : {}), ...(m.by && m.holder ? { holder: m.holder } : {}) });
    if (m.by && m.until) { await this.ctx.storage.put("lock", { by: m.by, until: m.until }); await this.ctx.storage.setAlarm(new Date(m.until).getTime() + 1000); }
    else { await this.ctx.storage.delete("lock"); await this.ctx.storage.deleteAlarm(); }
    return new Response(null, { status: 204 });
  }

  /** The lock's end passed: unless it was renewed, it ran out, and everyone hears it is free. */
  async alarm() {
    const file = await this.ctx.storage.get<string>("file");
    if (!file) return;
    const row = await this.env.DB.prepare("SELECT lock_by, lock_until FROM files WHERE id = ?1").bind(file).first<{ lock_by: string | null; lock_until: string | null }>();
    const until = row?.lock_until ? new Date(row.lock_until).getTime() : 0;
    if (row?.lock_by && until > Date.now()) { await this.ctx.storage.setAlarm(until + 1000); return; }
    await this.ctx.storage.delete("lock");
    await this.admit();
    this.sendAll({ type: "editor", by: null });
  }

  private sendAll(msg: object) { this.send("viewer", msg); this.send("editor", msg); }

  async webSocketError(ws: WebSocket) {
    await this.webSocketClose(ws, 1011);
  }

  private open(role: Role, closing?: WebSocket) {
    return this.ctx.getWebSockets(role).filter((w) => w !== closing && w.readyState === WebSocket.OPEN);
  }

  /** One message to everybody, or one made for what is shut for each (null: they get none). */
  private send(role: Role, msg: object | ((shut: Shut | null) => object | null)) {
    const made = new Map<string, string | null>();
    for (const w of this.open(role)) {
      const { features } = w.deserializeAttachment() as Who, key = features.join();
      if (!made.has(key)) { const m = typeof msg === "function" ? msg(shutFor(features)) : msg; made.set(key, m && JSON.stringify(m)); }
      const data = made.get(key);
      if (data) { try { w.send(data); } catch { /* gone */ } }
    }
  }
}
