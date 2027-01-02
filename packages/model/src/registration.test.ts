import { test } from "node:test";
import assert from "node:assert/strict";
import { emailProblem, inWords, mailbox, nameProblem, readRegistration, REGISTRATION_DEFAULT, registrationProblem } from "./registration.ts";

test("an address mail goes to is one address and nothing else", () => {
  for (const ok of ["mira@example.com", "m.o+film@mail.example.co.uk", "o'hara@example.org"]) assert.equal(emailProblem(ok), null, ok);
  for (const bad of ["", "mira", "mira@example", "a@b.c, d@e.f", "a b@example.com", "mira@example.com\nbcc: x@y.z", "<mira@example.com>", "mira@-x.com", "é@example.com", `${"a".repeat(65)}@example.com`, 7, null]) assert.ok(emailProblem(bad), String(bad));
});

test("a mailbox is counted once, whatever its tag or its letters", () => {
  for (const a of ["box@example.com", "BOX@Example.com", "box+1@example.com", "box+a+b@example.com"]) assert.equal(mailbox(a), "box@example.com", a);
  assert.equal(mailbox("+1@example.com"), "+1@example.com");
  assert.equal(mailbox("box@example.com+x"), "box@example.com+x");
});

test("a wait in words, rounded up", () => {
  assert.deepEqual([1, 60, 61, 5399, 5401, 86_400].map(inWords), ["in 1 minute", "in 1 minute", "in 2 minutes", "in 2 hours", "in 2 hours", "in 24 hours"]);
});

test("a name is one line without a web address", () => {
  for (const ok of ["Mira Okafor", "Zoë", "李小龍", "Jean-Luc O’Neill", "J. R. Ray"]) assert.equal(nameProblem(ok), null, ok);
  for (const bad of ["", "   ", "x".repeat(81), "a\nb", "see https://evil.example", "www.evil.example", "<b>x</b>", "a\u202Eb", undefined]) assert.ok(nameProblem(bad), String(bad));
});

test("the settings: off unless said otherwise, a broken value is the default, a change is strict", () => {
  assert.deepEqual(readRegistration(null), REGISTRATION_DEFAULT);
  assert.deepEqual(readRegistration("nonsense"), REGISTRATION_DEFAULT);
  assert.deepEqual(readRegistration('{"mode":"open","cap":12}'), { ...REGISTRATION_DEFAULT, cap: 12 });
  assert.equal(registrationProblem({ mode: "approval", cap: 500 }), null);
  for (const bad of [null, [], {}, { mode: "open" }, { cap: 0 }, { cap: 2.5 }, { notify_to: "nobody" }, { toString: 1 }, { extra: 1 }]) assert.ok(registrationProblem(bad), JSON.stringify(bad));
});
