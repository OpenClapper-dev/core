/**
 * A passkey in software for the tests (#544): makes one and signs with it as a browser would, on Web Crypto, with every
 * part open to be got wrong.
 */
import { b64url, concat, sha256, utf8, type Bytes } from "../src/authn/bytes.ts";

type Enc = number | string | Uint8Array | Map<number | string, Enc>;
/** CBOR, the other way round than webauthn.ts reads it. */
export function cbor(v: Enc): Bytes {
  const head = (major: number, n: number) => (n < 24 ? new Uint8Array([(major << 5) | n]) : n < 256 ? new Uint8Array([(major << 5) | 24, n]) : new Uint8Array([(major << 5) | 25, n >> 8, n & 255]));
  if (typeof v === "number") return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (typeof v === "string") { const b = utf8(v); return concat(head(3, b.length), b); }
  if (v instanceof Uint8Array) return concat(head(2, v.length), v);
  return concat(head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)]));
}
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
/** Raw r and s as the DER an authenticator gives. */
export function der(raw: Uint8Array): Bytes {
  const int = (b: Uint8Array) => { let i = 0; while (i < 31 && b[i] === 0) i++; const n = b.slice(i); return n[0] & 0x80 ? concat(new Uint8Array([2, n.length + 1, 0]), n) : concat(new Uint8Array([2, n.length]), n); };
  const body = concat(int(raw.slice(0, 32)), int(raw.slice(32)));
  return concat(new Uint8Array([0x30, body.length]), body);
}

export const UP = 1, UV = 4, BE = 8, BS = 16, AT = 64, ED = 128;
/** What can be got wrong on purpose. */
export interface Wrong { type?: string; challenge?: string; origin?: string; rpId?: string; flags?: number; client?: Record<string, unknown>; tail?: Uint8Array; count?: number; fmt?: string; alg?: number }
export interface SoftPasskey { id: string; count: number; origin: string; create(o: Wrong & { challenge: string }): Promise<unknown>; get(o: Wrong & { challenge: string; userHandle?: string | null }): Promise<Credential>; }
export interface Credential { id: string; rawId: string; type: string; response: Record<string, string | undefined> }

export async function softPasskey(rpId: string, origin: string, { rsa = false, synced = false, id = crypto.getRandomValues(new Uint8Array(32)) as Bytes, aaguid = new Uint8Array(16) as Bytes } = {}): Promise<SoftPasskey> {
  const pair = (await crypto.subtle.generateKey(rsa ? { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" } : { name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as JsonWebKey;
  const key = (alg?: number) => cbor(rsa ? new Map<number, Enc>([[1, 3], [3, alg ?? -257], [-1, unb64(jwk.n!)], [-2, unb64(jwk.e!)]]) : new Map<number, Enc>([[1, 2], [3, alg ?? -7], [-1, 1], [-2, unb64(jwk.x!)], [-3, unb64(jwk.y!)]]));
  const flags = UP | UV | (synced ? BE | BS : 0);
  const client = (o: Wrong & { challenge: string }, type: string) => utf8(JSON.stringify({ type: o.type ?? type, challenge: o.challenge, origin: o.origin ?? origin, crossOrigin: false, ...o.client }));
  const data = async (o: Wrong, f: number, count: number, rest: Uint8Array = new Uint8Array()) => concat(await sha256(utf8(o.rpId ?? rpId)), new Uint8Array([o.flags ?? f, count >>> 24, (count >> 16) & 255, (count >> 8) & 255, count & 255]), rest, o.tail ?? new Uint8Array());
  const self: SoftPasskey = {
    id: b64url(id), count: 0, origin,
    async create(o) {
      const authData = await data(o, flags | AT, o.count ?? 0, concat(aaguid, new Uint8Array([id.length >> 8, id.length & 255]), id, key(o.alg)));
      return { id: b64url(id), rawId: b64url(id), type: "public-key", response: { clientDataJSON: b64url(client(o, "webauthn.create")), attestationObject: b64url(cbor(new Map<string, Enc>([["fmt", o.fmt ?? "none"], ["attStmt", new Map()], ["authData", authData]]))) } };
    },
    async get(o) {
      const c = client(o, "webauthn.get"), authData = await data(o, flags, o.count ?? self.count), signed = concat(authData, await sha256(c));
      const raw = new Uint8Array(await crypto.subtle.sign(rsa ? { name: "RSASSA-PKCS1-v1_5" } : { name: "ECDSA", hash: "SHA-256" }, pair.privateKey, signed));
      return { id: b64url(id), rawId: b64url(id), type: "public-key", response: { clientDataJSON: b64url(c), authenticatorData: b64url(authData), signature: b64url(rsa ? raw : der(raw)), ...(o.userHandle === null ? {} : { userHandle: o.userHandle }) } };
    },
  };
  return self;
}
