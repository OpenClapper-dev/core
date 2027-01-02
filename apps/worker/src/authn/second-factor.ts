/**
 * The routes of the second factor (#544): the step after the right password, the account's security page, and proving it
 * again. The rules are in factors.ts and packages/model (secondFactor.ts), passkeys in passkeys.ts.
 */
import { maskedEmail, passkeyProvider, SECOND_FACTOR, type PasskeyEntry, type SecurityState } from "@openclapper/model";
import { json, NO_PASSWORD, readSmallObject, targetIterations, verifyPassword, type Router } from "@openclapper/service-kit";
import type { Env } from "../index.ts";
import {
  afterFactor, appStatements, askOf, checkTyped, claimStep, isEnough, loadAccount, newRecovery, notProved, oneHasToStay, oneTry, proofsOf, proved, provedFor, proveApp, refuse, sendCode, sentAnswer, sessionOf, signedIn, startApp, STEP_GONE, stepFor, tellChange, userHandle,
  type Account, type Step,
} from "./factors.ts";
import { againOptions, againWith, registerPasskeys } from "./passkeys.ts";
import { placeOf } from "./place.ts";
import type { PublicCtx } from "./provider.ts";
import { hasKey } from "./secrets.ts";
import { endSessions, randomToken, sha256Hex } from "./sessions.ts";
import { tokenId, until } from "./tokens.ts";
import { base32, keyUri, newSecret } from "./totp.ts";

const done = () => new Response(null, { status: 204 });
const noKey = () => refuse(403, "off", "no authenticator apps here: this installation has no key to keep theirs with (SECOND_FACTOR_KEY)");
/** The key of an authenticator app as its page shows it: for the QR code, and to type. */
async function offerApp(ctx: PublicCtx, o: Parameters<typeof startApp>[1], email: string): Promise<Response> {
  const secret = newSecret(), at = placeOf(ctx.env, ctx.url.hostname);
  return (await startApp(ctx, o, secret)) ? json({ key: base32(secret), uri: keyUri(secret, email, at?.rpId ?? ctx.url.hostname) }) : noKey();
}

/** A step that is at its setting up, while there is still something to set up: another device may have been first. */
async function setupStep(ctx: PublicCtx, body: Record<string, unknown>): Promise<{ step: Step; account: Account } | null> {
  const step = await stepFor(ctx, body), account = step && (await loadAccount(ctx.env, ctx.url.hostname, step.userId));
  return step && account && step.state === "setup" && !isEnough(account) ? { step, account } : null;
}

async function security(ctx: PublicCtx): Promise<SecurityState> {
  const { env, url } = ctx, s = await sessionOf(ctx), a = await loadAccount(env, url.hostname, s.userId), place = placeOf(env, url.hostname), ask = askOf(a);
  const [keys, app, codes] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare("SELECT id, credential_id, name, made_in, created_at, last_used_at, aaguid, backed_up, rp_id FROM passkeys WHERE user_id = ?1 ORDER BY created_at DESC").bind(s.userId),
    env.DB.prepare("SELECT created_at FROM authenticators WHERE user_id = ?1").bind(s.userId),
    env.DB.prepare("SELECT max(created_at) AS made, sum(used_at IS NULL) AS left FROM recovery_codes WHERE user_id = ?1").bind(s.userId),
  ]);
  const list = keys.results as unknown as { id: string; credential_id: string; name: string; made_in: string; created_at: string; last_used_at: string | null; aaguid: string | null; backed_up: number; rp_id: string }[];
  const { made, left } = codes.results[0] as { made: string | null; left: number | null }, here = list.filter((k) => k.rp_id === place?.rpId);
  return {
    email: a.email, masked: maskedEmail(a.email), can: { mail: a.canMail, app: hasKey(env, url.hostname), passkeys: !!place }, requires: a.requires,
    factor: a.has.app ? "app" : ask === "mail" ? "mail" : "none", mail_on: a.has.mail, app_since: (app.results[0] as { created_at: string } | undefined)?.created_at ?? null,
    may: { mail_off: a.requires === "off", app_off: isEnough(a, { ...a.has, app: false }), last_passkey: isEnough(a, { ...a.has, passkeys: 0 }) },
    passkeys: list.map((k): PasskeyEntry => ({
      id: k.id, name: k.name, made_in: k.made_in, created_at: k.created_at, last_used_at: k.last_used_at, provider: passkeyProvider(k.aaguid), synced: k.backed_up === 1, host: k.rp_id === place?.rpId ? null : k.rp_id, here: k.id === s.passkey, now: k.id === s.passkey && s.byPasskey,
    })),
    recovery: made ? { left: left ?? 0, made } : null,
    again: { ways: proofsOf(a, s), recovery: (left ?? 0) > 0, proved: provedFor(s) },
    signal: place && { rp_id: place.rpId, user: userHandle(a.id), accepted: here.map((k) => k.credential_id) },
  };
}

