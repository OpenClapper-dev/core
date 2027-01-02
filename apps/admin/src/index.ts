/**
 * OpenClapper admin plane (epic #107, issue #116). Its own hostname behind its own Cloudflare Access
 * application: operators sign in there (with whatever the Access policy asks, 2FA included) and are
 * not app users. It reads across all workspaces and manages accounts: it makes them, and where the
 * installation has registration on it decides on those people made themselves (#749). Same D1 as the app, whose migrations it never runs.
 */
import {
  AccessError, appUrl, assertEnum, assertNumber, assertString, assertUuid, BUILD, countersOf, hashPassword, HttpError, json, mailMissing, mails, phoneApp, post, postOf, readObject, Router, targetIterations, verifyAccessJwt, type Mail, type MailEnv, type PhoneEnv,
} from "@openclapper/service-kit";
import { isFeature, isStricter, readFeatures, readRegistration, readSignIn, REGISTRATION_KEY, registrationProblem, SIGN_IN_KEY, signInProblem, type AccountStatus, type RegistrationSettings, type SignInSettings } from "@openclapper/model";
import { auditEntry, listAudit, mailFailed, type AuditAction } from "./audit.ts";
import { configured, MAX_DAYS, overlay, snapshotCloudflare } from "./cloudflare.ts";
import { marksStatement, parseMarks, readMarks, settingStatement, storageReport } from "./storage.ts";

/** Mail is optional (packages/service-kit, mail.ts): without it registration cannot be switched on. */
export interface Env extends MailEnv, PhoneEnv {
  DB: D1Database;
  SHOTS_BUCKET: R2Bucket;
  ACCESS_TEAM_DOMAIN: string;
  ACCESS_AUD: string;
  PBKDF2_ITERATIONS?: string;
  /** Which instance this is when it is not production ("staging"): shown in the board's header. */
  INSTANCE_LABEL?: string;
  /**
   * Local development only (gitignored `.dev.vars`): no Access in front, every request is `admin@localhost`.
   * Honoured only for requests to localhost / 127.0.0.1, so a var set by mistake on a deployment opens nothing.
   */
  ADMIN_DEV_BYPASS?: string;
  /** The Cloudflare overlay (cloudflare.ts): off unless both the account and the read-only token are set. */
  CLOUDFLARE_ACCOUNT_ID?: string;
  CF_ANALYTICS_TOKEN?: string;
  /** Which script and bucket are this instance's, to filter and mark them in the overlay. */
  APP_WORKER_NAME?: string;
  R2_BUCKET?: string;
  /** Set when the app has both keys of Turnstile: shown, used by the app alone. */
  TURNSTILE_SITE_KEY?: string;
}

interface Ctx {
  env: Env;
  request: Request;
  url: URL;
  /** The operator, from the Access JWT. */
  admin: string;
}

/**
 * Every change an operator makes: a row in admin_audit (audit.ts) for the batch of the change, and a
 * line in the Worker log (observability).
 */
function audit(ctx: Ctx, action: AuditAction, target: { userId?: string | null; email?: string | null }, detail: Record<string, unknown> = {}, only: { id?: string; when?: string } = {}): D1PreparedStatement {
  console.log(JSON.stringify({ audit: action, by: ctx.admin, user: target.userId ?? undefined, ...detail }));
  return auditEntry(ctx.env.DB, ctx.admin, action, target, detail, only);
}
/** The mail about a decision, after it was made: whether it went is in the answer and in the decision's row of the audit trail. */
async function tell(ctx: Ctx, entry: string, mail: Mail | null): Promise<Response> {
  const by = postOf(ctx.env, ctx.url.hostname);
  if (!mail || !by) return json({ mail: "none" });
  if (await post(by, mail)) return json({ mail: "sent" });
  await mailFailed(ctx.env.DB, entry).run();
  return json({ mail: "failed" });
}

