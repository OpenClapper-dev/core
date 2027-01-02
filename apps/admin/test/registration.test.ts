/** Deciding on registrations in the admin plane, its settings for them and the mails (#749). */
import { env } from "cloudflare:workers";
import type { Mail } from "@openclapper/service-kit";
import { beforeEach, describe, expect, test } from "vitest";
import worker, { type Env } from "../src/index.ts";

let mail: Mail[] = [];
const e: Env = { ...env, ADMIN_DEV_BYPASS: "true", APP_URL: "https://studio.example.org", MAIL_FROM: "x <x@example.org>", MAILER: { async send(m) { mail.push(m); } } };
const silent: Env = { ...e, MAILER: undefined };
const failing: Env = { ...e, MAILER: { async send() { throw new Error("no"); } } };
async function call<T = Record<string, unknown>>(method: string, path: string, body: unknown, status: number, by: Env = e): Promise<T> {
  const res = await worker.fetch(new Request(`http://localhost:8788${path}`, { method, headers: body === undefined ? {} : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), by);
  const text = await res.text();
  expect(res.status, text).toBe(status);
  return JSON.parse(text) as T;
}
async function made(status: string) {
  const id = crypto.randomUUID(), email = `${id.slice(0, 8)}@example.com`;
  await env.DB.batch([env.DB.prepare("INSERT INTO users (id, email, name, password_hash, status) VALUES (?1, ?2, 'Mira Okafor', 'x', ?3)").bind(id, email, status), env.DB.prepare("INSERT INTO auth_tokens (id, purpose, user_id, expires_at) VALUES (?1, 'reset', ?2, '2999')").bind(crypto.randomUUID(), id)]);
  return { id, email };
}
const row = (id: string) => env.DB.prepare("SELECT status, rejected_at, (SELECT count(*) FROM workspaces WHERE owner_user_id = u.id AND kind = 'personal') AS workspaces, (SELECT count(*) FROM workspace_members WHERE user_id = u.id AND role = 'owner') AS owns, (SELECT count(*) FROM auth_tokens WHERE user_id = u.id) AS links FROM users u WHERE id = ?1").bind(id).first();
const trail = async (id: string) => (await env.DB.prepare("SELECT action, detail FROM admin_audit WHERE target_user_id = ?1 ORDER BY at").bind(id).all<{ action: string; detail: string }>()).results.map((r) => [r.action, JSON.parse(r.detail)]);

beforeEach(() => { mail = []; });

describe("approve and reject", () => {
  test("approve: active with a personal workspace and a mail, once", async () => {
    const u = await made("pending");
    expect(await call("POST", `/api/users/${u.id}/approve`, {}, 200)).toEqual({ mail: "sent" });
    expect(await row(u.id)).toMatchObject({ status: "active", workspaces: 1, owns: 1 });
    expect(mail).toMatchObject([{ to: u.email, subject: "Your OpenClapper account is ready" }]);
    await call("POST", `/api/users/${u.id}/approve`, {}, 409);
    await call("POST", `/api/users/${u.id}/reject`, {}, 409);
    expect(await row(u.id)).toMatchObject({ status: "active", workspaces: 1 });
    expect(await trail(u.id)).toEqual([["registration.approve", { mail: "sent" }]]);
  });

  test("two operators at once: one decides, one is told so, one row in the trail", async () => {
    const u = await made("pending");
    const res = await Promise.all(["approve", "reject", "approve"].map((what) => worker.fetch(new Request(`http://localhost:8788/api/users/${u.id}/${what}`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }), e)));
    // An approval may follow a rejection; whatever happened is in the trail, and there is one workspace at most.
    const went = res.filter((r) => r.status === 200).length;
    expect(await trail(u.id)).toHaveLength(went);
    const now = (await row(u.id))!, there = now.status === "active" ? 1 : 0;
    expect(now).toMatchObject({ workspaces: there, owns: there });
  });

  test("reject: no way in, a mail unless switched off; approved after all", async () => {
    const u = await made("pending"), quiet = await made("pending");
    expect(await call("POST", `/api/users/${u.id}/reject`, {}, 200)).toEqual({ mail: "sent" });
    expect(mail[0]).toMatchObject({ to: u.email, subject: "Your registration at OpenClapper" });
    expect(await row(u.id)).toMatchObject({ status: "rejected", rejected_at: expect.any(String), workspaces: 0, links: 0 });
    expect(await call("POST", `/api/users/${quiet.id}/reject`, { mail: false }, 200)).toEqual({ mail: "none" });
    await call("POST", `/api/users/${quiet.id}/reject`, { mail: "no" }, 400);
    expect(mail).toHaveLength(1);
    await call("POST", `/api/users/${u.id}/approve`, {}, 200);
    expect(await row(u.id)).toMatchObject({ status: "active", rejected_at: null, workspaces: 1 });
    expect(await trail(u.id)).toEqual([["registration.reject", { mail: "sent" }], ["registration.approve", { mail: "sent", after: "rejected" }]]);
  });

  test("a mail that fails does not undo the decision, and the trail says so", async () => {
    const u = await made("pending");
    expect(await call("POST", `/api/users/${u.id}/approve`, {}, 200, failing)).toEqual({ mail: "failed" });
    expect(await trail(u.id)).toEqual([["registration.approve", { mail: "failed" }]]);
  });

  test("nothing else makes a registration an account: no status, no password, no name", async () => {
    for (const status of ["unconfirmed", "pending", "rejected"]) {
      const u = await made(status);
      for (const patch of [{ status: "active" }, { name: "x" }, { features: [] }, { email: "other@example.com" }]) await call("PATCH", `/api/users/${u.id}`, patch, 409);
      await call("POST", `/api/users/${u.id}/password`, undefined, 409);
      expect(await row(u.id)).toMatchObject({ status });
      await call("POST", "/api/users", { email: u.email }, 409);
      await call("DELETE", `/api/users/${u.id}`, undefined, 200);
      expect(await env.DB.prepare("SELECT 1 FROM auth_tokens WHERE user_id = ?1").bind(u.id).first()).toBeNull();
    }
    const un = await made("unconfirmed");
    await call("POST", `/api/users/${un.id}/approve`, {}, 409);
    await call("POST", `/api/users/${un.id}/reject`, {}, 409);
  });

  test("a new address, a new password or blocking ends the links that set a password", async () => {
    for (const end of [(id: string) => call("PATCH", `/api/users/${id}`, { email: `n-${id.slice(0, 8)}@example.com` }, 200), (id: string) => call("PATCH", `/api/users/${id}`, { status: "blocked" }, 200), (id: string) => call("POST", `/api/users/${id}/password`, undefined, 200)]) {
      const u = await made("active");
      await end(u.id);
      expect(await row(u.id)).toMatchObject({ links: 0 });
    }
  });
});

