import type { Root } from "./place";
import { useSyncExternalStore } from "react";
import { File, UploadType } from "expo-file-system";
import { getSession, getToken, onAuthChange, setSession } from "./auth";
import { API_URL, isConfigured } from "./config";
import { log } from "./log";
import { checkServer, isBlocked, isOfflineMode, isOnline, isCut, markOnline, onCut, onOnlineChange, wire } from "./net";
import { pictureVersion, type Drawn } from "./media/renders";
import { isWebPage as isPage } from "./reach";
import type { ContentOp, CaptureFrame, EntryChange, PhotoFrame, SecurityState } from "@openclapper/model";

/**
 * The phone's client of the Worker (docs/api.md): sign-in, projects, files, photos, devices. Every
 * request carries the session as a bearer token; a 401 ends the session on the phone (the app then
 * shows the sign-in gate, nothing queued is lost).
 */
export class ApiError extends Error {
  constructor(public status: number, message: string, public body: unknown = null) {
    super(message);
  }
}

/** The session token as a bearer header (every request, images included). */
export function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}`, ...extra } : { ...extra };
}

const isWebPage = (res: Response) => isPage({ redirected: res.redirected, url: res.url, type: res.headers.get("content-type") }, API_URL);
const WEB_PAGE = "the server answered with a web page (a Wi-Fi login?)";

/** Whether a request may be made at all: configured, signed in, not in offline mode, the server on the app's release. */
const mayCall = () => isConfigured && !isOfflineMode() && !isBlocked() && !!getToken();
/** Whether the server can be asked now: a request may be made, and it answered the last time (net.ts keeps asking). */
export const canCall = () => mayCall() && isOnline();
/** The same, asking the server first where it did not answer the last time: for what a person starts, like pulling down to load again. */
export const reach = async (): Promise<boolean> => mayCall() && (isOnline() || (await checkServer()));
const onReachChange = (cb: () => void) => { const net = onOnlineChange(cb), auth = onAuthChange(cb); return () => { net(); auth(); }; };
/** `canCall` for a component: a control that needs a connection follows it. */
export const useCanCall = (): boolean => useSyncExternalStore(onReachChange, canCall);

/** A socket to the server. React Native's takes headers: the session goes as it does for every call. */
export function socket(path: string): WebSocket {
  const s = new (WebSocket as unknown as new (url: string, protocols: string[] | null, opts: { headers: Record<string, string> }) => WebSocket)(`${API_URL.replace(/^http/, "ws")}${path}`, null, { headers: authHeaders() });
  if (isCut()) s.close();
  s.addEventListener("close", onCut(() => s.close()));
  return s;
}

/** How long a request may go unanswered before the server is asked whether it is there. */
const WATCH_MS = 10_000;
/** On a dead network a request can hang for minutes: one that takes long goes on only while the server answers a question beside it. */
async function watched<T>(request: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const stop = new AbortController(), watch = setInterval(() => void checkServer().then((there) => { if (!there) stop.abort(); }), WATCH_MS);
  try { return await wire(request, stop); } finally { clearInterval(watch); }
}

/** Why the server ended the session, from the body of its 401 (docs/api.md). */
function endedBy(text: string): unknown { try { return (JSON.parse(text) as { reason?: unknown } | null)?.reason; } catch { return null; } }
/** One request; `body` is sent as JSON. */
export async function call<T>(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  if (!isConfigured) throw new ApiError(0, "this build has no server");
  if (isOfflineMode()) throw new ApiError(0, "offline mode is on");
  if (!getToken()) throw new ApiError(401, "not signed in");
  const started = Date.now();
  const method = init.method ?? "GET";
  const headers = authHeaders({ ...(init.body === undefined ? {} : { "content-type": "application/json" }), ...init.headers });
  let res: Response, text: string;
  try {
    [res, text] = await watched(async (signal) => { const r = await fetch(`${API_URL}${path}`, { method, headers, signal, body: init.body === undefined ? undefined : JSON.stringify(init.body) }); return [r, await r.text()] as const; });
  } catch (err) {
    log("warn", "api network error", { method, path, ms: Date.now() - started, error: err });
    markOnline(false);
    throw err;
  }
  markOnline(!isWebPage(res));
  log(res.ok ? "debug" : "warn", "api", { method, path, status: res.status, ms: Date.now() - started });
  if (res.status === 401 && !isWebPage(res)) {
    setSession(null, endedBy(text));
    throw new ApiError(401, "session expired, please sign in again");
  }
  if (isWebPage(res)) throw new ApiError(0, WEB_PAGE);
  let body: unknown = null;
  try { body = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!res.ok) throw new ApiError(res.status, (body as { error?: string } | null)?.error ?? `the server answered with an error (${res.status})`, body);
  return body as T;
}

/** A rejection by the server (4xx but not 401/408/429): sending it again unchanged will not help. */
export const isRejection = (e: unknown) => e instanceof ApiError && e.status >= 400 && e.status < 500 && ![401, 408, 429].includes(e.status);

// ---------- Sign-in ----------

/** Sign in with email and password. Not through call(): there is no session yet, and a 401 here is a wrong password. */
export function signIn(email: string, password: string): Promise<SignInAnswer> {
  return before<SignInAnswer>("login", { email, password, client: "mobile" });
}
/** One of the sign-in's own requests, before there is a session. */
async function before<T>(path: string, body: object): Promise<T> {
  if (!isConfigured) throw new ApiError(0, "this build has no server");
  const res = await wire((signal) => fetch(`${API_URL}/api/auth/${path}`, { signal, method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) }));
  if (isWebPage(res)) throw new ApiError(0, WEB_PAGE);
  const got = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !got) throw new ApiError(res.status, got?.error ?? `the server answered with an error (${res.status})`, got);
  markOnline(true);
  return got;
}
/** Signed in, or the step that comes first (#544): a code, a passkey, or setting a factor up. Its `token` is good for that step only, and is kept nowhere. */
export interface SignedIn { token: string; user: { id: string; email: string }; recovery_left?: number; passkey?: { id: string; name: string } }
export interface SignInStep { ask: "mail" | "app" | "passkey" | "setup"; to: string; token: string; wait?: number; spent?: number; unsent?: boolean }
export type SignInAnswer = SignedIn | { step: SignInStep };
export const giveCode = (step: string, code: { code: string } | { recovery: string }) => before<SignInAnswer>("step", { step, ...code });
export const sendStepCode = (step: string) => before<{ wait: number }>("step/send", { step });
/** What Android is asked with for a passkey, in WebAuthn's JSON; its answer goes to the server as it is. */
export interface PasskeyOptions { options: { rpId: string } }
export const passkeyOptions = () => before<PasskeyOptions>("passkey/options", { client: "mobile" }).then((r) => r.options);
export const signInWithPasskey = (credential: unknown) => before<SignedIn>("passkey", { client: "mobile", credential });
export const setupPasskeyOptions = (step: string) => before<{ options: object }>("step/passkey/options", { step }).then((r) => r.options);
export const setupPasskey = (step: string, credential: unknown, name: string) => before<SignedIn>("step/passkey", { step, credential, name });
/** Keeps the session: from here on the phone is signed in. */
export function keepSession(is: SignedIn) {
  log("info", "signed in", { email: is.user.email });
  setSession({ token: is.token, email: is.user.email, userId: is.user.id });
}

/** Whether one can register at this installation and get a new password by mail (#749): both are pages of the Studio, in the browser; and whether it has passkeys for this app (#544). */
export interface SignInOptions { registration: boolean; reset: boolean; phone_passkeys: boolean }
export async function signInOptions(): Promise<SignInOptions> {
  if (!isConfigured) throw new ApiError(0, "this build has no server");
  const res = await wire((signal) => fetch(`${API_URL}/api/auth/options`, { signal, headers: { accept: "application/json" } }));
  if (!res.ok || isWebPage(res)) throw new ApiError(res.ok ? 0 : res.status, `no sign-in options (${res.status})`);
  return (await res.json()) as SignInOptions;
}

/** Changes the password; every other session of the account ends, this one stays. A wrong current password is a 403. */
export const changePassword = (current: string, password: string) => call<null>("/api/auth/password", { method: "POST", body: { current, password } });

/** Settings › Account › Security (#544): what is asked after the password, the passkeys, and the ways to prove it again. */
export const security = () => call<SecurityState>("/api/auth/security");
export const prove = (by: { code: string } | { recovery: string } | { password: string } | { credential: unknown }) => call<{ proved: number }>("/api/auth/prove", { method: "POST", body: by });
export const sendProofCode = () => call<{ wait: number }>("/api/auth/prove/send", { method: "POST", body: {} });
export const proofOptions = () => call<{ options: object }>("/api/auth/prove/passkey", { method: "POST", body: {} }).then((r) => r.options);
export const newPasskeyOptions = () => call<{ options: object }>("/api/auth/passkeys/options", { method: "POST", body: {} }).then((r) => r.options);
export const addPasskey = (credential: unknown, name: string) => call<{ passkey: { id: string; name: string } }>("/api/auth/passkeys", { method: "POST", body: { credential, name } }).then((r) => r.passkey);
export const renamePasskey = (id: string, name: string) => call<null>(`/api/auth/passkeys/${id}`, { method: "PATCH", body: { name } });
export const removePasskey = (id: string) => call<null>(`/api/auth/passkeys/${id}`, { method: "DELETE" });
/** The address that opens the Studio in this device's browser signed in as the same account, once and within a minute. */
export const openInBrowser = () => call<{ token: string }>("/api/auth/open", { method: "POST", body: {} }).then((r) => `${API_URL}/#/open/${r.token}`);

