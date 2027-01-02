/**
 * Which address passkeys are made for, and who may ask for one there (#544). All of it from the installation's settings,
 * never from a header of the request: the hostname of APP_URL, its page, and the phone app by its package and the
 * certificates it is signed with.
 */
import { appUrl, phoneApp, type MailEnv, type PhoneEnv } from "@openclapper/service-kit";
import { b64url } from "./bytes.ts";
import type { Expected } from "./webauthn.ts";

type PlaceEnv = PhoneEnv & Pick<MailEnv, "APP_URL">;
/** The origin Android gives an app: `android:apk-key-hash:` and the certificate's SHA-256 (developer.android.com/identity/passkeys/create-passkeys). */
const appOrigin = (certificate: string) => `android:apk-key-hash:${b64url(Uint8Array.from(certificate.split(":"), (x) => parseInt(x, 16)))}`;

export interface Place { rpId: string; /** The Studio's origin. */ origin: string; studio: Expected; /** Null: no passkeys in the phone app here. */ phone: Expected | null }
/** Null: the installation has no address a passkey could be made for. */
export function placeOf(env: PlaceEnv, asked: string): Place | null {
  const at = appUrl(env, asked);
  // A passkey is made for a name, never for a number (WebAuthn, "RP ID": a valid domain string).
  if (!at || /^[\d.]+$|^\[/.test(at.hostname)) return null;
  const app = at.protocol === "https:" && !at.port ? phoneApp(env) : null, base = { rpId: at.hostname, packages: app?.packages ?? [] };
  return { rpId: at.hostname, origin: at.origin, studio: { ...base, origins: [at.origin] }, phone: app && { ...base, origins: app.certificates.map(appOrigin) } };
}
/** `/.well-known/assetlinks.json`: tells Android that the app and this address belong together (developer.android.com/identity/credential-manager/prerequisites). */
export const assetLinks = (env: PhoneEnv) => phoneApp(env)?.packages.map((package_name) => ({
  relation: ["delegate_permission/common.handle_all_urls", "delegate_permission/common.get_login_creds"],
  target: { namespace: "android_app", package_name, sha256_cert_fingerprints: phoneApp(env)!.certificates },
})) ?? null;
