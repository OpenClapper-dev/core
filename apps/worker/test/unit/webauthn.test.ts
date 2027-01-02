/** What a passkey says, checked (authn/webauthn.ts, #544): credentials made with Web Crypto, right and wrong in each part. */
import { describe, expect, test } from "vitest";
import { vectors } from "./fixtures/webauthn-vectors.json";
import { b64url, unb64url, utf8 } from "../../src/authn/bytes.ts";
import { phoneApp } from "@openclapper/service-kit";
import { assetLinks, placeOf } from "../../src/authn/place.ts";
import { challengeOf, checkNew, checkUse, PasskeyError, rawSignature, readCbor, type Expected, type StoredPasskey } from "../../src/authn/webauthn.ts";
import { AT, BE, BS, cbor, der, ED, softPasskey, UP, UV, type SoftPasskey, type Wrong } from "../authenticator.ts";

const rpId = "studio.example.org", origin = `https://${rpId}`, challenge = b64url(crypto.getRandomValues(new Uint8Array(32)));
const at: Expected = { rpId, origins: [origin], packages: [] };
const fresh = (o: Parameters<typeof softPasskey>[2] = {}) => softPasskey(rpId, origin, o);
const stored = async (p: SoftPasskey): Promise<StoredPasskey> => { const n = await checkNew(await p.create({ challenge }), challenge, at); return { publicKey: n.publicKey, signCount: n.signCount, eligible: n.eligible, userHandle: "aGFuZGxl" }; };
const use = async (p: SoftPasskey, s: StoredPasskey, o: Wrong & { userHandle?: string | null } = {}, known = false) => checkUse(await p.get({ challenge, userHandle: "aGFuZGxl", ...o }), challenge, at, s, known);

/** In both ceremonies. */
const WRONG: [string, Wrong, RegExp][] = [
  ["another ceremony", { type: "webauthn.other" }, /type/], ["another challenge", { challenge: b64url(utf8("another")) }, /challenge/],
  ["another origin", { origin: "https://studio.example.org.evil.example" }, /origin/], ["the same host without https", { origin: `http://${rpId}` }, /origin/], ["another port", { origin: `${origin}:8443` }, /origin/], ["a subdomain", { origin: `https://x.${rpId}` }, /origin/],
  ["in a frame", { client: { crossOrigin: true } }, /frame/], ["in a frame of somebody", { client: { topOrigin: "https://evil.example" } }, /frame/], ["an app that is not ours", { client: { androidPackageName: "evil.app" } }, /app/],
  ["made for another address", { rpId: "example.org" }, /address/], ["something after its end", { tail: new Uint8Array([1]) }, /after its end/],
];

describe("a passkey that was made", () => {
  test("ES256 and RS256; its number, kind and counter", async () => {
    for (const rsa of [false, true]) {
      const p = await fresh({ rsa, synced: true, aaguid: unb64url("upVsZqeqQBuU2-EpYaVNEA") ?? undefined });
      expect(await checkNew(await p.create({ challenge, count: 7 }), challenge, at)).toMatchObject({ credentialId: p.id, signCount: 7, eligible: true, synced: true, publicKey: { kty: rsa ? "RSA" : "EC" } });
    }
    const p = await fresh({ aaguid: new Uint8Array(16).map((_, i) => i) as never });
    expect(await checkNew(await p.create({ challenge }), challenge, at)).toMatchObject({ aaguid: "00010203-0405-0607-0809-0a0b0c0d0e0f", eligible: false, synced: false });
  });
  test.each([...WRONG,
    ["nobody there", { flags: UV | AT }, /nobody/], ["the person not verified", { flags: UP | AT }, /verified/], ["no key", { flags: UP | UV }, /no key/], ["backed up, though it cannot be", { flags: UP | UV | AT | BS }, /backed up/],
    ["an algorithm nobody asked for", { alg: -8 }, /algorithm/], ["extensions that are announced and not there", { flags: UP | UV | AT | ED }, /cbor/],
  ] as [string, Wrong, RegExp][])("refused: %s", async (_, wrong, why) => {
    const p = await fresh(), made = await p.create({ challenge, ...wrong });
    await expect(checkNew(made, challenge, at)).rejects.toThrow(why);
    await expect(checkNew(made, challenge, at)).rejects.toBeInstanceOf(PasskeyError);
  });
  test("extensions and a maker's statement nobody asked for are passed over", async () => {
    const p = await fresh();
    await checkNew(await p.create({ challenge, flags: UP | UV | AT | ED, tail: cbor(new Map([["credProtect", 2]])) }), challenge, at);
    await checkNew(await p.create({ challenge, fmt: "packed" }), challenge, at);
  });
  test("refused: another id than the one in its data, a point off the curve, no credential at all", async () => {
    const p = await fresh(), q = await fresh(), made = (await p.create({ challenge })) as { id: string; response: Record<string, string> };
    await expect(checkNew({ ...made, id: q.id }, challenge, at)).rejects.toThrow(/id/);
    const bytes = unb64url(made.response.attestationObject)!;
    bytes[bytes.length - 1] ^= 1;
    await expect(checkNew({ ...made, response: { ...made.response, attestationObject: b64url(bytes) } }, challenge, at)).rejects.toThrow(/curve/);
    for (const bad of [null, 1, "x", {}, { type: "public-key" }, { type: "public-key", response: {} }, { ...made, type: "password" }, { ...made, response: { ...made.response, attestationObject: "AA" } }]) await expect(checkNew(bad, challenge, at)).rejects.toBeInstanceOf(PasskeyError);
  });
});

