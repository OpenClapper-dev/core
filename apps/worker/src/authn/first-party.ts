import { REGISTRATION, type AccountStatus } from "@openclapper/model";
import { burnVerification, hashPassword, HttpError, json, passwordProblem, readObject, readSmallObject, targetIterations, verifyPassword, type Router } from "@openclapper/service-kit";
import type { AuthProvider, PublicCtx } from "./provider.ts";
import { networkOf, over, tooMany, uncount } from "./limits.ts";
import { registerRegistration } from "./registration.ts";
import { afterPassword, forgetCounters, loadAccount, notProved, oneTry, proofsOf, refuse, sessionOf } from "./factors.ts";
import { registerSecondFactor } from "./second-factor.ts";
import { CLEAR_COOKIE, deleteSession, endSessions, requestToken, resolveSession, whyEnded, type SessionClient } from "./sessions.ts";

interface UserRow {
  id: string;
  email: string;
  name: string | null;
  password_hash: string;
  status: AccountStatus;
}

/** One answer for an unknown email and a wrong password, so sign-in does not reveal who has an account. */
const BAD_CREDENTIALS = "wrong email or password";
/** Why the right password does not sign in. */
const NOT_ACTIVE: Record<Exclude<AccountStatus, "active" | "unconfirmed">, string> = {
  pending: "this account waits for approval", rejected: "this registration was declined", blocked: "this account is blocked",
};
/**
 * Email + password accounts in D1 (made by an administrator, or registered and approved: registration.ts) and opaque
 * sessions (sessions.ts). The default provider of every build.
 *
 * The password is the first half of signing in: a second factor follows where the account has one (factors.ts, #544). Wrong
 * passwords are limited per network only (limits.ts), before the account is looked up: a lockout per account was dropped
 * (#224), since anyone could use it to lock an account out and its 429 told a guesser the email exists. What is limited per
 * account comes after the right password. `users.failed_logins` and `locked_until` stay in the schema, unused.
 */
export const provider: AuthProvider = {
  async identify(request, env) {
    const token = requestToken(request);
    return token ? resolveSession(env, token) : null;
  },
  async whyNot(request, env) {
    const token = requestToken(request);
    return token ? whyEnded(env, token) : null;
  },

  registerPublic(r: Router<PublicCtx>) {
    // `client: "mobile"` gets the token in the body (the phone keeps it in secure storage);
    // the Studio gets it only as an HttpOnly cookie, out of reach of page scripts.
    r.on("POST", "/api/auth/login", async (ctx) => {
      const { request, env } = ctx;
      const b = await readSmallObject(request);
      const email = typeof b.email === "string" ? b.email.trim() : "";
      const password = typeof b.password === "string" ? b.password : "";
      // `dashboard` = the Studio: the value `sessions.client` has held since migration 0021.
      const client: SessionClient = b.client === "mobile" ? "mobile" : "dashboard";
      if (!email || !password) throw new HttpError(400, "email and password are required");
      if (email.length > 320 || password.length > 200) throw new HttpError(401, BAD_CREDENTIALS);
      // Counted before the password is checked, so that many tries at once all count; one that signs in is taken back.
      const network = `sign-in:${networkOf(request)}`, wait = await over(env, network, REGISTRATION.signInsPerNetwork, REGISTRATION.signInWindow);
      if (wait !== null) return tooMany("limit", wait);
      const target = targetIterations(env);
      const user = await env.DB.prepare(
        "SELECT id, email, name, password_hash, status FROM users WHERE email = ?1 COLLATE NOCASE",
      ).bind(email).first<UserRow>();
      // An unknown email costs the same PBKDF2 work as a wrong password, so timing does not tell them apart.
      if (!user) {
        await burnVerification(password, target);
        throw new HttpError(401, BAD_CREDENTIALS);
      }
      const { ok, needsRehash } = await verifyPassword(password, user.password_hash, target);
      // An unconfirmed one has no password: it answers like an address without an account, or registering it would tell.
      if (!ok || user.status === "unconfirmed") throw new HttpError(401, BAD_CREDENTIALS);
      // Only after the right password, so a guesser learns nothing of an account's state.
      if (user.status !== "active") return json({ error: NOT_ACTIVE[user.status], status: user.status }, 403);

      if (needsRehash) {
        const hash = await hashPassword(password, target), done = await env.DB.prepare("UPDATE users SET password_hash = ?2 WHERE id = ?1 AND password_hash = ?3").bind(user.id, hash, user.password_hash).run();
        if (done.meta.changes) user.password_hash = hash;
      }
      await uncount(env, network);
      return (await afterPassword(ctx, user.id, client, user.password_hash)) ?? json({ error: BAD_CREDENTIALS }, 401);
    });

    // Changing one's own password (issue #148). Under /api/auth/ because only this provider has
    // passwords, so it resolves the session itself. A wrong current password answers 403, not 401,
    // which the clients read as "signed out". Every other session of the account ends. With a second factor that is asked
    // for first (#544); wrong current passwords count as wrong codes do, so a stolen session cannot guess for long.
    r.on("POST", "/api/auth/password", async (ctx) => {
      const { request, env } = ctx, me = await sessionOf(ctx), account = await loadAccount(env, ctx.url.hostname, me.userId);
      const b = await readObject(request), again = proofsOf(account, me).includes("password") ? null : notProved(me);
      if (again) return again;
      const current = typeof b.current === "string" ? b.current : "";
      if (!current) throw new HttpError(400, "current is required");
      const problem = passwordProblem(b.password);
      if (problem) throw new HttpError(400, problem);
      const password = b.password as string;
      if (password === current) throw new HttpError(400, "the new password is the same as the current one");
      const target = targetIterations(env);
      const user = await env.DB.prepare("SELECT password_hash FROM users WHERE id = ?1")
        .bind(me.userId).first<Pick<UserRow, "password_hash">>();
      if (!user) throw new HttpError(401, "unauthorized");
      const no = await oneTry(ctx, account, me.client, "passwords", async () => (current.length > 200 || !(await verifyPassword(current, user.password_hash, target)).ok ? refuse(403, "password", "the current password is wrong") : null));
      if (no) return no;
      await env.DB.batch([
        env.DB.prepare("UPDATE users SET password_hash = ?2, updated_at = ?3 WHERE id = ?1")
          .bind(me.userId, await hashPassword(password, target), new Date().toISOString()),
        // A link of a mail that would set another one is over too.
        env.DB.prepare("DELETE FROM auth_tokens WHERE user_id = ?1 AND purpose = 'reset'").bind(me.userId),
        ...endSessions(env, me.userId, { keep: me.id }),
        await forgetCounters(env, me.userId),
      ]);
      return new Response(null, { status: 204 });
    });

    // Works without a valid session (an expired one still clears the cookie).
    r.on("POST", "/api/auth/logout", async ({ request, env }) => {
      const token = requestToken(request);
      if (token) await deleteSession(env, token);
      return new Response(null, { status: 204, headers: { "set-cookie": CLEAR_COOKIE } });
    });

    registerRegistration(r);
    registerSecondFactor(r);
  },

  async allow() {
    return true;
  },
};