interface Account { email: string; name: string | null; status: AccountStatus }
async function account(env: Env, id: string): Promise<Account> {
  const u = await env.DB.prepare("SELECT email, name, status FROM users WHERE id = ?1").bind(id).first<Account>();
  if (!u) throw new HttpError(404, "user not found");
  return u;
}
/** An account somebody registered and that is not approved is only approved, rejected or deleted: nothing else may make it one that signs in. */
function assertDecided(u: Account) {
  if (u.status !== "active" && u.status !== "blocked") throw new HttpError(409, `this account is ${u.status}: approve it first`);
}
/** SQL: the links of the mails to an account that set a password or confirm an address. */
const endLinks = (env: Env, id: string) => env.DB.prepare("DELETE FROM auth_tokens WHERE user_id = ?1").bind(id);
/** SQL: every session of an account, and every sign-in that is under way. `why`: what its clients are told when they ask again. */
const endSessions = (env: Env, id: string, why?: "reset") => [
  ...(why ? [env.DB.prepare("INSERT OR REPLACE INTO ended_sessions (id, reason, ended_at) SELECT id, ?2, ?3 FROM sessions WHERE user_id = ?1").bind(id, why, new Date().toISOString())] : []),
  env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1").bind(id), env.DB.prepare("DELETE FROM signin_steps WHERE user_id = ?1").bind(id),
];

/** SQL: what was counted against an account (wrong codes, mails with a code), so that it waits for nothing after a reset. */
const forgetCounters = async (env: Env, id: string) => env.DB.prepare("DELETE FROM rate_limits WHERE key IN (SELECT value FROM json_each(?1))").bind(await countersOf(id));

/** Readable once, typed once: 4 groups of 4 from letters and digits that are hard to confuse. */
function tempPassword(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
  return chars.match(/.{4}/g)!.join("-");
}

const router = new Router<Ctx>();

// The local bypass is a development instance, whatever was built: the board then shows the development mark and icon.
router.on("GET", "/api/whoami", async ({ admin, env }) => json({ email: admin, ...BUILD, instance: env.INSTANCE_LABEL ?? (admin === LOCAL_OPERATOR ? "development" : "") }));

router.on("GET", "/api/overview", async ({ env }) => {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const row = await env.DB.prepare(
    `SELECT (SELECT count(*) FROM users) AS users,
       (SELECT count(*) FROM users WHERE status = 'blocked') AS blocked,
       (SELECT count(*) FROM users WHERE status = 'pending') AS waiting,
       (SELECT count(DISTINCT user_id) FROM sessions WHERE last_used_at > ?1) AS active_30d,
       (SELECT count(*) FROM workspaces) AS workspaces,
       (SELECT count(*) FROM projects) AS projects,
       (SELECT count(*) FROM files f WHERE f.deleted_at IS NULL AND f.fixed IS NULL AND f.internal_of IS NULL) AS files,
       (SELECT count(*) FROM files f WHERE f.type = 'photo' AND f.deleted_at IS NULL) AS photos,
       (SELECT coalesce(sum(b), 0) FROM (SELECT max(coalesce(original_bytes, 0) + coalesce(preview_bytes, 0) + coalesce(thumbnail_bytes, 0)) AS b FROM photos GROUP BY object_id)) AS bytes,
       0 AS unsized`,
  ).bind(since).first();
  return json({ overview: row });
});

