/**
 * Registering, confirming an address, and a new password by mail (#749): the routes anybody can send, without a user.
 *
 * What they answer never depends on whether an address has an account: the limits count the mailbox as typed, and the
 * account is looked up, changed and written to only after the answer went out. An account's state is said to who opens
 * the link of a mail, and to who signs in with the right password (first-party.ts). Who registers sets no password: that is
 * done behind the link, by who reads the address's mail, so nobody can leave one on an address of somebody else.
 */
import { emailProblem, mailbox, nameProblem, REGISTRATION, type AccountStatus } from "@openclapper/model";
import { countersOf, hashPassword, json, mails, NO_PASSWORD, passwordProblem, post, postOf, readSmallObject, targetIterations, type Post, type Router } from "@openclapper/service-kit";
import type { Env } from "../index.ts";
import { full, networkOf, over, tooMany } from "./limits.ts";
import { placeOf } from "./place.ts";
import type { PublicCtx } from "./provider.ts";
import { randomToken, sha256Hex } from "./sessions.ts";
import { againToken, tokenId, until, type Again } from "./tokens.ts";
import { passed, siteKey } from "./turnstile.ts";
import { registration, tellOperator } from "./waiting.ts";

/** Why a request was refused, for the page to say in its own words. */
type Reason = "off" | "field" | "person" | "closed" | "gone";
const refuse = (status: number, reason: Reason, error: string, more: Record<string, unknown> = {}) => json({ error, reason, ...more }, status);
const wrongField = (field: string, error: string) => refuse(400, "field", error, { field });
const GONE = () => refuse(410, "gone", "this link does not work any more");

/** An address as one types it to have a mail sent: loose, since an account may have any (the admin plane); no mail goes to what was typed, only to what an account has. */
const typedEmail = (v: unknown): string | null => { const s = typeof v === "string" ? v.trim() : ""; return s.length <= 320 && /^[^\s@]+@[^\s@]+$/.test(s) ? s : null; };
/** What a mail is for: each has limits of its own, so that registering somebody's address does not use up their new password. */
type For = "confirm" | "reset";

/** Whether a mail may go to this address now: a minute after the last one, five a day. Counted for every address, whether a mail goes or not. */
async function mayMail(env: Env, email: string, what: For): Promise<Response | null> {
  const wait = await over(env, `mail-wait:${what}:${mailbox(email)}`, 1, REGISTRATION.mailWait);
  if (wait !== null) return tooMany("wait", wait);
  const spent = await over(env, `mail:${what}:${mailbox(email)}`, REGISTRATION.mailsPerAddress, REGISTRATION.addressWindow);
  return spent === null ? null : tooMany("spent", spent);
}
/** The tries of a network, then those of an address. */
async function mayTry(env: Env, request: Request, email: string, kind: "register" | "link", what: For): Promise<Response | null> {
  const net = await over(env, `${kind}:${networkOf(request)}`, kind === "register" ? REGISTRATION.perNetwork : REGISTRATION.mailsPerNetwork, REGISTRATION.networkWindow);
  if (net !== null) return tooMany("limit", net);
  const tries = await over(env, `try:${what}:${mailbox(email)}`, REGISTRATION.triesPerAddress, REGISTRATION.addressWindow);
  return tries === null ? null : tooMany("limit", tries);
}
/**
 * Work after the answer, started once nothing of the answer is still to be asked from the database, so it cannot hold it
 * up. What goes wrong there is for the log: the person is told to look at their mail either way.
 */
function later(ctx: PublicCtx, work: () => Promise<unknown>) {
  ctx.waitUntil(work().catch((e) => console.error(`registration: ${(e as Error).message}`)));
}
const sent = async (env: Env, email: string, again: Again) => json({ sent: true, wait: REGISTRATION.mailWait, again: await againToken(env, email, again) });

