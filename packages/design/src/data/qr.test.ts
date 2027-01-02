import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { qrModules } from "./qr.ts";

const print = (m: boolean[][]) => createHash("sha256").update(m.map((r) => r.map(Number).join("")).join("\n")).digest("hex");

// The same modules as qrcode 1.5.4 (npm) draws for the same text and mask; compared for every version and mask when this was
// written, and the first one was read back with jsqr 1.4.0.
test("as another implementation draws it", () => {
  const uri = "otpauth://totp/OpenClapper%20(studio.example.org):mira%40example.com?secret=JBSWY3DPEHPK3PXP6WQLN4RDGE2TSMZY&issuer=OpenClapper%20(studio.example.org)";
  assert.equal(print(qrModules(uri)!), "a7b834e54a9f6299f65079a59720bb085ed49659b90c579388bcaf4ceebb1609");
  assert.equal(print(qrModules("OpenClapper", 3)!), "122cd5f20adfbb3ae9c1331523d3d27f9b9ed23d39294f80919ee3c5d66ce71b");
  assert.equal(print(qrModules("x".repeat(200), 5)!), "4d9d35a0f7deae1bd699a42c52c7350938e780be208e22bef9247b2f87dd1a0c");
});
test("the smallest that holds the text, and none for what no QR code holds", () => {
  assert.equal(qrModules("a")!.length, 21);
  assert.equal(qrModules("x".repeat(2331))!.length, 177);
  assert.equal(qrModules("x".repeat(2332)), null);
});
