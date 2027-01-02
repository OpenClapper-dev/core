/** The second factor end to end (authn/factors.ts, second-factor.ts, passkeys.ts, #544): what a step grants, what codes and passkeys open, what asks again, who is told. */
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { SECOND_FACTOR, type SecurityState } from "@openclapper/model";
import type { Mail } from "@openclapper/service-kit";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import worker, { type Env } from "../../src/index.ts";
import { sha256Hex } from "../../src/authn/sessions.ts";
import { codeOf, stepAt } from "../../src/authn/totp.ts";
import { b64url, concat, utf8 } from "../../src/authn/bytes.ts";
import { softPasskey, type SoftPasskey } from "../authenticator.ts";
import { newUser, ok, runCron, uuid, type User } from "./helpers.ts";

const HOST = "studio.example.org", ORIGIN = `https://${HOST}`, CERT = "AA".repeat(32), APP = `android:apk-key-hash:${"qqqq".repeat(10)}qqo`;
let mail: (Mail & { from: string })[] = [], down = false;
const site: Env = { ...env, APP_URL: ORIGIN, MAIL_FROM: "OpenClapper <no-reply@example.org>", MAILER: { async send(m) { if (down) throw new Error("down"); mail.push(m); } }, SECOND_FACTOR_KEY: "a key of the installation, 32 long", ANDROID_PACKAGE: "org.openclapper", ANDROID_CERT_SHA256: CERT };
const silent: Env = { ...site, MAILER: undefined, MAIL_FROM: "" };

/** One client: its cookies as a browser keeps them, or the phone with its token, each in a network of its own. */
class Client {
  cookies = new Map<string, string>(); token: string | null = null; step: string | undefined;
  ip = `2001:db8:${uuid().slice(0, 4)}:${uuid().slice(0, 4)}::1`;
  constructor(public phone = false, public e: Env = site) {}
  async ask(method: string, path: string, body?: Record<string, unknown>, e = this.e): Promise<Response> {
    const h = new Headers({ "CF-Connecting-IP": this.ip, "user-agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/141.0 Safari/537.36" });
    if (this.cookies.size) h.set("cookie", [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "));
    if (this.token) h.set("authorization", `Bearer ${this.token}`);
    if (body !== undefined) h.set("content-type", "application/json");
    const ctx = createExecutionContext(), sent = body && this.phone && this.step && /^(step|open)/.test(path) ? { step: this.step, ...body } : body;
    const res = await worker.fetch(new Request(`${ORIGIN}/api/${path.startsWith("/") ? path.slice(1) : `auth/${path}`}`, { method, headers: h, body: sent && JSON.stringify(sent) }), e, ctx);
    await waitOnExecutionContext(ctx);
    for (const c of res.headers.getSetCookie()) { const [, k, v] = /^([^=]+)=([^;]*)/.exec(c)!; if (v) this.cookies.set(k, v); else this.cookies.delete(k); }
    const got = (await res.clone().json().catch(() => null)) as { token?: string; step?: { token?: string } } | null;
    if (this.phone && path !== "open" && got?.token) this.token = got.token;
    if (got?.step?.token) this.step = got.step.token;
    return res;
  }
  post = <T = Record<string, unknown>>(path: string, body: Record<string, unknown> = {}, status: number | number[] = 200) => ok<T>(this.ask("POST", path, body), status);
  login = (u: User, status: number | number[] = 200, password = u.password) => this.post<{ step?: { ask: string; to: string; wait?: number; spent?: number; unsent?: true }; user?: { id: string }; status?: string }>("login", { email: u.email, password, client: this.phone ? "mobile" : "studio" }, status);
  security = () => ok<SecurityState>(this.ask("GET", "security"));
  /** Whether the API knows somebody here. */
  async inside() { return (await this.ask("GET", "/me")).status === 200; }
}
const code = () => /(\d{3}) (\d{3})/.exec(mail.at(-1)!.text)!.slice(1).join("");
const other = (c: string) => String((Number(c) + 1) % 1_000_000).padStart(6, "0");
const user = () => newUser({ signIn: false });
/** Signed in with the password and the code by e-mail. */
async function signedIn(u: User, phone = false, e = site): Promise<Client> {
  const c = new Client(phone, e);
  if ((await c.login(u)).step) await c.post("step", { code: code() });
  expect(await c.inside()).toBe(true);
  return c;
}
/** The code an authenticator app shows for a key; `back`: periods ago. A code works once, so a test that needs several winds the last one back. */
const appCode = (key: string, back = 0) => codeOf(unbase32(key), stepAt(Date.now()) - back);
function unbase32(s: string) { let bits = ""; for (const c of s) bits += "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0"); return Uint8Array.from(bits.match(/.{8}/g)!, (b) => parseInt(b, 2)); }
const windBack = (u: User) => env.DB.prepare("UPDATE authenticators SET last_step = 0 WHERE user_id = ?1").bind(u.id).run();
async function withApp(c: Client): Promise<{ key: string; recovery: string[] }> {
  const { key } = await c.post<{ key: string }>("security/app"), { recovery } = await c.post<{ recovery: string[] }>("security/app/confirm", { code: await appCode(key) });
  return { key, recovery };
}
/** Makes a passkey in a session or a step. */
async function withPasskey(c: Client, at = "passkeys", p?: SoftPasskey, status: number | number[] = [200, 201]) {
  const { options } = await c.post<{ options: { challenge: string; rp: { id: string }; user: { id: string } } }>(`${at}/options`);
  p ??= await softPasskey(options.rp.id, c.phone ? APP : ORIGIN);
  const made = await c.post<{ passkey: { id: string; name: string } }>(at === "passkeys" ? at : "step/passkey", { credential: await p.create({ challenge: options.challenge }) }, status);
  return { p, userHandle: options.user.id, ...made };
}
const usePasskey = async (c: Client, p: SoftPasskey, userHandle: string, more: object = {}) => {
  const { options } = await c.post<{ options: { challenge: string } }>("passkey/options", { client: c.phone ? "mobile" : "studio" });
  return c.ask("POST", "passkey", { client: c.phone ? "mobile" : "studio", credential: await p.get({ challenge: options.challenge, userHandle, ...more }) });
};
const require = (v: string) => env.DB.prepare("INSERT INTO admin_settings (key, value) VALUES ('sign_in', ?1) ON CONFLICT (key) DO UPDATE SET value = excluded.value").bind(JSON.stringify({ require: v })).run();
/** Longer ago than what was proved holds. */
const later = (u: User) => env.DB.prepare("UPDATE sessions SET proved_at = '2020-01-01T00:00:00.000Z' WHERE user_id = ?1").bind(u.id).run();
const forget = () => env.DB.prepare("DELETE FROM rate_limits").run();
const count = (sql: string, id: string) => env.DB.prepare(`SELECT count(*) AS n FROM ${sql}`).bind(id).first<{ n: number }>().then((r) => r!.n);

beforeEach(async () => { mail = []; down = false; await forget(); await env.DB.prepare("DELETE FROM admin_settings").run(); vi.spyOn(console, "warn").mockImplementation(() => {}); vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); });