router.on("GET", "/api/users", async ({ env }) => {
  const { results } = await env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.status, u.features, u.created_at, u.confirmed_at, u.password_hash = '!' AS no_password,
       (SELECT count(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > ?1) AS sessions,
       (SELECT max(s.last_used_at) FROM sessions s WHERE s.user_id = u.id) AS last_seen,
       (SELECT count(*) FROM workspace_members m WHERE m.user_id = u.id) AS workspaces,
       u.mail_code, (SELECT count(*) FROM authenticators a WHERE a.user_id = u.id) AS app, (SELECT count(*) FROM passkeys p WHERE p.user_id = u.id) AS passkeys,
       (SELECT count(*) FROM recovery_codes r WHERE r.user_id = u.id AND r.used_at IS NULL) AS recovery
     FROM users u ORDER BY u.created_at`,
  ).bind(new Date().toISOString()).all<{ no_password: number; features: string; mail_code: number; app: number; passkeys: number; recovery: number }>();
  return json({ users: results.map(({ mail_code, app, passkeys, recovery, ...u }) => ({ ...u, no_password: u.no_password === 1, features: readFeatures(u.features), second_factor: { mail: mail_code === 1, app: app > 0, passkeys, recovery } })) });
});

/** Loose on purpose: the address is first a sign-in name; one that no mail reaches only has no "Forgot password?". */
const EMAIL = /^[^\s@]+@[^\s@]+$/;

/** A new account with its personal workspace: JSON { email, name? }. The temporary password comes back once. */
router.on("POST", "/api/users", async (ctx) => {
  const { env, request } = ctx;
  const b = await readObject(request);
  const email = assertString(b.email, "email", 320);
  if (!EMAIL.test(email)) throw new HttpError(400, "email is not an email address");
  const name = b.name === undefined || b.name === null || b.name === "" ? null : assertString(b.name, "name", 80);
  const there = await env.DB.prepare("SELECT status FROM users WHERE email = ?1 COLLATE NOCASE").bind(email).first<{ status: AccountStatus }>();
  if (there) throw new HttpError(409, there.status === "active" || there.status === "blocked" ? "an account with this email exists" : `somebody registered with this email (${there.status}): ${there.status === "unconfirmed" ? "delete" : "approve or delete"} that account first`);
  const id = crypto.randomUUID();
  const ws = crypto.randomUUID();
  const password = tempPassword();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO users (id, email, name, password_hash) VALUES (?1, ?2, ?3, ?4)").bind(id, email, name, await hashPassword(password, targetIterations(env))),
    env.DB.prepare("INSERT INTO workspaces (id, name, owner_user_id, kind) VALUES (?1, 'Personal', ?2, 'personal')").bind(ws, id),
    env.DB.prepare("INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (?1, ?2, 'owner')").bind(ws, id),
    audit(ctx, "user.create", { userId: id, email }, { name }),
  ]);
  return json({ user: { id, email, name }, password }, 201);
});

/**
 * Approve a registration (#749): the account is active, its personal workspace is made, and a mail tells the person. From
 * pending, or after a rejection while the account is still there. JSON {}.
 */
router.on("POST", "/api/users/:id/approve", async (ctx, { id }) => {
  const { env } = ctx, uid = assertUuid(id, "id"), ws = crypto.randomUUID(), now = new Date().toISOString();
  await readObject(ctx.request);
  const u = await account(env, uid), by = postOf(env, ctx.url.hostname);
  if (u.status !== "pending" && u.status !== "rejected") throw new HttpError(409, `this account is ${u.status}, not waiting`);
  const entry = crypto.randomUUID();
  // Each statement asks the state again, so of two operators at once one approves and the other changes nothing.
  const done = await env.DB.batch([
    audit(ctx, "registration.approve", { userId: uid, email: u.email }, { mail: by ? "sent" : "none", ...(u.status === "rejected" ? { after: "rejected" } : {}) }, { id: entry, when: u.status }),
    env.DB.prepare("UPDATE users SET status = 'active', rejected_at = NULL, updated_at = ?2 WHERE id = ?1 AND status = ?3").bind(uid, now, u.status),
    env.DB.prepare("INSERT INTO workspaces (id, name, owner_user_id, kind) SELECT ?1, 'Personal', id, 'personal' FROM users WHERE id = ?2 AND status = 'active' AND NOT EXISTS (SELECT 1 FROM workspaces WHERE owner_user_id = ?2 AND kind = 'personal')").bind(ws, uid),
    env.DB.prepare("INSERT INTO workspace_members (workspace_id, user_id, role) SELECT id, owner_user_id, 'owner' FROM workspaces WHERE id = ?1").bind(ws),
  ]);
  if (!done[1].meta.changes) throw new HttpError(409, "somebody else decided on this account just now");
  return tell(ctx, entry, by && mails.approved(by, u));
});

/** Reject a registration: JSON { mail } (default true: a short mail without a reason). The person cannot sign in, and the account is deleted after 30 days. */
router.on("POST", "/api/users/:id/reject", async (ctx, { id }) => {
  const { env } = ctx, uid = assertUuid(id, "id"), now = new Date().toISOString(), entry = crypto.randomUUID();
  const { mail = true } = await readObject(ctx.request);
  if (typeof mail !== "boolean") throw new HttpError(400, "mail must be true or false");
  const u = await account(env, uid), by = mail ? postOf(env, ctx.url.hostname) : null;
  if (u.status !== "pending") throw new HttpError(409, `this account is ${u.status}, not waiting`);
  const done = await env.DB.batch([
    audit(ctx, "registration.reject", { userId: uid, email: u.email }, { mail: by ? "sent" : "none" }, { id: entry, when: "pending" }),
    env.DB.prepare("UPDATE users SET status = 'rejected', rejected_at = ?2, updated_at = ?2 WHERE id = ?1 AND status = 'pending'").bind(uid, now),
    env.DB.prepare("DELETE FROM auth_tokens WHERE user_id = ?1 AND purpose = 'reset'").bind(uid),
  ]);
  if (!done[1].meta.changes) throw new HttpError(409, "somebody else decided on this account just now");
  return tell(ctx, entry, by && mails.rejected(by, u));
});

/** A test mail to the operator, to see that the installation's mail works. JSON {}. */
router.on("POST", "/api/mail/test", async (ctx) => {
  await readObject(ctx.request);
  const by = postOf(ctx.env, ctx.url.hostname);
  if (!by) throw new HttpError(409, `this installation sends no mail: ${mailMissing(ctx.env, ctx.url.hostname).join(", ")} not set`);
  try { await by.mailer.send({ ...mails.test(by, ctx.admin), from: by.from }); } catch (e) { throw new HttpError(502, `the mail was not sent: ${(e as Error).message}`); }
  return json({ sent: ctx.admin });
});

/**
 * JSON { email?, name?, status?, features? }. Blocking ends every session at once (and the next sign-in is refused).
 * `features`: all the account is to have (packages/model, features.ts); this is the only place they are given. Taking one
 * away deletes nothing: what hangs on it is not there for the account until it is given again.
 */
router.on("PATCH", "/api/users/:id", async (ctx, { id }) => {
  const { env, request } = ctx;
  const uid = assertUuid(id, "id");
  const b = await readObject(request);
  const u = await account(env, uid);
  assertDecided(u);
  const stmts: D1PreparedStatement[] = [];
  const changes: Record<string, unknown> = {};
  const now = new Date().toISOString();
  if (b.email !== undefined) {
    const email = assertString(b.email, "email", 320);
    if (!EMAIL.test(email)) throw new HttpError(400, "email is not an email address");
    if (await env.DB.prepare("SELECT 1 FROM users WHERE email = ?1 COLLATE NOCASE AND id != ?2").bind(email, uid).first()) throw new HttpError(409, "an account with this email exists");
    // A link that went to the old address no longer sets the password.
    stmts.push(env.DB.prepare("UPDATE users SET email = ?2, updated_at = ?3 WHERE id = ?1").bind(uid, email, now), endLinks(env, uid));
    changes.email = email;
  }
  if (b.name !== undefined) {
    const name = b.name === null || b.name === "" ? null : assertString(b.name, "name", 80);
    stmts.push(env.DB.prepare("UPDATE users SET name = ?2, updated_at = ?3 WHERE id = ?1").bind(uid, name, now));
    changes.name = name;
  }
  if (b.status !== undefined) {
    const status = assertEnum(b.status, "status", ["active", "blocked"] as const);
    stmts.push(env.DB.prepare("UPDATE users SET status = ?2, updated_at = ?3 WHERE id = ?1").bind(uid, status, now));
    if (status === "blocked") stmts.push(...endSessions(env, uid), endLinks(env, uid));
    changes.status = status;
  }
  if (b.features !== undefined) {
    if (!Array.isArray(b.features) || !b.features.every(isFeature) || new Set(b.features).size !== b.features.length) throw new HttpError(400, "features is a list of features, each once");
    stmts.push(env.DB.prepare("UPDATE users SET features = ?2, updated_at = ?3 WHERE id = ?1").bind(uid, JSON.stringify(b.features), now));
    changes.features = b.features;
  }
  if (!stmts.length) throw new HttpError(400, "nothing to update");
  await env.DB.batch([...stmts, audit(ctx, "user.update", { userId: uid, email: u.email }, changes)]);
  const user = (await env.DB.prepare("SELECT id, email, name, status, features FROM users WHERE id = ?1").bind(uid).first<{ features: string }>())!;
  return json({ user: { ...user, features: readFeatures(user.features) } });
});

/** A new temporary password (comes back once); every session of the account ends. */
router.on("POST", "/api/users/:id/password", async (ctx, { id }) => {
  const { env } = ctx;
  const uid = assertUuid(id, "id");
  const u = await account(env, uid);
  assertDecided(u);
  const password = tempPassword();
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET password_hash = ?2, updated_at = ?3 WHERE id = ?1")
      .bind(uid, await hashPassword(password, targetIterations(env)), new Date().toISOString()),
    ...endSessions(env, uid),
    endLinks(env, uid),
    await forgetCounters(env, uid),
    audit(ctx, "user.password", { userId: uid, email: u.email }),
  ]);
  return json({ password });
});

/**
 * Reset the second factor (#544): the authenticator app, the passkeys and the recovery codes go, every session ends, and the
 * account is back at what accounts start with. A mail tells the person. JSON {}.
 */
router.on("POST", "/api/users/:id/second-factor", async (ctx, { id }) => {
  const { env } = ctx, uid = assertUuid(id, "id"), entry = crypto.randomUUID();
  await readObject(ctx.request);
  const u = await account(env, uid), by = postOf(env, ctx.url.hostname);
  assertDecided(u);
  const had = (await env.DB.prepare(
    `SELECT (SELECT count(*) FROM authenticators WHERE user_id = ?1) AS app, (SELECT count(*) FROM passkeys WHERE user_id = ?1) AS passkeys,
       (SELECT count(*) FROM recovery_codes WHERE user_id = ?1 AND used_at IS NULL) AS recovery, (SELECT count(*) FROM sessions WHERE user_id = ?1 AND expires_at > ?2) AS sessions`,
  ).bind(uid, new Date().toISOString()).first<{ app: number; passkeys: number; recovery: number; sessions: number }>())!;
  await env.DB.batch([
    ...endSessions(env, uid, "reset"),
    await forgetCounters(env, uid),
    ...["authenticators", "passkeys", "recovery_codes"].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE user_id = ?1`).bind(uid)),
    env.DB.prepare("UPDATE users SET mail_code = 1, updated_at = ?2 WHERE id = ?1").bind(uid, new Date().toISOString()),
    audit(ctx, "user.second-factor", { userId: uid, email: u.email }, { ...had, app: had.app > 0, mail: by ? "sent" : "none" }, { id: entry }),
  ]);
  return tell(ctx, entry, by && mails.factorReset(by, u));
});

