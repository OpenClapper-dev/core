/**
 * The key of an authenticator app has to be read again to check its codes, so unlike everything else here it cannot be
 * stored as a hash (#544). It is encrypted (AES-256-GCM) under a key made from the Worker secret SECOND_FACTOR_KEY, which
 * is in no database and no backup of one: a dump alone gives no codes. Who can run code in the Worker, or has the dump
 * and the secret, can read them. The account's id is bound to it, so that nobody's key works in another row.
 */
import { isLocal, type MailEnv } from "@openclapper/service-kit";
import { b64url, unb64url, utf8, type Bytes } from "./bytes.ts";

export interface SecretsEnv extends Pick<MailEnv, "APP_URL"> {
  /** At least 32 characters, random; the deploy makes one when there is none (docs/self-hosting.md). Another one, and the authenticator apps set up before have to be set up again. */
  SECOND_FACTOR_KEY?: string;
}
const SHORTEST = 32;
/** Only on this machine, asked under its own name: nothing to keep there, and nothing to set. */
const LOCAL_KEY = "local development only, protects nothing";

/** The installation's key, or null: it has none, and no authenticator app can be set up. */
const keyOf = (env: SecretsEnv, asked: string): string | null =>
  env.SECOND_FACTOR_KEY && env.SECOND_FACTOR_KEY.length >= SHORTEST ? env.SECOND_FACTOR_KEY : isLocal(env, asked) ? LOCAL_KEY : null;
export const hasKey = (env: SecretsEnv, asked: string): boolean => keyOf(env, asked) !== null;

async function aes(env: SecretsEnv, asked: string): Promise<CryptoKey | null> {
  const key = keyOf(env, asked);
  if (!key) return null;
  const from = await crypto.subtle.importKey("raw", utf8(key), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: utf8("openclapper authenticator v1") }, from, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
/** `v1.<iv>.<ciphertext>`; null without a key. */
export async function seal(env: SecretsEnv, asked: string, user: string, secret: Bytes): Promise<string | null> {
  const key = await aes(env, asked);
  if (!key) return null;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return `v1.${b64url(iv)}.${b64url(new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: utf8(user) }, key, secret)))}`;
}
/** Null when it cannot be read: no key, another one than it was written with, another account's, or changed. */
export async function unseal(env: SecretsEnv, asked: string, user: string, sealed: string): Promise<Bytes | null> {
  const [v, iv, data] = sealed.split("."), key = await aes(env, asked), nonce = unb64url(iv), bytes = unb64url(data);
  if (v !== "v1" || !key || !nonce || !bytes) return null;
  try { return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce, additionalData: utf8(user) }, key, bytes)); } catch { return null; }
}