describe("the settings", () => {
  test("off by default; switched on only where mail can be sent; each change in the trail", async () => {
    const off = { mode: "off", notify: false, notify_to: "", cap: 50 };
    expect(await call("GET", "/api/settings", undefined, 200)).toMatchObject({ registration: off, mail: { from: "x <x@example.org>", missing: [] }, turnstile: false });
    expect(await call("GET", "/api/settings", undefined, 200, { ...silent, MAIL_FROM: "", APP_URL: "" })).toMatchObject({ mail: { from: null, missing: ["RESEND_API_KEY", "MAIL_FROM", "APP_URL"] } });
    await call("PUT", "/api/settings", { registration: { mode: "approval" } }, 409, silent);
    expect(await call("PUT", "/api/settings", { registration: { mode: "approval" } }, 200)).toEqual({ registration: { ...off, mode: "approval" } });
    await call("PUT", "/api/settings", { registration: { notify: true } }, 400);
    await call("PUT", "/api/settings", { registration: { mode: "open" } }, 400);
    await call("PUT", "/api/settings", { registration: { notify: true, notify_to: "op@example.org" } }, 200);
    await call("PUT", "/api/settings", { registration: { cap: 7 } }, 200);
    expect(await call("GET", "/api/settings", undefined, 200)).toMatchObject({ registration: { mode: "approval", notify: true, notify_to: "op@example.org", cap: 7 } });
    const { results } = await env.DB.prepare("SELECT detail FROM admin_audit WHERE action = 'settings.update' ORDER BY at").all<{ detail: string }>();
    expect(results.map((r) => JSON.parse(r.detail))).toEqual([{ registration: { mode: "approval" } }, { registration: { notify: true, notify_to: "op@example.org" } }, { registration: { cap: 7 } }]);
    expect(await env.DB.prepare("SELECT value FROM admin_settings WHERE key = 'admin_url'").first()).toEqual({ value: "http://localhost:8788/" });
  });

  test("a test mail to the operator; what went wrong is said", async () => {
    expect(await call("POST", "/api/mail/test", {}, 200)).toEqual({ sent: "admin@localhost" });
    expect(mail[0].to).toBe("admin@localhost");
    await call("POST", "/api/mail/test", {}, 502, failing);
    await call("POST", "/api/mail/test", {}, 409, silent);
  });
});
