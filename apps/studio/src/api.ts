/** Same-origin API (docs/api.md); the session cookie is sent automatically. */
import type { ContentOp, BreakdownPlan, BreakdownState, EntryChange, FrameValues, PhotoFrame } from "@openclapper/model";
import type { SecurityState } from "@openclapper/model";
import { LocksLeft, pageShown } from "./lockLeft.ts";
import type { CreateOptions, Credential, GetOptions } from "./passkey.ts";
import { main } from "./pages.ts";

export interface Me { user: { id: string; email: string; name: string | null }; /** What the operator gave the account (packages/model, features.ts). */ features: string[]; workspaces: { id: string; name: string; role: WorkspaceRole; personal: boolean }[] }
export type WorkspaceRole = "owner" | "admin" | "editor" | "viewer";
export interface Project { id: string; name: string; workspace_id: string; /** What one is in it. */ role: WorkspaceRole; /** Let into it alone, no member of its workspace. */ outside: boolean; /** Who made it, and switches its extensions. */ created_by: string | null; created_at: string; updated_at: string | null; file_count: number; live: LiveUpdates; /** The master timeline: the order of the project's timelines. */ master: string[]; /** The extensions switched on (docs/rewrite/08-extensions.md). */ extensions: string[]; /** What it is about (#426). */ description: string; /** When its picture was set; null: none. */ picture_at: string | null }
/** How watchers of a sketch see it change while someone edits it: at once, or every few seconds. */
export type LiveUpdates = "realtime" | "gradual";
export interface ServerBuild { version: string; commit: string; instance: string }

/** An API answer that is not 2xx: the server's message and status, plus what else its body carried. */
export class ApiError extends Error {
  status: number;
  body: Record<string, unknown>;
  constructor(status: number, message: string, body: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

let onUnauthorized = () => {};
/** Called when any request answers 401: the session ended, so the shell shows the sign-in page again. */
export function setUnauthorizedHandler(fn: () => void) { onUnauthorized = fn; }

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { credentials: "same-origin", ...init });
  } catch {
    throw new ApiError(0, "The server cannot be reached");
  }
  if (res.status === 401) {
    onUnauthorized();
    throw new ApiError(401, "Signed out");
  }
  const text = await res.text();
  let body: Record<string, unknown> = {};
  try { body = text ? (JSON.parse(text) as Record<string, unknown>) : {}; } catch { /* not JSON: a proxy's error page */ }
  if (!res.ok) throw new ApiError(res.status, typeof body.error === "string" ? body.error : `Request failed (${res.status})`, body);
  return body as T;
}

// The page is going away: only a request marked for it outlives the page, and all of them together carry at most 64 KiB.
let away = false;
main?.addEventListener("pagehide", () => { away = true; }, { capture: true }); main?.addEventListener("pageshow", () => { away = false; });
/** Whether the page is going away: a save then neither waits for the one before it nor for an answer. */
export const goingAway = () => away;
const LAST = 60_000;
/** Whether a save of this size still arrives when the page goes away. */
export const lastSaveFits = (json: string) => new TextEncoder().encode(json).byteLength <= LAST;
const lasting = (json: string): RequestInit => (away && lastSaveFits(json) ? { keepalive: true } : {});