describe("the step after the right password", () => {
  test("grants nothing: no session, no token, no account data, on either client", async () => {
    const u = await user();
    for (const phone of [false, true]) {
      const c = new Client(phone), got = await c.login(u);
      expect(got).toEqual({ step: { ask: "mail", to: `u•••@test.invalid`, wait: 60, ...(phone ? { token: expect.stringMatching(/^[\w-]{43}$/) } : {}) } });
      expect(await count("sessions WHERE user_id = ?1", u.id)).toBe(phone ? 1 : 0);
      // Its token opens nothing but the step, neither as a session's cookie nor as a bearer.
      const t = phone ? c.step! : c.cookies.get("openclapper_signin")!;
      for (const h of [{ cookie: `openclapper_session=${t}` }, { authorization: `Bearer ${t}` }, { cookie: `openclapper_signin=${t}` }] as Record<string, string>[]) for (const path of ["/api/me", "/api/projects", "/api/auth/security"]) {
        expect((await worker.fetch(new Request(ORIGIN + path, { headers: h }), site, createExecutionContext())).status).toBe(401);
      }
      expect(await c.post("step", { code: code() })).toMatchObject({ user: { id: u.id } });
      expect(await c.inside()).toBe(true);
    }
  });

  test("its cookie is HttpOnly, for the sign-in routes only, and goes when it is over", async () => {
    const u = await user(), c = new Client(), res = await c.ask("POST", "login", { email: u.email, password: u.password });
    expect(res.headers.getSetCookie()).toEqual([expect.stringMatching(/^openclapper_signin=[\w-]{43}; Path=\/api\/auth; HttpOnly; Secure; SameSite=Strict; Max-Age=1800$/)]);
    const done = await c.ask("POST", "step", { code: code() });
    expect(done.headers.getSetCookie().map((x) => x.split(";")[0])).toEqual([expect.stringMatching(/^openclapper_session=.{43}$/), "openclapper_signin="]);
    expect(JSON.stringify(await done.json())).not.toMatch(/token/);
  });

  test("belongs to the client that started it, and nobody else's code opens it", async () => {
    const u = await user(), phone = new Client(true), studio = new Client();
    await phone.login(u); const phones = code();
    await studio.login(u); const studios = code();
    expect(await studio.post("step", { code: phones }, 403)).toMatchObject({ reason: "code" });
    // The phone's token in a browser's cookie, and the cookie's in a phone's body, are no step.
    const swapped = new Client(); swapped.cookies.set("openclapper_signin", phone.step!);
    await swapped.post("step", { code: phones }, 410);
    await new Client(true).post("step", { step: studio.cookies.get("openclapper_signin"), code: studios }, 410);
    await new Client().post("step", { code: studios }, 410);
    await phone.post("step", { code: phones });
    await studio.post("step", { code: studios });
  });

  test("is over after half an hour, after one use, and when the password, a factor or the account changes", async () => {
    const u = await user(), c = new Client();
    await c.login(u); let right = code();
    await env.DB.prepare("UPDATE signin_steps SET expires_at = '2020'").run();
    expect(await c.post("step", { code: right }, 410)).toMatchObject({ reason: "gone" });
    await c.login(u); right = code();
    const t = c.cookies.get("openclapper_signin")!;
    await c.post("step", { code: right });
    c.cookies.set("openclapper_signin", t);
    await c.post("step", { code: right }, 410);
    const waiting = new Client();
    for (const change of [async () => { await ok(c.ask("POST", "password", { current: u.password, password: `${u.password}x` }), 204); u.password += "x"; }, async () => { await withApp(c); }]) {
      await waiting.login(u); const mine = [...mail].reverse().find((m) => m.subject.startsWith("Your code"));
      await change();
      if (mine) await waiting.post("step", { code: /(\d{3}) (\d{3})/.exec(mine.text)!.slice(1).join("") }, 410);
    }
  });

  test("a wrong password says nothing of a factor, whatever the account has", async () => {
    const plain = await user(), app = await user();
    await withApp(await signedIn(app));
    mail = [];
    const say = async (email: string) => { const r = await new Client().ask("POST", "login", { email, password: "wrong password" }); return [r.status, await r.text(), r.headers.getSetCookie()]; };
    const unknown = await say("nobody@test.invalid");
    expect(await say(plain.email)).toEqual(unknown);
    expect(await say(app.email)).toEqual(unknown);
    expect(mail).toEqual([]);
  });

  test("an account blocked meanwhile does not get in", async () => {
    const u = await user(), c = new Client();
    await c.login(u);
    await env.DB.prepare("UPDATE users SET status = 'blocked' WHERE id = ?1").bind(u.id).run();
    await c.post("step", { code: code() }, 401);
    expect(await count("sessions WHERE user_id = ?1", u.id)).toBe(0);
  });

  test("without mail, and with it turned off, the password alone signs in, as before", async () => {
    const u = await user();
    expect(await new Client(true, silent).login(u)).toMatchObject({ user: { id: u.id } });
    await env.DB.prepare("UPDATE users SET mail_code = 0 WHERE id = ?1").bind(u.id).run();
    expect(await new Client().login(u)).toMatchObject({ user: { id: u.id } });
    expect(mail).toEqual([]);
  });
});

