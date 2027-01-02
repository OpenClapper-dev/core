import type { AccountStatus } from "@openclapper/model";
import { burnVerification, hashPassword, HttpError, json, passwordProblem, postOf, readObject, readSmallObject, targetIterations, verifyPassword, type Router } from "@openclapper/service-kit";
import type { AuthProvider, PublicCtx } from "./provider.ts";
import { registerRegistration } from "./registration.ts";
import { CLEAR_COOKIE, createSession, deleteSession, requestToken, resolveSession, sessionCookie, sha256Hex, type SessionClient } from "./sessions.ts";
import { againToken } from "./tokens.ts";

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
const NOT_ACTIVE: Record<Exclude<AccountStatus, "active">, string> = {
  unconfirmed: "confirm your email first", pending: "this account waits for approval", rejected: "this registration was declined", blocked: "this account is blocked",
};
/**
 * Email + password accounts in D1 (made by an administrator, or registered and approved: registration.ts) and opaque
 * sessions (sessions.ts). The default provider of every build.
 *
 * No brute-force limit on signing in (#224): the account lockout was dropped, since anyone could use it to lock an
 * account out and a 429 told a guesser the email exists. It belongs to the auth revamp (#544). `users.failed_logins` and `locked_until` stay in the schema, unused.
 */
export const provider: AuthProvider = {
  async identify(request, env) {
    const token = requestToken(request);
    return token ? resolveSession(env, token) : null;
  },

  registerPublic(r: Router<PublicCtx>) {
    // `client: "mobile"` gets the token in the body (the phone keeps it in secure storage);
    // the Studio gets it only as an HttpOnly cookie, out of reach of page scripts.
    r.on("POST", "/api/auth/login", async ({ request, env }) => {
      const b = await readSmallObject(request);
      const email = typeof b.email === "string" ? b.email.trim() : "";
      const password = typeof b.password === "string" ? b.password : "";
      // `dashboard` = the Studio: the value `sessions.client` has held since migration 0021.
      const client: SessionClient = b.client === "mobile" ? "mobile" : "dashboard";
      if (!email || !password) throw new HttpError(400, "email and password are required");
      if (email.length > 320 || password.length > 200) throw new HttpError(401, BAD_CREDENTIALS);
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
      if (!ok) throw new HttpError(401, BAD_CREDENTIALS);
      // Only after the right password, so a guesser learns nothing of an account's state. `again`: what has the confirmation sent once more.
      if (user.status !== "active") {
        const again = user.status === "unconfirmed" && postOf(env) ? await againToken(env, user.email, "again_confirm") : undefined;
        return json({ error: NOT_ACTIVE[user.status], status: user.status, again }, 403);
      }

      if (needsRehash) {
        await env.DB.prepare("UPDATE users SET password_hash = ?2 WHERE id = ?1").bind(user.id, await hashPassword(password, target)).run();
      }
      const session = await createSession(env, user.id, client);
      const body = {
        user: { id: user.id, email: user.email, name: user.name },
        expires_at: session.expiresAt,
        ...(client === "mobile" ? { token: session.token } : {}),
      };
      return json(body, 200, client === "dashboard" ? { "set-cookie": sessionCookie(session.token) } : {});
    });

    // Changing one's own password (issue #148). Under /api/auth/ because only this provider has
    // passwords, so it resolves the session itself. A wrong current password answers 403, not 401,
    // which the clients read as "signed out". Every other session of the account ends. (A stolen
    // session can guess the current password here as at sign-in: rate limiting, #224, is the revamp's.)
    r.on("POST", "/api/auth/password", async ({ request, env }) => {
      const token = requestToken(request);
      const me = token ? await resolveSession(env, token) : null;
      if (!token || !me) throw new HttpError(401, "unauthorized");
      const b = await readObject(request);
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
      if (current.length > 200 || !(await verifyPassword(current, user.password_hash, target)).ok) throw new HttpError(403, "the current password is wrong");
      await env.DB.batch([
        env.DB.prepare("UPDATE users SET password_hash = ?2, updated_at = ?3 WHERE id = ?1")
          .bind(me.userId, await hashPassword(password, target), new Date().toISOString()),
        // A link of a mail that would set another one is over too.
        env.DB.prepare("DELETE FROM auth_tokens WHERE user_id = ?1 AND purpose = 'reset'").bind(me.userId),
        env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1 AND id != ?2").bind(me.userId, await sha256Hex(token)),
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
  },

  async allow() {
    return true;
  },
};
