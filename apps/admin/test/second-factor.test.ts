/** What the operator sees of an account's second factor, resets, and requires (#544). */
import { env } from "cloudflare:workers";
import type { Mail } from "@openclapper/service-kit";
import { beforeEach, expect, test } from "vitest";
import worker, { type Env } from "../src/index.ts";

let mail: Mail[] = [];
const e: Env = { ...env, ADMIN_DEV_BYPASS: "true", APP_URL: "https://studio.example.org", MAIL_FROM: "x <x@example.org>", MAILER: { async send(m) { mail.push(m); } } };
async function call<T = Record<string, unknown>>(method: string, path: string, body: unknown, status: number, by: Env = e): Promise<T> {
  const res = await worker.fetch(new Request(`http://localhost:8788${path}`, { method, headers: body === undefined ? {} : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), by);
  const text = await res.text();
  expect(res.status, text).toBe(status);
  return JSON.parse(text) as T;
}
const sql = (q: string, ...v: unknown[]) => env.DB.prepare(q).bind(...v);
async function made(full = true, status = "active") {
  const id = crypto.randomUUID(), email = `${id.slice(0, 8)}@example.com`;
  await env.DB.batch([
    sql("INSERT INTO users (id, email, name, password_hash, status, mail_code) VALUES (?1, ?2, 'Mira Okafor', 'x', ?3, ?4)", id, email, status, full ? 1 : 0),
    sql("INSERT INTO sessions (id, user_id, client, expires_at) VALUES (?1, ?2, 'mobile', '2999')", `s-${id}`, id), sql("INSERT INTO signin_steps (id, user_id, client, state, expires_at) VALUES (?1, ?2, 'mobile', 'code', '2999')", `t-${id}`, id),
    ...(full ? [sql("INSERT INTO authenticators (user_id, secret) VALUES (?1, 'v1.x')", id), sql("INSERT INTO passkeys (id, user_id, credential_id, public_key, rp_id, name, made_in) VALUES (?1, ?1, ?1, '{}', 'x', 'x', 'x')", id),
      sql("INSERT INTO recovery_codes (user_id, hash, created_at) VALUES (?1, 'a', 'x')", id), sql("INSERT INTO recovery_codes (user_id, hash, created_at, used_at) VALUES (?1, 'b', 'x', 'x')", id)] : []),
  ]);
  return { id, email };
}
const has = async (id: string) => (await call<{ users: { id: string; second_factor: object; sessions: number }[] }>("GET", "/api/users", undefined, 200)).users.find((u) => u.id === id)!;
const trail = async (id: string) => (await sql("SELECT action, detail FROM admin_audit WHERE target_user_id = ?1", id).all<{ action: string; detail: string }>()).results.map((r) => [r.action, JSON.parse(r.detail)]);
beforeEach(async () => { mail = []; await env.DB.prepare("DELETE FROM admin_settings").run(); });

test("reset: all of it goes, every session and sign-in ends and says why, a mail, a row in the trail without anything secret", async () => {
  const u = await made(), other = await made();
  expect(await has(u.id)).toMatchObject({ sessions: 1, second_factor: { mail: true, app: true, passkeys: 1, recovery: 1 } });
  expect(JSON.stringify(await has(u.id))).not.toContain("v1.x");
  expect(await call("POST", `/api/users/${u.id}/second-factor`, {}, 200)).toEqual({ mail: "sent" });
  expect(await has(u.id)).toMatchObject({ sessions: 0, second_factor: { mail: true, app: false, passkeys: 0, recovery: 0 } });
  expect(await has(other.id)).toMatchObject({ sessions: 1, second_factor: { app: true, passkeys: 1, recovery: 1 } });
  expect(await sql("SELECT reason FROM ended_sessions WHERE id = ?1", `s-${u.id}`).first()).toEqual({ reason: "reset" });
  expect(await sql("SELECT 1 FROM signin_steps WHERE user_id = ?1", u.id).first()).toBeNull();
  expect(mail).toMatchObject([{ to: u.email, subject: "An administrator reset the second factor of your OpenClapper account" }]);
  expect(await trail(u.id)).toEqual([["user.second-factor", { app: true, passkeys: 1, recovery: 1, sessions: 1, mail: "sent" }]]);
});
test("an account that turned its code off starts with it again; a mail that fails undoes nothing; a registration has nothing to reset", async () => {
  const u = await made(false), waiting = await made(false, "pending");
  expect(await call("POST", `/api/users/${u.id}/second-factor`, {}, 200, { ...e, MAILER: { async send() { throw new Error("no"); } } })).toEqual({ mail: "failed" });
  expect(await has(u.id)).toMatchObject({ second_factor: { mail: true } });
  expect((await trail(u.id))[0][1]).toMatchObject({ mail: "failed" });
  await call("POST", `/api/users/${waiting.id}/second-factor`, {}, 409);
  await call("POST", `/api/users/${crypto.randomUUID()}/second-factor`, {}, 404);
  expect(await call("POST", `/api/users/${(await made()).id}/second-factor`, {}, 200, { ...e, MAILER: undefined })).toEqual({ mail: "none" });
});
test("blocking and a new password end the sign-ins under way too", async () => {
  const a = await made(), b = await made();
  await call("PATCH", `/api/users/${a.id}`, { status: "blocked" }, 200);
  await call("POST", `/api/users/${b.id}/password`, undefined, 200);
  for (const u of [a, b]) { expect(await sql("SELECT 1 FROM signin_steps WHERE user_id = ?1", u.id).first()).toBeNull(); expect(await has(u.id)).toMatchObject({ sessions: 0, second_factor: { app: true } }); }
});
test("what the installation requires: off unless set, strict, in the trail once per change; what the environment gives is shown", async () => {
  expect(await call("GET", "/api/settings", undefined, 200)).toMatchObject({ sign_in: { require: "off" }, passkeys: { host: "studio.example.org", packages: [], certificates: 0 } });
  for (const bad of [{}, { require: true }, { require: "on" }, { require: "any", x: 1 }, null]) await call("PUT", "/api/settings", { sign_in: bad }, 400);
  for (let i = 0; i < 2; i++) expect(await call("PUT", "/api/settings", { sign_in: { require: "strong" } }, 200)).toMatchObject({ sign_in: { require: "strong" } });
  expect(await call("GET", "/api/settings", undefined, 200, { ...e, APP_URL: "", ANDROID_PACKAGE: "org.openclapper, org.openclapper.dev", ANDROID_CERT_SHA256: "AA".repeat(32) })).toMatchObject({ sign_in: { require: "strong" }, passkeys: { host: null, packages: ["org.openclapper", "org.openclapper.dev"], certificates: 1 } });
  const { results } = await env.DB.prepare("SELECT detail FROM admin_audit WHERE action = 'settings.update'").all<{ detail: string }>();
  expect(results.map((r) => JSON.parse(r.detail))).toMatchObject([{ sign_in: { require: "strong" } }]);
});

// What the security review of #801 found.
const counted = async (id: string) => { const key = async (what: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${what}:${id}`))), (b) => b.toString(16).padStart(2, "0")).join(""); return Promise.all(["wrong-code", "wrong-code-locks", "code-mail-hour", "code-mail-day", "proof-mail-hour", "proof-mail-day"].map(key)); };
test("L2: the reset and a new password take back what was counted against the account, and nobody else's", async () => {
  for (const path of ["second-factor", "password"]) {
    const u = await made(), other = await made(), mine = await counted(u.id), theirs = await counted(other.id);
    await env.DB.batch([...mine, ...theirs].map((k) => sql("INSERT INTO rate_limits (key, count, resets_at) VALUES (?1, 1000000, '2999')", k)));
    await call("POST", `/api/users/${u.id}/${path}`, {}, 200);
    const left = (await env.DB.prepare("SELECT key FROM rate_limits").all<{ key: string }>()).results.map((r) => r.key);
    expect(mine.filter((k) => left.includes(k)), path).toEqual([]);
    expect(theirs.every((k) => left.includes(k))).toBe(true);
  }
});
test("L5: a stricter setting signs out who has nothing that counts, says why and how many; a looser one nobody", async () => {
  await env.DB.batch(["DELETE FROM sessions", "DELETE FROM admin_audit"].map((q) => env.DB.prepare(q)));
  const app = await made(), off = await made(false), mailed = await made(false), key = await made(false), moved = await made(false);
  await env.DB.batch([
    sql("UPDATE users SET mail_code = 1 WHERE id = ?1", mailed.id), sql("DELETE FROM passkeys WHERE user_id = ?1", app.id),
    ...[[key.id, "studio.example.org"], [moved.id, "studio.old.example"]].map(([id, host]) => sql("INSERT INTO passkeys (id, user_id, credential_id, public_key, rp_id, name, made_in) VALUES (?1, ?1, ?1, '{}', ?2, 'x', 'x')", id, host)),
  ]);
  const inside = async () => (await env.DB.prepare("SELECT user_id FROM sessions").all<{ user_id: string }>()).results.map((r) => r.user_id).sort(), put = (require: string, n: number) => call("PUT", "/api/settings", { sign_in: { require } }, 200).then((r) => expect(r).toEqual({ sign_in: { require }, signed_out: n }));
  // With mail the code counts: only who turned it off, and has no passkey of this address, had nothing.
  await put("any", 2);
  expect(await inside()).toEqual([app.id, mailed.id, key.id].sort());
  expect(await sql("SELECT reason FROM ended_sessions WHERE id = ?1", `s-${off.id}`).first()).toEqual({ reason: "factor" });
  expect(await sql("SELECT 1 FROM signin_steps WHERE user_id = ?1", off.id).first()).toBeNull();
  await put("strong", 1);
  expect(await inside()).toEqual([app.id, key.id].sort());
  await put("any", 0); await put("off", 0);
  expect(await inside()).toEqual([app.id, key.id].sort());
  const { results } = await env.DB.prepare("SELECT detail FROM admin_audit ORDER BY at, rowid").all<{ detail: string }>();
  expect(results.map((r) => JSON.parse(r.detail).signed_out)).toEqual([2, 1, undefined, undefined]);
});
test("L5: without mail the code does not count either", async () => {
  await env.DB.prepare("DELETE FROM sessions").run();
  const u = await made(false); await sql("UPDATE users SET mail_code = 1 WHERE id = ?1", u.id).run();
  expect(await call("PUT", "/api/settings", { sign_in: { require: "any" } }, 200, { ...e, MAILER: undefined })).toMatchObject({ signed_out: 1 });
});