/**
 * Delete an account. Refused while a workspace it owns has projects (their data would go with it;
 * move or delete those first). Its account home and its empty workspaces go with it, with the images only its home has
 * (a photo copied into a project shares them, and the copy stays).
 */
router.on("DELETE", "/api/users/:id", async (ctx, { id }) => {
  const { env } = ctx;
  const uid = assertUuid(id, "id");
  const { email } = await account(env, uid);
  const owned = await env.DB.prepare(
    "SELECT count(*) AS n FROM projects WHERE workspace_id IN (SELECT id FROM workspaces WHERE owner_user_id = ?1)",
  ).bind(uid).first<{ n: number }>();
  if (owned && owned.n > 0) throw new HttpError(409, `the account's workspaces still hold ${owned.n} ${owned.n === 1 ? "project; delete it" : "projects; delete them"} first`);
  const { results: stored } = await env.DB.prepare(
    `SELECT DISTINCT 'photos/' || ph.object_id || '/' AS at FROM photos ph JOIN files f ON f.id = ph.file_id WHERE f.home_of = ?1
       AND NOT EXISTS (SELECT 1 FROM photos o JOIN files g ON g.id = o.file_id WHERE o.object_id = ph.object_id AND g.home_of IS NOT ?1)
     UNION SELECT DISTINCT 'renders/' || r.file_id || '/' FROM renders r JOIN files f ON f.id = r.file_id WHERE f.home_of = ?1`,
  ).bind(uid).all<{ at: string }>();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM workspaces WHERE owner_user_id = ?1").bind(uid),
    env.DB.prepare("DELETE FROM users WHERE id = ?1").bind(uid),
    audit(ctx, "user.delete", { userId: uid, email }),
  ]);
  // After the rows, so a failure here leaves images without a file, never a file without its images.
  for (const { at } of stored) { const keys = (await env.SHOTS_BUCKET.list({ prefix: at })).objects.map((o) => o.key); if (keys.length) await env.SHOTS_BUCKET.delete(keys); }
  return json({ deleted: uid });
});

