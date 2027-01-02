/**
 * Passkeys (#544): making one, signing in with one, and using one to prove it again. What one says is checked in
 * webauthn.ts; here is what the database knows: the challenge, which is ours, for this purpose and client, five minutes old
 * at most and used up by the first answer, right or wrong; and the account.
 */
import { clientName, passkeyNameProblem, REGISTRATION, SECOND_FACTOR } from "@openclapper/model";
import { HttpError, json, mails, readSmallObject, type Router } from "@openclapper/service-kit";
import type { Env } from "../index.ts";
import { claimStep, isEnough, loadAccount, notProved, oneHasToStay, owned, refuse, sessionOf, signedIn, startAnew, STEP_GONE, stepFor, tell, tellChange, userHandle, type Account, type Owner, type Session, type Step } from "./factors.ts";
import { networkOf, over, tooMany, uncount } from "./limits.ts";
import { placeOf, type Place } from "./place.ts";
import type { PublicCtx } from "./provider.ts";
import { endSessions, randomToken, sha256Hex, type SessionClient } from "./sessions.ts";
import { until } from "./tokens.ts";
import { ALGORITHMS, challengeOf, checkNew, checkUse, PasskeyError, type Expected, type NewPasskey } from "./webauthn.ts";

/** An attestation may carry a maker's certificates, though none are asked for. */
const MOST = 65_536;
type Purpose = "signin" | "create" | "again";
const TIMEOUT = SECOND_FACTOR.challengeFor * 1000;

const noPlace = () => refuse(403, "off", "no passkeys here: this installation has no address of its own (APP_URL)");
/** Where a client's passkeys come from: a step or a session of the phone may also be in the Studio's page inside the app, which has the page's origin. */
const expected = (p: Place, client: SessionClient, signingIn: boolean): Expected | null =>
  client === "dashboard" ? p.studio : signingIn ? p.phone : { ...p.studio, packages: p.phone?.packages ?? [], origins: [...(p.phone?.origins ?? []), ...p.studio.origins] };

async function newChallenge(env: Env, purpose: Purpose, client: SessionClient, o: Owner | null): Promise<string> {
  const challenge = randomToken();
  // Anybody can ask for one, so each new one clears some that ran out: the table holds no more than five minutes' worth.
  await env.DB.batch([
    env.DB.prepare("DELETE FROM passkey_challenges WHERE id IN (SELECT id FROM passkey_challenges WHERE expires_at <= ?1 ORDER BY expires_at LIMIT 50)").bind(until(0)),
    env.DB.prepare("INSERT INTO passkey_challenges (id, purpose, client, step_id, session_id, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)").bind(await sha256Hex(challenge), purpose, client, ...(o ? owned(o) : [null, null]), until(SECOND_FACTOR.challengeFor)),
  ]);
  return challenge;
}
/** The challenge a credential answers, used up by asking; null: not ours, too old, used, or for something else. */
async function takeChallenge(env: Env, credential: unknown, purpose: Purpose, client: SessionClient, o: Owner | null): Promise<string | null> {
  const challenge = challengeOf(credential);
  if (!challenge) return null;
  const [step, session] = o ? owned(o) : [null, null];
  const row = await env.DB.prepare("DELETE FROM passkey_challenges WHERE id = ?1 RETURNING purpose, client, step_id, session_id, expires_at").bind(await sha256Hex(challenge)).first<{ purpose: Purpose; client: SessionClient; step_id: string | null; session_id: string | null; expires_at: string }>();
  return row && row.purpose === purpose && row.client === client && row.step_id === step && row.session_id === session && row.expires_at > until(0) ? challenge : null;
}
/** One answer for everything that is wrong with a passkey; why is for the log, without what would name the person. */
const refused = (why: string) => { console.warn(`passkey: refused (${why})`); return refuse(403, "passkey", "this passkey was not accepted"); };
/** The checks touch nothing but what came, so whatever they throw is its fault. */
async function checked<T>(check: () => Promise<T>): Promise<T | Response> {
  try { return await check(); } catch (e) { return refused(e instanceof PasskeyError ? e.message : `unreadable: ${(e as Error).name}`); }
}

