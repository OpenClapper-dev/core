/**
 * The second factor of an account (#544): what it has, the step between the right password and a session, the codes, and
 * proving it again in a session.
 *
 * A step (`signin_steps`) grants nothing: it is no session and no route but the ones in second-factor.ts and passkeys.ts
 * knows it. Its token is 256 random bits, kept by the client that started it: an HttpOnly cookie for the Studio, the
 * memory of the phone app. Whatever changes the account's password or factors ends its steps.
 */
import {
  askAfterPassword, enough, inWords, isCode, isRecoveryCode, readSignIn, RECOVERY_ALPHABET, SECOND_FACTOR, SIGN_IN_KEY, spacedCode, spacedRecovery, typedCode, clientName, maskedEmail,
  type Ask, type Factors, type Proof, type Requires,
} from "@openclapper/model";
import { counterKey, counterOf, countersOf, HttpError, json, mails, post, postOf, type FactorChange, type Mail, type Post } from "@openclapper/service-kit";
import type { Env } from "../index.ts";
import { b64url, hex, sameText, utf8 } from "./bytes.ts";
import { full, over, tooMany } from "./limits.ts";
import type { PublicCtx } from "./provider.ts";
import { placeOf } from "./place.ts";
import { seal, unseal } from "./secrets.ts";
import { createSession, randomToken, requestToken, resolveSession, sessionCookie, sha256Hex, type SessionBy, type SessionClient } from "./sessions.ts";
import { tokenId, until } from "./tokens.ts";
import { stepOf } from "./totp.ts";

/** Why something was refused, for the client to say in its own words (docs/api.md). Never a 401, which a client reads as signed out. */
export type Reason = "gone" | "code" | "tries" | "expired" | "again" | "off" | "required" | "key" | "field" | "full" | "passkey" | "passkey-gone" | "password";
export const refuse = (status: number, reason: Reason, error: string, more: Record<string, unknown> = {}) => json({ error, reason, ...more }, status);

// ---------- What an account has ----------

export interface Account { id: string; email: string; name: string | null; has: Factors; requires: Requires; canMail: boolean }
/** The account with its factors, as they are now. Passkeys of another address count for nothing. */
export async function loadAccount(env: Env, asked: string, id: string): Promise<Account> {
  const place = placeOf(env, asked);
  const [u, s] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare(
      `SELECT id, email, name, mail_code, (SELECT count(*) FROM authenticators a WHERE a.user_id = u.id) AS app, (SELECT count(*) FROM passkeys p WHERE p.user_id = u.id AND p.rp_id = ?2) AS passkeys
       FROM users u WHERE id = ?1 AND status = 'active'`,
    ).bind(id, place?.rpId ?? ""),
    env.DB.prepare("SELECT value FROM admin_settings WHERE key = ?1").bind(SIGN_IN_KEY),
  ]);
  const row = u.results[0] as { id: string; email: string; name: string | null; mail_code: number; app: number; passkeys: number } | undefined;
  if (!row) throw new HttpError(401, "unauthorized");
  return {
    id: row.id, email: row.email, name: row.name, has: { mail: row.mail_code === 1, app: row.app > 0, passkeys: row.passkeys },
    requires: readSignIn((s.results[0] as { value: string } | undefined)?.value).require, canMail: postOf(env, asked) !== null,
  };
}
export const askOf = (a: Account): Ask => askAfterPassword(a.has, a.requires, a.canMail);
export const isEnough = (a: Account, has: Factors = a.has): boolean => enough(has, a.requires, a.canMail);

/** 1 where the account must keep an app or a passkey, since nothing else is enough here; for the statements that remove one. */
export const oneHasToStay = (a: Account): 0 | 1 => (isEnough(a, { ...a.has, app: false, passkeys: 0 }) ? 0 : 1);

// ---------- A step, or a session: what a code or a challenge belongs to ----------