/** Every workspace with its owner, size and storage (images shared by copies count once). */
router.on("GET", "/api/workspaces", async ({ env }) => {
  const { results } = await env.DB.prepare(
    `SELECT w.id, w.name, w.kind, w.created_at, o.email AS owner_email,
       (SELECT count(*) FROM workspace_members m WHERE m.workspace_id = w.id) AS members,
       (SELECT count(*) FROM projects p WHERE p.workspace_id = w.id) AS projects,
       (SELECT count(*) FROM files f JOIN projects p ON p.id = f.project_id WHERE p.workspace_id = w.id AND f.deleted_at IS NULL AND f.fixed IS NULL AND f.internal_of IS NULL) AS files,
       (SELECT count(*) FROM files f JOIN projects p ON p.id = f.project_id WHERE p.workspace_id = w.id AND f.type = 'photo' AND f.deleted_at IS NULL) AS photos,
       coalesce(ph.bytes, 0) AS bytes, 0 AS unsized
     FROM workspaces w LEFT JOIN users o ON o.id = w.owner_user_id LEFT JOIN (SELECT ws, count(*) AS photos, coalesce(sum(bytes), 0) AS bytes, sum(bytes IS NULL) AS unsized FROM (
         SELECT coalesce(pr.workspace_id, hw.id) AS ws, ph.object_id, max(coalesce(ph.original_bytes, 0) + coalesce(ph.preview_bytes, 0) + coalesce(ph.thumbnail_bytes, 0)) AS bytes
         FROM photos ph JOIN files f ON f.id = ph.file_id LEFT JOIN projects pr ON pr.id = f.project_id LEFT JOIN workspaces hw ON hw.owner_user_id = f.home_of AND hw.kind = 'personal' GROUP BY coalesce(pr.workspace_id, hw.id), ph.object_id
       ) GROUP BY ws) ph ON ph.ws = w.id ORDER BY w.created_at`,
  ).all();
  return json({ workspaces: results });
});


