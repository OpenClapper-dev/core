import { test } from "node:test";
import assert from "node:assert/strict";
import { PROV_ERRORS, ProvisioningError } from "./bt/mesh/provision.ts";
import { PairingError, pairingFailure } from "./pairingText.ts";

test("a pairing failure says what to do and nothing of the protocol", () => {
  const cases: [unknown, Parameters<typeof pairingFailure>[1]][] = [
    ...Object.values(PROV_ERRORS).map((x): [unknown, "confirm"] => [new ProvisioningError(`the light refused: ${x}`), "confirm"]),
    [new ProvisioningError("no capabilities from the light", "silent"), "invite"],
    [new ProvisioningError("the light does not offer the P-256/CMAC algorithm", "unsupported"), "invite"],
    [new Error("the light refused the application key (status 3)"), "configure"],
    [new Error("GATT 133"), "find"], ["odd", null],
  ];
  for (const [e, stage] of cases) {
    const said = pairingFailure(e, stage);
    assert.doesNotMatch(said, /PDU|P-256|CMAC|status|GATT|refused|provision/i);
    assert.match(said, /^[A-Z].*\.$/);
  }
});

test("each kind of failure has its own advice", () => {
  assert.match(pairingFailure(new ProvisioningError("no random from the light", "silent"), "confirm"), /stopped answering/);
  assert.match(pairingFailure(new ProvisioningError("x", "unsupported"), "invite"), /cannot be paired/);
  assert.match(pairingFailure(Object.assign(new Error("the server answered with an error (502)"), { status: 502, body: null }), "data"), /server did not store/);
  assert.match(pairingFailure(new Error("timeout"), "configure"), /run setup again/);
  assert.equal(pairingFailure(new PairingError("Bluetooth is off."), "find"), "Bluetooth is off.");
});
