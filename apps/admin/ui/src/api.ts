/** The admin Worker's API (apps/admin/src/index.ts); same origin, behind its own Cloudflare Access app. */
import type { AccountStatus, RegistrationSettings, SignInSettings } from "@openclapper/model";

export interface Overview { users: number; blocked: number; waiting: number; active_30d: number; workspaces: number; projects: number; files: number; photos: number; bytes: number; unsized: number }
export interface AdminUser { id: string; email: string; name: string | null; status: AccountStatus; /** What it is given (packages/model, features.ts). */ features: string[]; created_at: string; /** When its address was confirmed, for one somebody registered. */ confirmed_at: string | null; no_password: boolean; second_factor: SecondFactor; sessions: number; last_seen: string | null; workspaces: number }
/** What an account has to sign in with besides its password (#544): its switch for the code by e-mail, an authenticator app, passkeys, recovery codes that are left. */
export interface SecondFactor { mail: boolean; app: boolean; passkeys: number; recovery: number }
export interface AdminWorkspace { id: string; name: string; kind: "personal" | "shared"; created_at: string; owner_email: string | null; members: number; projects: number; files: number; photos: number; bytes: number; unsized: number }

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, { ...init, credentials: "same-origin", headers: { accept: "application/json", ...(init.body ? { "content-type": "application/json" } : {}) } });
  // Access sends its login page when the session ran out: go through it again.
  if (res.redirected) { location.reload(); throw new ApiError(401, "signed out"); }
  const body = (await res.json().catch(() => null)) as ({ error?: string } & T) | null;
  if (!res.ok) throw new ApiError(res.status, body?.error ?? `The server answered with an error (${res.status})`);
  return body as T;
}
const send = <T,>(method: string, path: string, body?: unknown) => request<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

/** The operator and which instance this board runs on ("" for production, "staging"…). */
export const whoami = () => request<{ email: string; instance?: string }>("/api/whoami").then((r) => ({ email: r.email, instance: r.instance ?? "" }));
export const fetchOverview = () => request<{ overview: Overview }>("/api/overview").then((r) => r.overview);
export const fetchUsers = () => request<{ users: AdminUser[] }>("/api/users").then((r) => r.users);
export const fetchWorkspaces = () => request<{ workspaces: AdminWorkspace[] }>("/api/workspaces").then((r) => r.workspaces);
export const createUser = (email: string, name: string | null) => send<{ user: { id: string; email: string }; password: string }>("POST", "/api/users", { email, name });
export const patchUser = (id: string, patch: { email?: string; name?: string | null; status?: "active" | "blocked"; features?: string[] }) => send<unknown>("PATCH", `/api/users/${id}`, patch);
export const resetPassword = (id: string) => send<{ password: string }>("POST", `/api/users/${id}/password`).then((r) => r.password);
export const deleteUser = (id: string) => send<unknown>("DELETE", `/api/users/${id}`);

// ---------- Registration (#749) ----------
export type MailResult = "sent" | "failed" | "none";
export const approveUser = (id: string) => send<{ mail: MailResult }>("POST", `/api/users/${id}/approve`, {}).then((r) => r.mail);
/** `mail`: tell them, without a reason. */
export const rejectUser = (id: string, mail: boolean) => send<{ mail: MailResult }>("POST", `/api/users/${id}/reject`, { mail }).then((r) => r.mail);
/** The operator's settings for it, and what the environment gives: the sender of mails (null: none can be sent) with what is missing, Turnstile. */
export interface Settings { registration: RegistrationSettings; sign_in: SignInSettings; /** The address passkeys are made for (null: none), and the phone app's packages with how many certificates are named. */ passkeys: { host: string | null; packages: string[]; certificates: number }; mail: { from: string | null; missing: string[] }; turnstile: boolean }
export const fetchSettings = () => request<Settings>("/api/settings");
export const putRegistration = (patch: Partial<RegistrationSettings>) => send<unknown>("PUT", "/api/settings", { registration: patch });
export const putSignIn = (sign_in: SignInSettings) => send<{ signed_out: number }>("PUT", "/api/settings", { sign_in }).then((r) => r.signed_out);
/** Removes everything but the password, and ends every session. */
export const resetSecondFactor = (id: string) => send<{ mail: MailResult }>("POST", `/api/users/${id}/second-factor`, {}).then((r) => r.mail);
export const sendTestMail = () => send<unknown>("POST", "/api/mail/test", {});

// ---------- The audit trail (#224) ----------
export interface AuditEntry { id: string; at: string; operator_email: string; action: string; target_user_id: string | null; target_email: string | null; detail: Record<string, unknown> }
export const fetchAudit = (cursor: { before: string; before_id: string } | null) =>
  request<{ entries: AuditEntry[]; next: { before: string; before_id: string } | null }>(`/api/audit${cursor ? `?before=${encodeURIComponent(cursor.before)}&before_id=${cursor.before_id}` : ""}`);

// ---------- Storage monitoring (epic #67) ----------
export interface Mark { bytes: number; label: string }
export interface StorageDay { day: string; total_bytes: number; total_objects: number; workspaces: { workspace_id: string; bytes: number; objects: number; unsized: number }[] }
export interface StorageReport {
  total: { bytes: number; objects: number; day: string } | null;
  workspaces: { id: string; name: string; kind: "personal" | "shared"; owner_email: string | null; photos: number; bytes: number; unsized: number }[];
  days: StorageDay[];
  marks: Mark[];
  crossed: Mark[];
}
export const fetchStorage = (days: number) => request<StorageReport>(`/api/storage?days=${days}`);
export const putMarks = (marks: Mark[]) => send<{ storage_marks: Mark[] }>("PUT", "/api/settings", { storage_marks: marks }).then((r) => r.storage_marks);

// ---------- The optional Cloudflare overlay (#217) ----------
export interface Dataset<T> { data: T | null; error: string | null }
export interface CfOverlay {
  configured: true; fetched_at: string; cached: boolean; days: number;
  r2: Dataset<{ buckets: { name: string; bytes: number; metadata_bytes: number; objects: number; app: boolean }[]; total_bytes: number; series: { day: string; value: number }[] }>;
  r2_ops: Dataset<{ class_a: number; class_b: number; by_action: { action: string; requests: number }[] }>;
  worker: Dataset<{ requests: number; errors: number; subrequests: number; cpu_p50_us: number | null; cpu_p99_us: number | null; series: { day: string; requests: number; errors: number }[] }>;
  d1: Dataset<{ rows_read: number; rows_written: number; read_queries: number; write_queries: number; series: { day: string; rows_read: number; rows_written: number }[] }>;
  history: { day: string; metric: string; value: number }[];
}
export const fetchCloudflare = (days: number) => request<CfOverlay | { configured: false }>(`/api/cloudflare?days=${days}`);
