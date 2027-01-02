/**
 * How often something may be done without a user (#749): counted in D1 (`rate_limits`), one row per thing counted, in a
 * window that starts with the first time. One statement counts and answers, so requests at the same moment all count.
 */
import { json } from "@openclapper/service-kit";
import { sha256Hex } from "./sessions.ts";

interface Db { DB: D1Database }

/** Counts one more of `what` ("register:203.0.113.7"). Null: within the limit; else the seconds until it counts anew. */
export async function over(env: Db, what: string, limit: number, seconds: number): Promise<number | null> {
  const now = Date.now();
  const row = (await env.DB.prepare(
    `INSERT INTO rate_limits (key, count, resets_at) VALUES (?1, 1, ?2)
     ON CONFLICT (key) DO UPDATE SET count = CASE WHEN resets_at <= ?3 THEN 1 ELSE count + 1 END, resets_at = CASE WHEN resets_at <= ?3 THEN excluded.resets_at ELSE resets_at END
     RETURNING count, resets_at`,
  ).bind(await sha256Hex(what), new Date(now + seconds * 1000).toISOString(), new Date(now).toISOString()).first<{ count: number; resets_at: string }>())!;
  return row.count <= limit ? null : Math.max(1, Math.ceil((Date.parse(row.resets_at) - now) / 1000));
}

/** Whether `what` is at its limit, without counting: null, or the seconds until it counts anew. For what counts only once it was done. */
export async function full(env: Db, what: string, limit: number): Promise<number | null> {
  const now = Date.now();
  const row = await env.DB.prepare("SELECT resets_at FROM rate_limits WHERE key = ?1 AND count >= ?2 AND resets_at > ?3").bind(await sha256Hex(what), limit, new Date(now).toISOString()).first<{ resets_at: string }>();
  return row && Math.max(1, Math.ceil((Date.parse(row.resets_at) - now) / 1000));
}
/** Takes one count back: it was counted before it was known to be harmless. */
export const uncount = async (env: Db, what: string) => env.DB.prepare("UPDATE rate_limits SET count = count - 1 WHERE key = ?1 AND count > 0").bind(await sha256Hex(what)).run();

/** The answer to one too many: why, and the seconds until it counts anew. */
export const tooMany = (reason: "limit" | "wait" | "spent", seconds: number) => json({ error: "too many tries", reason, retry_after: seconds }, 429);

/** Daily cron: what no longer counts. */
export const purgeLimits = (env: Db) => env.DB.prepare("DELETE FROM rate_limits WHERE resets_at <= ?1").bind(new Date().toISOString()).run();

/**
 * The network a request comes from: its IPv4 address, or the first 64 bits of its IPv6 address, which is what one
 * connection gets. Cloudflare sets the header itself; without it (local development) all requests are one network.
 */
export function networkOf(request: Request): string {
  const ip = request.headers.get("CF-Connecting-IP")?.trim().toLowerCase() ?? "";
  if (!ip.includes(":")) return ip || "none";
  const [head, tail] = ip.split("::"), groups = head ? head.split(":") : [];
  if (tail !== undefined) { const rest = tail ? tail.split(":") : []; while (groups.length + rest.length < 8) groups.push("0"); groups.push(...rest); }
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":");
}