/** The password of the account, for one that has nothing else to prove it with. */
async function checkPassword(env: Env, user: string, typed: unknown): Promise<Response | null> {
  const row = await env.DB.prepare("SELECT password_hash FROM users WHERE id = ?1").bind(user).first<{ password_hash: string }>();
  const ok = typeof typed === "string" && typed.length <= 200 && (await verifyPassword(typed, row?.password_hash ?? NO_PASSWORD, targetIterations(env))).ok;
  return ok ? null : refuse(403, "password", "the password is wrong");
}

export function registerSecondFactor(r: Router<PublicCtx>) {
  // ---------- The step after the right password ----------

  /** JSON { code } or { recovery }, and { step } from the phone: signed in, or on to setting up what the installation requires. */
  r.on("POST", "/api/auth/step", async (ctx) => {
    const b = await readSmallObject(ctx.request), step = await stepFor(ctx, b);
    if (!step || step.state !== "code") return STEP_GONE();
    const a = await loadAccount(ctx.env, ctx.url.hostname, step.userId), typed = await checkTyped(ctx, a, step, b);
    return typed instanceof Response ? typed : afterFactor(ctx.env, a, step, typed.left === null ? {} : { recovery_left: typed.left });
  });
  /** Another code by e-mail. */
  r.on("POST", "/api/auth/step/send", async (ctx) => {
    const step = await stepFor(ctx, await readSmallObject(ctx.request)), a = step && (await loadAccount(ctx.env, ctx.url.hostname, step.userId));
    return step && a && step.state === "code" && askOf(a) === "mail" ? sentAnswer(await sendCode(ctx, a, step)) : STEP_GONE();
  });
  /** An authenticator app, where the installation requires a factor and the account has none: its key, then its first code. */
  r.on("POST", "/api/auth/step/app", async (ctx) => {
    const at = await setupStep(ctx, await readSmallObject(ctx.request));
    return at ? offerApp(ctx, at.step, at.account.email) : STEP_GONE();
  });
  r.on("POST", "/api/auth/step/app/confirm", async (ctx) => {
    const { env } = ctx, b = await readSmallObject(ctx.request), at = await setupStep(ctx, b);
    if (!at) return STEP_GONE();
    const app = await proveApp(ctx, at.step, b.code);
    if (app instanceof Response) return app;
    if (!(await claimStep(env, at.step))) return STEP_GONE();
    const { codes, statements } = await newRecovery(env, at.account.id);
    // Who else is signed in came with less than is required now. The step stays: the session it makes uses it up.
    await env.DB.batch([...appStatements(env, at.step, app), ...statements, ...endSessions(env, at.account.id, { why: "factor", steps: false })]);
    tellChange(ctx, at.account, "app-on");
    return (await signedIn(env, at.account, at.step.client, { step: at.step.id }, { recovery: codes })) ?? STEP_GONE();
  });

  // ---------- Settings › Security ----------

  r.on("GET", "/api/auth/security", async (ctx) => json(await security(ctx)));

  /** Proving it again: a code by e-mail, if that is the way. */
  r.on("POST", "/api/auth/prove/send", async (ctx) => {
    await readSmallObject(ctx.request);
    const s = await sessionOf(ctx), a = await loadAccount(ctx.env, ctx.url.hostname, s.userId);
    return askOf(a) === "mail" ? sentAnswer(await sendCode(ctx, a, s)) : refuse(409, "off", "no code by e-mail is asked for");
  });
  r.on("POST", "/api/auth/prove/passkey", async (ctx) => { await readSmallObject(ctx.request); return againOptions(ctx, await sessionOf(ctx)); });
  /** JSON { code }, { recovery }, { credential } or, for an account without a second factor, { password }. */
  r.on("POST", "/api/auth/prove", async (ctx) => {
    const { env, url } = ctx, b = await readSmallObject(ctx.request), s = await sessionOf(ctx), a = await loadAccount(env, url.hostname, s.userId);
    let no: Response | null = null;
    if (b.credential !== undefined) { const ok = await againWith(ctx, s, b.credential); if (ok !== true) no = ok; }
    else if (b.password !== undefined) no = proofsOf(a, s).includes("password") ? await oneTry(ctx, a, s.client, "passwords", () => checkPassword(env, a.id, b.password)) : refuse(403, "password", "the password is not enough here");
    else { const typed = await checkTyped(ctx, a, s, b); if (typed instanceof Response) no = typed; }
    if (no) return no;
    await proved(env, s);
    return json({ proved: SECOND_FACTOR.againFor });
  });

  /** JSON { on }: the code by e-mail. Both ask first: on ends every other session, which a stolen one is not to do to the person; off is refused where the installation requires a factor. */
  r.on("PUT", "/api/auth/security/mail", async (ctx) => {
    const { env, url } = ctx, { on } = await readSmallObject(ctx.request), s = await sessionOf(ctx), a = await loadAccount(env, url.hostname, s.userId);
    if (typeof on !== "boolean") return refuse(400, "field", "on is true or false", { field: "on" });
    if (!a.canMail) return refuse(409, "off", "this installation sends no mail");
    const no = notProved(s);
    if (no) return no;
    if (!on && a.requires !== "off") return refuse(409, "required", "this installation requires a second factor");
    if (on === a.has.mail) return done();
    await env.DB.batch([env.DB.prepare("UPDATE users SET mail_code = ?2 WHERE id = ?1").bind(a.id, on ? 1 : 0), ...(on ? endSessions(env, a.id, { keep: s.id, why: "factor" }) : [])]);
    tellChange(ctx, a, on ? "mail-on" : "mail-off");
    return done();
  });
  /** An authenticator app: its key, then its first code, which puts it in place of the code by mail or of the app before, and makes new recovery codes. */
  r.on("POST", "/api/auth/security/app", async (ctx) => {
    await readSmallObject(ctx.request);
    const s = await sessionOf(ctx), no = notProved(s);
    return no ?? offerApp(ctx, s, (await loadAccount(ctx.env, ctx.url.hostname, s.userId)).email);
  });
  r.on("POST", "/api/auth/security/app/confirm", async (ctx) => {
    const { env, url } = ctx, b = await readSmallObject(ctx.request), s = await sessionOf(ctx), no = notProved(s);
    if (no) return no;
    const app = await proveApp(ctx, s, b.code);
    if (app instanceof Response) return app;
    const a = await loadAccount(env, url.hostname, s.userId), { codes, statements } = await newRecovery(env, a.id);
    await env.DB.batch([...appStatements(env, s, app), ...statements, ...endSessions(env, a.id, { keep: s.id, why: "factor" })]);
    tellChange(ctx, a, "app-on");
    return json({ recovery: codes });
  });
  r.on("DELETE", "/api/auth/security/app", async (ctx) => {
    const { env, url } = ctx, s = await sessionOf(ctx), no = notProved(s), a = await loadAccount(env, url.hostname, s.userId), without = { ...a.has, app: false };
    if (no) return no;
    if (!a.has.app) return done();
    if (!isEnough(a, without)) return refuse(409, "required", "this installation requires a second factor: set up another one first");
    // Asked again in the statement: a passkey may be removed at the same moment, and one of the two has to stay.
    const [gone] = await env.DB.batch([
      env.DB.prepare("DELETE FROM authenticators WHERE user_id = ?1 AND (?2 = 0 OR EXISTS (SELECT 1 FROM passkeys WHERE user_id = ?1 AND rp_id = ?3))").bind(a.id, oneHasToStay(a), placeOf(env, url.hostname)?.rpId ?? ""),
      env.DB.prepare("DELETE FROM signin_steps WHERE user_id = ?1").bind(a.id),
    ]);
    if (!gone.meta.changes) return refuse(409, "required", "this installation requires a second factor: set up another one first");
    tellChange(ctx, a, askOf({ ...a, has: without }) === "mail" ? "app-off" : "app-off-none");
    return done();
  });
  /** New recovery codes, shown this once; the ones from before stop working. */
  r.on("POST", "/api/auth/security/recovery", async (ctx) => {
    await readSmallObject(ctx.request);
    const { env, url } = ctx, s = await sessionOf(ctx), no = notProved(s);
    if (no) return no;
    const a = await loadAccount(env, url.hostname, s.userId), { codes, statements } = await newRecovery(env, a.id);
    await env.DB.batch(statements);
    tellChange(ctx, a, "codes");
    return json({ recovery: codes });
  });

  // ---------- From the phone into the browser ----------

  /** A way for the phone's person into the browser of the same device, once and for a minute: the token of `#/open/<token>`. */
  r.on("POST", "/api/auth/open", async (ctx) => {
    await readSmallObject(ctx.request);
    const s = await sessionOf(ctx), token = randomToken();
    if (s.client !== "mobile") return refuse(403, "off", "for the phone app");
    await ctx.env.DB.prepare("INSERT INTO signin_steps (id, user_id, client, state, passkey_id, expires_at) VALUES (?1, ?2, 'dashboard', 'open', ?3, ?4)").bind(await sha256Hex(token), s.userId, s.passkey, until(SECOND_FACTOR.openFor)).run();
    return json({ token });
  });
  const opens = async ({ env }: PublicCtx, v: unknown) => {
    const id = await tokenId(v), u = id && (await env.DB.prepare("SELECT u.id, u.email, u.name, st.passkey_id FROM signin_steps st JOIN users u ON u.id = st.user_id WHERE st.id = ?1 AND st.state = 'open' AND st.expires_at > ?2").bind(id, until(0)).first<{ id: string; email: string; name: string | null; passkey_id: string | null }>());
    return u ? { id: id as string, u } : null;
  };
  /** JSON { token }: whom it signs in, so that the page asks before: a link of somebody else's would sign one in as them. */
  r.on("POST", "/api/auth/open/check", async (ctx) => { const o = await opens(ctx, (await readSmallObject(ctx.request)).token); return o ? json({ email: o.u.email }) : STEP_GONE(); });
  r.on("POST", "/api/auth/open/use", async (ctx) => {
    const o = await opens(ctx, (await readSmallObject(ctx.request)).token);
    return (o && (await signedIn(ctx.env, o.u, "dashboard", { step: o.id, linked: o.u.passkey_id, proved: false }))) ?? STEP_GONE();
  });

  registerPasskeys(r);
}
