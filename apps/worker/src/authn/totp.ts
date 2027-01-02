/**
 * The codes of an authenticator app: TOTP (RFC 6238) over HOTP (RFC 4226), HMAC-SHA-1, 6 digits, 30 seconds, which is what
 * every app does (github.com/google/google-authenticator/wiki/Key-Uri-Format).
 */
import { SECOND_FACTOR } from "@openclapper/model";
import { sameText, type Bytes } from "./bytes.ts";

/** The bytes of a new key: 160 bits, as RFC 4226 recommends (section 4, R6). */
export const newSecret = (): Bytes => crypto.getRandomValues(new Uint8Array(20));

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32(bytes: Uint8Array): string {
  let out = "", bits = 0, held = 0;
  for (const b of bytes) {
    held = (held << 8) | b; bits += 8;
    while (bits >= 5) { bits -= 5; out += BASE32[(held >> bits) & 31]; }
    held &= (1 << bits) - 1;
  }
  return bits ? out + BASE32[(held << (5 - bits)) & 31] : out;
}
/** The time step `at` (milliseconds) lies in. */
export const stepAt = (at: number) => Math.floor(at / 1000 / SECOND_FACTOR.period);

export async function codeOf(secret: Bytes, step: number, digits = 6): Promise<string> {
  const counter = new DataView(new ArrayBuffer(8));
  counter.setUint32(0, Math.floor(step / 2 ** 32)); counter.setUint32(4, step >>> 0);
  const key = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const mac = new DataView(await crypto.subtle.sign("HMAC", key, counter.buffer)), at = mac.getUint8(19) & 15;
  return String((mac.getUint32(at) & 0x7fffffff) % 10 ** digits).padStart(digits, "0");
}
/** The time step whose code this is: the current one or the one before, and none at or before `after`, which was taken already. */
export async function stepOf(secret: Bytes, code: string, after: number, now = Date.now()): Promise<number | null> {
  let found: number | null = null;
  for (let i = 0; i <= SECOND_FACTOR.periodsBack; i++) {
    const step = stepAt(now) - i;
    if (sameText(await codeOf(secret, step), code) && step > after) found ??= step;
  }
  return found;
}
/** What the QR code holds. The installation is named, so that the codes of two of them stay apart in the app; neither part may hold a colon. */
export function keyUri(secret: Uint8Array, email: string, host: string): string {
  const issuer = encodeURIComponent(`OpenClapper (${host.replaceAll(":", " ")})`);
  return `otpauth://totp/${issuer}:${encodeURIComponent(email.replaceAll(":", " "))}?secret=${base32(secret)}&issuer=${issuer}`;
}