describe("the code by e-mail", () => {
  test("its mail: the code first, never in the subject, where it was asked for, no name of ours to answer to", async () => {
    await new Client().login(await user());
    expect(mail[0]).toMatchObject({ subject: "Your code to sign in to OpenClapper" });
    expect(mail[0].text).toMatch(new RegExp(`^\\d{3} \\d{3}\\n\\nis the code to sign in to OpenClapper at ${HOST}\\. It works once, for 10 minutes\\.\\n\\nAsked for on \\d{1,2} \\w{3} \\d{4} at \\d\\d:\\d\\d UTC from Chrome on Windows\\.`));
  });
  test("is not in the database, nor what would give it away", async () => {
    const u = await user(), c = new Client();
    await c.login(u);
    const row = JSON.stringify((await env.DB.prepare("SELECT * FROM mail_codes").all()).results);
    expect(row).not.toContain(code());
    for (const guess of [code(), `code by e-mail ${code()}`]) expect(row).not.toContain(await sha256Hex(guess));
  });
  test("five wrong tries end it, also for the right one, also all at once; a new one works", async () => {
    const u = await user(), c = new Client();
    await c.login(u);
    const right = code();
    expect(await c.post("step", { code: other(right) }, 403)).toMatchObject({ reason: "code", left: 4 });
    const many = await Promise.all(Array.from({ length: 5 }, () => c.ask("POST", "step", { code: other(right) }).then((r) => r.json() as Promise<{ reason: string }>)));
    expect(many.filter((r) => r.reason === "code")).toHaveLength(3);
    expect(await c.post("step", { code: right }, 403)).toMatchObject({ reason: "tries" });
    await env.DB.prepare("UPDATE mail_codes SET sent_at = '2020'").run();
    expect(await c.post("step/send")).toEqual({ wait: 60 });
    await c.post("step", { code: right === code() ? other(right) : right }, 403);
    await c.post("step", { code: code() });
  });
  test("works for ten minutes", async () => {
    const c = new Client();
    await c.login(await user());
    await env.DB.prepare("UPDATE mail_codes SET expires_at = ?1").bind(new Date(Date.now() - 1).toISOString()).run();
    expect(await c.post("step", { code: code() }, 403)).toMatchObject({ reason: "expired" });
  });
  test("again after a minute; five an hour and twenty a day of an account, then a wait that a new sign-in does not get around", async () => {
    const u = await user(), c = new Client();
    await c.login(u);
    expect((await c.post<{ wait: number }>("step/send")).wait).toBeGreaterThan(50);
    expect(mail).toHaveLength(1);
    for (let i = 0; i < 4; i++) await new Client().login(u);
    expect(mail).toHaveLength(5);
    const late = new Client(), got = await late.login(u);
    expect(got.step!.spent).toBeGreaterThan(3500);
    expect(await late.post("step/send", {}, 429)).toMatchObject({ reason: "spent", retry_after: expect.any(Number) });
    await c.post("step", { code: /(\d{3}) (\d{3})/.exec(mail[0].text)!.slice(1).join("") });
    for (let i = 0; i < 20; i++) { await env.DB.prepare("DELETE FROM rate_limits WHERE key = ?1").bind(await sha256Hex(`code-mail-hour:${u.id}`)).run(); await new Client().login(u); }
    expect(mail).toHaveLength(20);
  });
  test("a mail that cannot be sent is said, and can be tried again at once", async () => {
    down = true;
    const c = new Client();
    expect((await c.login(await user())).step).toMatchObject({ unsent: true });
    expect(await c.post("step/send", {}, 502)).toMatchObject({ reason: "unsent" });
    down = false;
    expect(await c.post("step/send")).toEqual({ wait: 60 });
    await c.post("step", { code: code() });
  });
});

test("ten wrong codes of any kind, then a wait for the account, also with the right one, on every step; signing in elsewhere stays", async () => {
  const u = await user(), c = await signedIn(u), { p, userHandle } = await withPasskey(c);
  for (let i = 0; i < 10; i++) { const s = new Client(); await env.DB.prepare("UPDATE rate_limits SET count = 0 WHERE key = ?1").bind(await sha256Hex(`code-mail-hour:${u.id}`)).run(); await s.login(u); await s.post("step", i % 2 ? { recovery: "AAAAA-AAAAA-AAAAA" } : { code: other(code()) }, 403); }
  const s = new Client();
  await env.DB.prepare("UPDATE rate_limits SET count = 0 WHERE key = ?1").bind(await sha256Hex(`code-mail-hour:${u.id}`)).run();
  await s.login(u);
  expect(await s.post("step", { code: code() }, 429)).toMatchObject({ reason: "limit", retry_after: expect.any(Number) });
  // Nobody who only knows the address gets there: wrong passwords do not count, and a passkey is no code.
  expect((await usePasskey(new Client(), p, userHandle)).status).toBe(200);
  const v = await user();
  for (let i = 0; i < 12; i++) await new Client().login(v, 401, "wrong password");
  await signedIn(v);
});

describe("an authenticator app", () => {
  test("from its key to signing in with it: in place of the mail, others signed out and told why, a mail, ten recovery codes", async () => {
    const u = await user(), c = await signedIn(u), phone = await signedIn(u, true);
    const { key, uri } = await c.post<{ key: string; uri: string }>("security/app");
    expect(uri).toContain(`secret=${key}&`);
    expect(await c.security()).toMatchObject({ factor: "mail", app_since: null });
    expect(await c.post("security/app/confirm", { code: other(await appCode(key)) }, 403)).toMatchObject({ reason: "code" });
    mail = [];
    const { recovery } = await c.post<{ recovery: string[] }>("security/app/confirm", { code: await appCode(key) });
    expect(new Set(recovery).size).toBe(10);
    for (const r of recovery) expect(r).toMatch(/^[A-HJ-NP-Z2-9]{5}(-[A-HJ-NP-Z2-9]{5}){2}$/);
    expect(mail).toMatchObject([{ to: u.email, subject: "The second factor of your OpenClapper account was changed" }]);
    expect(mail[0].text).toMatch(/an authenticator app was set up/);
    expect(await c.security()).toMatchObject({ factor: "app", app_since: expect.any(String), recovery: { left: 10 } });
    const out = await phone.ask("GET", "/me");
    expect([out.status, await out.json()]).toEqual([401, { error: "unauthorized", reason: "factor" }]);
    // The key and the codes are nowhere to be read.
    const all = JSON.stringify([(await env.DB.prepare("SELECT * FROM authenticators").all()).results, (await env.DB.prepare("SELECT * FROM recovery_codes").all()).results]);
    expect(all).not.toContain(key);
    for (const r of recovery) expect(all).not.toContain(r.replaceAll("-", ""));
    // The code that proved the key is used up; the next one signs in, once.
    mail = [];
    const d = new Client();
    expect((await d.login(u)).step).toEqual({ ask: "app", to: "u•••@test.invalid" });
    expect(mail).toEqual([]);
    expect(await d.post("step", { code: await appCode(key) }, 403)).toMatchObject({ reason: "code" });
    await windBack(u);
    const now = await appCode(key);
    await d.post("step", { code: now });
    const again = new Client();
    await again.login(u);
    await again.post("step", { code: now }, 403);
  });
  test("two at once with the same code: one gets in", async () => {
    const u = await user(), { key } = await withApp(await signedIn(u)), a = new Client(), b = new Client();
    await windBack(u); await a.login(u); await b.login(u);
    const now = await appCode(key), got = await Promise.all([a, b].map((c) => c.ask("POST", "step", { code: now }).then((r) => r.status)));
    expect(got.sort()).toEqual([200, 403]);
  });
  test("with another key of the installation its codes cannot be checked: said so, not counted, and a recovery code helps", async () => {
    const u = await user(), { key, recovery } = await withApp(await signedIn(u)), c = new Client(false, { ...site, SECOND_FACTOR_KEY: "another key of the installation, 32" });
    await windBack(u); await c.login(u);
    for (let i = 0; i < 12; i++) expect(await c.post("step", { code: await appCode(key) }, 503)).toMatchObject({ reason: "key" });
    await c.post("step", { recovery: recovery[0] });
  });
  test("is not offered without a key to keep it with", async () => {
    const c = await signedIn(await user(), false, { ...site, SECOND_FACTOR_KEY: undefined });
    expect((await c.security()).can.app).toBe(false);
    expect(await c.post("security/app", {}, 403)).toMatchObject({ reason: "off" });
  });
  test("removed, the mail is asked again; the recovery codes stay", async () => {
    const u = await user(), c = await signedIn(u);
    await withApp(c); mail = [];
    await ok(c.ask("DELETE", "security/app"), 204);
    expect(mail[0].text).toMatch(/was removed from your account .* asks for a code by e-mail again/);
    expect(await c.security()).toMatchObject({ factor: "mail", recovery: { left: 10 } });
  });
});