export const get = <T>(path: string) => request<T>(path);
export const send = <T>(method: string, path: string, body?: unknown) =>
  request<T>(path, { method, headers: body === undefined ? undefined : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

export const fetchServerBuild = () => get<ServerBuild & { ok: true }>("/api/ping");

/** The name the project's naming pattern would give the next file of a type; looking uses up no number. */
export const nextName = (root: Root, type: string) => get<{ name: string }>(`/api/${root === "home" ? "home" : `projects/${root.project}`}/next-name?type=${encodeURIComponent(type)}`).then((r) => r.name);

/** Who this browser is, or null when nobody is signed in. */
export async function fetchMe(): Promise<Me | null> {
  const res = await fetch("/api/me", { credentials: "same-origin" }).catch(() => null);
  if (!res) throw new ApiError(0, "The server cannot be reached");
  if (res.status === 401) return null;
  if (!res.ok) throw new ApiError(res.status, `Request failed (${res.status})`);
  return (await res.json()) as Me;
}

/** Signed in, or the step that comes first (#544): a code, a passkey, or setting one up. `recovery_left`: a recovery code was used, so many are left; `recovery`: new ones, shown this once. */
export interface SignedIn { user: { id: string; email: string; name: string | null }; recovery_left?: number; recovery?: string[]; passkey?: { id: string; name: string } }
export interface SignInStep { ask: "mail" | "app" | "passkey" | "setup"; /** The address of the account, masked. */ to: string; wait?: number; spent?: number; unsent?: boolean }
export type SignInAnswer = SignedIn | { step: SignInStep; recovery_left?: number };
export const signIn = (email: string, password: string) => send<SignInAnswer>("POST", "/api/auth/login", { email, password, client: "studio" });
export const giveCode = (code: { code: string } | { recovery: string }) => send<SignInAnswer>("POST", "/api/auth/step", code);
export const sendStepCode = () => send<{ wait: number }>("POST", "/api/auth/step/send", {});
/** The key of an authenticator app: as the QR code holds it, and to type. `at`: in a sign-in that asks for it, or in Settings. */
export interface AppKey { key: string; uri: string }
export const startApp = (at: "step" | "security") => send<AppKey>("POST", `/api/auth/${at}/app`, {});
export const confirmStepApp = (code: string) => send<SignedIn>("POST", "/api/auth/step/app/confirm", { code });
export const passkeyOptions = () => send<{ options: GetOptions }>("POST", "/api/auth/passkey/options", {}).then((r) => r.options);
export const signInWithPasskey = (credential: Credential) => send<SignedIn>("POST", "/api/auth/passkey", { credential });
/** Making one: signed in, or in a sign-in that asks for it, which it then ends. */
export const newPasskeyOptions = (at: "passkeys" | "step/passkey") => send<{ options: CreateOptions }>("POST", `/api/auth/${at}/options`, {}).then((r) => r.options);
export const addPasskey = <T = { passkey: { id: string; name: string } }>(at: "passkeys" | "step/passkey", credential: Credential) => send<T>("POST", `/api/auth/${at}`, { credential });

// ---------- Settings › Security (#544) ----------

export const fetchSecurity = () => get<SecurityState>("/api/auth/security");
/** Proving again that it is oneself; holds for `proved` seconds. */
export const prove = (by: { code: string } | { recovery: string } | { password: string } | { credential: Credential }) => send<{ proved: number }>("POST", "/api/auth/prove", by);
export const sendProofCode = () => send<{ wait: number }>("POST", "/api/auth/prove/send", {});
export const proofOptions = () => send<{ options: GetOptions }>("POST", "/api/auth/prove/passkey", {}).then((r) => r.options);
export const setMailCode = (on: boolean) => send<unknown>("PUT", "/api/auth/security/mail", { on });
export const confirmApp = (code: string) => send<{ recovery: string[] }>("POST", "/api/auth/security/app/confirm", { code }).then((r) => r.recovery);
export const removeApp = () => send<unknown>("DELETE", "/api/auth/security/app");
export const newRecoveryCodes = () => send<{ recovery: string[] }>("POST", "/api/auth/security/recovery", {}).then((r) => r.recovery);
export const renamePasskey = (id: string, name: string) => send<unknown>("PATCH", `/api/auth/passkeys/${id}`, { name });
export const removePasskey = (id: string) => send<unknown>("DELETE", `/api/auth/passkeys/${id}`);
/** The link the phone app opens in the browser: whom it signs in, and doing so. */
export const checkOpen = (token: string) => send<{ email: string }>("POST", "/api/auth/open/check", { token });
export const openWith = (token: string) => send<unknown>("POST", "/api/auth/open/use", { token });

/** What the pages before one is signed in offer (#749): registering, a new password by mail, Turnstile's site key, the privacy address. */
export interface SignInOptions { registration: boolean; reset: boolean; turnstile: string | null; privacy: string | null; /** The address passkeys work at (#544); null: none here. */ passkeys: string | null }
export const fetchSignInOptions = () => get<SignInOptions>("/api/auth/options");
/** A mail is on its way, whatever the address is: `wait` seconds until `sendAgain(again)` sends it once more. */
export interface MailSent { wait: number; again: string }
export const register = (v: { email: string; name: string; turnstile: string | null }) => send<MailSent>("POST", "/api/auth/register", v);
export const forgotPassword = (email: string, turnstile: string | null) => send<MailSent>("POST", "/api/auth/forgot", { email, turnstile });
/** `again`: what the form answered, or the token of a confirmation link. */
export const sendAgain = (again: string) => send<{ wait: number }>("POST", "/api/auth/again", { again });
/** What the link of a confirmation mail is: `open` until its password is set, which confirms the address (`confirmed`). */
export type ConfirmLink = { state: "open" | "confirmed" | "expired"; email: string } | { state: "used" } | { state: "unknown" };
export const checkConfirm = (token: string) => send<ConfirmLink>("POST", "/api/auth/confirm/check", { token });
export const confirmEmail = (token: string, password: string) => send<ConfirmLink>("POST", "/api/auth/confirm", { token, password });
/** Whose password the link of a mail sets; a 410 when it is old or used. */
export const checkReset = (token: string) => send<{ email: string }>("POST", "/api/auth/reset/check", { token });
export const resetPassword = (token: string, password: string) => send<unknown>("POST", "/api/auth/reset", { token, password });
export const signOut = () => fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).then(() => undefined);

export const fetchProjects = () => get<{ projects: Project[] }>("/api/projects").then((r) => r.projects);
/** A project's picture (#426): its URL, versioned by when it was set; null without one. */
export const projectPictureUrl = (p: Project) => (p.picture_at ? `/api/projects/${p.id}/picture?v=${encodeURIComponent(p.picture_at)}` : null);
export async function putProjectPicture(id: string, body: Blob): Promise<Project> {
  const res = await fetch(`/api/projects/${id}/picture`, { method: "PUT", credentials: "same-origin", headers: { "content-type": "application/octet-stream" }, body });
  const b = (await res.json().catch(() => ({}))) as { project?: Project; error?: string };
  if (!res.ok || !b.project) throw new ApiError(res.status, b.error ?? `Upload failed (${res.status})`);
  return b.project;
}
export const deleteProjectPicture = (id: string) => send<{ project: Project }>("DELETE", `/api/projects/${id}/picture`).then((r) => r.project);
/** Changes what is named and keeps the rest; a new project needs a name. */
export const putProject = (id: string, body: { name?: string; workspace_id?: string; live?: LiveUpdates; master?: string[]; extensions?: string[]; description?: string }) => send<{ project: Project }>("PUT", `/api/projects/${id}`, body).then((r) => r.project);
export const deleteProject = (id: string) => send<{ deleted: string }>("DELETE", `/api/projects/${id}`);

/** A file as the API gives it (docs/api.md). `body` and `refs` come with single-file answers and with lists that ask for them. */
export interface FileRec {
  id: string; project_id: string | null; home: boolean; type: string; name: string; container: string | null; internal_of: string | null; fixed: string | null;
  created_at: string; updated_at: string | null; created_by: string | null; deleted_at: string | null; lock: { by: string | null; until: string } | null;
  body_version: number; body?: Record<string, unknown>; refs?: FileRef[]; binned_with?: number;
  /** A sketch or a board: whether its picture and thumbnail are stored (it was saved in an editor; naming it is not that). */
  rendered?: boolean;
  /** When they were made. */
  rendered_at?: string;
  /** A script's last breakdown, null before the first. */
  breakdown?: string | null;
  /** A photo's facts; absent on any other file. */
  photo?: PhotoFacts;
  /** Property values by definition id (lists read with values=1, single files always). */
  values?: Record<string, unknown>;
}
export interface PhotoFacts {
  origin: "capture" | "import"; media_type: string; taken_at: string; width: number; height: number;
  /** The frame it was taken with (the camera's, a fact): frame values, a preset's factors copied with its name. */
  frame?: (FrameValues & { presetName?: string }) | null;
  /** The frames people put on it (docs/features/media.md, "Framing"); `taken_hidden`: the one above is not drawn among them. */
  frames: PhotoFrame[]; taken_hidden: boolean;
  /** Bytes of each stored image; null until it arrived. */
  stored: { thumbnail: number | null; preview: number | null; original: number | null };
  angle_of_view: { horizontal: number; vertical: number; source: "exif-35mm" | "exif-sensor" } | null;
  device_id: string | null;
}
export interface FileRef { kind: string; to: string; data: Record<string, unknown> | null; missing?: boolean }
export interface FileUse { id: string; type: string; name: string; internal_of: string | null; kind: string }

/** A root of files: a project, or the signed-in person's account home. */
export type Root = { project: string } | "home";
export const rootQuery = (r: Root) => (r === "home" ? "home=1" : `project_id=${r.project}`);
export const rootBody = (r: Root) => (r === "home" ? { home: true } : { project_id: r.project });

/** Every live file of a root, internal files too (each list shows them only inside their parent). */
export const fetchFiles = (r: Root) => get<{ files: FileRec[] }>(`/api/files?${rootQuery(r)}&body=1&refs=1&values=1&internal=1`).then((x) => x.files);
/** Property values of one file (null removes one) → the file's values after. */
export const putValues = (id: string, values: Record<string, unknown>) => send<{ values: Record<string, unknown> }>("PUT", `/api/files/${id}/properties`, { values }).then((x) => x.values);
/** The same values on many files (bulk edit). */
export const setValuesOn = (ids: string[], values: Record<string, unknown>) => send<unknown>("POST", "/api/properties/set", { ids, values });
/** One file as the root's list gives it: with its body, references and values. */
/** Every frame of a photo at once; whether the one it was taken with is hidden goes with them. */
export const putPhotoFrames = (id: string, b: { frames: readonly PhotoFrame[]; taken_hidden: boolean }) => send<{ file: FileRec }>("PUT", `/api/photos/${id}/frames`, b).then((x) => x.file);
export const fetchFile = (id: string) => get<{ file: FileRec }>(`/api/files/${id}`).then((x) => x.file);
export const fetchBin = (r: Root) => get<{ files: FileRec[] }>(`/api/files?${rootQuery(r)}&bin=1&values=1`).then((x) => x.files);
/** Make an internal file a file of its root (one-way): at the top level, or in a container. */
export const releaseFile = (id: string) => send<{ file: FileRec }>("POST", `/api/files/${id}/release`, {}).then((x) => x.file);
export const fetchUses = (id: string) => get<{ uses: FileUse[] }>(`/api/files/${id}/uses`).then((x) => x.uses);
export const putFile = (id: string, body: Record<string, unknown>) => send<{ file: FileRec }>("PUT", `/api/files/${id}`, body).then((x) => x.file);
export const createFile = (r: Root, id: string, body: Record<string, unknown>) => putFile(id, { ...rootBody(r), ...body });
/** What entries of a list carry in it (minutes, a state): changes these values of these entries and nothing else. */
export const setEntries = (id: string, changes: EntryChange[]) => send<{ file: FileRec; missing: string[] }>("POST", `/api/files/${id}/entries`, { changes });
export const moveFiles = (ids: string[], container: string | null) => send<unknown>("POST", "/api/files/move", { ids, container });
export const binFiles = (ids: string[]) => send<unknown>("POST", "/api/files/bin", { ids });
export const restoreFiles = (ids: string[]) => send<{ restored: string[]; to_top: string[] }>("POST", "/api/files/restore", { ids });
export const purgeFiles = (ids: string[]) => send<unknown>("POST", "/api/files/purge", { ids });
export const emptyBin = (r: Root) => send<{ purged: number }>("DELETE", `/api/bin?${rootQuery(r)}`);
/** Changes the content of a file (docs/api.md): what was done, in order, all or none; answers every file that is different now. `holder`: the edit lock it is changed under. */
export const changeContent = (id: string, ops: readonly ContentOp[], holder?: string) => request<{ files: FileRec[] }>(`/api/files/${id}/content`, { method: "POST", headers: { "content-type": "application/json", ...(holder ? { "x-lock-holder": holder } : {}) }, body: JSON.stringify({ ops }) }).then((x) => x.files);
/** A folder of a content as a folder of the project, with shortcuts; `keep`: the content keeps its own. */
export const contentToFolder = (id: string, body: { id: string; container: string | null; keep: boolean }, holder?: string) => request<{ file: FileRec; folders: number; shortcuts: number }>(`/api/files/${id}/to-folder`, { method: "POST", headers: { "content-type": "application/json", ...(holder ? { "x-lock-holder": holder } : {}) }, body: JSON.stringify(body) });
export const duplicateFile = (id: string, body: { id: string; name?: string; container?: string | null; /** For a folder of a content: whose content it is copied into. */ into?: string }, holder?: string) => request<{ file: FileRec }>(`/api/files/${id}/duplicate`, { method: "POST", headers: { "content-type": "application/json", ...(holder ? { "x-lock-holder": holder } : {}) }, body: JSON.stringify(body) }).then((x) => x.file);

/** A file of one's home into a project (#748): what would go along, and the copy itself. */
export const fetchCopyTo = (id: string, project?: string) => get<{ along: { id: string; type: string; name: string }[]; checkpoints: number; /** Properties whose values that project has no place for. */ left: string[] }>(`/api/files/${id}/copy-to${project ? `?project_id=${project}` : ""}`);
export const copyToProject = (id: string, body: { id: string; project_id: string; container?: string | null }) => send<{ file: FileRec }>("POST", `/api/files/${id}/copy-to`, body).then((x) => x.file);

export interface Workspace { id: string; name: string; role: WorkspaceRole; personal: boolean; member_count: number; project_count: number; /** Who is added reaches every project of it. */ new_members_all: boolean; created_at: string }
/** What a project says about an account: a role here, or no access. */
export type ProjectRole = "viewer" | "editor" | "admin" | "none";
interface Said { project_id: string; role: ProjectRole }
export interface Member { user_id: string; email: string; name: string | null; role: WorkspaceRole; created_at: string; /** Their role reaches every project, not only those they are added to. */ all_projects: boolean; /** Where projects say otherwise; for admins only. */ projects?: Said[] }
/** An account that is in single projects of a workspace only. */
export interface Outsider { user_id: string; email: string; name: string | null; projects: Said[] }
/** Somebody in a project (docs/api.md): `role` what they are here, null without access; `workspace_role` null or absent: not of its workspace. */
export interface ProjectMember { user_id: string; email: string; name: string | null; role: WorkspaceRole | null; workspace_role?: WorkspaceRole | null; project_role: ProjectRole | null }
export const fetchProjectMembers = (id: string) => get<{ members: ProjectMember[]; can_manage: boolean }>(`/api/projects/${id}/members`);
export const putProjectMember = (id: string, email: string, role: ProjectRole) => send<unknown>("POST", `/api/projects/${id}/members`, { email, role });
/** The project says nothing about them any more: the workspace's role again, or out. */
export const deleteProjectMember = (id: string, userId: string) => send<unknown>("DELETE", `/api/projects/${id}/members/${userId}`);
export const fetchWorkspaces = () => get<{ workspaces: Workspace[] }>("/api/workspaces").then((r) => r.workspaces);
export const putWorkspace = (id: string, change: { name?: string; new_members_all?: boolean }) => send<unknown>("PUT", `/api/workspaces/${id}`, change);
export const fetchMembers = (workspaceId: string) => get<{ members: Member[]; outside?: Outsider[] }>(`/api/workspaces/${workspaceId}/members`);
export const putMember = (workspaceId: string, email: string, role: Exclude<WorkspaceRole, "owner">, allProjects?: boolean) => send<unknown>("POST", `/api/workspaces/${workspaceId}/members`, { email, role, ...(allProjects === undefined ? {} : { all_projects: allProjects }) });
export const deleteMember = (workspaceId: string, userId: string) => send<unknown>("DELETE", `/api/workspaces/${workspaceId}/members/${userId}`);
/** 204 on success; a wrong current password is 403 (not 401, which would read as signed out). */
export const changePassword = (current: string, password: string) => send<unknown>("POST", "/api/auth/password", { current, password });

// ---------- Checkpoints (docs/features/script.md) ----------

/** A copy of a file's body to go back to. `name` empty: shown by its time; `auto`: set by the app before a roll back. */
export interface Checkpoint { id: string; name: string; auto: boolean; created_at: string; created_by: string | null; /** When it was broken down. */ broken_down: string | null; /** The last breakdown was made from it: it stays, the next is compared with it. */ last: boolean }
export const fetchCheckpoints = (id: string) => get<{ checkpoints: Checkpoint[] }>(`/api/files/${id}/checkpoints`).then((x) => x.checkpoints);
export const fetchCheckpoint = (id: string, checkpoint: string) => get<{ checkpoint: Checkpoint & { body: Record<string, unknown> } }>(`/api/files/${id}/checkpoints/${checkpoint}`).then((x) => x.checkpoint);
/** Sets one of the file as it is stored (`holder`: this window's lock), or names one that is there. */
export const putCheckpoint = (id: string, checkpoint: string, name?: string, holder?: string) =>
  request<{ checkpoint: Checkpoint }>(`/api/files/${id}/checkpoints/${checkpoint}`, { method: "PUT", headers: { "content-type": "application/json", ...(holder ? { "x-lock-holder": holder } : {}) }, body: JSON.stringify(name === undefined ? {} : { name }) }).then((x) => x.checkpoint);
export const deleteCheckpoint = (id: string, checkpoint: string) => send<unknown>("DELETE", `/api/files/${id}/checkpoints/${checkpoint}`);
/** Rolls the file back to one; `kept`: the checkpoint that holds what it was before, null when one did already. */
export const restoreCheckpoint = (id: string, checkpoint: string, holder: string) =>
  request<{ file: FileRec; kept: string | null }>(`/api/files/${id}/checkpoints/${checkpoint}/restore`, { method: "POST", headers: { "content-type": "application/json", "x-lock-holder": holder }, body: JSON.stringify({ id: crypto.randomUUID() }) });

/** A breakdown of a script (docs/features/script.md): the checkpoint it was made from (null: deleted since) and what it settled. */
export interface Breakdown { id: string; checkpoint: string | null; at: string; by: string | null; state: BreakdownState }
export const fetchBreakdown = (id: string) => get<{ breakdown: Breakdown | null }>(`/api/files/${id}/breakdown`).then((x) => x.breakdown);
/** Applies a reviewed plan, whole or not at all; 409 with `problems` when the project changed since. Safe to send again: the plan's id is done once. */
export const breakDown = (id: string, checkpoint: string, plan: BreakdownPlan) => send<{ breakdown: Breakdown }>("POST", `/api/files/${id}/checkpoints/${checkpoint}/breakdown`, plan).then((x) => x.breakdown);
export interface Problem { file: string; name: string; reason: string }
export const undoBreakdown = (id: string, breakdown: string) => send<{ breakdown: Breakdown | null; binned: number; restored: number; changed: number; left: number; kept: number }>("DELETE", `/api/files/${id}/breakdown/${breakdown}`);

// ---------- Sketches and the edit lock (docs/features/sketch.md) ----------

export interface Lock { by: string; until: string }
/** Takes or renews the edit lock for an editing window; null when someone else holds it (with who). */
export async function takeLock(id: string, holder: string, takeOver = false): Promise<{ ok: boolean; /** It was this window's until now, without a gap in which somebody else could edit. */ renewed: boolean; lock: Lock }> {
  try { return { ok: true, ...(await send<{ lock: Lock; renewed: boolean }>("POST", `/api/files/${id}/lock`, { holder, ...(takeOver ? { take_over: true } : {}) })) }; }
  catch (e) { if (e instanceof ApiError && e.status === 423) return { ok: false, renewed: false, lock: e.body.lock as Lock }; throw e; }
}
/** Lets go of the lock; sent with keepalive so it also goes out while the page closes. */
export const releaseLock = (id: string, holder: string) =>
  fetch(`/api/files/${id}/lock?holder=${encodeURIComponent(holder)}`, { method: "DELETE", credentials: "same-origin", keepalive: true }).then(() => undefined, () => undefined);
/** The locks this tab lets go of. */
export const locksLeft = new LocksLeft(releaseLock, { getItem: (k) => sessionStorage.getItem(k), setItem: (k, v) => sessionStorage.setItem(k, v), removeItem: (k) => sessionStorage.removeItem(k) }, { shown: () => pageShown(main) });
main?.addEventListener("pageshow", (e) => { if (e.persisted) locksLeft.back(); });
/** A save that holds the lock: the window's token goes along. */
export const putFileLocked = (id: string, body: Record<string, unknown>, holder: string) => {
  const json = JSON.stringify(body);
  return request<{ file: FileRec }>(`/api/files/${id}`, { method: "PUT", headers: { "content-type": "application/json", "x-lock-holder": holder }, body: json, ...lasting(json) }).then((x) => x.file);
};
/** The render or thumbnail of a file with a stored picture; `holder`: the lock this window has on it, else it must be free. */
export const putRender = (id: string, part: "render" | "thumbnail", image: Blob, holder: string) =>
  request<{ file: FileRec }>(`/api/files/${id}/render/${part}`, { method: "PUT", headers: { "content-type": image.type || "application/octet-stream", ...(holder ? { "x-lock-holder": holder } : {}) }, body: image }).then((x) => x.file);
/** Where the render or thumbnail of a sketch or a board is, versioned by the file's last change so a new one is fetched. */
export const renderUrl = (f: Pick<FileRec, "id" | "updated_at" | "created_at">, size: "render" | "thumbnail" = "render") => `/api/files/${f.id}/render?size=${size}&v=${encodeURIComponent(f.updated_at ?? f.created_at)}`;
