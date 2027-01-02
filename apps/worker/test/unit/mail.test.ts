/** The mail seam and its texts (packages/service-kit, mail.ts), and what counts as one network (#749). */
import { afterEach, expect, test, vi } from "vitest";
import { greeting, mailMissing, mails, post, postOf, type Post } from "@openclapper/service-kit";
import { networkOf } from "../../src/authn/limits.ts";

afterEach(() => { vi.restoreAllMocks(); });
const by: Post = { mailer: { async send() {} }, from: "x", app: "https://studio.example.org", host: "studio.example.org" };

test("mail goes only where the installation says how, from whom and where it is", () => {
  const all = { RESEND_API_KEY: "k", MAIL_FROM: "a@example.org", APP_URL: "https://studio.example.org/" };
  expect(postOf(all)).toMatchObject({ from: "a@example.org", app: "https://studio.example.org", host: "studio.example.org" });
  for (const k of ["RESEND_API_KEY", "MAIL_FROM", "APP_URL"] as const) {
    expect(postOf({ ...all, [k]: "" }), k).toBeNull();
    expect(mailMissing({ ...all, [k]: "" })).toEqual([k]);
  }
  for (const APP_URL of ["http://studio.example.org", "http://localhost.example.org", "nonsense", "javascript:alert(1)"]) expect(postOf({ ...all, APP_URL }), APP_URL).toBeNull();
});

test("the log is written only on this machine; a failure names neither the address nor the link", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {}), error = vi.spyOn(console, "error").mockImplementation(() => {});
  const mail = mails.reset(by, { email: "mira@example.com", name: null }, "TOKEN");
  expect(await post(postOf({ APP_URL: "http://localhost:5173" })!, mail)).toBe(true);
  expect(String(log.mock.calls[0])).toContain("#/reset/TOKEN");
  expect(await post({ ...by, mailer: { async send() { throw new Error("down"); } } }, mail)).toBe(false);
  expect(String(error.mock.calls[0])).not.toMatch(/mira|TOKEN/);
});

test("Resend gets one JSON request; anything but 2xx is an error", async () => {
  const f = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({ id: "1" })).mockResolvedValueOnce(Response.json({ message: "domain not verified" }, { status: 403 }));
  const to = postOf({ RESEND_API_KEY: "k", MAIL_FROM: "a@example.org", APP_URL: "https://s.example.org" })!;
  await to.mailer.send({ from: to.from, to: "m@example.com", subject: "s", text: "t", html: "h" });
  expect(f.mock.calls[0][0]).toBe("https://api.resend.com/emails");
  expect(JSON.parse(String(f.mock.calls[0][1]!.body))).toEqual({ from: "a@example.org", to: ["m@example.com"], subject: "s", text: "t", html: "h" });
  await expect(to.mailer.send({ from: to.from, to: "m@example.com", subject: "s", text: "t", html: "h" })).rejects.toThrow("Resend 403: domain not verified");
});

test("the texts: the link stands alone on its line, the HTML is escaped", () => {
  const m = mails.confirm(by, { email: "mira@example.com", name: "Mira Okafor" }, "T");
  expect(m.text.split("\n")).toContain("https://studio.example.org/#/confirm/T");
  const w = mails.waiting(by, "op@example.org", [{ name: "A & \"B\" <i>", email: "a@example.com", confirmed_at: "2027-01-02T14:12:00.000Z" }], "https://admin.example.org/");
  expect(w.html).toContain("A &amp; &quot;B&quot; &lt;i&gt; &lt;a@example.com&gt;, confirmed 2027-01-02 14:12 UTC");
  expect(w.html).not.toContain("<i>");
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