describe("recovery codes", () => {
  test("each signs in once, a mail says so, new ones end the old", async () => {
    const u = await user(), c = await signedIn(u), { recovery } = await withApp(c), d = new Client();
    mail = [];
    await d.login(u);
    expect(await d.post("step", { recovery: recovery[3].toLowerCase().replaceAll("-", " ") })).toMatchObject({ user: { id: u.id }, recovery_left: 9 });
    expect(mail).toMatchObject([{ subject: "A recovery code was used to sign in to OpenClapper" }]);
    expect(mail[0].text).toMatch(/That code is used up; 9 are left\./);
    const e = new Client(); await e.login(u);
    expect(await e.post("step", { recovery: recovery[3] }, 403)).toMatchObject({ reason: "code" });
    // Somebody else's code is none.
    const v = await user(), theirs = new Client(); await withApp(await signedIn(v)); await theirs.login(v);
    await theirs.post("step", { recovery: recovery[0] }, 403);
    const fresh = await d.post<{ recovery: string[] }>("security/recovery");
    await e.post("step", { recovery: recovery[0] }, 403);
    await e.post("step", { recovery: fresh.recovery[0] });
  });
});

describe("passkeys", () => {
  test("made after signing in, it signs in alone, on the client it was made for; a mail tells of it", async () => {
    const u = await user(), c = await signedIn(u);
    mail = [];
    const { p, userHandle, passkey } = await withPasskey(c);
    expect(passkey.name).toBe("Chrome on Windows");
    expect(mail).toMatchObject([{ subject: "A passkey was added to your OpenClapper account" }]);
    const d = new Client(), res = await usePasskey(d, p, userHandle);
    expect(await ok(res)).toMatchObject({ user: { id: u.id, email: u.email } });
    expect(res.headers.getSetCookie()[0]).toMatch(/^openclapper_session=/);
    expect((await d.security()).passkeys).toMatchObject([{ name: "Chrome on Windows", made_in: "Chrome on Windows", synced: false, host: null, now: true, here: true, last_used_at: expect.any(String) }]);
    expect((await c.security()).passkeys).toMatchObject([{ now: false, here: true }]);
    // The page's passkey gives no bearer token, and the app's no cookie.
    const { options } = await new Client(true).post<{ options: { challenge: string } }>("passkey/options", { client: "mobile" });
    expect(await new Client(true).post("passkey", { client: "mobile", credential: await p.get({ challenge: options.challenge, userHandle }) }, 403)).toMatchObject({ reason: "passkey" });
  });
  test("in the phone app: its origin is the certificate it is signed with", async () => {
    const u = await user(), phone = await signedIn(u, true), { p, userHandle, passkey } = await withPasskey(phone);
    expect(passkey.name).toBe("OpenClapper on Android");
    const again = new Client(true);
    expect(await ok(usePasskey(again, p, userHandle))).toMatchObject({ token: expect.any(String) });
    expect(await again.inside()).toBe(true);
    const evil = await usePasskey(new Client(true), p, userHandle, { origin: `android:apk-key-hash:${"u7u7".repeat(10)}u7s` });
    expect(evil.status).toBe(403);
    const none = new Client(true, { ...site, ANDROID_PACKAGE: "" });
    expect(await ok(none.ask("GET", "options"))).toMatchObject({ passkeys: ORIGIN, phone_passkeys: false });
    expect(await none.post("passkey/options", { client: "mobile" }, 403)).toMatchObject({ reason: "off" });
  });
  test("its challenge: once, five minutes, for its purpose and its client only, and used up by a wrong answer", async () => {
    const u = await user(), c = await signedIn(u), { p, userHandle } = await withPasskey(c), d = new Client();
    const challenge = async (path = "passkey/options", by = d, body = {}) => (await by.post<{ options: { challenge: string } }>(path, body)).options.challenge;
    const sign = async (ch: string, more: object = {}) => d.ask("POST", "passkey", { credential: await p.get({ challenge: ch, userHandle, ...more }) }).then((r) => r.status);
    let ch = await challenge();
    expect(await sign(ch)).toBe(200); expect(await sign(ch)).toBe(403);
    ch = await challenge();
    expect(await sign(ch, { flags: 1 })).toBe(403); expect(await sign(ch)).toBe(403);
    ch = await challenge(); await env.DB.prepare("UPDATE passkey_challenges SET expires_at = '2020'").run();
    expect(await sign(ch)).toBe(403);
    expect(await sign("A".repeat(43))).toBe(403);
    expect(await sign(await challenge("prove/passkey", c))).toBe(403);
    expect(await sign(await challenge("passkeys/options", c))).toBe(403);
    expect(await sign(await challenge("passkey/options", d, { client: "mobile" }))).toBe(403);
    expect(JSON.stringify((await env.DB.prepare("SELECT * FROM passkey_challenges").all()).results)).not.toContain(await challenge());
  });
  test("refused: a foreign key under its id, another account's handle, a counter that stands still", async () => {
    const u = await user(), c = await signedIn(u), { p, userHandle } = await withPasskey(c), v = await user();
    const foreign = await softPasskey(HOST, ORIGIN, { id: Uint8Array.from(atob(p.id.replace(/-/g, "+").replace(/_/g, "/")), (x) => x.charCodeAt(0)) });
    expect((await usePasskey(new Client(), foreign, userHandle)).status).toBe(403);
    expect((await usePasskey(new Client(), p, btoa(v.id).replace(/=+$/, ""))).status).toBe(403);
    p.count = 9; expect((await usePasskey(new Client(), p, userHandle)).status).toBe(200);
    expect((await usePasskey(new Client(), p, userHandle)).status).toBe(403);
    p.count = 10; expect((await usePasskey(new Client(), p, userHandle)).status).toBe(200);
  });
  test("an id that somebody has cannot be registered again, by nobody", async () => {
    const u = await user(), v = await user(), { p, userHandle } = await withPasskey(await signedIn(u));
    await withPasskey(await signedIn(v), "passkeys", p, 403);
    expect(await ok(usePasskey(new Client(), p, userHandle))).toMatchObject({ user: { id: u.id } });
  });
  test("removed: it is told so, the sessions it made or opened end, others stay; another's is not there", async () => {
    const u = await user(), c = await signedIn(u), phone = await signedIn(u, true), made = await withPasskey(phone), third = await signedIn(u), v = await signedIn(await user());
    const opened = new Client(true); await ok(usePasskey(opened, made.p, made.userHandle));
    await ok(v.ask("DELETE", `passkeys/${made.passkey.id}`), 404);
    await ok(v.ask("PATCH", `passkeys/${made.passkey.id}`, { name: "Mine" }), 404);
    await ok(c.ask("PATCH", `passkeys/${made.passkey.id}`, { name: "  My phone " }), 204);
    await ok(c.ask("PATCH", `passkeys/${made.passkey.id}`, { name: "" }), 400);
    expect((await c.security()).passkeys[0].name).toBe("My phone");
    mail = [];
    await ok(c.ask("DELETE", `passkeys/${made.passkey.id}`), 204);
    expect(mail[0].text).toMatch(/a passkey was removed/);
    expect([await c.inside(), await third.inside(), await phone.inside(), await opened.inside()]).toEqual([true, true, false, false]);
    const gone = await usePasskey(new Client(true), made.p, made.userHandle);
    expect([gone.status, ((await gone.json()) as { reason: string }).reason]).toEqual([403, "passkey-gone"]);
  });
  test("of a blocked account: said only to who has it", async () => {
    const u = await user(), { p, userHandle } = await withPasskey(await signedIn(u));
    await env.DB.prepare("UPDATE users SET status = 'blocked' WHERE id = ?1").bind(u.id).run();
    const r = await usePasskey(new Client(), p, userHandle);
    expect([r.status, await r.json()]).toEqual([403, { error: "this account is blocked", status: "blocked" }]);
  });
  test("twenty at most", async () => {
    const u = await user(), c = await signedIn(u);
    await env.DB.batch(Array.from({ length: 20 }, () => env.DB.prepare("INSERT INTO passkeys (id, user_id, credential_id, public_key, rp_id, name, made_in) VALUES (?1, ?2, ?1, '{}', ?3, 'x', 'x')").bind(uuid(), u.id, HOST)));
    expect(await c.post("passkeys/options", {}, 409)).toMatchObject({ reason: "full" });
  });
  test("the installation moved: the old one is listed for its address and works for nothing", async () => {
    const u = await user(), { p, userHandle } = await withPasskey(await signedIn(u)), moved = { ...site, APP_URL: "https://new.example.org" }, c = await signedIn(u, false, moved);
    expect(await c.security()).toMatchObject({ passkeys: [{ host: HOST }], signal: { rp_id: "new.example.org", accepted: [] }, again: { ways: ["mail"] } });
    expect((await usePasskey(new Client(false, moved), p, userHandle, { origin: "https://new.example.org", rpId: "new.example.org" })).status).toBe(403);
  });
});