/** Ends the session on the server (best effort: offline, the token just stays unused) and on the phone. */
export async function signOut(): Promise<void> {
  const session = getSession();
  setSession(null);
  if (session && isConfigured) await wire((signal) => fetch(`${API_URL}/api/auth/logout`, { signal, method: "POST", headers: { Authorization: `Bearer ${session.token}` } })).catch(() => {});
}

export interface Me { user: { id: string; email: string; name: string }; /** What the account was given (#748; docs/features/accounts.md, "Features"). */ features?: string[]; workspaces: { id: string; name: string; role: string; personal: boolean }[] }
export const me = () => call<Me>("/api/me");

// ---------- Projects ----------

export interface Project { id: string; name: string; workspace_id: string; created_at: string; updated_at: string; file_count: number; extensions?: string[]; role?: string }
export const listProjects = () => call<{ projects: Project[] }>("/api/projects").then((r) => r.projects);
/** A new project (or a rename). A name taken in the workspace is a 409 with `existing_id`. */
export const putProject = (id: string, name: string) => call<{ project: Project }>(`/api/projects/${id}`, { method: "PUT", body: { name } });

// ---------- Files ----------

/** A photo's facts as file answers carry them (docs/api.md, Files). */
export interface PhotoFacts {
  origin: "capture" | "import"; media_type: string | null; taken_at: string | null; width: number; height: number;
  stored: { thumbnail: number | null; preview: number | null; original: number | null };
  angle_of_view: { horizontal: number; vertical: number; source: string } | null; device_id: string | null;
  /** The frame it was taken with (a fact), and the frames people put on it (docs/features/media.md, "Framing"); absent in a copy from before. */
  frame?: CaptureFrame | null; frames?: PhotoFrame[]; taken_hidden?: boolean;
  /** The camera and the lens as the photo reports them. */
  readout?: Record<string, string> | null;
}
export interface FileRec {
  id: string; project_id: string | null; type: string; name: string; container: string | null; internal_of: string | null; fixed: string | null;
  created_at: string; updated_at: string; created_by: string | null; deleted_at: string | null;
  body_version: number; body?: Record<string, unknown>; photo?: PhotoFacts;
  /** A sketch or a board: whether its picture is stored (it was saved in an editor; naming it is not that). */
  rendered?: boolean;
  /** When that picture was made: its version. */
  rendered_at?: string;
  /** Property values by definition id (lists read with values=1, single files always). */
  values?: Record<string, unknown>;
  /** The file's references (single files always). */
  refs?: { kind: string; to: string; data: Record<string, unknown> | null; missing?: boolean }[];
  /** Who edits it now (a shot, a sketch), and until when that holds without a renewal. */
  lock?: { by: string | null; until: string } | null;
  /** Made on this phone, and the server does not have it yet (outbox/outbox.ts). */
  unsent?: boolean;
}
export type { Root };
export const rootQuery = (r: Root) => ("home" in r ? "home=1" : `project_id=${encodeURIComponent(r.project_id)}`);