/** Storage over time with the operator's marks ([monitoring](../../../docs/features/monitoring.md)); `days` 1..365, default 90. */
router.on("GET", "/api/storage", async ({ env, url }) => {
  const raw = url.searchParams.get("days");
  const days = raw === null ? 90 : assertNumber(Number(raw), "days", { min: 1, max: 365 });
  return json(await storageReport(env.DB, days));
});

const signInOf = (env: Env) => env.DB.prepare("SELECT value FROM admin_settings WHERE key = ?1").bind(SIGN_IN_KEY).first<{ value: string }>().then((r) => readSignIn(r?.value));
/** What passkeys depend on in the environment, for the board to show: the address they are made for, and the phone app's two settings. */
function passkeys({ env, url }: Ctx) {
  const app = phoneApp(env);
  return { host: appUrl(env, url.hostname)?.hostname ?? null, packages: app?.packages ?? [], certificates: app?.certificates.length ?? 0 };
}
const registrationOf = (env: Env) => env.DB.prepare("SELECT value FROM admin_settings WHERE key = ?1").bind(REGISTRATION_KEY).first<{ value: string }>().then((r) => readRegistration(r?.value));
/** The settings, and what of the environment they depend on: whether mail can be sent and from whom, what is missing for it, whether the forms have Turnstile. */
router.on("GET", "/api/settings", async (ctx) => {
  const { env, url } = ctx, by = postOf(env, url.hostname), [storage_marks, registration, sign_in] = await Promise.all([readMarks(env.DB), registrationOf(env), signInOf(env)]);
  return json({ storage_marks, registration, sign_in, passkeys: passkeys(ctx), mail: { from: by?.from ?? null, missing: by ? [] : mailMissing(env, url.hostname) }, turnstile: !!env.TURNSTILE_SITE_KEY });
});