interface Row { id: string; user_id: string; public_key: string; sign_count: number; backup_eligible: number }
const byCredential = (env: Env, credential: unknown, rpId: string) => {
  const id = (credential as { id?: unknown } | null)?.id;
  return env.DB.prepare("SELECT id, user_id, public_key, sign_count, backup_eligible FROM passkeys WHERE credential_id = ?1 AND rp_id = ?2").bind(typeof id === "string" ? id.slice(0, 2000) : "", rpId).first<Row>();
};
/** A passkey's use, checked against what is stored and written down; of two uses at once with one counter, one counts. */
async function accept(env: Env, credential: unknown, challenge: string, at: Expected, row: Row, known: boolean): Promise<true | Response> {
  const is = await checked(() => checkUse(credential, challenge, at, { publicKey: JSON.parse(row.public_key) as JsonWebKey, signCount: row.sign_count, eligible: row.backup_eligible === 1, userHandle: userHandle(row.user_id) }, known));
  if (is instanceof Response) return is;
  const done = await env.DB.prepare("UPDATE passkeys SET sign_count = ?2, backed_up = ?3, last_used_at = ?4 WHERE id = ?1 AND sign_count = ?5").bind(row.id, is.signCount, is.synced ? 1 : 0, until(0), row.sign_count).run();
  return done.meta.changes ? true : refused("used twice at once");
}

/** What a browser or Android is asked to sign with (PublicKeyCredentialRequestOptionsJSON). */
const requestOptions = (rpId: string, challenge: string, ids: string[] = []) => ({ challenge, rpId, allowCredentials: ids.map((id) => ({ type: "public-key", id })), userVerification: "required", timeout: TIMEOUT });
const idsOf = async (env: Env, user: string, rpId: string) => (await env.DB.prepare("SELECT credential_id FROM passkeys WHERE user_id = ?1 AND rp_id = ?2").bind(user, rpId).all<{ credential_id: string }>()).results.map((r) => r.credential_id);

/** Options to prove it again with a passkey of the account. */
export async function againOptions(ctx: PublicCtx, s: Session): Promise<Response> {
  const p = placeOf(ctx.env, ctx.url.hostname);
  return p ? json({ options: requestOptions(p.rpId, await newChallenge(ctx.env, "again", s.client, s), await idsOf(ctx.env, s.userId, p.rpId)) }) : noPlace();
}
/** Whether the passkey is one of this account; else the refusal. */
export async function againWith(ctx: PublicCtx, s: Session, credential: unknown): Promise<true | Response> {
  const p = placeOf(ctx.env, ctx.url.hostname), at = p && expected(p, s.client, false);
  if (!p || !at) return noPlace();
  const challenge = await takeChallenge(ctx.env, credential, "again", s.client, s), row = await byCredential(ctx.env, credential, p.rpId);
  if (!challenge) return refused("no such challenge");
  return row && row.user_id === s.userId ? accept(ctx.env, credential, challenge, at, row, true) : refused("not one of this account");
}

/** Who makes a passkey: somebody signed in who proved it, or somebody whose sign-in ends with setting one up. */
async function maker(ctx: PublicCtx, body: Record<string, unknown>, setup: boolean): Promise<{ owner: Owner; account: Account } | Response> {
  if (setup) {
    const step = await stepFor(ctx, body), account = step && (await loadAccount(ctx.env, ctx.url.hostname, step.userId));
    return step && account && step.state === "setup" && !isEnough(account) ? { owner: step, account } : STEP_GONE();
  }
  const s = await sessionOf(ctx);
  return notProved(s) ?? { owner: s, account: await loadAccount(ctx.env, ctx.url.hostname, s.userId) };
}
const manyOf = (env: Env, user: string) => env.DB.prepare("SELECT count(*) AS n FROM passkeys WHERE user_id = ?1").bind(user).first<{ n: number }>().then((r) => r!.n);
const FULL = () => refuse(409, "full", `an account has ${SECOND_FACTOR.passkeys} passkeys at most: remove one first`);

async function options(ctx: PublicCtx, setup: boolean): Promise<Response> {
  const { env, url } = ctx, p = placeOf(env, url.hostname), who = await maker(ctx, await readSmallObject(ctx.request), setup);
  if (who instanceof Response) return who;
  if (!p || (setup && !expected(p, who.owner.client, true))) return noPlace();
  const { owner, account } = who;
  if ((await manyOf(env, account.id)) >= SECOND_FACTOR.passkeys) return FULL();
  return json({
    options: {
      challenge: await newChallenge(env, "create", owner.client, owner), rp: { id: p.rpId, name: "OpenClapper" }, user: { id: userHandle(account.id), name: account.email, displayName: account.name ?? account.email },
      pubKeyCredParams: ALGORITHMS.map((alg) => ({ type: "public-key", alg })), excludeCredentials: (await idsOf(env, account.id, p.rpId)).map((id) => ({ type: "public-key", id })),
      authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "required" }, attestation: "none", timeout: TIMEOUT,
    },
  });
}