/** The live files of a root, every page of them. */
export async function listFiles(root: Root, q: { type?: string; container?: string; body?: boolean; values?: boolean; refs?: boolean; internal?: boolean } = {}): Promise<FileRec[]> {
  const out: FileRec[] = [];
  for (let offset = 0; ; ) {
    const params = [rootQuery(root), q.type && `type=${q.type}`, q.container && `container=${q.container}`, q.body && "body=1", q.values && "values=1", q.refs && "refs=1", q.internal && "internal=1", "limit=2000", `offset=${offset}`].filter(Boolean).join("&");
    const page = await call<{ files: FileRec[]; more: boolean }>(`/api/files?${params}`);
    out.push(...page.files);
    if (!page.more || !page.files.length) return out;
    offset += page.files.length;
  }
}
export const getFile = (id: string) => call<{ file: FileRec }>(`/api/files/${id}`).then((r) => r.file);
export const putFile = (id: string, f: Partial<Pick<FileRec, "name" | "container" | "body" | "internal_of">> & { type: string; refs?: { kind: string; to: string; data?: Record<string, unknown> | null }[] } & ({ project_id: string } | { home: true })) =>
  call<{ file: FileRec }>(`/api/files/${id}`, { method: "PUT", body: f }).then((r) => r.file);
/** A save under an edit lock this client holds (docs/api.md, "the edit lock"): the holder goes along. */
export const putLockedFile = (id: string, holder: string, f: Parameters<typeof putFile>[1]) =>
  call<{ file: FileRec }>(`/api/files/${id}`, { method: "PUT", body: f, headers: { "x-lock-holder": holder } }).then((r) => r.file);