/**
 * JSON { storage_marks: [{ bytes, label }] }: the whole list, at most MAX_MARKS, or { registration: { mode?, notify?,
 * notify_to?, cap? } }: what changes (packages/model, registration.ts), or { sign_in: { require } } (secondFactor.ts). Validated strictly.
 */
router.on("PUT", "/api/settings", async (ctx) => {
  const { env, request } = ctx;
  const b = await readObject(request);
  if (b.registration !== undefined) return json({ registration: await saveRegistration(ctx, b.registration) });
  if (b.sign_in !== undefined) { const { signed_out, ...sign_in } = await saveSignIn(ctx, b.sign_in); return json({ sign_in, signed_out }); }
  if (b.storage_marks === undefined) throw new HttpError(400, "nothing to update");
  const marks = parseMarks(b.storage_marks);
  await env.DB.batch([marksStatement(env.DB, marks, ctx.admin), audit(ctx, "settings.update", {}, { storage_marks: marks })]);
  return json({ storage_marks: marks });
});

/** `signed_out`: how many accounts a stricter setting signed out. */
async function saveSignIn(ctx: Ctx, v: unknown): Promise<SignInSettings & { signed_out: number }> {
  const { env } = ctx, problem = signInProblem(v);
  if (problem) throw new HttpError(400, problem);
  const next = v as SignInSettings;
  const was = (await signInOf(env)).require;
  if (next.require === was) return { ...next, signed_out: 0 };
  const save = settingStatement(env.DB, SIGN_IN_KEY, JSON.stringify(next), ctx.admin);
  if (!isStricter(next.require, was)) { await env.DB.batch([save, audit(ctx, "settings.update", {}, { sign_in: next })]); return { ...next, signed_out: 0 }; }
  // Sessions renew themselves, so who has nothing that counts is signed out now, and sets it up at the next sign-in. With mail
  // and "any", that is who turned the code off; else whoever has no app and no passkey of this address.
  const host = appUrl(env, ctx.url.hostname)?.hostname ?? "", mailCounts = next.require === "any" && postOf(env, ctx.url.hostname) !== null ? 1 : 0;
  const without = `SELECT u.id FROM users u WHERE NOT EXISTS (SELECT 1 FROM authenticators a WHERE a.user_id = u.id) AND NOT EXISTS (SELECT 1 FROM passkeys p WHERE p.user_id = u.id AND p.rp_id = ?1) AND (?2 = 0 OR u.mail_code = 0)`;
  const now = new Date().toISOString(), n = (await env.DB.prepare(`SELECT count(DISTINCT user_id) AS n FROM sessions WHERE expires_at > ?3 AND user_id IN (${without})`).bind(host, mailCounts, now).first<{ n: number }>())!.n;
  await env.DB.batch([
    save, audit(ctx, "settings.update", {}, { sign_in: next, signed_out: n }),
    env.DB.prepare(`INSERT OR REPLACE INTO ended_sessions (id, reason, ended_at) SELECT id, 'factor', ?3 FROM sessions WHERE user_id IN (${without})`).bind(host, mailCounts, now),
    env.DB.prepare(`DELETE FROM sessions WHERE user_id IN (${without})`).bind(host, mailCounts),
    env.DB.prepare(`DELETE FROM signin_steps WHERE user_id IN (${without})`).bind(host, mailCounts),
  ]);
  return { ...next, signed_out: n };
}
async function saveRegistration(ctx: Ctx, v: unknown): Promise<RegistrationSettings> {
  const { env } = ctx, problem = registrationProblem(v);
  if (problem) throw new HttpError(400, problem);
  const was = await registrationOf(env), next = { ...was, ...(v as Partial<RegistrationSettings>) };
  if (next.mode === "approval" && was.mode === "off" && !postOf(env, ctx.url.hostname)) throw new HttpError(409, `registration needs outgoing mail: ${mailMissing(env, ctx.url.hostname).join(", ")} not set`);
  if (next.notify && !next.notify_to) throw new HttpError(400, "an address is needed for the mail");
  const changes = Object.fromEntries(Object.entries(next).filter(([k, x]) => x !== was[k as keyof RegistrationSettings]));
  // The mail to the operator, which the app sends, links here; this Worker is the only one that knows where that is.
  if (Object.keys(changes).length) await env.DB.batch([settingStatement(env.DB, REGISTRATION_KEY, JSON.stringify(next), ctx.admin), settingStatement(env.DB, "admin_url", `${ctx.url.origin}/`, ctx.admin), audit(ctx, "settings.update", {}, { registration: changes })]);
  return next;
}

