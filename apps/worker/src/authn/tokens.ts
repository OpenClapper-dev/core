/**
 * The tokens of the mails' links and of "Send again" (#749): random, stored only as their SHA-256, each for one purpose
 * and for a while. Whether one still works is asked in the statement that uses it, so it works once.
 */
import { REGISTRATION } from "@openclapper/model";
import { randomToken, sha256Hex } from "./sessions.ts";

interface Db { DB: D1Database }
export type Again = "again_confirm" | "again_reset";
export const until = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString();

/** What lets a page have the mail to this address sent once more, without the form and its Turnstile: for a day. It says nothing about an account. One row per form that was sent, so as many as the limits let through. */
export async function againToken(env: Db, email: string, purpose: Again): Promise<string> {
  const token = randomToken();
  await env.DB.prepare("INSERT INTO auth_tokens (id, purpose, email, expires_at) VALUES (?1, ?2, ?3, ?4)").bind(await sha256Hex(token), purpose, email, until(REGISTRATION.confirmFor)).run();
  return token;
}
/** A token as a client sends it: its id in the table, or null for what is none. */
export const tokenId = async (v: unknown): Promise<string | null> => (typeof v === "string" && /^[A-Za-z0-9_-]{43}$/.test(v) ? sha256Hex(v) : null);

/** Daily cron: tokens that ran out. One that confirms stays with its account for 30 days, so that its page can say what became of it. */
export const purgeTokens = (env: Db) => env.DB.prepare("DELETE FROM auth_tokens WHERE expires_at <= CASE purpose WHEN 'confirm' THEN ?2 ELSE ?1 END").bind(until(0), until(-30 * 86_400)).run();
