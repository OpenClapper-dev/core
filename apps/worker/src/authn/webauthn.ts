/**
 * What a passkey says, checked as W3C WebAuthn Level 3 asks a server to (sections 7.1 and 7.2, www.w3.org/TR/webauthn-3),
 * on Web Crypto. Nothing here knows the database: that a challenge is ours, unused and young is for its caller
 * (passkeys.ts), who takes it from `challengeOf` first.
 *
 * Asked for is attestation "none": the maker's statement is not looked at, and what the passkey says about itself (its
 * maker number, whether it is synced) is for showing only.
 */
import { b64url, concat, same, sha256, unb64url, utf8, type Bytes } from "./bytes.ts";

/** Why a passkey was refused: for the log, never for the answer. */
export class PasskeyError extends Error {}
const no = (why: string): never => { throw new PasskeyError(why); };

// ---------- CBOR (RFC 8949), as much of it as an authenticator sends: definite lengths, no floats, no tags ----------

type Cbor = number | string | boolean | null | Bytes | Cbor[] | Map<number | string, Cbor>;
const DEEPEST = 8;
const text = (b: Uint8Array): string => { try { return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(b); } catch { return no("not UTF-8"); } };
/** One value at `at`, and where the next begins. */
export function readCbor(b: Uint8Array, at = 0, depth = 0): { value: Cbor; end: number } {
  if (depth > DEEPEST) no("cbor: too deep");
  const need = (n: number) => { if (at + n > b.length) no("cbor: cut off"); };
  need(1);
  const major = b[at] >> 5, low = b[at] & 31;
  at++;
  if (major === 7) return low === 20 ? { value: false, end: at } : low === 21 ? { value: true, end: at } : low === 22 ? { value: null, end: at } : no("cbor: not a value an authenticator sends");
  let n = low;
  if (low >= 24) {
    const size = low === 24 ? 1 : low === 25 ? 2 : low === 26 ? 4 : no("cbor: length");
    need(size);
    n = 0;
    for (let i = 0; i < size; i++) n = n * 256 + b[at + i];
    at += size;
  }
  if (major === 0) return { value: n, end: at };
  if (major === 1) return { value: -1 - n, end: at };
  if (major === 2 || major === 3) {
    need(n);
    const part = b.slice(at, at + n) as Bytes;
    return { value: major === 2 ? part : text(part), end: at + n };
  }
  if (major === 4) {
    const list: Cbor[] = [];
    for (let i = 0; i < n; i++) { const x = readCbor(b, at, depth + 1); list.push(x.value); at = x.end; }
    return { value: list, end: at };
  }
  if (major !== 5) no("cbor: tag");
  const map = new Map<number | string, Cbor>();
  for (let i = 0; i < n; i++) {
    const k = readCbor(b, at, depth + 1), v = readCbor(b, k.end, depth + 1);
    if ((typeof k.value !== "number" && typeof k.value !== "string") || map.has(k.value)) no("cbor: key");
    map.set(k.value as number | string, v.value); at = v.end;
  }
  return { value: map, end: at };
}

// ---------- Keys and signatures ----------