/** The audit trail, newest first: `?limit=` (1..200, default 50), `before` + `before_id` from the previous page's `next`. */
router.on("GET", "/api/audit", async ({ env, url }) => json(await listAudit(env.DB, url.searchParams)));

/** The Cloudflare overlay for the last `days` (1..31, default 30); `{ configured: false }` without a token, so the board can say how to enable it. */
router.on("GET", "/api/cloudflare", async ({ env, url }) => {
  if (!configured(env)) return json({ configured: false });
  const raw = url.searchParams.get("days");
  const days = raw === null ? 30 : assertNumber(Number(raw), "days", { min: 1, max: MAX_DAYS });
  return json(await overlay(env, days));
});

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);
const LOCAL_OPERATOR = "admin@localhost";

/** The operator: verified Access JWT of the admin application (its own AUD), or the local bypass on a local hostname. */
async function operator(request: Request, url: URL, env: Env): Promise<string> {
  if (env.ADMIN_DEV_BYPASS === "true") {
    if (LOCAL_HOSTS.has(url.hostname)) return LOCAL_OPERATOR;
    console.warn(`admin: ADMIN_DEV_BYPASS ignored for host ${url.hostname}`);
  }
  const who = await verifyAccessJwt(request, env);
  if (who.kind !== "user") throw new AccessError("sign in as a person, not a service token");
  return who.email;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    try {
      const admin = await operator(request, url, env);
      return await router.handle(request.method, url.pathname, { env, request, url, admin });
    } catch (err) {
      // The reason goes to the log only: it would tell a prober which check to work on.
      if (err instanceof AccessError) {
        console.warn(`admin: refused (${err.message})`);
        return json({ error: "unauthorized" }, 401);
      }
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      console.error("unhandled", err);
      return json({ error: "internal error" }, 500);
    }
  },
  /** Daily (wrangler.jsonc triggers): keep yesterday's Cloudflare numbers beyond the API's 31-day window. Runs even while the plane refuses fetches. */
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    if (!configured(env)) { console.log("cloudflare snapshot: not configured"); return; }
    ctx.waitUntil(snapshotCloudflare(env).then((n) => console.log(`cloudflare snapshot: ${n} value(s)`), (err) => console.error("cloudflare snapshot failed", err)));
  },
} satisfies ExportedHandler<Env>;