async function create(ctx: PublicCtx, setup: boolean): Promise<Response> {
  const { env, url, request } = ctx, p = placeOf(env, url.hostname), b = await readSmallObject(request, MOST), who = await maker(ctx, b, setup);
  if (who instanceof Response) return who;
  const { owner, account } = who, at = p && expected(p, owner.client, setup), challenge = await takeChallenge(env, b.credential, "create", owner.client, owner);
  if (!p || !at) return noPlace();
  if (!challenge) return refused("no such challenge");
  const made_in = clientName(request.headers.get("user-agent"), owner.client === "mobile" ? "phone" : "studio"), name = b.name === undefined ? made_in : b.name, bad = passkeyNameProblem(name);
  if (bad) return refuse(400, "field", bad, { field: "name" });
  const is: NewPasskey | Response = await checked(() => checkNew(b.credential, challenge, at));
  if (is instanceof Response) return is;
  if (owner.kind === "step" && !(await claimStep(env, owner as Step))) return STEP_GONE();
  const id = crypto.randomUUID(), now = until(0);
  // Counted in the statement that adds it. An id that is taken, by whomever, is refused: it would take their sign-in over.
  const added = await env.DB.prepare(
    `INSERT INTO passkeys (id, user_id, credential_id, public_key, sign_count, backup_eligible, backed_up, rp_id, aaguid, name, made_in, created_at)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12 WHERE (SELECT count(*) FROM passkeys WHERE user_id = ?2) < ?13 ON CONFLICT (credential_id) DO NOTHING`,
  ).bind(id, account.id, is.credentialId, JSON.stringify(is.publicKey), is.signCount, is.eligible ? 1 : 0, is.synced ? 1 : 0, p.rpId, is.aaguid, (name as string).trim(), made_in, now, SECOND_FACTOR.passkeys).run();
  if (!added.meta.changes) return (await manyOf(env, account.id)) >= SECOND_FACTOR.passkeys ? FULL() : refused("the id is taken");
  tell(ctx, (by) => mails.passkeyAdded(by, account, (name as string).trim(), made_in));
  const made = { passkey: { id, name: (name as string).trim() } };
  if (owner.kind === "session") {
    // Sign-ins that were about to set something up have nothing to set up any more: they start again.
    await env.DB.batch([env.DB.prepare("UPDATE sessions SET passkey_id = ?2 WHERE id = ?1 AND passkey_id IS NULL").bind(owner.id, id), env.DB.prepare("DELETE FROM signin_steps WHERE user_id = ?1 AND state = 'setup'").bind(account.id)]);
    return json(made, 201);
  }
  const res = await signedIn(env, account, owner.client, { step: owner.id, linked: id }, made);
  if (!res) return STEP_GONE();
  // The first factor of the account: whoever else is in, came with the password alone.
  const mine = await env.DB.prepare("SELECT id FROM sessions WHERE passkey_id = ?1").bind(id).first<{ id: string }>();
  await env.DB.batch(endSessions(env, account.id, { keep: mine?.id, why: "factor" }));
  return res;
}