interface Row { id: string; email: string; name: string | null; status: AccountStatus; password_hash: string }
const byEmail = (env: Env, email: string) => env.DB.prepare("SELECT id, email, name, status, password_hash FROM users WHERE email = ?1 COLLATE NOCASE").bind(email).first<Row>();

/** The link that confirms an address and sets its password; to one that has an account already, the mail that says so. A rejected one gets none. */
async function mailConfirm(env: Env, by: Post, email: string): Promise<void> {
  const user = await byEmail(env, email);
  if (!user || user.status === "rejected") return;
  if (user.status !== "unconfirmed") { await post(by, mails.known(by, user)); return; }
  const token = randomToken();
  await env.DB.prepare("INSERT INTO auth_tokens (id, purpose, user_id, expires_at) SELECT ?1, 'confirm', id, ?3 FROM users WHERE id = ?2 AND status = 'unconfirmed'").bind(await sha256Hex(token), user.id, until(REGISTRATION.confirmFor)).run();
  await post(by, mails.confirm(by, user, token));
}
/** The link that sets a new password, for an account that is active or waits and that signs in with one. */
async function mailReset(env: Env, by: Post, email: string): Promise<void> {
  const user = await byEmail(env, email);
  if (!user || (user.status !== "active" && user.status !== "pending") || user.password_hash === NO_PASSWORD) return;
  const token = randomToken();
  await env.DB.prepare("INSERT INTO auth_tokens (id, purpose, user_id, expires_at) VALUES (?1, 'reset', ?2, ?3)").bind(await sha256Hex(token), user.id, until(REGISTRATION.resetFor)).run();
  await post(by, mails.reset(by, user, token));
}
/**
 * The account of a registration: made, or while nobody confirmed the address replaced, with its name and its links. It has no
 * password yet. Any other account stays as it is.
 */
async function store(env: Env, email: string, name: string): Promise<void> {
  const now = until(0);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM auth_tokens WHERE user_id IN (SELECT id FROM users WHERE email = ?1 COLLATE NOCASE AND status = 'unconfirmed')").bind(email),
    env.DB.prepare(
      `INSERT INTO users (id, email, name, password_hash, status, created_at) VALUES (?1, ?2, ?3, ?4, 'unconfirmed', ?5)
       ON CONFLICT (email COLLATE NOCASE) DO UPDATE SET email = excluded.email, name = excluded.name, created_at = excluded.created_at WHERE status = 'unconfirmed'`,
    ).bind(crypto.randomUUID(), email, name, NO_PASSWORD, now),
  ]);
}

/** An address the sign-up form links to for what is kept and by whom, where the installation names one. */
const privacyUrl = (env: Env) => (env.PRIVACY_URL && URL.canParse(env.PRIVACY_URL) && /^https?:$/.test(new URL(env.PRIVACY_URL).protocol) ? env.PRIVACY_URL : null);
/** Whether anybody can register: the operator switched it on, and the installation sends mail. */
const open = async ({ env, url }: PublicCtx) => !!postOf(env, url.hostname) && (await registration(env)).mode === "approval";

