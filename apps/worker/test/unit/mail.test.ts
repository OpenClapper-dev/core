/** The mail seam and its texts (packages/service-kit, mail.ts), and what counts as one network (#749). */
import { afterEach, expect, test, vi } from "vitest";
import { greeting, mailMissing, mails, post, postOf, type Post } from "@openclapper/service-kit";
import { networkOf } from "../../src/authn/limits.ts";

afterEach(() => { vi.restoreAllMocks(); });
const by: Post = { mailer: { async send() {} }, from: "x", app: "https://studio.example.org", host: "studio.example.org" };

test("mail goes only where the installation says how, from whom and where it is", () => {
  const all = { RESEND_API_KEY: "k", MAIL_FROM: "a@example.org", APP_URL: "https://studio.example.org/" };
  const on = "studio.example.org";
  expect(postOf(all, on)).toMatchObject({ from: "a@example.org", app: "https://studio.example.org", host: "studio.example.org" });
  for (const k of ["RESEND_API_KEY", "MAIL_FROM", "APP_URL"] as const) {
    expect(postOf({ ...all, [k]: "" }, on), k).toBeNull();
    expect(mailMissing({ ...all, [k]: "" }, on)).toEqual([k]);
  }
  for (const APP_URL of ["http://studio.example.org", "http://localhost.example.org", "nonsense", "javascript:alert(1)"]) expect(postOf({ ...all, APP_URL }, on), APP_URL).toBeNull();
});

test("a Worker deployed with the tracked config, which names this machine, is not local: asked under another name it sends and logs nothing", () => {
  const tracked = { APP_URL: "http://localhost:5173" };
  for (const asked of ["openclapper-api.someone.workers.dev", "localhost.example.org", null]) {
    expect(postOf(tracked, asked), String(asked)).toBeNull();
    expect(postOf({ ...tracked, RESEND_API_KEY: "k", MAIL_FROM: "a@example.org" }, asked), String(asked)).toBeNull();
    expect(mailMissing(tracked, asked)).toContain("APP_URL");
  }
  for (const asked of ["localhost", "127.0.0.1"]) expect(postOf(tracked, asked), asked).not.toBeNull();
});

test("the log is written only on this machine; a failure names neither the address nor the link", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {}), error = vi.spyOn(console, "error").mockImplementation(() => {});
  const mail = mails.reset(by, { email: "mira@example.com", name: null }, "TOKEN");
  expect(await post(postOf({ APP_URL: "http://localhost:5173" }, "localhost")!, mail)).toBe(true);
  expect(String(log.mock.calls[0])).toContain("#/reset/TOKEN");
  expect(await post({ ...by, mailer: { async send() { throw new Error("down"); } } }, mail)).toBe(false);
  expect(String(error.mock.calls[0])).not.toMatch(/mira|TOKEN/);
});

test("Resend gets one JSON request; anything but 2xx is an error", async () => {
  const f = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({ id: "1" })).mockResolvedValueOnce(Response.json({ message: "domain not verified" }, { status: 403 }));
  const to = postOf({ RESEND_API_KEY: "k", MAIL_FROM: "a@example.org", APP_URL: "https://s.example.org" }, "s.example.org")!;
  await to.mailer.send({ from: to.from, to: "m@example.com", subject: "s", text: "t", html: "h" });
  expect(f.mock.calls[0][0]).toBe("https://api.resend.com/emails");
  expect(JSON.parse(String(f.mock.calls[0][1]!.body))).toEqual({ from: "a@example.org", to: ["m@example.com"], subject: "s", text: "t", html: "h" });
  await expect(to.mailer.send({ from: to.from, to: "m@example.com", subject: "s", text: "t", html: "h" })).rejects.toThrow("Resend 403: domain not verified");
});

test("the texts: the link stands alone on its line, the HTML is escaped", () => {
  const m = mails.confirm(by, { email: "mira@example.com", name: "Mira Okafor" }, "T");
  expect(m.text.split("\n")).toContain("https://studio.example.org/#/confirm/T");
  const w = mails.waiting(by, "op@example.org", [{ name: "Mira O'Neill", email: "a&b@example.com", confirmed_at: "2027-01-02T14:12:00.000Z" }], "https://admin.example.org/");
  expect(w.html).toContain("Mira O&#39;Neill &lt;a&amp;b@example.com&gt;, confirmed 2027-01-02 14:12 UTC");
});

test("a greeting takes a plain first word only", () => {
  expect(greeting("Zoë O’Neill")).toBe("Hello Zoë,");
  for (const name of [null, "", "evil.example/x y", "win$$$", "a".repeat(41)]) expect(greeting(name)).toBe("Hello,");
});

test("one network: an IPv4 address, or the first 64 bits of an IPv6 address", () => {
  const of = (ip?: string) => networkOf(new Request("http://x/", ip ? { headers: { "CF-Connecting-IP": ip } } : {}));
  expect(of("203.0.113.7")).toBe("203.0.113.7");
  expect(new Set(["2001:db8:1:2::1", "2001:0DB8:0001:0002:ffff:1:2:3", "2001:db8:1:2:0:0:0:9"].map(of)).size).toBe(1);
  expect(of("2001:db8::1")).toBe("2001:db8:0:0");
  expect(of("::1")).toBe("0:0:0:0");
  expect(of()).toBe("none");
});

test("the mails of the second factor: the code alone on its line and not in the subject, what changed, nothing of a name that could be a link", () => {
  const to = { email: "mira@example.com", name: "Mira Okafor" }, when = new Date("2027-01-02T14:09:00Z"), code = mails.code(by, to, "482 913", "signin", "Chrome on Windows", when);
  expect(code.subject).not.toMatch(/\d/);
  expect(code.text).toBe(`482 913\n\nis the code to sign in to OpenClapper at studio.example.org. It works once, for 10 minutes.\n\nAsked for on 2 Jan 2027 at 14:09 UTC from Chrome on Windows.\n\nNobody from OpenClapper asks you for this code. If it was not you who signed in, somebody has your password: set a new one.\nhttps://studio.example.org/#/forgot`);
  expect(code.html).toMatch(/<strong[^>]*>482 913<\/strong>/);
  expect(mails.passkeyAdded(by, to, "My phone", "OpenClapper on Android", when).text).toContain("“My phone”, on 2 Jan 2027 at 14:09 UTC from OpenClapper on Android.");
  expect(mails.passkeyAdded(by, to, "win www.evil.example", "x", when).text).not.toContain("evil");
  for (const what of ["app-on", "app-off", "app-off-none", "mail-on", "mail-off", "codes", "passkey-off"] as const) expect(mails.factorChanged(by, to, what, when).text).toMatch(/^Hello Mira,\n\non 2 Jan 2027 at 14:09 UTC [\s\S]*OpenClapper at studio\.example\.org\.[\s\S]*#\/forgot$/);
  expect(mails.recoveryUsed(by, to, 1, "signin", "Firefox on Linux", when).text).toContain("a recovery code signed in to your account on OpenClapper at studio.example.org, from Firefox on Linux. That code is used up; 1 is left.");
  expect(mails.tooManyWrong(by, to, "codes", "in 15 minutes", "Chrome on Windows", when)).toMatchObject({ subject: "Too many wrong codes at your OpenClapper account", text: expect.stringMatching(/2 Jan 2027 at 14:09 UTC from Chrome on Windows\. Whoever did this has your password, or is signed in as you\.\n\nIt can be tried again in 15 minutes\.[\s\S]*#\/forgot$/) });
  expect(mails.factorReset(by, to).text).toContain("https://studio.example.org/#/settings/security");
});