/** The kinds of key asked for, best first: ES256 and RS256, which between them every authenticator has. */
export const ALGORITHMS = [-7, -257] as const;
/** A COSE key (RFC 9053) as a JWK: nothing but what makes up the public key. */
function jwkOf(key: Cbor): JsonWebKey {
  if (!(key instanceof Map)) return no("key: not a map");
  const kty = key.get(1), alg = key.get(3), bytes = (k: number) => { const v = key.get(k); return v instanceof Uint8Array ? (v as Bytes) : no("key: a part is missing"); };
  if (kty === 2 && alg === -7) {
    const x = bytes(-2), y = bytes(-3);
    if (key.get(-1) !== 1 || x.length !== 32 || y.length !== 32) no("key: not P-256");
    return { kty: "EC", crv: "P-256", x: b64url(x), y: b64url(y) };
  }
  if (kty === 3 && alg === -257) {
    const n = bytes(-1), e = bytes(-2);
    if (n.length < 256 || n.length > 512 || n[0] === 0 || e.length > 4) no("key: RSA of this size");
    return { kty: "RSA", n: b64url(n), e: b64url(e) };
  }
  return no("key: an algorithm that was not asked for");
}
/** Two integers in DER, as an authenticator signs, into the 64 bytes Web Crypto takes; strict. */
export function rawSignature(der: Uint8Array): Bytes {
  const out = new Uint8Array(64);
  if (der[0] !== 0x30 || der[1] !== der.length - 2 || der[1] > 72) no("signature: not DER");
  let at = 2;
  for (const end of [32, 64]) {
    const size = der[at + 1];
    if (der[at] !== 2 || !size || at + 2 + size > der.length) no("signature: not DER");
    const n = der.slice(at + 2, at + 2 + size), zero = n[0] === 0 && size > 1;
    if (n[0] & 0x80 || (zero && !(n[1] & 0x80)) || size - (zero ? 1 : 0) > 32) no("signature: not DER");
    out.set(zero ? n.slice(1) : n, end - (size - (zero ? 1 : 0)));
    at += 2 + size;
  }
  if (at !== der.length) no("signature: not DER");
  return out;
}
const SIGNED = { EC: [{ name: "ECDSA", namedCurve: "P-256" }, { name: "ECDSA", hash: "SHA-256" }], RSA: [{ name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, { name: "RSASSA-PKCS1-v1_5" }] } as const;
const importKey = (jwk: JsonWebKey) => crypto.subtle.importKey("jwk", jwk, SIGNED[jwk.kty as "EC" | "RSA"][0], false, ["verify"]);

// ---------- The two ceremonies ----------

/** Where a passkey may come from: the address it is made for, and the origins of its page and of the phone app. */
export interface Expected { rpId: string; origins: readonly string[]; packages: readonly string[] }
interface ClientData { type?: unknown; challenge?: unknown; origin?: unknown; crossOrigin?: unknown; topOrigin?: unknown; androidPackageName?: unknown }
function clientData(v: unknown): { bytes: Bytes; c: ClientData } {
  const bytes = unb64url(v) ?? no("client data: not base64url");
  let c: unknown;
  try { c = JSON.parse(text(bytes)); } catch { no("client data: not JSON"); }
  return typeof c === "object" && c !== null ? { bytes, c: c as ClientData } : no("client data: not an object");
}
/** The challenge a credential answers, to be looked up before anything else is believed; null when there is none. */
export function challengeOf(credential: unknown): string | null {
  try { const { c } = clientData((credential as { response?: { clientDataJSON?: unknown } } | null)?.response?.clientDataJSON); return typeof c.challenge === "string" && unb64url(c.challenge, 64) ? c.challenge : null; } catch { return null; }
}
/** Type, origin and frame. The challenge was the key its row was found by. */
function checkClient(v: unknown, type: "webauthn.create" | "webauthn.get", challenge: string, at: Expected): Bytes {
  const { bytes, c } = clientData(v);
  if (c.type !== type) no("client data: type");
  if (c.challenge !== challenge) no("client data: challenge");
  if (typeof c.origin !== "string" || !at.origins.includes(c.origin)) no(`client data: origin ${String(c.origin).slice(0, 120)}`);
  // The Studio is never shown in a frame of somebody else's.
  if ((c.crossOrigin !== undefined && c.crossOrigin !== false) || c.topOrigin !== undefined) no("client data: in a frame");
  if (c.androidPackageName !== undefined && !at.packages.includes(c.androidPackageName as string)) no("client data: another app");
  return bytes;
}
const UP = 1, UV = 4, BE = 8, BS = 16, AT = 64, ED = 128;
interface AuthData { flags: number; signCount: number; synced: boolean; eligible: boolean }
async function checkAuthData(b: Bytes, at: Expected): Promise<AuthData> {
  if (b.length < 37) no("authenticator data: too short");
  if (!same(b.slice(0, 32), await sha256(utf8(at.rpId)))) no("authenticator data: made for another address");
  const flags = b[32];
  if (!(flags & UP)) no("authenticator data: nobody there");
  if (!(flags & UV)) no("authenticator data: the person was not verified");
  if (flags & BS && !(flags & BE)) no("authenticator data: backed up, but cannot be");
  return { flags, signCount: new DataView(b.buffer, b.byteOffset).getUint32(33), eligible: !!(flags & BE), synced: !!(flags & BS) };
}
/** Extensions nobody asked for may come along; they are read only to see where the data ends. */
function checkEnd(b: Bytes, at: number, flags: number) {
  if (flags & ED) { const x = readCbor(b, at); if (!(x.value instanceof Map)) no("authenticator data: extensions"); at = x.end; }
  if (at !== b.length) no("authenticator data: something after its end");
}

export interface NewPasskey { credentialId: string; publicKey: JsonWebKey; signCount: number; eligible: boolean; synced: boolean; aaguid: string }
interface Credential { id?: unknown; type?: unknown; response?: Record<string, unknown> }
const credentialOf = (v: unknown): Credential & { response: Record<string, unknown> } => {
  const c = v as Credential | null;
  return typeof c === "object" && c !== null && c.type === "public-key" && typeof c.response === "object" && c.response !== null ? (c as Credential & { response: Record<string, unknown> }) : no("not a credential");
};

/** Section 7.1: a passkey that was just made. That its id is not taken is for the table to say. */
export async function checkNew(v: unknown, challenge: string, at: Expected): Promise<NewPasskey> {
  const c = credentialOf(v);
  checkClient(c.response.clientDataJSON, "webauthn.create", challenge, at);
  const object = unb64url(c.response.attestationObject) ?? no("attestation: not base64url"), { value, end } = readCbor(object);
  if (!(value instanceof Map) || end !== object.length) return no("attestation: not a map");
  const fmt = value.get("fmt"), stmt = value.get("attStmt"), data = value.get("authData");
  if (typeof fmt !== "string" || !(stmt instanceof Map) || !(data instanceof Uint8Array) || (fmt === "none" && stmt.size)) return no("attestation: parts");
  const b = data as Bytes, auth = await checkAuthData(b, at);
  if (!(auth.flags & AT) || b.length < 55) no("authenticator data: no key");
  const size = b[53] * 256 + b[54], id = b.slice(55, 55 + size);
  if (!size || size > 1023 || id.length !== size) no("authenticator data: id");
  if (c.id !== b64url(id)) no("the id is another one");
  const key = readCbor(b, 55 + size), publicKey = jwkOf(key.value);
  checkEnd(b, key.end, auth.flags);
  try { await importKey(publicKey); } catch { no("key: not a point of the curve"); }
  const a = Array.from(b.slice(37, 53), (x) => x.toString(16).padStart(2, "0")).join("");
  return { credentialId: b64url(id), publicKey, signCount: auth.signCount, eligible: auth.eligible, synced: auth.synced, aaguid: a.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5") };
}

export interface StoredPasskey { publicKey: JsonWebKey; signCount: number; eligible: boolean; userHandle: string }
/** Section 7.2: a passkey that was used. `known`: whether the person was known before, so that the user handle may be missing. */
export async function checkUse(v: unknown, challenge: string, at: Expected, stored: StoredPasskey, known = false): Promise<{ signCount: number; synced: boolean }> {
  const c = credentialOf(v), { authenticatorData, signature, userHandle } = c.response;
  const client = checkClient(c.response.clientDataJSON, "webauthn.get", challenge, at);
  if (userHandle === undefined || userHandle === null ? !known : userHandle !== stored.userHandle) no("another account's");
  const data = unb64url(authenticatorData) ?? no("authenticator data: not base64url"), sig = unb64url(signature) ?? no("signature: not base64url"), auth = await checkAuthData(data, at);
  if (auth.flags & AT) no("authenticator data: a key in a use");
  checkEnd(data, 37, auth.flags);
  if (auth.eligible !== stored.eligible) no("authenticator data: another kind of passkey than it was");
  const ok = await crypto.subtle.verify(SIGNED[stored.publicKey.kty as "EC" | "RSA"][1], await importKey(stored.publicKey), stored.publicKey.kty === "EC" ? rawSignature(sig) : sig, concat(data, await sha256(client)));
  if (!ok) no("signature: wrong");
  // A counter that does not go up may mean a copy. Synced passkeys do not count (0), so this only meets those that do;
  // the password stays a way in.
  if ((auth.signCount || stored.signCount) && auth.signCount <= stored.signCount) no("the counter did not go up");
  return { signCount: auth.signCount, synced: auth.synced };
}
