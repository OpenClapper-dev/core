import { test } from "node:test";
import assert from "node:assert/strict";
import { askAfterPassword, clientName, enough, isCode, isRecoveryCode, isStricter, maskedEmail, passkeyNameProblem, passkeyProvider, readSignIn, RECOVERY_ALPHABET, signInProblem, spacedCode, spacedRecovery, typedCode, type Factors, type Requires } from "./secondFactor.ts";

const has = (x: Partial<Factors> = {}): Factors => ({ mail: true, app: false, passkeys: 0, ...x });

test("what follows the right password", () => {
  const rows: [Partial<Factors>, Requires, boolean, string][] = [
    // Not required: the code by mail where there is mail, until an app takes its place or the account turned it off.
    [{}, "off", true, "mail"], [{}, "off", false, "none"], [{ mail: false }, "off", true, "none"], [{ app: true }, "off", true, "app"], [{ app: true }, "off", false, "app"], [{ passkeys: 2 }, "off", true, "mail"], [{ mail: false, passkeys: 1 }, "off", true, "none"],
    // Any: nobody's is off; without mail an app is set up, but not by the password alone where there is a passkey.
    [{ mail: false }, "any", true, "mail"], [{}, "any", false, "setup"], [{ passkeys: 1 }, "any", false, "passkey"], [{ app: true }, "any", false, "app"],
    // An app or a passkey: the mail leads to setting one up, and only while there is none.
    [{}, "strong", true, "mail"], [{ passkeys: 1 }, "strong", true, "passkey"], [{ passkeys: 1 }, "strong", false, "passkey"], [{}, "strong", false, "setup"], [{ app: true, passkeys: 1 }, "strong", true, "app"],
  ];
  for (const [f, requires, mail, want] of rows) assert.equal(askAfterPassword(has(f), requires, mail), want, JSON.stringify([f, requires, mail]));
});

test("no account that has to have one gets in with the password alone", () => {
  for (const requires of ["any", "strong"] as const) for (const canMail of [true, false]) for (const mail of [true, false]) for (const app of [true, false]) for (const passkeys of [0, 1]) assert.notEqual(askAfterPassword({ mail, app, passkeys }, requires, canMail), "none");
});

test("whether it is enough", () => {
  assert.ok(enough(has({ mail: false }), "off", false));
  assert.ok(enough(has(), "any", true));
  assert.ok(!enough(has(), "any", false));
  assert.ok(!enough(has(), "strong", true));
  for (const r of ["any", "strong"] as const) { assert.ok(enough(has({ app: true }), r, false)); assert.ok(enough(has({ passkeys: 1 }), r, false)); }
});

test("a stricter setting", () => {
  for (const [next, was] of [["any", "off"], ["strong", "off"], ["strong", "any"]] as const) { assert.ok(isStricter(next, was)); assert.ok(!isStricter(was, next)); }
  assert.ok(!isStricter("any", "any"));
});

test("the settings: off unless said, strict to change, a broken value is the strictest", () => {
  assert.deepEqual(readSignIn(null), { require: "off" });
  assert.deepEqual(readSignIn('{"require":"any"}'), { require: "any" });
  for (const bad of ["nonsense", "null", "{}", '{"require":"on"}']) assert.deepEqual(readSignIn(bad), { require: "strong" }, bad);
  assert.equal(signInProblem({ require: "strong" }), null);
  for (const bad of [null, [], {}, { require: true }, { require: "off", x: 1 }]) assert.ok(signInProblem(bad), JSON.stringify(bad));
});

test("codes as typed and as shown", () => {
  assert.equal(typedCode(" 482 913 "), "482913");
  assert.equal(typedCode("k7q2m-9xdpt-4hwrc"), "K7Q2M9XDPT4HWRC");
  for (const bad of [482913, null, "1".repeat(65)]) assert.equal(typedCode(bad), "");
  assert.ok(isCode("000000"));
  for (const bad of ["12345", "1234567", "12345a", "١٢٣٤٥٦"]) assert.ok(!isCode(bad), bad);
  assert.ok(isRecoveryCode("K7Q2M9XDPT4HWRC"));
  for (const bad of ["K7Q2M9XDPT4HWR", "K7Q2M9XDPT4HWR0", "K7Q2M9XDPT4HWRI"]) assert.ok(!isRecoveryCode(bad), bad);
  assert.equal(new Set(RECOVERY_ALPHABET).size, 32);
  assert.equal(spacedCode("482913"), "482 913");
  assert.equal(spacedRecovery("K7Q2M9XDPT4HWRC"), "K7Q2M-9XDPT-4HWRC");
});

test("an address is masked but for its first letter and where it is", () => {
  assert.equal(maskedEmail("mira@example.com"), "m•••@example.com");
  assert.equal(maskedEmail("a@b.c"), "a•••@b.c");
});

test("where a request says it comes from, in our words only", () => {
  const chrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
  assert.equal(clientName(chrome), "Chrome on Windows");
  assert.equal(clientName(`${chrome} Edg/141.0`), "Edge on Windows");
  assert.equal(clientName("Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0"), "Firefox on Linux");
  assert.equal(clientName("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605 (KHTML, like Gecko) Version/26.0 Safari/605"), "Safari on macOS");
  assert.equal(clientName("Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36"), "Chrome on Android");
  for (const odd of [null, "", "https://evil.example click"]) assert.equal(clientName(odd), "A browser");
  assert.equal(clientName(chrome, "phone"), "OpenClapper on Android");
});

test("a passkey's name and who keeps it", () => {
  assert.equal(passkeyNameProblem("Mira's laptop"), null);
  for (const bad of ["", "  ", "x".repeat(61), "a\nb", 7]) assert.ok(passkeyNameProblem(bad));
  assert.equal(passkeyProvider("bada5566-a7aa-401f-bd96-45619a55120d"), "1Password");
  assert.equal(passkeyProvider("00000000-0000-0000-0000-000000000000"), null);
});
