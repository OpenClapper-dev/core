/**
 * Sessions (epic #107): an opaque random token, stored only as its SHA-256. One mechanism, two
 * transports: the phone (and its websocket) sends `Authorization: Bearer <token>`, the Studio
 * an HttpOnly cookie. Revoking or blocking takes effect on the next request, which a signed JWT
 * could not do.
 */

/** `dashboard` = the Studio: the value `sessions.client` has held since migration 0021 (kept, not migrated). */
export type SessionClient = "dashboard" | "mobile";

export const COOKIE = "openclapper_session";
const DAY_MS = 86_400_000;
/** Sliding: a session in use is extended, at most once a day. */
const LIFETIME_MS: Record<SessionClient, number> = { dashboard: 30 * DAY_MS, mobile: 180 * DAY_MS };
const RENEW_AFTER_MS = DAY_MS;

export interface SessionUser {
  userId: string;
  email: string;
}

interface Db {
  DB: D1Database;
}

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** 256 random bits for a link or a cookie: what a session and the links of the mails (tokens.ts) are. */
export const randomToken = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

export async function sha256Hex(s: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The request's token: the bearer header wins over the cookie. */
export function requestToken(request: Request): string | null {
  const auth = request.headers.get("Authorization");
  if (auth?.startsWith("Bearer ")) return auth.slice(7).trim() || null;
  for (const part of (request.headers.get("Cookie") ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === COOKIE) return v.join("=") || null;
  }
  return null;
}

/**
 * The cookie outlives the session on purpose (400 days, the browser maximum): the server decides
 * expiry, so sliding renewal never needs to re-send it.
 */
export function sessionCookie(token: string): string {
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${400 * 86_400}`;
}
export const CLEAR_COOKIE = `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

export interface SessionBy { step?: string | null; passkey?: string | null; linked?: string | null; hash?: string | null; proved?: boolean }
/**
 * A session of an account that is still active. `step`: the sign-in step it ends (factors.ts), used up in the same batch, so
 * that one step makes one session at most; null when the step is over, or the account was blocked meanwhile. `passkey`: the
 * one that signed in, or (`linked`) the one whose removal ends this session too. `hash`: the password that was right, which has to
 * be the account's still. Who signed in just now proved who they are; who came from the phone (`proved` false) did not.
 */
export async function createSession(env: Db, userId: string, client: SessionClient, { step = null, passkey = null, linked = null, hash = null, proved = true }: SessionBy = {}): Promise<{ token: string; expiresAt: string } | null> {
  const token = randomToken();
  const now = Date.now(), at = new Date(now).toISOString();
  const expiresAt = new Date(now + LIFETIME_MS[client]).toISOString();
  const [made] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO sessions (id, user_id, client, expires_at, last_used_at, proved_at, passkey_id, by_passkey) SELECT ?1, u.id, ?3, ?4, ?5, ?8, ?6, ?9 FROM users u
       WHERE u.id = ?2 AND u.status = 'active' AND (?10 IS NULL OR u.password_hash = ?10) AND (?7 IS NULL OR EXISTS (SELECT 1 FROM signin_steps st WHERE st.id = ?7 AND st.user_id = u.id AND st.expires_at > ?5))`,
    ).bind(await sha256Hex(token), userId, client, expiresAt, at, passkey ?? linked, step, proved ? at : null, passkey ? 1 : 0, hash),
    env.DB.prepare("DELETE FROM signin_steps WHERE id = ?1").bind(step),
  ]);
  return made.meta.changes ? { token, expiresAt } : null;
}

/** Why a session ended that its client is told of when it asks again. */
export type Ended = "reset" | "factor";
/** SQL: ends the sessions of an account, but `keep`, and every sign-in that is under way. */
export function endSessions(env: Db, userId: string, { keep = null, why = null, steps = true }: { keep?: string | null; why?: Ended | null; steps?: boolean } = {}): D1PreparedStatement[] {
  return [
    ...(why ? [env.DB.prepare("INSERT OR REPLACE INTO ended_sessions (id, reason, ended_at) SELECT id, ?2, ?3 FROM sessions WHERE user_id = ?1 AND id IS NOT ?4").bind(userId, why, new Date().toISOString(), keep)] : []),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1 AND id IS NOT ?2").bind(userId, keep),
    ...(steps ? [env.DB.prepare("DELETE FROM signin_steps WHERE user_id = ?1").bind(userId)] : []),
  ];
}
/** Why the session of this token ended, for who still holds the token; null: nothing is known of it. */
export async function whyEnded(env: Db, token: string): Promise<Ended | null> {
  return (await env.DB.prepare("SELECT reason FROM ended_sessions WHERE id = ?1").bind(await sha256Hex(token)).first<{ reason: Ended }>())?.reason ?? null;
}
const KEEP_ENDED_MS = 30 * DAY_MS;

/** The live session's user, or null (unknown, expired, or the account is not active). */
export async function resolveSession(env: Db, token: string): Promise<SessionUser | null> {
  const id = await sha256Hex(token);
  const row = await env.DB.prepare(
    `SELECT s.client, s.expires_at, s.last_used_at, u.id AS user_id, u.email
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.id = ?1 AND u.status = 'active'`,
  ).bind(id).first<{ client: SessionClient; expires_at: string; last_used_at: string | null; user_id: string; email: string }>();
  const now = Date.now();
  if (!row || Date.parse(row.expires_at) <= now) return null;
  if (!row.last_used_at || now - Date.parse(row.last_used_at) > RENEW_AFTER_MS) {
    await env.DB.prepare("UPDATE sessions SET last_used_at = ?2, expires_at = ?3 WHERE id = ?1")
      .bind(id, new Date(now).toISOString(), new Date(now + LIFETIME_MS[row.client]).toISOString())
      .run();
  }
  return { userId: row.user_id, email: row.email };
}

export async function deleteSession(env: Db, token: string): Promise<void> {
  await env.DB.prepare("DELETE FROM sessions WHERE id = ?1").bind(await sha256Hex(token)).run();
}

/** Daily cron: expired sessions are only clutter (they are already refused). */
export async function purgeExpiredSessions(env: Db): Promise<number> {
  const [res] = await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?1").bind(new Date().toISOString()),
    env.DB.prepare("DELETE FROM ended_sessions WHERE ended_at <= ?1").bind(new Date(Date.now() - KEEP_ENDED_MS).toISOString()),
  ]);
  return res.meta.changes ?? 0;
}