export function registerRegistration(r: Router<PublicCtx>) {
  /** What the pages before one is signed in show. `passkeys`: the address of the page they work on, or null. */
  r.on("GET", "/api/auth/options", async (ctx) => { const { env, url } = ctx, place = placeOf(env, url.hostname); return json({ registration: await open(ctx), reset: !!postOf(env, url.hostname), turnstile: siteKey(env), privacy: privacyUrl(env), passkeys: place?.origin ?? null, phone_passkeys: !!place?.phone }); });

  r.on("POST", "/api/auth/register", async (ctx) => {
    const { request, env, url } = ctx, by = postOf(env, url.hostname), settings = await registration(env);
    if (!by || settings.mode !== "approval") return refuse(403, "off", "no sign-up here");
    const b = await readSmallObject(request);
    const email = typeof b.email === "string" ? b.email.trim() : "", name = typeof b.name === "string" ? b.name.trim() : "";
    const wrongEmail = emailProblem(email), wrongName = nameProblem(name);
    if (wrongEmail) return wrongField("email", wrongEmail);
    if (wrongName) return wrongField("name", wrongName);
    if (!(await passed(env, request, b.turnstile, "register"))) return refuse(403, "person", "could not check that you are a person");
    const no = await mayTry(env, request, email, "register", "confirm");
    if (no) return no;
    const waiting = await env.DB.prepare("SELECT count(*) AS n FROM users WHERE status = 'pending'").first<{ n: number }>();
    if (waiting!.n >= settings.cap) return refuse(409, "closed", "too many people wait for approval");
    const early = await mayMail(env, email, "confirm");
    if (early) return early;
    const answer = await sent(env, email, "again_confirm");
    later(ctx, async () => { await store(env, email, name); await mailConfirm(env, by, email); });
    return answer;
  });

  r.on("POST", "/api/auth/forgot", async (ctx) => {
    const { request, env, url } = ctx, by = postOf(env, url.hostname);
    if (!by) return refuse(403, "off", "this installation sends no mail");
    const b = await readSmallObject(request), email = typedEmail(b.email);
    if (!email) return wrongField("email", "Not an email address.");
    if (!(await passed(env, request, b.turnstile, "forgot"))) return refuse(403, "person", "could not check that you are a person");
    const no = (await mayTry(env, request, email, "link", "reset")) ?? (await mayMail(env, email, "reset"));
    if (no) return no;
    const answer = await sent(env, email, "again_reset");
    later(ctx, () => mailReset(env, by, email));
    return answer;
  });

  /**
   * "Send again", with what the form answered, or with the link of a confirmation mail itself, which only who reads the
   * address's mail has: the same mail to the same address. An old link makes no row before a mail goes out.
   */
  r.on("POST", "/api/auth/again", async (ctx) => {
    const { request, env, url } = ctx, by = postOf(env, url.hostname);
    if (!by) return refuse(403, "off", "this installation sends no mail");
    const id = await tokenId((await readSmallObject(request)).again);
    const t = id && (await env.DB.prepare(
      `SELECT purpose, email FROM auth_tokens WHERE id = ?1 AND email IS NOT NULL AND expires_at > ?2
       UNION ALL SELECT 'again_confirm', u.email FROM auth_tokens t JOIN users u ON u.id = t.user_id WHERE t.id = ?1 AND t.purpose = 'confirm' AND u.status = 'unconfirmed'`,
    ).bind(id, until(0)).first<{ purpose: Again; email: string }>());
    if (!t) return GONE();
    const what: For = t.purpose === "again_confirm" ? "confirm" : "reset", no = (await mayTry(env, request, t.email, "link", what)) ?? (await mayMail(env, t.email, what));
    if (no) return no;
    later(ctx, () => (what === "confirm" ? mailConfirm : mailReset)(env, by, t.email));
    return json({ sent: true, wait: REGISTRATION.mailWait });
  });

  /** What the link of a confirmation mail is: `open` until its password is set. Writes nothing. */
  async function linkState(env: Env, id: string | null): Promise<{ state: "open" | "expired"; email: string; user: string } | { state: "used" | "unknown" }> {
    const t = id && (await env.DB.prepare("SELECT t.expires_at, u.id, u.email, u.status FROM auth_tokens t JOIN users u ON u.id = t.user_id WHERE t.id = ?1 AND t.purpose = 'confirm'").bind(id).first<{ expires_at: string; id: string; email: string; status: AccountStatus }>());
    if (!t) return { state: "unknown" };
    if (t.status !== "unconfirmed") return { state: "used" };
    return { state: t.expires_at <= until(0) ? "expired" : "open", email: t.email, user: t.id };
  }
  const said = (s: Awaited<ReturnType<typeof linkState>>) => json("email" in s ? { state: s.state, email: s.email } : s);
  /** The link of the confirmation mail, opened: a mail scanner that opens it, also in a real browser, confirms nothing by that. */
  r.on("POST", "/api/auth/confirm/check", async ({ request, env }) => said(await linkState(env, await tokenId((await readSmallObject(request)).token))));
  /** The password set behind that link, which confirms the address in the same step: the account waits for the operator. */
  r.on("POST", "/api/auth/confirm", async (ctx) => {
    const { request, env, url } = ctx, b = await readSmallObject(request), id = await tokenId(b.token), problem = passwordProblem(b.password);
    if (problem) return wrongField("password", problem);
    const link = await linkState(env, id);
    if (link.state !== "open") return said(link);
    // Only an address that was confirmed counts, so that one link sent many times uses up nobody else's.
    const network = `confirm:${networkOf(request)}`, wait = await full(env, network, REGISTRATION.confirmsPerNetwork);
    if (wait !== null) return tooMany("limit", wait);
    const hash = await hashPassword(b.password as string, targetIterations(env)), now = until(0);
    // The token is asked for again: a new registration of the address, or the same link sent twice, may have come first.
    const done = await env.DB.prepare("UPDATE users SET status = 'pending', password_hash = ?4, confirmed_at = ?2, updated_at = ?2 WHERE id = ?1 AND status = 'unconfirmed' AND EXISTS (SELECT 1 FROM auth_tokens WHERE id = ?3 AND purpose = 'confirm')").bind(link.user, now, id, hash).run();
    if (!done.meta.changes) return said(await linkState(env, id));
    await over(env, network, REGISTRATION.confirmsPerNetwork, REGISTRATION.confirmWindow);
    later(ctx, () => tellOperator(env, url.hostname));
    return json({ state: "confirmed", email: link.email });
  });

  /** SQL: the account a link still sets the password of. */
  const RESETS = "SELECT u.id FROM auth_tokens t JOIN users u ON u.id = t.user_id WHERE t.id = ?1 AND t.purpose = 'reset' AND t.expires_at > ?2 AND u.status IN ('active', 'pending')";
  /** Whose password the link of a reset mail sets; 410 when it is old or used. */
  r.on("POST", "/api/auth/reset/check", async ({ request, env }) => {
    const id = await tokenId((await readSmallObject(request)).token);
    const u = id && (await env.DB.prepare(`SELECT email FROM users WHERE id = (${RESETS})`).bind(id, until(0)).first<{ email: string }>());
    return u ? json({ email: u.email }) : GONE();
  });
  /** The new password: every session of the account ends, and every other link that would set one. Nobody is signed in by it. */
  r.on("POST", "/api/auth/reset", async ({ request, env }) => {
    const b = await readSmallObject(request), id = await tokenId(b.token), problem = passwordProblem(b.password);
    if (problem) return wrongField("password", problem);
    // Asked first, so that a made-up token costs no hashing; decided in the batch, where one of two at once wins.
    const user = id && (await env.DB.prepare(RESETS).bind(id, until(0)).first<{ id: string }>());
    if (!user) return GONE();
    const hash = await hashPassword(b.password as string, targetIterations(env)), now = until(0);
    const done = await env.DB.batch([
      env.DB.prepare(`UPDATE users SET password_hash = ?3, updated_at = ?2 WHERE id = (${RESETS})`).bind(id, now, hash),
      env.DB.prepare(`DELETE FROM sessions WHERE user_id = (${RESETS})`).bind(id, now),
      env.DB.prepare(`DELETE FROM signin_steps WHERE user_id = (${RESETS})`).bind(id, now),
      // Who tried codes with the old password, or used up its mails, is out: the person is not to wait for that.
      env.DB.prepare(`DELETE FROM rate_limits WHERE key IN (SELECT value FROM json_each(?3)) AND EXISTS (${RESETS})`).bind(id, now, await countersOf(user.id)),
      env.DB.prepare(`DELETE FROM auth_tokens WHERE purpose = 'reset' AND user_id = (${RESETS})`).bind(id, now),
    ]);
    return done[0].meta.changes ? new Response(null, { status: 204 }) : GONE();
  });
}