describe("asked again", () => {
  const CHANGES: [string, (c: Client) => Promise<Response>][] = [
    ["a new password", (c) => c.ask("POST", "password", { current: "x", password: "a long new password" })], ["the mail off", (c) => c.ask("PUT", "security/mail", { on: false })], ["the mail on", (c) => c.ask("PUT", "security/mail", { on: true })],
    ["an app set up", (c) => c.ask("POST", "security/app", {})], ["its first code", (c) => c.ask("POST", "security/app/confirm", { code: "000000" })], ["the app removed", (c) => c.ask("DELETE", "security/app")],
    ["recovery codes", (c) => c.ask("POST", "security/recovery", {})], ["a passkey asked for", (c) => c.ask("POST", "passkeys/options", {})], ["a passkey made", (c) => c.ask("POST", "passkeys", { credential: {} })], ["a passkey removed", (c) => c.ask("DELETE", `passkeys/${uuid()}`)],
  ];
  test.each(CHANGES)("before %s", async (_, change) => {
    const u = await user(), c = await signedIn(u);
    await later(u);
    const r = await change(c);
    expect([r.status, await r.json()]).toEqual([403, { error: "confirm that it is you first", reason: "again" }]);
  });
  test("with the code by mail; holds ten minutes, for this session only", async () => {
    const u = await user(), c = await signedIn(u), d = await signedIn(u);
    await later(u); mail = [];
    expect((await c.security()).again).toEqual({ ways: ["mail"], recovery: false, proved: 0 });
    await c.post("prove/send");
    expect(mail[0]).toMatchObject({ subject: "Your code to confirm a change at OpenClapper" });
    expect(mail[0].text).toMatch(/is the code to confirm a change to your account on/);
    await d.post("prove", { code: code() }, 403);
    expect(await c.post("prove", { code: other(code()) }, 403)).toMatchObject({ reason: "code", left: 4 });
    expect(await c.post("prove", { password: u.password }, 403)).toMatchObject({ reason: "password" });
    expect(await c.post("prove", { code: code() })).toEqual({ proved: 600 });
    await c.post("security/recovery");
    await d.post("security/recovery", {}, 403);
    await env.DB.prepare("UPDATE sessions SET proved_at = ?1").bind(new Date(Date.now() - SECOND_FACTOR.againFor * 1000 - 1000).toISOString()).run();
    await c.post("security/recovery", {}, 403);
  });
  test("with the app, a recovery code, or the passkey of the account; not another's", async () => {
    const u = await user(), c = await signedIn(u), { p, userHandle } = await withPasskey(c), { key, recovery } = await withApp(c), v = await user(), stranger = await withPasskey(await signedIn(v));
    await later(u); await windBack(u);
    expect((await c.security()).again).toEqual({ ways: ["passkey", "app"], recovery: true, proved: 0 });
    await c.post("prove", { code: await appCode(key) });
    await later(u); mail = [];
    await c.post("prove", { recovery: recovery[0] });
    expect(mail).toMatchObject([{ subject: "A recovery code was used at OpenClapper" }]);
    await later(u);
    const sign = async (by: SoftPasskey, handle: string) => { const { options } = await c.post<{ options: { challenge: string; allowCredentials: { id: string }[] } }>("prove/passkey"); expect(options.allowCredentials.map((x) => x.id)).toEqual([p.id]); return c.ask("POST", "prove", { credential: await by.get({ challenge: options.challenge, userHandle: handle }) }).then((r) => r.status); };
    expect(await sign(stranger.p, stranger.userHandle)).toBe(403);
    await c.post("security/recovery", {}, 403);
    expect(await sign(p, userHandle)).toBe(200);
    await c.post("security/recovery");
  });
  test("an account without a second factor: its password, which cannot be guessed for long", async () => {
    const u = await user(), c = await signedIn(u, false, silent);
    await later(u);
    expect((await c.security()).again.ways).toEqual(["password"]);
    await c.post("security/app", {}, 403);
    await ok(c.ask("POST", "password", { current: u.password, password: "a long new password" }), 204);
    expect(await c.post("prove", { password: "wrong" }, 403)).toMatchObject({ reason: "password" });
    await c.post("prove", { password: "a long new password" });
    await withApp(c);
    for (let i = 0; i < 9; i++) await c.post("password", { current: "wrong", password: "another long password" }, 403);
    expect(await c.post("password", { current: "a long new password", password: "another long password" }, 429)).toMatchObject({ reason: "limit" });
  });
  test("the password changes with what was proved and the one from before", async () => {
    const u = await user(), c = await signedIn(u), d = await signedIn(u);
    await ok(c.ask("POST", "password", { current: u.password, password: "a long new password" }), 204);
    expect([await c.inside(), await d.inside()]).toEqual([true, false]);
  });
});

