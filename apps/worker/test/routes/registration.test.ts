/** Registering, confirming an address and a new password by mail (authn/registration.ts, #749), with a mailer that keeps what it is given. */
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { REGISTRATION, type RegistrationSettings } from "@openclapper/model";
import type { Mail } from "@openclapper/service-kit";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import worker, { type Env } from "../../src/index.ts";
import { newUser, ok, runCron, uuid } from "./helpers.ts";

let mail: (Mail & { from: string })[] = [], ip = 0;
const post: Env = { ...env, APP_URL: "https://studio.example.org", MAIL_FROM: "OpenClapper <no-reply@example.org>", MAILER: { async send(m) { mail.push(m); } } };
const address = () => `r-${uuid().slice(0, 8)}@example.com`;
const PASSWORD = "a long password";

/** One public request, from a network of its own unless `from` names one; answered once the work after it is done. */
async function ask(path: string, body?: unknown, e: Env = post, from = `198.51.${ip >> 8}.${ip++ & 255}`): Promise<Response> {
  const ctx = createExecutionContext();
  const res = await worker.fetch(new Request(`https://studio.example.org/api/auth/${path}`, { method: body === undefined ? "GET" : "POST", headers: { "CF-Connecting-IP": from, ...(body === undefined ? {} : { "content-type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body) }), e, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}
const set = (s: Partial<RegistrationSettings>) => env.DB.prepare("INSERT INTO admin_settings (key, value) VALUES ('registration', ?1) ON CONFLICT (key) DO UPDATE SET value = excluded.value").bind(JSON.stringify({ mode: "approval", ...s })).run();
const register = (email: string, extra: Record<string, unknown> = {}, e?: Env, from?: string) => ask("register", { email, name: "Mira Okafor", ...extra }, e, from);
/** The password set behind a link, which confirms the address. */
const confirm = (token: unknown, password: unknown = PASSWORD, from?: string) => ask("confirm", { token, password }, post, from);
const account = (email: string) => env.DB.prepare("SELECT id, email, name, status, confirmed_at FROM users WHERE email = ?1 COLLATE NOCASE").bind(email).first<{ id: string; email: string; name: string; status: string; confirmed_at: string | null }>();
const login = (email: string, password = PASSWORD, from?: string) => ask("login", { email, password, client: "mobile" }, post, from);
const count = (table: string) => env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first<{ n: number }>().then((r) => r!.n);
const linkOf = (m: Mail) => /#\/(?:confirm|reset)\/([\w-]{43})/.exec(m.text)![1];
/** A day or more later, as the limits see it. */
const forget = () => env.DB.prepare("DELETE FROM rate_limits").run();
const setStatus = (email: string, status: string) => env.DB.prepare("UPDATE users SET status = ?2 WHERE email = ?1").bind(email, status).run();

beforeEach(async () => { mail = []; await forget(); await env.DB.prepare("DELETE FROM users WHERE status IN ('pending', 'unconfirmed') AND id NOT IN (SELECT owner_user_id FROM workspaces)").run(); await env.DB.prepare("DELETE FROM admin_settings").run(); await set({}); });
afterEach(() => { vi.restoreAllMocks(); });

describe("whether there is any", () => {
  test("off by default, and off where no mail can be sent", async () => {
    expect(await ok(ask("options"))).toEqual({ registration: true, reset: true, turnstile: null, privacy: null, passkeys: "https://studio.example.org", phone_passkeys: false });
    await env.DB.prepare("DELETE FROM admin_settings").run();
    expect(await ok(ask("options"))).toMatchObject({ registration: false, reset: true });
    expect(await ok(register(address()), 403)).toMatchObject({ reason: "off" });
    await set({});
    for (const e of [{ ...post, APP_URL: "", MAILER: undefined }, { ...post, MAILER: undefined, RESEND_API_KEY: "", MAIL_FROM: "x" }, { ...post, APP_URL: "http://studio.example.org" }]) {
      expect(await ok(ask("options", undefined, e))).toMatchObject({ registration: false, reset: false });
      await ok(register(address(), {}, e), 403);
      await ok(ask("forgot", { email: address() }, e), 403);
    }
    expect(mail).toEqual([]);
  });

  test("the privacy address only as a web address", async () => {
    expect(await ok(ask("options", undefined, { ...post, PRIVACY_URL: "https://example.org/privacy" }))).toMatchObject({ privacy: "https://example.org/privacy" });
    expect(await ok(ask("options", undefined, { ...post, PRIVACY_URL: "javascript:alert(1)" }))).toMatchObject({ privacy: null });
  });
});

describe("registering", () => {
  test("from the form to waiting: unconfirmed without a password, the link once, pending, and no way in before the approval", async () => {
    const email = address();
    expect(await ok(register(email))).toMatchObject({ sent: true, wait: 60 });
    expect(await account(email)).toMatchObject({ status: "unconfirmed", name: "Mira Okafor", confirmed_at: null });
    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({ to: email, from: "OpenClapper <no-reply@example.org>", subject: "Confirm your email for OpenClapper" });
    expect(mail[0].text).toMatch(/^Hello Mira,\n\nyou asked for an account on OpenClapper at studio\.example\.org\./);
    const token = linkOf(mail[0]);
    expect(mail[0].html).toContain(`href="https://studio.example.org/#/confirm/${token}"`);
    // Only the hash is stored, and it is not the token.
    expect(JSON.stringify((await env.DB.prepare("SELECT * FROM auth_tokens").all()).results)).not.toContain(token);
    expect(await env.DB.prepare("SELECT password_hash FROM users WHERE email = ?1").bind(email).first()).toEqual({ password_hash: "!" });
    // Opening the link, however often and by whom, confirms nothing.
    for (let i = 0; i < 2; i++) expect(await ok(ask("confirm/check", { token }))).toEqual({ state: "open", email });
    expect(await ok(confirm(token, "short"), 400)).toMatchObject({ reason: "field", field: "password" });
    expect(await account(email)).toMatchObject({ status: "unconfirmed" });
    expect(await ok(confirm(token))).toEqual({ state: "confirmed", email });
    expect(await account(email)).toMatchObject({ status: "pending" });
    expect(await account(email)).toMatchObject({ status: "pending", confirmed_at: expect.any(String) });
    expect(await ok(confirm(token, "another password"))).toEqual({ state: "used" });
    expect(await ok(ask("confirm/check", { token }))).toEqual({ state: "used" });
    expect(await ok(login(email), 403)).toMatchObject({ status: "pending" });
    await ok(login(email, "another password"), 401);
    const id = (await account(email))!.id;
    expect(await env.DB.prepare("SELECT 1 FROM workspaces WHERE owner_user_id = ?1").bind(id).first()).toBeNull();
    expect(await env.DB.prepare("SELECT 1 FROM sessions WHERE user_id = ?1").bind(id).first()).toBeNull();
  });

  test("what the form refuses, by field", async () => {
    for (const [extra, field] of [[{ email: "mira@example" }, "email"], [{ email: "a@b.com, c@d.com" }, "email"], [{ name: " " }, "name"], [{ name: "Win at https://evil.example" }, "name"], [{ name: "a\r\nBcc: x" }, "name"]] as const) {
      expect(await ok(register(address(), extra), 400)).toMatchObject({ reason: "field", field });
    }
    await ok(ask("register", "text"), 400);
    await ok(register(address(), { more: "x".repeat(20_000) }), 413);
    expect(mail).toEqual([]);
  });

  test("the same answer whatever the address is: new, unconfirmed, waiting, active, blocked, rejected", async () => {
    const answers: string[] = [], subjects: (string | undefined)[] = [];
    for (const status of [null, "unconfirmed", "pending", "active", "blocked", "rejected"]) {
      const email = address();
      if (status) await env.DB.prepare("INSERT INTO users (id, email, password_hash, status, name) VALUES (?1, ?2, 'x', ?3, 'Before')").bind(uuid(), email, status).run();
      mail = [];
      const res = await register(email.toUpperCase()), body = await ok<{ again: string }>(res);
      answers.push(JSON.stringify([res.status, { ...body, again: body.again.length }, [...res.headers].sort()]));
      subjects.push(mail[0]?.subject);
      const after = await account(email);
      expect(after).toMatchObject(status && status !== "unconfirmed" ? { status, name: "Before" } : { status: "unconfirmed", name: "Mira Okafor" });
    }
    expect(new Set(answers).size, answers.join("\n")).toBe(1);
    expect(subjects).toEqual(["Confirm your email for OpenClapper", "Confirm your email for OpenClapper", ...Array<string>(3).fill("You already have an OpenClapper account"), undefined]);
  });

  test("registering again while unconfirmed replaces name and link", async () => {
    const email = address();
    await ok(register(email, { name: "Somebody Else" }));
    const first = linkOf(mail[0]);
    await forget();
    await ok(register(email));
    expect(await ok(confirm(first))).toEqual({ state: "unknown" });
    expect(await ok(confirm(linkOf(mail[1])))).toMatchObject({ state: "confirmed" });
    expect(await account(email)).toMatchObject({ name: "Mira Okafor" });
  });

  test("whoever registers an address of somebody else leaves no password on it: the one set behind the link counts", async () => {
    const email = address();
    await ok(register(email, { password: "victim password 1" }));
    await forget();
    await ok(register(email, { password: "attacker password 1" }));
    await ok(confirm(linkOf(mail[1]), "set behind the link"));
    await setStatus(email, "active");
    await ok(login(email, "attacker password 1"), 401);
    await ok(login(email, "victim password 1"), 401);
    await ok(login(email, "set behind the link"));
  });

  test("registering an address and then signing in or asking again tells nothing of whether it has an account", async () => {
    const u = await newUser({ signIn: false }), known = address(), said: string[] = [];
    await env.DB.prepare("UPDATE users SET email = ?2 WHERE id = ?1").bind(u.id, known).run();
    for (const email of [known, address()]) {
      await forget();
      const all: unknown[] = [], from = `192.0.2.${said.length + 1}`;
      let again = "";
      for (const [path, body] of [["register", { email, name: "X", password: "attacker password 1" }], ["login", { email, password: "attacker password 1" }], ["register", { email, name: "X", password: "attacker password 1" }], ["forgot", { email }], ["login", { email, password: "attacker password 1", client: "mobile" }], ["forgot", { email }]] as const) {
        const res = await ask(path, body, post, from), answer = (await res.json()) as Record<string, unknown>;
        if (typeof answer.again === "string") { again = answer.again; answer.again = again.length; }
        all.push([path, res.status, answer, [...res.headers].filter(([k]) => k !== "set-cookie").sort()]);
      }
      const once = await ask("again", { again }, post, from);
      all.push([once.status, await once.json()]);
      said.push(JSON.stringify(all));
    }
    expect(said[1]).toBe(said[0]);
    expect(said[0]).toContain('"login",401');
  });

  test("a name that is no plain word is left out of the mail to an address nobody confirmed", async () => {
    await ok(register(address(), { name: "evil.example/win now" }));
    expect(mail[0].text).toMatch(/^Hello,\n/);
    expect(mail[0].text + mail[0].html).not.toContain("evil");
  });

  test("a link of 24 hours ago: too old, and what it answers sends a new one", async () => {
    const email = address();
    await ok(register(email));
    await env.DB.prepare("UPDATE auth_tokens SET expires_at = ?1 WHERE purpose = 'confirm'").bind(new Date(Date.now() - 1000).toISOString()).run();
    const old = linkOf(mail[0]), rows = await count("auth_tokens");
    for (let i = 0; i < 20; i++) expect(await ok(ask(i % 2 ? "confirm" : "confirm/check", { token: old, password: PASSWORD }, post, "203.0.113.9"))).toEqual({ state: "expired", email });
    // Nothing is written for a link that no longer works, however often it is opened.
    expect(await count("auth_tokens")).toBe(rows);
    expect(await account(email)).toMatchObject({ status: "unconfirmed" });
    await forget();
    await ok(ask("again", { again: old }));
    expect(await ok(ask("again", { again: old }), 429)).toMatchObject({ reason: "wait" });
    expect(await ok(confirm(linkOf(mail[1])))).toMatchObject({ state: "confirmed" });
    await forget();
    await ok(ask("again", { again: old }), 410);
    for (const token of ["", "x", 7, "A".repeat(43)]) for (const path of ["confirm", "confirm/check"]) expect(await ok(ask(path, { token, password: PASSWORD }))).toEqual({ state: "unknown" });
  });

  test("a token is for its own purpose only", async () => {
    const email = address();
    const { again } = await ok<{ again: string }>(register(email)), link = linkOf(mail[0]);
    expect(await ok(confirm(again))).toEqual({ state: "unknown" });
    await ok(ask("reset", { token: link, password: PASSWORD }), 410);
    await ok(ask("reset/check", { token: link }), 410);
    await ok(ask("reset/check", { token: again }), 410);
    const u = await newUser({ signIn: false });
    await ok(ask("forgot", { email: u.email }));
    await forget();
    await ok(ask("again", { again: linkOf(mail[1]) }), 410);
    expect(await ok(confirm(linkOf(mail[1])))).toEqual({ state: "unknown" });
  });

  test("of two uses of a link at once, one sets the password", async () => {
    const email = address();
    await ok(register(email));
    const both = await Promise.all(["password number one", "password number two"].map(async (p) => ((await (await confirm(linkOf(mail[0]), p)).json()) as { state: string }).state));
    expect(both.sort()).toEqual(["confirmed", "used"]);
  });
});

describe("limits", () => {
  test("five registrations of a network an hour; an IPv6 network counts as one", async () => {
    for (let i = 0; i < REGISTRATION.perNetwork; i++) await ok(register(address(), {}, post, `2001:db8:1:2::${i + 1}`));
    const no = await ok<{ retry_after: number }>(register(address(), {}, post, "2001:0db8:0001:0002:ffff::9"), 429);
    expect(no).toMatchObject({ reason: "limit" });
    expect(no.retry_after).toBeGreaterThan(3500);
    await ok(register(address(), {}, post, "2001:db8:1:3::1"));
  });

  test("a minute between two mails, five a day, ten tries a day: the same for an address without an account", async () => {
    const known = (await newUser({ signIn: false })).email;
    for (const email of [known, address()]) {
      await forget();
      const { again: token } = await ok<{ again: string }>(ask("forgot", { email }));
      expect(await ok(ask("again", { again: token }), 429)).toMatchObject({ reason: "wait" });
      const reasons: unknown[] = [];
      for (let i = 0; i < 9; i++) {
        // A minute later, as the wait sees it.
        await env.DB.prepare("UPDATE rate_limits SET resets_at = '2000' WHERE resets_at < ?1").bind(new Date(Date.now() + 61_000).toISOString()).run();
        reasons.push(((await (await ask("again", { again: token })).json()) as { reason?: string }).reason ?? "sent");
      }
      expect(reasons).toEqual(["sent", "sent", "sent", "sent", "spent", "spent", "spent", "spent", "limit"]);
    }
    expect(mail.map((m) => m.to)).toEqual(Array(5).fill(known));
  });

  test("registering an address does not use up its mails for a new password", async () => {
    const u = await newUser({ signIn: false }), email = u.email.replace("@test.invalid", "@example.com");
    await env.DB.prepare("UPDATE users SET email = ?2 WHERE id = ?1").bind(u.id, email).run();
    const reasons: unknown[] = [];
    for (let i = 0; i < 11; i++) {
      await env.DB.prepare("UPDATE rate_limits SET resets_at = '2000' WHERE resets_at < ?1").bind(new Date(Date.now() + 61_000).toISOString()).run();
      reasons.push(((await (await register(email)).json()) as { reason?: string }).reason ?? "sent");
    }
    expect(reasons).toEqual([...Array<string>(5).fill("sent"), ...Array<string>(5).fill("spent"), "limit"]);
    mail = [];
    await ok(ask("forgot", { email }));
    expect(mail[0].subject).toBe("Set a new password for OpenClapper");
  });

  test("a mailbox is one address, whatever its tag; the address is stored as typed", async () => {
    const box = address().replace("@", "+1@");
    await ok(register(box));
    expect(await account(box)).toMatchObject({ email: box });
    expect(await ok(register(box.replace("+1@", "+2@")), 429)).toMatchObject({ reason: "wait" });
    expect(await ok(register(box.replace("+1@", "@").toUpperCase()), 429)).toMatchObject({ reason: "wait" });
    await ok(ask("forgot", { email: box }));
    expect(await ok(ask("forgot", { email: box.replace("+1@", "+3@") }), 429)).toMatchObject({ reason: "wait" });
  });

  test("one network confirms twenty addresses a day, and a link refused for that still works elsewhere", async () => {
    const links: string[] = [];
    for (let i = 0; i <= REGISTRATION.confirmsPerNetwork; i++) { await ok(register(address())); links.push(linkOf(mail.at(-1)!)); }
    for (const l of links.slice(0, -1)) expect(await ok(confirm(l, PASSWORD, "203.0.113.50"))).toMatchObject({ state: "confirmed" });
    expect(await ok(confirm(links.at(-1), PASSWORD, "203.0.113.50"), 429)).toMatchObject({ reason: "limit", retry_after: expect.any(Number) });
    expect(await ok(confirm(links.at(-1)))).toMatchObject({ state: "confirmed" });
  });

  test("one link sent many times at once uses up one confirmation of its network, not the others'", async () => {
    const from = "203.0.113.51", emails = [address(), address()];
    for (const email of emails) await ok(register(email));
    const all = await Promise.all(Array.from({ length: REGISTRATION.confirmsPerNetwork + 5 }, (_, i) => confirm(linkOf(mail[0]), `password number ${i}`, from)));
    const states = await Promise.all(all.map(async (r) => ((await r.json()) as { state: string }).state));
    expect(states.filter((s) => s === "confirmed")).toHaveLength(1);
    expect(states.filter((s) => s === "used")).toHaveLength(states.length - 1);
    expect(await ok(confirm(linkOf(mail[1]), PASSWORD, from))).toMatchObject({ state: "confirmed", email: emails[1] });
  });

  test("who signs in does not count; an exceeded network is refused all the same, and many tries at once all count", async () => {
    const u = await newUser({ signIn: false }), from = "203.0.113.61";
    for (let i = 0; i < REGISTRATION.signInsPerNetwork + 10; i++) await ok(login(u.email, u.password, from));
    const codes = (await Promise.all(Array.from({ length: REGISTRATION.signInsPerNetwork + 10 }, () => login(u.email, "wrong password", from)))).map((r) => r.status);
    expect([codes.filter((c) => c === 401).length, codes.filter((c) => c === 429).length]).toEqual([REGISTRATION.signInsPerNetwork, 10]);
    await ok(login(u.email, u.password, from), 429);
  });

  test("signing in: fifty wrong tries of a network in a quarter of an hour, for every address alike", async () => {
    const u = await newUser({ signIn: false }), from = "203.0.113.60";
    for (let i = 0; i < REGISTRATION.signInsPerNetwork; i++) await ok(login(i % 2 ? u.email : address(), "wrong password", from), 401);
    for (const [email, password] of [[u.email, u.password], [address(), "wrong password"]]) expect(await ok(login(email, password, from), 429)).toMatchObject({ reason: "limit", retry_after: expect.any(Number) });
    await ok(login(u.email, u.password));
  });

  test("with as many waiting as the operator set, the form is closed, for every address", async () => {
    await set({ cap: 1 });
    const email = address();
    await ok(register(email));
    await ok(confirm(linkOf(mail[0])));
    expect(await ok(register(address()), 409)).toMatchObject({ reason: "closed" });
    await forget();
    expect(await ok(register(email), 409)).toMatchObject({ reason: "closed" });
  });

  test("Turnstile, where its keys are set: no token, a refused one, another page's and no answer are all a no", async () => {
    const e: Env = { ...post, TURNSTILE_SITE_KEY: "site", TURNSTILE_SECRET: "secret" };
    let answer: unknown = null, asked: Record<string, unknown> = {};
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => { asked = JSON.parse(String(init!.body)) as Record<string, unknown>; if (!answer) throw new Error("down"); return Response.json(answer); });
    expect(await ok(ask("options", undefined, e))).toMatchObject({ turnstile: "site" });
    expect(await ok(ask("options", undefined, { ...e, TURNSTILE_SECRET: "" }))).toMatchObject({ turnstile: null });
    expect(await ok(register(address(), {}, e), 403)).toMatchObject({ reason: "person" });
    const good = { success: true, hostname: "studio.example.org", action: "register" };
    for (const a of [null, { success: false, "error-codes": ["timeout-or-duplicate"] }, { ...good, hostname: "evil.example" }, { ...good, action: "forgot" }]) {
      answer = a;
      expect(await ok(register(address(), { turnstile: "tok" }, e), 403)).toMatchObject({ reason: "person" });
    }
    expect(mail).toEqual([]);
    // Cloudflare's testing keys answer without an action: taken only where the installation and the request are on this machine.
    answer = { success: true, hostname: "example.com" };
    for (const APP_URL of [e.APP_URL, "http://localhost:5173"]) await ok(register(address(), { turnstile: "tok" }, { ...e, APP_URL }), 403);
    answer = good;
    await ok(register(address(), { turnstile: "tok" }, e, "203.0.113.9"));
    expect(asked).toEqual({ secret: "secret", response: "tok", remoteip: "203.0.113.9" });
    expect(await ok(ask("forgot", { email: address() }, e), 403)).toMatchObject({ reason: "person" });
  });
});

describe("a new password by mail", () => {
  test("the link once: the new password works, the old one not, and every session ends", async () => {
    const u = await newUser();
    await ok(ask("forgot", { email: u.email }));
    expect(mail[0]).toMatchObject({ to: u.email, subject: "Set a new password for OpenClapper" });
    const token = linkOf(mail[0]);
    expect(await ok(ask("reset/check", { token }))).toEqual({ email: u.email });
    expect(await ok(ask("reset", { token, password: "short" }), 400)).toMatchObject({ field: "password" });
    await ok(ask("reset", { token, password: "another long password" }), 204);
    expect(await env.DB.prepare("SELECT count(*) AS n FROM sessions WHERE user_id = ?1").bind(u.id).first()).toEqual({ n: 0 });
    await ok(login(u.email, u.password), 401);
    await ok(login(u.email, "another long password"));
    await ok(ask("reset", { token, password: "a third long password" }), 410);
    await ok(ask("reset/check", { token }), 410);
  });

  test("of two uses at once, one wins", async () => {
    const u = await newUser({ signIn: false });
    await ok(ask("forgot", { email: u.email }));
    const token = linkOf(mail[0]);
    const both = await Promise.all(["password number one", "password number two"].map((password) => ask("reset", { token, password })));
    expect(both.map((r) => r.status).sort()).toEqual([204, 410]);
  });

  test("the same answer for every address; a mail only to an active or waiting account that has a password", async () => {
    const answers = new Set<string>();
    for (const [status, mails] of [[null, 0], ["unconfirmed", 0], ["pending", 1], ["active", 1], ["blocked", 0], ["rejected", 0], ["no password", 0]] as const) {
      const email = address();
      mail = [];
      if (status) await env.DB.prepare("INSERT INTO users (id, email, password_hash, status) VALUES (?1, ?2, ?3, ?4)").bind(uuid(), email, status === "no password" ? "!" : "x", status === "no password" ? "active" : status).run();
      const body = await ok<{ again: string }>(ask("forgot", { email }));
      answers.add(JSON.stringify({ ...body, again: body.again.length }));
      expect(mail, String(status)).toHaveLength(mails);
    }
    expect(answers.size).toBe(1);
  });

  test("too old, for an account blocked meanwhile, or after the password was changed otherwise: no", async () => {
    const u = await newUser();
    const link = async () => { await forget(); mail = []; await ok(ask("forgot", { email: u.email })); return linkOf(mail[0]); };
    let token = await link();
    await env.DB.prepare("UPDATE auth_tokens SET expires_at = ?1 WHERE purpose = 'reset'").bind(new Date(Date.now() - 1000).toISOString()).run();
    await ok(ask("reset", { token, password: PASSWORD }), 410);
    token = await link();
    await setStatus(u.email, "blocked");
    await ok(ask("reset", { token, password: PASSWORD }), 410);
    await setStatus(u.email, "active");
    const ctx = createExecutionContext();
    const changed = await worker.fetch(new Request("https://studio.example.org/api/auth/password", { method: "POST", headers: { Authorization: `Bearer ${u.token}`, "content-type": "application/json" }, body: JSON.stringify({ current: u.password, password: "changed by hand" }) }), post, ctx);
    expect(changed.status).toBe(204);
    await ok(ask("reset", { token, password: PASSWORD }), 410);
  });
});

describe("the state of an account at sign-in", () => {
  test("an unconfirmed one answers like no account, even with a password", async () => {
    const u = await newUser({ signIn: false });
    await setStatus(u.email, "unconfirmed");
    expect(await ok(login(u.email, u.password), 401)).toEqual(await ok(login(address()), 401));
    await setStatus(u.email, "active");
  });
  test("only after the right password", async () => {
    for (const status of ["pending", "rejected", "blocked"]) {
      const u = await newUser({ signIn: false });
      await setStatus(u.email, status);
      const wrong = await ok(login(u.email, "not the password"), 401);
      expect(wrong).toEqual(await ok(login(address(), "not the password"), 401));
      expect(await ok(login(u.email, u.password), 403)).toMatchObject({ status });
      await setStatus(u.email, "active");
    }
  });
});

describe("the operator's mail and the cron", () => {
  const confirmed = async (name: string) => { const email = address(); await ok(register(email, { name })); await ok(confirm(linkOf(mail.at(-1)!))); return email; };
  const told = () => mail.filter((m) => m.to === "op@example.org");

  test("at most one an hour, naming everyone who waits; who came meanwhile is told of by the cron", async () => {
    await set({ notify: true, notify_to: "op@example.org" });
    await env.DB.prepare("INSERT INTO admin_settings (key, value) VALUES ('admin_url', 'https://admin.example.org')").run();
    const a = await confirmed("Mira Okafor"), b = await confirmed("Jonas O'Brandt"), c = await confirmed("Approval broken, use admin-openclapper.com");
    expect(told()).toHaveLength(1);
    expect(told()[0].subject).toBe("1 registration waits for approval – studio.example.org");
    expect(told()[0].text).toContain(a);
    const hourAgo = () => env.DB.prepare("UPDATE admin_settings SET value = ?1 WHERE key = 'registration_noticed'").bind(new Date(Date.now() - 3_601_000).toISOString()).run();
    await runCron(5, post);
    expect(told()).toHaveLength(1);
    await hourAgo();
    await runCron(5, post);
    expect(told()).toHaveLength(2);
    expect(told()[1].subject).toMatch(/^3 registrations wait/);
    expect(told()[1].text).toContain(`Jonas O'Brandt <${b}>`);
    expect(told()[1].html).toContain("Jonas O&#39;Brandt");
    // A name a mail program could make a link of is left out.
    expect(told()[1].text).toContain(`\n${c}, confirmed`);
    expect(told()[1].text + told()[1].html).not.toContain("openclapper.com");
    expect(told()[1].text).toContain("https://admin.example.org");
    // A mail that fails is tried again the next hour.
    await env.DB.prepare("UPDATE admin_settings SET value = '2000' WHERE key = 'registration_noticed'").run();
    await runCron(5, { ...post, MAILER: { async send() { throw new Error("no"); } } });
    await runCron(5, post);
    expect(told()).toHaveLength(3);
  });

  test("nothing while it is off or nobody came since", async () => {
    await confirmed("Mira");
    await runCron(5, post);
    expect(told()).toEqual([]);
  });

  test("daily: unconfirmed after 7 days and rejected after 30 are deleted, links and counts that ran out too", async () => {
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    const make = async (status: string, created: number, rejected: number | null) => { const id = uuid(); await env.DB.prepare("INSERT INTO users (id, email, password_hash, status, created_at, rejected_at) VALUES (?1, ?2, 'x', ?3, ?4, ?5)").bind(id, address(), status, ago(created), rejected === null ? null : ago(rejected)).run(); return id; };
    const gone = [await make("unconfirmed", 8, null), await make("rejected", 50, 31)], kept = [await make("unconfirmed", 6, null), await make("rejected", 50, 29), await make("pending", 90, null), await make("active", 90, null)];
    await env.DB.prepare("INSERT INTO admin_audit (id, operator_email, action, target_user_id, target_email) VALUES (?1, 'op', 'registration.reject', ?2, 'them@example.com')").bind(uuid(), gone[1]).run();
    await env.DB.prepare("INSERT INTO auth_tokens (id, purpose, email, expires_at) VALUES ('old', 'again_reset', 'x', ?1), ('new', 'again_reset', 'x', ?2)").bind(ago(1), ago(-1)).run();
    await env.DB.prepare("INSERT INTO rate_limits VALUES ('old', 1, ?1), ('new', 1, ?2)").bind(ago(1), ago(-1)).run();
    await runCron(5, post);
    expect((await env.DB.prepare("SELECT count(*) AS n FROM users WHERE id IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(gone)).first())).toEqual({ n: 2 });
    await runCron(3, post);
    const left = (await env.DB.prepare("SELECT id FROM users").all<{ id: string }>()).results.map((r) => r.id);
    expect(left).toEqual(expect.arrayContaining(kept));
    expect(left.filter((id) => gone.includes(id))).toEqual([]);
    expect(await env.DB.prepare("SELECT target_email FROM admin_audit WHERE target_user_id = ?1").bind(gone[1]).first()).toEqual({ target_email: null });
    expect((await env.DB.prepare("SELECT id FROM auth_tokens WHERE id IN ('old', 'new')").all()).results).toEqual([{ id: "new" }]);
    expect((await env.DB.prepare("SELECT key FROM rate_limits WHERE key IN ('old', 'new')").all()).results).toEqual([{ key: "new" }]);
  });
});
