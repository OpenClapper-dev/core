/**
 * Passkeys in this browser (#544): the two calls of WebAuthn, asked in the OS window in use, and what this browser keeps
 * about them. What the dialog looks like is the browser's. The server checks everything (apps/worker/src/authn/webauthn.ts).
 */
import { activeView, main } from "./pages.ts";

interface Api {
  isConditionalMediationAvailable?(): Promise<boolean>;
  signalUnknownCredential?(o: { rpId: string; credentialId: string }): Promise<void>;
  signalAllAcceptedCredentials?(o: { rpId: string; userId: string; allAcceptedCredentialIds: string[] }): Promise<void>;
}
const api = () => (main as unknown as { PublicKeyCredential?: Api }).PublicKeyCredential;
/** Whether passkeys work on this page: the browser has them, and the page is at the address they are made for (`at`, from the server). */
export const canPasskey = (at: string | null | undefined): boolean => !!api() && !!at && main.location.origin === at;

const bytes = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const text = (b: ArrayBuffer): string => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
interface Named { type: "public-key"; id: string }
/** What the server asks with: WebAuthn's JSON forms, whose bytes are base64url. */
export interface CreateOptions { challenge: string; rp: { id: string; name: string }; user: { id: string; name: string; displayName: string }; excludeCredentials: Named[]; pubKeyCredParams: { type: "public-key"; alg: number }[]; authenticatorSelection: AuthenticatorSelectionCriteria; attestation: "none"; timeout: number }
export interface GetOptions { challenge: string; rpId: string; allowCredentials: Named[]; userVerification: "required"; timeout: number }
export interface Credential { id: string; type: "public-key"; response: Record<string, string> }
const named = (list: Named[]) => list.map((c) => ({ ...c, id: bytes(c.id) }));

/** Why there is no passkey: the person closed the dialog or it did not finish (the browser does not say which), this device has one already, or a later request took its place. */
export class NoPasskey extends Error { why: "closed" | "there" | "replaced"; constructor(why: NoPasskey["why"]) { super(why); this.why = why; } }
async function ask<T>(call: () => Promise<unknown>): Promise<T> {
  let c: unknown;
  try { c = await call(); } catch (e) { const name = (e as Error).name; throw new NoPasskey(name === "InvalidStateError" ? "there" : name === "AbortError" ? "replaced" : "closed"); }
  if (!c) throw new NoPasskey("closed");
  return c as T;
}
export async function createPasskey(o: CreateOptions): Promise<Credential> {
  const c = await ask<PublicKeyCredential>(() => activeView().navigator.credentials.create({ publicKey: { ...o, challenge: bytes(o.challenge), user: { ...o.user, id: bytes(o.user.id) }, excludeCredentials: named(o.excludeCredentials) } }));
  const r = c.response as AuthenticatorAttestationResponse;
  return { id: c.id, type: "public-key", response: { clientDataJSON: text(r.clientDataJSON), attestationObject: text(r.attestationObject) } };
}
/** `offer`: the browser lists them by itself under a field with `autocomplete="username webauthn"`, until `signal` ends that. */
export async function askPasskey(o: GetOptions, { offer, signal }: { offer?: boolean; signal?: AbortSignal } = {}): Promise<Credential> {
  const c = await ask<PublicKeyCredential>(() => activeView().navigator.credentials.get({ publicKey: { ...o, challenge: bytes(o.challenge), allowCredentials: named(o.allowCredentials) }, signal, ...(offer ? { mediation: "conditional" as const } : {}) }));
  const r = c.response as AuthenticatorAssertionResponse;
  return { id: c.id, type: "public-key", response: { clientDataJSON: text(r.clientDataJSON), authenticatorData: text(r.authenticatorData), signature: text(r.signature), ...(r.userHandle ? { userHandle: text(r.userHandle) } : {}) } };
}
/** Whether the browser can offer them by itself. */
export const canOffer = async (): Promise<boolean> => { try { return (await api()?.isConditionalMediationAvailable?.()) === true; } catch { return false; } };

/** Tells the password manager, where the browser can, that a passkey is gone, or which ones are left, so that it stops offering the others. */
export const forgetPasskey = (rpId: string, credentialId: string) => void api()?.signalUnknownCredential?.({ rpId, credentialId }).catch(() => {});
export const keepPasskeys = (rpId: string, userId: string, allAcceptedCredentialIds: string[]) => void api()?.signalAllAcceptedCredentials?.({ rpId, userId, allAcceptedCredentialIds }).catch(() => {});

// ---------- What this browser keeps: for which accounts it has a passkey, and for which it is not to ask ----------

const KEY = "openclapper.passkeys";
interface Kept { has: string[]; no: string[] }
function kept(): Kept {
  try { const v = JSON.parse(main.localStorage.getItem(KEY) ?? "{}") as Partial<Kept>; return { has: Array.isArray(v.has) ? v.has : [], no: Array.isArray(v.no) ? v.no : [] }; } catch { return { has: [], no: [] }; }
}
const keep = (v: Kept) => { try { main.localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* a browser that keeps nothing asks again */ } };
/** Whether this browser made or used a passkey: its button then stands first. */
export const passkeyHere = (): boolean => kept().has.length > 0;
export const shouldOffer = (user: string): boolean => { const k = kept(); return !k.has.includes(user) && !k.no.includes(user); };
export const notePasskey = (user: string) => { const k = kept(); keep({ has: [...new Set([...k.has, user])], no: k.no.filter((x) => x !== user) }); };
export const dontOffer = (user: string) => { const k = kept(); keep({ ...k, no: [...new Set([...k.no, user])] }); };
/** One that no longer works was the only one known here, for all the browser can tell. */
export const noPasskeyHere = () => keep({ ...kept(), has: [] });