describe("the switch of the code by e-mail", () => {
  test("off: the password alone, a mail, others stay; on: others are signed out", async () => {
    const u = await user(), c = await signedIn(u), d = await signedIn(u);
    mail = [];
    await ok(c.ask("PUT", "security/mail", { on: false }), 204);
    expect(mail[0].text).toMatch(/turned off for your account/);
    expect(await d.inside()).toBe(true);
    expect(await c.security()).toMatchObject({ factor: "none", mail_on: false });
    await ok(c.ask("PUT", "security/mail", { on: true }), 204);
    expect(mail[1].text).toMatch(/turned on for your account/);
    expect([await c.inside(), await d.inside()]).toEqual([true, false]);
    await ok(c.ask("PUT", "security/mail", { on: "yes" }), 400);
    await ok((await signedIn(u, false, silent)).ask("PUT", "security/mail", { on: false }), 409);
  });
});

describe("where the installation requires one", () => {
  test("any: nobody turns theirs off, and one turned off before is asked all the same", async () => {
    const u = await user(), c = await signedIn(u);
    await ok(c.ask("PUT", "security/mail", { on: false }), 204);
    await require("any");
    expect(await c.security()).toMatchObject({ requires: "any", factor: "mail", may: { mail_off: false, app_off: true, last_passkey: true } });
    expect(await ok(c.ask("PUT", "security/mail", { on: false }), 409)).toMatchObject({ reason: "required" });
    expect((await new Client().login(u)).step).toMatchObject({ ask: "mail" });
  });
  test("any, without mail: an app is set up before one gets in; its step does nothing else", async () => {
    await require("any");
    const u = await user(), c = new Client(false, silent);
    expect((await c.login(u)).step).toEqual({ ask: "setup", to: "u•••@test.invalid" });
    await c.post("step", { code: "000000" }, 410);
    await c.post("step", { recovery: "AAAAAAAAAAAAAAA" }, 410);
    await c.post("security/app", {}, 401);
    await c.post("step/app/confirm", { code: "000000" }, 410);
    const { key } = await c.post<{ key: string }>("step/app");
    await c.post("step/app/confirm", { code: other(await appCode(key)) }, 403);
    expect(await c.inside()).toBe(false);
    expect(await c.post("step/app/confirm", { code: await appCode(key) })).toMatchObject({ user: { id: u.id }, recovery: expect.any(Array) });
    expect(await c.security()).toMatchObject({ factor: "app", may: { app_off: false } });
    expect(await ok(c.ask("DELETE", "security/app"), 409)).toMatchObject({ reason: "required" });
  });
  test("an app or a passkey: the mail leads to setting one up, a passkey does as well", async () => {
    await require("strong");
    for (const phone of [false, true]) {
      const u = await user(), c = new Client(phone);
      await c.login(u);
      expect(await c.post("step", { code: code() })).toMatchObject({ step: { ask: "setup" } });
      expect(await c.inside()).toBe(false);
      const { p, userHandle, passkey } = await withPasskey(c, "step/passkey");
      expect(await c.inside()).toBe(true);
      expect((await c.security()).may).toEqual({ mail_off: false, app_off: true, last_passkey: false });
      expect(await ok(c.ask("DELETE", `passkeys/${passkey.id}`), 409)).toMatchObject({ reason: "required" });
      // From now on the password and the mailbox do not bring another factor: the passkey, or a recovery code.
      const d = new Client(phone);
      expect((await d.login(u)).step).toMatchObject({ ask: "passkey" });
      await d.post("step", { code: "123456" }, 403); await d.post("step/app", {}, 410); await d.post("step/passkey/options", {}, 410); await d.post("step/send", {}, 410);
      expect((await usePasskey(new Client(phone), p, userHandle)).status).toBe(200);
      const { recovery } = await c.post<{ recovery: string[] }>("security/recovery");
      expect(await d.post("step", { recovery: recovery[0] })).toMatchObject({ user: { id: u.id }, recovery_left: 9 });
    }
  });
  test("two at the setting up at once: one is in, the other starts again and changes nothing", async () => {
    await require("any");
    const u = await user(), a = new Client(false, silent), b = new Client(false, silent);
    await a.login(u); await b.login(u);
    const ka = await a.post<{ key: string }>("step/app"), kb = await b.post<{ key: string }>("step/app");
    const got = await Promise.all([a.ask("POST", "step/app/confirm", { code: await appCode(ka.key) }), b.ask("POST", "step/app/confirm", { code: await appCode(kb.key) })]);
    expect(got.map((r) => r.status).sort()).toEqual([200, 410]);
    expect(await count("sessions WHERE user_id = ?1", u.id)).toBe(1);
  });
  test("a setting nobody can read is the strict one", async () => {
    await env.DB.prepare("INSERT INTO admin_settings (key, value) VALUES ('sign_in', '{')").run();
    const c = new Client(); await c.login(await user());
    expect(await c.post("step", { code: code() })).toMatchObject({ step: { ask: "setup" } });
  });
});

