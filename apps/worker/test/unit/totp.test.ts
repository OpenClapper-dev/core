/** Codes of an authenticator app against the test vectors of the RFCs, the key as its page shows it, and how it is stored (#544). */
import { describe, expect, test } from "vitest";
import { utf8 } from "../../src/authn/bytes.ts";
import { hasKey, seal, unseal } from "../../src/authn/secrets.ts";
import { base32, codeOf, keyUri, newSecret, stepAt, stepOf } from "../../src/authn/totp.ts";

const RFC = utf8("12345678901234567890");

test("RFC 6238, appendix B, SHA-1, eight digits; six are their end", async () => {
  for (const [time, code] of [[59, "94287082"], [1111111109, "07081804"], [1111111111, "14050471"], [1234567890, "89005924"], [2000000000, "69279037"], [20000000000, "65353130"]] as const) {
    expect(await codeOf(RFC, stepAt(time * 1000), 8), String(time)).toBe(code);
    expect(await codeOf(RFC, stepAt(time * 1000))).toBe(code.slice(2));
  }
});
test("RFC 4226, appendix D", async () => {
  expect(await Promise.all(Array.from({ length: 10 }, (_, i) => codeOf(RFC, i)))).toEqual(["755224", "287082", "359152", "969429", "338314", "254676", "287922", "162583", "399871", "520489"]);
});
test("the current code and the one before count, each once, and no other", async () => {
  const now = 1_800_000_015_000, step = stepAt(now), code = (i: number) => codeOf(RFC, step + i);
  expect(await stepOf(RFC, await code(0), 0, now)).toBe(step);
  expect(await stepOf(RFC, await code(-1), 0, now)).toBe(step - 1);
  for (const i of [-2, 1, 2]) expect(await stepOf(RFC, await code(i), 0, now), String(i)).toBeNull();
  expect(await stepOf(RFC, await code(0), step, now)).toBeNull();
  expect(await stepOf(RFC, await code(-1), step, now)).toBeNull();
  expect(await stepOf(RFC, await code(0), step - 1, now)).toBe(step);
});
test("Base32 (RFC 4648, section 10) and the address in the QR code", () => {
  for (const [s, b] of [["", ""], ["f", "MY"], ["fo", "MZXQ"], ["foo", "MZXW6"], ["foob", "MZXW6YQ"], ["fooba", "MZXW6YTB"], ["foobar", "MZXW6YTBOI"]]) expect(base32(utf8(s))).toBe(b);
  expect(base32(newSecret())).toMatch(/^[A-Z2-7]{32}$/);
  expect(keyUri(utf8("foobar"), "mira+a@example.com", "studio.example.org")).toBe("otpauth://totp/OpenClapper%20(studio.example.org):mira%2Ba%40example.com?secret=MZXW6YTBOI&issuer=OpenClapper%20(studio.example.org)");
});

describe("the key in the database", () => {
  const env = { APP_URL: "https://studio.example.org", SECOND_FACTOR_KEY: "k".repeat(32) }, on = "studio.example.org";
  test("is sealed: nothing of it shows, twice the same is not the same, and only this key, account and text open it", async () => {
    const a = (await seal(env, on, "u1", RFC))!, b = (await seal(env, on, "u1", RFC))!;
    expect(a).not.toBe(b);
    expect(atob(a.split(".")[2].replace(/-/g, "+").replace(/_/g, "/"))).not.toContain("1234567890");
    expect(await unseal(env, on, "u1", a)).toEqual(RFC);
    expect(await unseal(env, on, "u2", a)).toBeNull();
    expect(await unseal({ ...env, SECOND_FACTOR_KEY: "x".repeat(32) }, on, "u1", a)).toBeNull();
    const [v, iv, data] = a.split(".");
    expect(await unseal(env, on, "u1", [v, iv, (data[0] === "A" ? "B" : "A") + data.slice(1)].join("."))).toBeNull();
    for (const bad of ["", "v1", "v2." + iv + "." + data, "v1.." + data]) expect(await unseal(env, on, "u1", bad)).toBeNull();
  });
  test("without a key of the installation there is none, but on this machine", async () => {
    for (const SECOND_FACTOR_KEY of [undefined, "", "too short"]) { expect(hasKey({ ...env, SECOND_FACTOR_KEY }, on)).toBe(false); expect(await seal({ ...env, SECOND_FACTOR_KEY }, on, "u", RFC)).toBeNull(); }
    expect(hasKey({ APP_URL: "http://localhost:5173" }, "localhost")).toBe(true);
    // The tracked config deployed somewhere names this machine too, but is asked under another name.
    expect(hasKey({ APP_URL: "http://localhost:5173" }, "x.workers.dev")).toBe(false);
  });
});