/** Take or renew a lockable file's edit lock (it holds 60 s); 423 with the lock when someone else holds it. */
export const lockFile = (id: string, holder: string) => call<{ lock: { by: string | null; until: string } }>(`/api/files/${id}/lock`, { method: "POST", body: { holder } }).then((r) => r.lock);
export const unlockFile = (id: string, holder: string) => call<unknown>(`/api/files/${id}/lock?holder=${encodeURIComponent(holder)}`, { method: "DELETE" });
/** What entries of a list carry in it (minutes, a state): changes these values of these entries and nothing else. `missing`: entries that are not in the list any more. */
export const setEntries = (id: string, changes: EntryChange[]) => call<{ file: FileRec; missing: string[] }>(`/api/files/${id}/entries`, { method: "POST", body: { changes } });
/** Changes the content of a file (docs/api.md, "The content of a file"): what was done, in order; answers every file that is different now. */
export const changeContent = (id: string, ops: readonly ContentOp[], holder?: string) => call<{ files: FileRec[] }>(`/api/files/${id}/content`, { method: "POST", body: { ops }, ...(holder ? { headers: { "x-lock-holder": holder } } : {}) }).then((r) => r.files);
export const restoreFiles = (ids: string[]) => call<unknown>("/api/files/restore", { method: "POST", body: { ids } });
export const moveFiles = (ids: string[], container: string | null) => call<unknown>("/api/files/move", { method: "POST", body: { ids, container } });
/** Property values of one file (null removes one) → the file's values after, and when that was. */
export const putValues = (id: string, values: Record<string, unknown>) => call<{ values: Record<string, unknown>; updated_at: string }>(`/api/files/${id}/properties`, { method: "PUT", body: { values } });
/** Deletes files of the recycle bin for good. */
export const purgeFiles = (ids: string[]) => call<unknown>("/api/files/purge", { method: "POST", body: { ids } });
export const binFiles = (ids: string[]) => call<unknown>("/api/files/bin", { method: "POST", body: { ids } });