export function registerPasskeys(r: Router<PublicCtx>) {
  /** JSON { client? }: a challenge for signing in, without saying who one is. Each sign-in page asks for one. */
  r.on("POST", "/api/auth/passkey/options", async (ctx) => {
    const { env, url, request } = ctx, client: SessionClient = (await readSmallObject(request)).client === "mobile" ? "mobile" : "dashboard", p = placeOf(env, url.hostname);
    if (!p || !expected(p, client, true)) return noPlace();
    const wait = await over(env, `passkey:${networkOf(request)}`, SECOND_FACTOR.challengesPerNetwork, SECOND_FACTOR.challengeWindow);
    return wait !== null ? tooMany("limit", wait) : json({ options: requestOptions(p.rpId, await newChallenge(env, "signin", client, null)) });
  });
  /** JSON { credential, client? }: signs in with a passkey alone, which was unlocked by its person. */
  r.on("POST", "/api/auth/passkey", async (ctx) => {
    const { env, url, request } = ctx, b = await readSmallObject(request, MOST), client: SessionClient = b.client === "mobile" ? "mobile" : "dashboard", p = placeOf(env, url.hostname), at = p && expected(p, client, true);
    if (!p || !at) return noPlace();
    const network = `sign-in:${networkOf(request)}`, wait = await over(env, network, REGISTRATION.signInsPerNetwork, REGISTRATION.signInWindow);
    if (wait !== null) return tooMany("limit", wait);
    const challenge = await takeChallenge(env, b.credential, "signin", client, null);
    if (!challenge) return refused("no such challenge");
    const row = await byCredential(env, b.credential, p.rpId);
    // Who holds a passkey learns that it was removed; its id is random, so nobody asks for somebody else's.
    if (!row) return refuse(403, "passkey-gone", "this passkey no longer works here");
    const ok = await accept(env, b.credential, challenge, at, row, false);
    if (ok !== true) return ok;
    const u = (await env.DB.prepare("SELECT id, email, name, status FROM users WHERE id = ?1").bind(row.user_id).first<{ id: string; email: string; name: string | null; status: string }>())!;
    if (u.status !== "active") return json({ error: `this account is ${u.status}`, status: u.status }, 403);
    await uncount(env, network);
    await startAnew(env, u.id);
    return (await signedIn(env, u, client, { passkey: row.id })) ?? refused("the account is not active");
  });

  r.on("POST", "/api/auth/passkeys/options", (ctx) => options(ctx, false));
  r.on("POST", "/api/auth/passkeys", (ctx) => create(ctx, false));
  r.on("POST", "/api/auth/step/passkey/options", (ctx) => options(ctx, true));
  r.on("POST", "/api/auth/step/passkey", (ctx) => create(ctx, true));

  /** JSON { name }. */
  r.on("PATCH", "/api/auth/passkeys/:id", async (ctx, { id }) => {
    const s = await sessionOf(ctx), { name } = await readSmallObject(ctx.request), bad = passkeyNameProblem(name);
    if (bad) return refuse(400, "field", bad, { field: "name" });
    const done = await ctx.env.DB.prepare("UPDATE passkeys SET name = ?3 WHERE id = ?1 AND user_id = ?2").bind(id, s.userId, (name as string).trim()).run();
    if (!done.meta.changes) throw new HttpError(404, "no such passkey");
    return new Response(null, { status: 204 });
  });
  /** Removes it, and ends the other sessions it signed in or was made in: a lost phone is signed out by this. */
  r.on("DELETE", "/api/auth/passkeys/:id", async (ctx, { id }) => {
    const s = await sessionOf(ctx), no = notProved(s), { env, url } = ctx;
    if (no) return no;
    const a = await loadAccount(env, url.hostname, s.userId), row = await env.DB.prepare("SELECT rp_id FROM passkeys WHERE id = ?1 AND user_id = ?2").bind(id, s.userId).first<{ rp_id: string }>();
    if (!row) throw new HttpError(404, "no such passkey");
    const here = row.rp_id === placeOf(env, url.hostname)?.rpId;
    if (here && !isEnough(a, { ...a.has, passkeys: a.has.passkeys - 1 })) return refuse(409, "required", "this installation requires a second factor: set up another one first");
    // Asked again in the statements: two removed at the same moment would leave none.
    const stays = "(?3 = 0 OR EXISTS (SELECT 1 FROM authenticators WHERE user_id = ?2) OR EXISTS (SELECT 1 FROM passkeys o WHERE o.user_id = ?2 AND o.rp_id = ?4 AND o.id != ?1))", by = [id, s.userId, here ? oneHasToStay(a) : 0, row.rp_id];
    const [, gone] = await env.DB.batch([
      env.DB.prepare(`DELETE FROM sessions WHERE passkey_id = ?1 AND id != ?5 AND ${stays}`).bind(...by, s.id),
      env.DB.prepare(`DELETE FROM passkeys WHERE id = ?1 AND user_id = ?2 AND ${stays}`).bind(...by),
    ]);
    if (!gone.meta.changes) return refuse(409, "required", "this installation requires a second factor: set up another one first");
    tellChange(ctx, a, "passkey-off");
    return new Response(null, { status: 204 });
  });
}