describe("a passkey that was used", () => {
  test("signs in, ES256 and RS256, many times (a signature's numbers are not always 32 bytes)", async () => {
    for (const rsa of [false, true]) { const p = await fresh({ rsa }), s = await stored(p); for (let i = 0; i < (rsa ? 2 : 40); i++) expect(await use(p, s)).toEqual({ signCount: 0, synced: false }); }
  });
  test.each([...WRONG, ["nobody there", { flags: UV }, /nobody/], ["the person not verified", { flags: UP }, /verified/], ["of another kind than it was made", { flags: UP | UV | BE }, /another kind/], ["backed up, though it cannot be", { flags: UP | UV | BS }, /backed up/]] as [string, Wrong, RegExp][])("refused: %s", async (_, wrong, why) => {
    const p = await fresh();
    await expect(use(p, await stored(p), wrong)).rejects.toThrow(why);
  });
  test("refused: another key's signature, and any part changed after it was signed", async () => {
    const p = await fresh(), q = await fresh(), s = await stored(p);
    await expect(use(q, s)).rejects.toThrow(/signature/);
    const good = await p.get({ challenge, userHandle: "aGFuZGxl" }), flip = (v: string, i: number) => { const b = unb64url(v)!; b[i] ^= 1; return b64url(b); };
    await expect(checkUse({ ...good, response: { ...good.response, signature: flip(good.response.signature!, 20) } }, challenge, at, s)).rejects.toThrow(/signature/);
    await expect(checkUse({ ...good, response: { ...good.response, authenticatorData: flip(good.response.authenticatorData!, 36) } }, challenge, at, s)).rejects.toThrow(/signature/);
    const client = b64url(utf8(JSON.stringify({ type: "webauthn.get", challenge, origin, crossOrigin: false, other: 1 })));
    await expect(checkUse({ ...good, response: { ...good.response, clientDataJSON: client } }, challenge, at, s)).rejects.toThrow(/signature/);
  });
  test("whose it is: needed when nobody was named before, and never another's", async () => {
    const p = await fresh(), s = await stored(p);
    await expect(use(p, s, { userHandle: null })).rejects.toThrow(/account/);
    await expect(use(p, s, { userHandle: "b3RoZXI" })).rejects.toThrow(/account/);
    await expect(use(p, s, { userHandle: "b3RoZXI" }, true)).rejects.toThrow(/account/);
    await use(p, s, { userHandle: null }, true);
  });
  test("the counter goes up, where there is one", async () => {
    const p = await fresh(), s = { ...(await stored(p)), signCount: 5 };
    expect(await use(p, s, { count: 6 })).toMatchObject({ signCount: 6 });
    for (const count of [5, 4, 0]) await expect(use(p, s, { count })).rejects.toThrow(/counter/);
  });
});

test("the challenge is read from what came, or nothing is", async () => {
  expect(challengeOf(await (await fresh()).get({ challenge }))).toBe(challenge);
  for (const bad of [null, {}, { response: { clientDataJSON: "!!" } }, { response: { clientDataJSON: b64url(utf8("[]")) } }, { response: { clientDataJSON: b64url(utf8('{"challenge":7}')) } }]) expect(challengeOf(bad)).toBeNull();
});
test("signatures in DER, strictly", () => {
  const raw = crypto.getRandomValues(new Uint8Array(64));
  raw[0] = 0; raw[1] = 0; raw[32] = 0xff;
  const good = der(raw);
  expect(rawSignature(good)).toEqual(raw);
  const bad = [new Uint8Array(), good.slice(0, -1), new Uint8Array([...good, 0]), new Uint8Array([0x31, ...good.slice(1)]), new Uint8Array([0x30, 6, 2, 1, 0x80, 2, 1, 1]), new Uint8Array([0x30, 7, 2, 2, 0, 1, 2, 1, 1]), new Uint8Array([0x30, 3, 2, 1, 1])];
  for (const b of bad) expect(() => rawSignature(b)).toThrow(PasskeyError);
});
test("CBOR: cut off, endless, too deep or twice the same key is refused", () => {
  expect(readCbor(cbor(new Map<number | string, number>([[1, -7], ["a", 300]]))).value).toEqual(new Map<number | string, number>([[1, -7], ["a", 300]]));
  for (const b of [[], [0x58], [0x58, 5, 1], [0x5f, 0xff], [0xa2, 1, 1, 1, 2], Array.from({ length: 12 }, () => 0x81), [0xfb, 0, 0, 0, 0, 0, 0, 0, 0], [0xc0, 1], [0x9a, 0xff, 0xff, 0xff, 0xff], [0xa1, 0x80, 1]]) expect(() => readCbor(new Uint8Array(b)), String(b)).toThrow(PasskeyError);
});
test("CBOR: whatever comes, it is read or refused, never anything else", () => {
  for (const b of [[0x62, 0xff, 0xfe], [0xa1, 0x62, 0xff, 0xfe, 0]]) expect(() => readCbor(new Uint8Array(b))).toThrow(/not UTF-8/);
  for (let i = 0; i < 20_000; i++) { try { readCbor(crypto.getRandomValues(new Uint8Array(1 + (i % 40)))); } catch (e) { if (!(e instanceof PasskeyError)) throw e; } }
});
test("base64url is written one way only", () => {
  expect(unb64url("AA")).toEqual(new Uint8Array([0]));
  for (const bad of ["", "A", "AB", "AA==", "A+", "A/", 7, null]) expect(unb64url(bad), String(bad)).toBeNull();
});