// ---------- Photos ----------

export type ImageSize = "thumbnail" | "preview" | "original";
export interface PhotoMeta {
  project_id?: string; /** Into the account's home instead (#748). */ home?: true; origin: "capture" | "import"; media_type?: string; taken_at?: string; width: number; height: number;
  name?: string; container?: string | null; exif?: Record<string, unknown>; readout?: Record<string, string>; device_id?: string | null;
  /** The frame on the screen when it was taken (a fact of the photo). */
  frame?: Record<string, unknown>;
}
/** What is known about a photo; idempotent (sent again, nothing changes). */
export const putPhoto = (id: string, meta: PhotoMeta) => call<{ file: FileRec }>(`/api/photos/${id}`, { method: "PUT", body: meta }).then((r) => r.file);
/**
 * One of a photo's images, a file on the phone sent as it is by the native uploader (streamed from
 * disk, also for a large original); stored once, a second upload answers `already`. Answers as call().
 */
export async function putPhotoPart(id: string, part: ImageSize, file: File, type: string): Promise<void> {
  if (!isConfigured) throw new ApiError(0, "this build has no server");
  if (isOfflineMode()) throw new ApiError(0, "offline mode is on");
  if (!getToken()) throw new ApiError(401, "not signed in");
  const path = `/api/photos/${id}/${part}`;
  const started = Date.now();
  let res: { status: number; body: string };
  try {
    res = await watched((signal) => file.upload(`${API_URL}${path}`, { httpMethod: "PUT", uploadType: UploadType.BINARY_CONTENT, headers: authHeaders({ "content-type": type }), signal }));
  } catch (err) {
    log("warn", "upload network error", { path, ms: Date.now() - started, error: err });
    markOnline(false);
    throw err;
  }
  markOnline(true);
  log(res.status < 400 ? "debug" : "warn", "upload", { path, status: res.status, ms: Date.now() - started, bytes: file.size });
  if (res.status === 401) { setSession(null, endedBy(res.body)); throw new ApiError(401, "session expired, please sign in again"); }
  if (res.status >= 400) {
    let msg = `the server answered with an error (${res.status})`;
    try { msg = (JSON.parse(res.body) as { error?: string }).error ?? msg; } catch { /* not JSON */ }
    throw new ApiError(res.status, msg);
  }
}
/** A sketch's or a board's render or thumbnail, versioned by when it was made; load it with `authHeaders()`. */
export const sketchImageUrl = (f: Drawn, size: "render" | "thumbnail" = "thumbnail") => `${API_URL}/api/files/${f.id}/render?size=${size}&v=${encodeURIComponent(pictureVersion(f))}`;
/** The address that opens a page of the Studio in a web view, signed in with this session (GET /api/web). */
export const webUrl = (path: string) => `${API_URL}/api/web?to=${encodeURIComponent(path)}`;
/** Where an image of a photo is; load it with `authHeaders()`. */
export const imageUrl = (id: string, size: ImageSize = "preview") => `${API_URL}/api/photos/${id}/image?size=${size}`;

// ---------- Devices ----------

export interface DeviceReport {
  fingerprint: string; kind: "phone" | "tablet"; make: string; model: string;
  lenses: { id: string; name: string; focal35: number | null; zoom: number | null }[];
  screen: { portrait: { w: number; h: number }; landscape: { w: number; h: number } } | null; app: string;
  camera?: { portrait: { w: number; h: number }; landscape: { w: number; h: number } };
}
export const registerDevice = (r: DeviceReport) => call<{ file: FileRec }>("/api/devices/register", { method: "POST", body: r }).then((x) => x.file);