/** `id`: the SHA-256 of `token`, as the tables have it. */
export interface Owner { kind: "step" | "session"; id: string; token: string; userId: string; client: SessionClient }
export type Step = Owner & { kind: "step"; state: "code" | "setup" };
export type Session = Owner & { kind: "session"; proved: string | null; passkey: string | null; byPasskey: boolean };
/** The two columns of an owner, for the tables that have them. */
export const owned = (o: Owner): [string | null, string | null] => (o.kind === "step" ? [o.id, null] : [null, o.id]);

export const STEP_COOKIE = "openclapper_signin";
const stepCookie = (token: string) => `${STEP_COOKIE}=${token}; Path=/api/auth; HttpOnly; Secure; SameSite=Strict; Max-Age=${SECOND_FACTOR.stepFor}`;
const CLEAR_STEP = `${STEP_COOKIE}=; Path=/api/auth; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

/** The caller's session. Under /api/auth/ the routes ask for it themselves, since only this provider has them. */
export async function sessionOf({ request, env }: PublicCtx): Promise<Session> {
  const token = requestToken(request), me = token ? await resolveSession(env, token) : null;
  if (!token || !me) throw new HttpError(401, "unauthorized");
  const id = await sha256Hex(token), s = await env.DB.prepare("SELECT client, proved_at, passkey_id, by_passkey FROM sessions WHERE id = ?1").bind(id).first<{ client: SessionClient; proved_at: string | null; passkey_id: string | null; by_passkey: number }>();
  if (!s) throw new HttpError(401, "unauthorized");
  return { kind: "session", id, token, userId: me.userId, client: s.client, proved: s.proved_at, passkey: s.passkey_id, byPasskey: s.by_passkey === 1 };
}
/** The step a request goes on with: the phone names its token in the body, the Studio's is in its cookie, and neither takes the other's. Null: it is over. */
export async function stepFor({ request, env }: PublicCtx, body: Record<string, unknown>): Promise<Step | null> {
  const phone = typeof body.step === "string", token = phone ? (body.step as string) : new RegExp(`(?:^|;\\s*)${STEP_COOKIE}=([^;]+)`).exec(request.headers.get("Cookie") ?? "")?.[1], id = await tokenId(token);
  const s = id && (await env.DB.prepare("SELECT user_id, client, state FROM signin_steps WHERE id = ?1 AND expires_at > ?2 AND state != 'open'").bind(id, until(0)).first<{ user_id: string; client: SessionClient; state: Step["state"] }>());
  return s && s.client === (phone ? "mobile" : "dashboard") ? { kind: "step", id, token: token!, userId: s.user_id, client: s.client, state: s.state } : null;
}
export const STEP_GONE = () => refuse(410, "gone", "this sign-in took too long: start again", {});

/** A step for who typed the right password, which is the account's still (`hash`): a new one ends the steps of the old one. */
async function makeStep(env: Env, userId: string, client: SessionClient, state: Step["state"], hash: string): Promise<Step | null> {
  const token = randomToken(), id = await sha256Hex(token);
  const made = await env.DB.prepare("INSERT INTO signin_steps (id, user_id, client, state, expires_at) SELECT ?1, id, ?3, ?4, ?5 FROM users WHERE id = ?2 AND password_hash = ?6").bind(id, userId, client, state, until(SECOND_FACTOR.stepFor), hash).run();
  return made.meta.changes ? { kind: "step", id, token, userId, client, state } : null;
}

/** What a client is told of the step it is at. `ask`: never "none"; the phone gets the token for the next request. */
const stepBody = (a: Account, s: Step, ask: Ask, more: object = {}) => ({ step: { ask, to: maskedEmail(a.email), ...(s.client === "mobile" ? { token: s.token } : {}), ...more } });

/** Signed in: the phone gets the session in the body, the Studio as its cookie. */
export async function signedIn(env: Env, a: Pick<Account, "id" | "email" | "name">, client: SessionClient, by: SessionBy = {}, more: object = {}): Promise<Response | null> {
  const s = await createSession(env, a.id, client, by);
  if (!s) return null;
  const res = json({ user: { id: a.id, email: a.email, name: a.name }, expires_at: s.expiresAt, ...(client === "mobile" ? { token: s.token } : {}), ...more });
  if (client === "dashboard") for (const c of [sessionCookie(s.token), ...(by.step ? [CLEAR_STEP] : [])]) res.headers.append("set-cookie", c);
  return res;
}
/** After the right password: a session where nothing more is asked, else the step for it, its mail sent. */
export async function afterPassword(ctx: PublicCtx, userId: string, client: SessionClient, hash: string): Promise<Response | null> {
  const { env, url } = ctx, a = await loadAccount(env, url.hostname, userId), ask = askOf(a);
  if (ask === "none") return signedIn(env, a, client, { hash });
  const step = await makeStep(env, userId, client, ask === "setup" ? "setup" : "code", hash);
  if (!step) return null;
  const res = json(stepBody(a, step, ask, ask === "mail" ? await sendCode(ctx, a, step) : {}));
  if (client === "dashboard") res.headers.append("set-cookie", stepCookie(step.token));
  return res;
}
/** After the factor of a step: a session, or the setting up that the installation asks for. */
export async function afterFactor(env: Env, a: Account, step: Step, more: object = {}): Promise<Response> {
  await startAnew(env, a.id);
  if (isEnough(a)) return (await signedIn(env, a, step.client, { step: step.id }, more)) ?? STEP_GONE();
  const on = await env.DB.prepare("UPDATE signin_steps SET state = 'setup' WHERE id = ?1 AND expires_at > ?2").bind(step.id, until(0)).run();
  return on.meta.changes ? json({ ...stepBody(a, step, "setup"), ...more }) : STEP_GONE();
}

// ---------- The code by e-mail ----------

/** Six digits, each as likely as another. */
function sixDigits(): string {
  const n = new Uint32Array(1);
  do crypto.getRandomValues(n); while (n[0] >= 4_294_000_000);
  return String(n[0] % 1_000_000).padStart(6, "0");
}
/** What is stored of a code: keyed with its owner's raw token, which the database does not have, so that a dump does not give the code away by trying a million. */
async function codeHash(token: string, code: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", utf8(token), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, utf8(`code by e-mail ${code}`))));
}
/** What became of it: the seconds until another can be sent; or that the account's mails are used up, for so long; or that it could not be sent. */
export type Sent = { wait: number } | { spent: number } | { unsent: true };
/** A new code for a step or a session; the one before ends with it. Only after the right password, so nobody fills a mailbox by knowing its address. */
export async function sendCode({ env, url, request }: PublicCtx, a: Account, to: Owner): Promise<Sent> {
  const by = postOf(env, url.hostname);
  if (!by) return { unsent: true };
  // Signing in and proving it again count apart, so that a stolen session does not use up the mails of signing in.
  const hour = counterOf(to.kind === "step" ? "code-mail-hour" : "proof-mail-hour", a.id), day = counterOf(to.kind === "step" ? "code-mail-day" : "proof-mail-day", a.id);
  const spent = (await full(env, day, SECOND_FACTOR.mailsPerDay)) ?? (await full(env, hour, SECOND_FACTOR.mailsPerHour));
  if (spent !== null) return { spent };
  const code = sixDigits(), now = until(0);
  const made = await env.DB.prepare(
    `INSERT INTO mail_codes (owner, step_id, session_id, hash, sent_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
     ON CONFLICT (owner) DO UPDATE SET hash = excluded.hash, tries = 0, sent_at = excluded.sent_at, expires_at = excluded.expires_at WHERE sent_at <= ?7`,
  ).bind(to.id, ...owned(to), await codeHash(to.token, code), now, until(SECOND_FACTOR.codeFor), until(-SECOND_FACTOR.mailWait)).run();
  if (!made.meta.changes) {
    const last = await env.DB.prepare("SELECT sent_at FROM mail_codes WHERE owner = ?1").bind(to.id).first<{ sent_at: string }>();
    return { wait: last ? Math.max(1, Math.ceil(SECOND_FACTOR.mailWait - (Date.now() - Date.parse(last.sent_at)) / 1000)) : 1 };
  }
  const forget = () => env.DB.prepare("DELETE FROM mail_codes WHERE owner = ?1").bind(to.id).run();
  const late = (await over(env, hour, SECOND_FACTOR.mailsPerHour, 3600)) ?? (await over(env, day, SECOND_FACTOR.mailsPerDay, 86_400));
  if (late !== null) { await forget(); return { spent: late }; }
  if (await post(by, mails.code(by, a, spacedCode(code), to.kind === "step" ? "signin" : "change", clientName(request.headers.get("user-agent"), to.client === "mobile" ? "phone" : "studio")))) return { wait: SECOND_FACTOR.mailWait };
  await forget();
  return { unsent: true };
}
/** The answer to "Send again". */
export const sentAnswer = (s: Sent) => ("wait" in s ? json(s) : "spent" in s ? tooMany("spent", s.spent) : json({ error: "the mail could not be sent", reason: "unsent" }, 502));

// ---------- Checking what was typed ----------

/** What a counter of wrong codes stands at while the account waits: marks it as told, and nothing takes it back but the time. */
const LOCKED = 1_000_000;
/** The account waits from here on, longer with each time in a row, and the person is told. Of many at once one does this; the seconds left. */
async function lock(ctx: PublicCtx, a: Account, client: SessionClient, what: "codes" | "passwords"): Promise<number> {
  const { env } = ctx, key = await counterKey(counterOf("wrong-code", a.id)), now = Date.now();
  const claimed = await env.DB.prepare("UPDATE rate_limits SET count = ?2, resets_at = ?3 WHERE key = ?1 AND count >= ?4 AND count < ?2").bind(key, LOCKED, until(SECOND_FACTOR.lockWaits[0]), SECOND_FACTOR.wrongCodes).run();
  if (claimed.meta.changes) {
    const row = (await env.DB.prepare(
      `INSERT INTO rate_limits (key, count, resets_at) VALUES (?1, 1, ?2) ON CONFLICT (key) DO UPDATE SET count = CASE WHEN resets_at <= ?3 THEN 1 ELSE count + 1 END, resets_at = excluded.resets_at RETURNING count`,
    ).bind(await counterKey(counterOf("wrong-code-locks", a.id)), until(SECOND_FACTOR.locksKept), until(0)).first<{ count: number }>())!;
    const wait = SECOND_FACTOR.lockWaits[Math.min(row.count, SECOND_FACTOR.lockWaits.length) - 1];
    await env.DB.prepare("UPDATE rate_limits SET resets_at = ?2 WHERE key = ?1 AND count >= ?3").bind(key, until(wait), LOCKED).run();
    tell(ctx, (by) => mails.tooManyWrong(by, a, what, inWords(wait), madeIn(ctx, client)));
    return wait;
  }
  const row = await env.DB.prepare("SELECT resets_at FROM rate_limits WHERE key = ?1").bind(key).first<{ resets_at: string }>();
  return row ? Math.max(1, Math.ceil((Date.parse(row.resets_at) - now) / 1000)) : 1;
}
/** Signed in with the factor: the wrong codes from before count no more, and the next wait is a short one. One that is on goes on. */
export const startAnew = async (env: Env, user: string) => env.DB.batch([
  env.DB.prepare("DELETE FROM rate_limits WHERE key = ?1 AND count < ?2").bind(await counterKey(counterOf("wrong-code", user)), LOCKED),
  env.DB.prepare("DELETE FROM rate_limits WHERE key = ?1").bind(await counterKey(counterOf("wrong-code-locks", user))),
]);
/** SQL: all of the account's counters go. For a new password: whoever used them up is out by it. */
export const forgetCounters = async (env: Env, user: string) => env.DB.prepare("DELETE FROM rate_limits WHERE key IN (SELECT value FROM json_each(?1))").bind(await countersOf(user));
/**
 * One try of an account's code, recovery code or, in a session, password: counted before it is looked at, so that many at once
 * all count, and taken back when it was right. Only after the right password or in a session, so nobody locks an account by
 * knowing its address. `check`: null, or the answer that refuses it.
 */
export async function oneTry(ctx: PublicCtx, a: Account, client: SessionClient, what: "codes" | "passwords", check: () => Promise<Response | null>): Promise<Response | null> {
  const { env } = ctx, counter = counterOf("wrong-code", a.id);
  if ((await over(env, counter, SECOND_FACTOR.wrongCodes, SECOND_FACTOR.wrongWindow)) !== null) return tooMany("limit", await lock(ctx, a, client, what));
  const no = await check();
  // A key of the installation that is missing is not the person's mistake.
  if (!no || no.status === 503) await env.DB.prepare("UPDATE rate_limits SET count = count - 1 WHERE key = ?1 AND count > 0 AND count < ?2").bind(await counterKey(counter), LOCKED).run();
  // The last one that was free: the wait begins, and the person hears of it, with this one, not with the next.
  else if ((await full(env, counter, SECOND_FACTOR.wrongCodes)) !== null) await lock(ctx, a, client, what);
  return no;
}

/** The code by e-mail of this step or session: right once. */
async function checkMailCode(env: Env, o: Owner, code: string): Promise<Response | null> {
  // The try is counted in the statement that reads the hash, so of many at once no more than five are looked at.
  const row = await env.DB.prepare("UPDATE mail_codes SET tries = tries + 1 WHERE owner = ?1 AND tries < ?2 AND expires_at > ?3 RETURNING hash, tries").bind(o.id, SECOND_FACTOR.codeTries, until(0)).first<{ hash: string; tries: number }>();
  if (!row) {
    const there = await env.DB.prepare("SELECT tries FROM mail_codes WHERE owner = ?1").bind(o.id).first<{ tries: number }>();
    return there && there.tries >= SECOND_FACTOR.codeTries ? refuse(403, "tries", "too many wrong codes: send a new one") : refuse(403, "expired", "this code is too old: send a new one");
  }
  if (sameText(row.hash, await codeHash(o.token, code))) {
    const used = await env.DB.prepare("DELETE FROM mail_codes WHERE owner = ?1 AND hash = ?2").bind(o.id, row.hash).run();
    if (used.meta.changes) return null;
  }
  return row.tries >= SECOND_FACTOR.codeTries ? refuse(403, "tries", "too many wrong codes: send a new one") : refuse(403, "code", "not the right code", { left: SECOND_FACTOR.codeTries - row.tries });
}
/** The authenticator app's: the current one or the one before, each once. */
async function checkAppCode({ env, url }: PublicCtx, user: string, code: string): Promise<Response | null> {
  const row = await env.DB.prepare("SELECT secret, last_step FROM authenticators WHERE user_id = ?1").bind(user).first<{ secret: string; last_step: number }>();
  if (!row) return STEP_GONE();
  const secret = await unseal(env, url.hostname, user, row.secret);
  if (!secret) {
    console.error("second factor: an authenticator's key cannot be read: SECOND_FACTOR_KEY is missing or another one");
    return refuse(503, "key", "this installation cannot check the codes of your authenticator app: use a recovery code, or ask an administrator to reset your second factor");
  }
  const step = await stepOf(secret, code, row.last_step);
  const taken = step !== null && (await env.DB.prepare("UPDATE authenticators SET last_step = ?2 WHERE user_id = ?1 AND last_step < ?2 AND secret = ?3").bind(user, step, row.secret).run()).meta.changes > 0;
  return taken ? null : refuse(403, "code", "not the right code");
}
const recoveryHash = (user: string, code: string) => sha256Hex(`recovery:${user}:${code}`);
/** Uses a recovery code up. How many are left, or the answer that refuses it. */
async function checkRecovery(env: Env, user: string, code: string): Promise<number | Response> {
  const used = isRecoveryCode(code) && (await env.DB.prepare("UPDATE recovery_codes SET used_at = ?3 WHERE user_id = ?1 AND hash = ?2 AND used_at IS NULL").bind(user, await recoveryHash(user, code), until(0)).run()).meta.changes;
  if (!used) return refuse(403, "code", "not a recovery code of this account, or used before");
  return (await env.DB.prepare("SELECT count(*) AS n FROM recovery_codes WHERE user_id = ?1 AND used_at IS NULL").bind(user).first<{ n: number }>())!.n;
}
/**
 * A code for a step or for proving it again: `{ code }` of what the account is asked for, or `{ recovery }`. Answers the
 * refusal, or what was used; a recovery code is told of by mail.
 */
export async function checkTyped(ctx: PublicCtx, a: Account, o: Owner, body: Record<string, unknown>): Promise<Response | { left: number | null }> {
  const recovery = body.recovery !== undefined, code = typedCode(recovery ? body.recovery : body.code), ask = askOf(a);
  let left: number | null = null;
  const no = await oneTry(ctx, a, o.client, "codes", async () => {
    if (recovery) { const r = await checkRecovery(ctx.env, a.id, code); if (r instanceof Response) return r; left = r; return null; }
    if (!isCode(code)) return refuse(403, "code", "a code has six digits");
    return ask === "app" ? checkAppCode(ctx, a.id, code) : ask === "mail" ? checkMailCode(ctx.env, o, code) : refuse(403, "code", "a code is not enough here");
  });
  if (no) return no;
  if (left !== null) tell(ctx, (by) => mails.recoveryUsed(by, a, left!, o.kind === "step" ? "signin" : "change", madeIn(ctx, o.client)));
  return { left };
}

// ---------- Proving it again ----------

/** The ways an account proves it again: a passkey first where this session has one; else what is asked after the password, and that itself where nothing is. */
export function proofsOf(a: Account, s: Session): Proof[] {
  const ask = askOf(a), typed: Proof[] = ask === "app" || ask === "mail" ? [ask] : ask === "passkey" ? [] : ["password"];
  return (s.passkey || ask === "passkey") && a.has.passkeys ? ["passkey", ...typed] : typed;
}
/** For how many more seconds what was proved holds. */
export const provedFor = (s: Session): number => (s.proved ? Math.max(0, Math.round(SECOND_FACTOR.againFor - (Date.now() - Date.parse(s.proved)) / 1000)) : 0);
/** What weakens the account, or lets somebody else into it, is asked for again: the refusal, or null. */
export const notProved = (s: Session): Response | null => (provedFor(s) > 0 ? null : refuse(403, "again", "confirm that it is you first"));
export const proved = (env: Env, s: Session) => env.DB.prepare("UPDATE sessions SET proved_at = ?2 WHERE id = ?1").bind(s.id, until(0)).run();

// ---------- Setting up ----------

/** Of two sign-ins that set something up at once, one does: the first ends the other. */
export async function claimStep(env: Env, step: Step): Promise<boolean> {
  const [, mine] = await env.DB.batch([
    env.DB.prepare("DELETE FROM signin_steps WHERE user_id = ?1 AND id != ?2 AND EXISTS (SELECT 1 FROM signin_steps WHERE id = ?2)").bind(step.userId, step.id),
    env.DB.prepare("SELECT id FROM signin_steps WHERE id = ?1 AND expires_at > ?2").bind(step.id, until(0)),
  ]);
  return mine.results.length > 0;
}

/** An authenticator app's key, kept sealed until its first code; null: this installation has no key to keep it with. */
export async function startApp({ env, url }: PublicCtx, o: Owner, secret: Uint8Array<ArrayBuffer>): Promise<boolean> {
  const sealed = await seal(env, url.hostname, o.userId, secret);
  if (!sealed) return false;
  await env.DB.prepare("INSERT OR REPLACE INTO authenticator_setups (owner, step_id, session_id, secret, expires_at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(o.id, ...owned(o), sealed, until(SECOND_FACTOR.setupFor)).run();
  return true;
}
/** Statements that make the recovery codes of an account anew, and the codes, which are nowhere else from then on. */
export async function newRecovery(env: Env, user: string): Promise<{ codes: string[]; statements: D1PreparedStatement[] }> {
  const codes = Array.from({ length: SECOND_FACTOR.recoveryCodes }, () => Array.from(crypto.getRandomValues(new Uint8Array(15)), (b) => RECOVERY_ALPHABET[b & 31]).join("")), now = until(0);
  const rows = await Promise.all(codes.map((c) => recoveryHash(user, c)));
  return {
    codes: codes.map(spacedRecovery),
    statements: [env.DB.prepare("DELETE FROM recovery_codes WHERE user_id = ?1").bind(user), ...rows.map((hash) => env.DB.prepare("INSERT INTO recovery_codes (user_id, hash, created_at) VALUES (?1, ?2, ?3)").bind(user, hash, now))],
  };
}
/** The first code of the key that is being set up: the key and the step it was right for, or the refusal. */
export async function proveApp({ env, url }: PublicCtx, o: Owner, typed: unknown): Promise<Response | { sealed: string; step: number }> {
  const row = await env.DB.prepare("SELECT secret FROM authenticator_setups WHERE owner = ?1 AND expires_at > ?2").bind(o.id, until(0)).first<{ secret: string }>();
  const secret = row && (await unseal(env, url.hostname, o.userId, row.secret));
  if (!secret) return refuse(410, "expired", "this took too long: scan a new code");
  const code = typedCode(typed), step = isCode(code) ? await stepOf(secret, code, 0) : null;
  return step === null ? refuse(403, "code", "not the right code") : { sealed: row.secret, step };
}
/** Statements that put the proved key in place, whatever the account had before. The code by mail is what it goes back to without the app. */
export const appStatements = (env: Env, o: Owner, app: { sealed: string; step: number }): D1PreparedStatement[] => [
  env.DB.prepare("INSERT OR REPLACE INTO authenticators (user_id, secret, last_step, created_at) VALUES (?1, ?2, ?3, ?4)").bind(o.userId, app.sealed, app.step, until(0)),
  env.DB.prepare("UPDATE users SET mail_code = 1 WHERE id = ?1").bind(o.userId),
  env.DB.prepare("DELETE FROM authenticator_setups WHERE owner = ?1").bind(o.id),
];

// ---------- Telling the person ----------

export const madeIn = ({ request }: PublicCtx, client: SessionClient) => clientName(request.headers.get("user-agent"), client === "mobile" ? "phone" : "studio");
/** A mail about what happened to the account, after the answer. Where no mail is sent there is none. */
export function tell(ctx: PublicCtx, mail: (by: Post) => Mail): void {
  const by = postOf(ctx.env, ctx.url.hostname);
  if (by) ctx.waitUntil(post(by, mail(by)));
}
export const tellChange = (ctx: PublicCtx, a: Account, what: FactorChange) => tell(ctx, (by) => mails.factorChanged(by, a, what));

/** An account as an authenticator knows it: its random id, which says nothing about the person. */
export const userHandle = (id: string) => b64url(utf8(id));

/** Daily cron: steps, codes, keys and challenges that ran out. */
export const purgeSteps = (env: Env) => env.DB.batch(["signin_steps", "mail_codes", "authenticator_setups", "passkey_challenges"].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE expires_at <= ?1`).bind(until(0))));