describe("where passkeys are made for", () => {
  const A = "AA:".repeat(31) + "AA", B = "bb".repeat(32);
  const env = { APP_URL: "https://studio.example.org/", ANDROID_PACKAGE: "org.openclapper", ANDROID_CERT_SHA256: `${A}, ${B}` };
  test("the installation's own address, whatever the request was sent to", () => {
    expect(placeOf(env, "evil.example")).toMatchObject({ rpId, origin, studio: { origins: [origin] } });
    expect(placeOf({ APP_URL: "http://localhost:5173" }, "localhost")).toMatchObject({ rpId: "localhost", origin: "http://localhost:5173", phone: null });
    for (const [APP_URL, on] of [["", "x"], ["http://studio.example.org", "studio.example.org"], ["http://localhost:5173", "x.workers.dev"], ["http://127.0.0.1:5173", "127.0.0.1"], ["https://203.0.113.7", "x"]]) expect(placeOf({ ...env, APP_URL }, on), APP_URL).toBeNull();
  });
  test("the phone app by its certificates, as Android says them, and the file for Google", () => {
    // The digest of 32 bytes 0xAA in base64url, without padding.
    expect(placeOf(env, "x")!.phone).toEqual({ rpId, packages: ["org.openclapper"], origins: [`android:apk-key-hash:${"qqqq".repeat(10)}qqo`, `android:apk-key-hash:${"u7u7".repeat(10)}u7s`] });
    expect(assetLinks(env)).toEqual([{ relation: ["delegate_permission/common.handle_all_urls", "delegate_permission/common.get_login_creds"], target: { namespace: "android_app", package_name: "org.openclapper", sha256_cert_fingerprints: [A, "BB:".repeat(31) + "BB"] } }]);
    expect(assetLinks({ ...env, ANDROID_PACKAGE: "org.openclapper,org.openclapper.dev" })).toHaveLength(2);
    for (const bad of [{ ANDROID_PACKAGE: "" }, { ANDROID_CERT_SHA256: "" }, { ANDROID_PACKAGE: "openclapper" }, { ANDROID_CERT_SHA256: "AA:BB" }, { ANDROID_CERT_SHA256: `${A},x` }]) { expect(phoneApp({ ...env, ...bad })).toBeNull(); expect(placeOf({ ...env, ...bad }, "x")!.phone).toBeNull(); }
  });
});

describe("the test vectors of the specification (section 16)", () => {
  const spec: Expected = { rpId: "example.org", origins: ["https://example.org"], packages: [] }, b64 = (h: string) => b64url(Uint8Array.from(h.match(/../g)!, (x) => parseInt(x, 16)));
  const made = (title: string) => {
    const v = vectors.find((x) => x.title.startsWith(title))!, id = b64(v.create.id);
    return {
      id, made: () => checkNew({ id, type: "public-key", response: { clientDataJSON: b64(v.create.clientDataJSON), attestationObject: b64(v.create.attestationObject) } }, b64(v.create.challenge), spec),
      used: (s: StoredPasskey) => checkUse({ id, type: "public-key", response: { clientDataJSON: b64(v.get.clientDataJSON), authenticatorData: b64(v.get.authenticatorData), signature: b64(v.get.signature) } }, b64(v.get.challenge), spec, s, true),
    };
  };
  test.each(["16.7.", "16.13."])("%s ES256: made and used", async (title) => {
    const v = made(title), n = await v.made();
    expect(n.credentialId).toBe(v.id);
    await v.used({ publicKey: n.publicKey, signCount: n.signCount, eligible: n.eligible, userHandle: "" });
  });
  test("16.10. RS256: made; its use, as 16.2., did not verify the person", async () => {
    const v = made("16.10."), n = await v.made();
    expect(n.publicKey.kty).toBe("RSA");
    await expect(v.used({ publicKey: n.publicKey, signCount: 0, eligible: n.eligible, userHandle: "" })).rejects.toThrow(/verified/);
    await expect(made("16.2.").made()).rejects.toThrow(/verified/);
  });
  test("16.4. and 16.5.: in a frame, which is not ours", async () => {
    for (const t of ["16.4.", "16.5."]) await expect(made(t).made()).rejects.toThrow(/frame/);
  });
});