describe("from the phone into the browser", () => {
  test("once, for a minute, by the phone only; it says whose it is, and proves nothing", async () => {
    const u = await user(), phone = await signedIn(u, true), browser = new Client(), studio = await signedIn(u);
    await studio.post("open", {}, 403);
    const { token } = await phone.post<{ token: string }>("open");
    expect(await browser.post("open/check", { token })).toEqual({ email: u.email });
    // It is no step of a sign-in.
    const s = new Client(); s.cookies.set("openclapper_signin", token);
    await s.post("step", { code: "000000" }, 410); await s.post("step/app", {}, 410);
    await browser.post("open/use", { token });
    expect((await browser.security()).again.proved).toBe(0);
    await new Client().post("open/use", { token }, 410);
    const old = await phone.post<{ token: string }>("open");
    await env.DB.prepare("UPDATE signin_steps SET expires_at = '2020'").run();
    await new Client().post("open/check", { token: old.token }, 410);
  });
  test("removing the phone's passkey ends the browser it opened too", async () => {
    const u = await user(), phone = await signedIn(u, true), { passkey } = await withPasskey(phone), browser = new Client(), c = await signedIn(u);
    await browser.post("open/use", { token: (await phone.post<{ token: string }>("open")).token });
    await ok(c.ask("DELETE", `passkeys/${passkey.id}`), 204);
    expect([await phone.inside(), await browser.inside()]).toEqual([false, false]);
  });
});

test("the file for Google, from the settings, without a user; none without them", async () => {
  const c = new Client(), ask = (e: Env) => worker.fetch(new Request(`${ORIGIN}/.well-known/assetlinks.json`), e, createExecutionContext());
  const r = await ask(site);
  expect([r.status, r.headers.get("content-type")]).toEqual([200, "application/json; charset=utf-8"]);
  expect(await r.json()).toMatchObject([{ target: { package_name: "org.openclapper", sha256_cert_fingerprints: ["AA:".repeat(31) + "AA"] } }]);
  expect((await ask({ ...site, ANDROID_CERT_SHA256: undefined })).status).toBe(404);
  expect(await ok(c.ask("GET", "options"))).toMatchObject({ passkeys: ORIGIN, phone_passkeys: true });
});

test("a new password by mail ends a sign-in that is under way, and a factor is asked after it all the same", async () => {
  const u = await user(), c = new Client();
  await withApp(await signedIn(u)); await c.login(u); mail = [];
  await new Client().post("forgot", { email: u.email });
  const token = /#\/reset\/([\w-]{43})/.exec(mail[0].text)![1];
  await new Client().post("reset", { token, password: "a long new password" }, 204);
  await c.post("step", { code: "000000" }, 410);
  expect((await new Client().login(u, 200, "a long new password")).step).toMatchObject({ ask: "app" });
});

test("nothing secret in the log", async () => {
  const said: string[] = [];
  for (const k of ["log", "warn", "error"] as const) vi.spyOn(console, k).mockImplementation((...a) => { said.push(a.join(" ")); });
  const u = await user(), c = await signedIn(u), { p, userHandle } = await withPasskey(c), { key, recovery } = await withApp(c);
  await usePasskey(new Client(), p, userHandle, { origin: "https://evil.example" });
  down = true; await c.post("security/recovery");
  for (const secret of [u.password, u.email, key, ...recovery, p.id, c.cookies.get("openclapper_session")!]) expect(said.join("\n")).not.toContain(secret);
});

test("the cron clears what ran out, and why sessions ended after a month", async () => {
  const u = await user(), c = new Client(); await c.login(u); await c.post("passkey/options");
  await env.DB.batch(["signin_steps", "passkey_challenges"].map((t) => env.DB.prepare(`UPDATE ${t} SET expires_at = '2020'`)));
  await env.DB.batch([["a", "2020"], ["b", new Date().toISOString()]].map(([id, at]) => env.DB.prepare("INSERT OR REPLACE INTO ended_sessions (id, reason, ended_at) VALUES (?1, 'reset', ?2)").bind(id, at)));
  await runCron();
  for (const t of ["signin_steps", "passkey_challenges"]) expect(await env.DB.prepare(`SELECT count(*) AS n FROM ${t} WHERE expires_at = '2020'`).first()).toEqual({ n: 0 });
  expect(await count("mail_codes m JOIN signin_steps s ON s.id = m.step_id WHERE s.user_id = ?1", u.id)).toBe(0);
  expect((await env.DB.prepare("SELECT id FROM ended_sessions WHERE id IN ('a', 'b')").all()).results).toEqual([{ id: "b" }]);
});

describe("what the security review found (#801)", () => {
  const WAITS = SECOND_FACTOR.lockWaits, HOUR = 3600;
  /** Wrong codes of the app, each from a step of its own like a guesser's, until the account waits: the seconds it waits. */
  async function guess(u: User): Promise<number> {
    const c = new Client(); await c.login(u);
    for (let i = 0; i < 20; i++) { const r = await c.ask("POST", "step", { code: "000000" }); if (r.status === 429) return ((await r.json()) as { retry_after: number }).retry_after; }
    throw new Error("never");
  }
  /** As long later as the wait was. */
  const waited = async (u: User) => env.DB.prepare("UPDATE rate_limits SET resets_at = '2020' WHERE key = ?1").bind(await sha256Hex(`wrong-code:${u.id}`)).run();
  const warnings = () => mail.filter((m) => m.subject.startsWith("Too many wrong"));

  test("L1: each lock-out mails the person once and is longer than the one before; signing in starts anew", async () => {
    const u = await user(), { recovery } = await withApp(await signedIn(u));
    for (const wait of [...WAITS, WAITS.at(-1)!]) {
      mail = [];
      const got = await guess(u);
      expect(got).toBeGreaterThan(wait - 10); expect(got).toBeLessThanOrEqual(wait);
      const c = new Client(); await c.login(u); await c.post("step", { code: "000000" }, 429); await c.post("step", { recovery: recovery[0] }, 429);
      expect(warnings()).toMatchObject([{ to: u.email, subject: "Too many wrong codes at your OpenClapper account" }]);
      await waited(u);
    }
    const c = new Client(); await c.login(u); await c.post("step", { recovery: recovery[1] });
    expect(await guess(u)).toBeLessThanOrEqual(WAITS[0]);
  });
  test("L1: few at a time do not go on for ever: nine in a quarter of an hour still count in the next", async () => {
    const u = await user(); await withApp(await signedIn(u));
    const c = new Client(); await c.login(u);
    for (let i = 0; i < 9; i++) await c.post("step", { code: "000000" }, 403);
    const { resets_at } = (await env.DB.prepare("SELECT resets_at FROM rate_limits WHERE key = ?1").bind(await sha256Hex(`wrong-code:${u.id}`)).first<{ resets_at: string }>())!;
    expect(Date.parse(resets_at) - Date.now()).toBeGreaterThan(23 * HOUR * 1000);
  });
  test("L1: many at once make one lock-out and one mail; a passkey signs in, and does not end the wait", async () => {
    const u = await user(), first = await signedIn(u), { p, userHandle } = await withPasskey(first); await withApp(first);
    const c = new Client(); await c.login(u); mail = [];
    await Promise.all(Array.from({ length: 25 }, () => c.ask("POST", "step", { code: "000000" })));
    expect(warnings()).toHaveLength(1);
    expect((await usePasskey(new Client(), p, userHandle)).status).toBe(200);
    await c.post("step", { code: "000000" }, 429);
  });

  test("L2: a new password by mail gives codes and mails back", async () => {
    const u = await user(), c = new Client(); await c.login(u);
    for (let i = 0; i < 10; i++) await c.ask("POST", "step", { code: "000000" });
    for (let i = 0; i < 4; i++) await new Client().login(u);
    expect((await new Client().login(u)).step!.spent).toBeGreaterThan(0);
    mail = [];
    await new Client().post("forgot", { email: u.email });
    await new Client().post("reset", { token: /#\/reset\/([\w-]{43})/.exec(mail[0].text)![1], password: "a long new password" }, 204);
    const d = new Client();
    expect((await d.login(u, 200, "a long new password")).step).toMatchObject({ ask: "mail", wait: 60 });
    await d.post("step", { code: code() });
  });
  test("L2: proving it again has mails of its own, so a session does not use up those of signing in", async () => {
    const u = await user(), c = await signedIn(u); await later(u);
    for (let i = 0; i < 5; i++) { await env.DB.prepare("UPDATE mail_codes SET sent_at = '2020'").run(); await c.post("prove/send"); }
    await env.DB.prepare("UPDATE mail_codes SET sent_at = '2020'").run();
    expect(await c.post("prove/send", {}, 429)).toMatchObject({ reason: "spent" });
    await signedIn(u);
  });

  test("L3: a session that proved nothing does not turn the code on, and signs nobody out", async () => {
    const u = await user(); await env.DB.prepare("UPDATE users SET mail_code = 0 WHERE id = ?1").bind(u.id).run();
    const thief = await signedIn(u), owner = await signedIn(u); await later(u);
    expect(await ok(thief.ask("PUT", "security/mail", { on: true }), 403)).toMatchObject({ reason: "again" });
    expect(await owner.inside()).toBe(true);
    // An account without a factor proves it with its password, as before any other change.
    await owner.post("prove", { password: u.password });
    await ok(owner.ask("PUT", "security/mail", { on: true }), 204);
    expect([await owner.inside(), await thief.inside()]).toEqual([true, false]);
  });

  test("L4: text that is no UTF-8 in an attestation is refused, not an error of the server", async () => {
    const c = await signedIn(await user()), { options } = await c.post<{ options: { challenge: string } }>("passkeys/options");
    const client = utf8(JSON.stringify({ type: "webauthn.create", challenge: options.challenge, origin: ORIGIN })), bad = concat(new Uint8Array([0xa1, 0x62, 0xff, 0xfe, 0]));
    expect(await c.post("passkeys", { credential: { id: "AAAA", type: "public-key", response: { clientDataJSON: b64url(client), attestationObject: b64url(bad) } } }, 403)).toMatchObject({ reason: "passkey" });
  });

  test("L6: a new challenge clears those that ran out, and no other", async () => {
    const rows = () => env.DB.prepare("SELECT count(*) AS n FROM passkey_challenges").first<{ n: number }>().then((r) => r!.n), c = new Client();
    await env.DB.prepare("DELETE FROM passkey_challenges").run();
    for (let i = 0; i < 5; i++) await c.post("passkey/options");
    await env.DB.prepare("UPDATE passkey_challenges SET expires_at = '2020' WHERE id IN (SELECT id FROM passkey_challenges LIMIT 3)").run();
    await c.post("passkey/options");
    expect(await rows()).toBe(3);
  });

  test("two passkeys removed at once, or the last one with the app, where one is required: one stays", async () => {
    const u = await user(), c = await signedIn(u), a = await withPasskey(c), b = await withPasskey(c);
    await require("strong");
    const both = await Promise.all([a, b].map((k) => c.ask("DELETE", `passkeys/${k.passkey.id}`).then((r) => r.status)));
    expect(both.sort()).toEqual([204, 409]);
    await withApp(c);
    const left = (await c.security()).passkeys[0].id, mixed = await Promise.all([c.ask("DELETE", `passkeys/${left}`), c.ask("DELETE", "security/app")]);
    expect(mixed.map((r) => r.status).sort()).toEqual([204, 409]);
  });
});
