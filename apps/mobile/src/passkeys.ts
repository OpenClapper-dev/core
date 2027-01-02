import { askPasskey, createPasskey, NoPasskey, signalPasskeys } from "../modules/passkeys";
import { addPasskey, ApiError, keepSession, newPasskeyOptions, passkeyOptions, signInWithPasskey } from "./api";
import { signedInUserId } from "./auth";
import { device, reportedModel } from "./device";
import { log } from "./log";
import { persisted } from "./store";

/**
 * Passkeys on this phone (#544): what it keeps about them, and the ways through Android's sheet to the server, which checks
 * everything. Nothing secret is here: the key itself is the password manager's.
 */
interface Kept { /** Accounts that made or used one here. */ has: string[]; /** Accounts it is not to ask any more. */ no: string[] }
const kept = persisted<Kept>("passkeys.v1", { has: [], no: [] }, (v) => Array.isArray((v as Kept | null)?.has) && Array.isArray((v as Kept).no));
/** Whether this phone made or used one: its button then stands first. */
export const passkeyHere = (): boolean => kept.get().has.length > 0;
export const shouldOffer = (user: string): boolean => !kept.get().has.includes(user) && !kept.get().no.includes(user);
export const notePasskey = (user: string) => kept.set((k) => ({ has: [...new Set([...k.has, user])], no: k.no.filter((x) => x !== user) }));
export const dontOffer = (user: string) => kept.set((k) => ({ ...k, no: [...new Set([...k.no, user])] }));
/** What one made here is called until it is renamed: as the phone is. */
export const nameHere = () => (device.get().file?.name ?? reportedModel()).replace(/\s+/g, " ").trim().slice(0, 60) || "My phone";

/** Signs in with a passkey; "in", or why not: an error of the server as it is. */
export async function signInByPasskey(quiet: boolean): Promise<"in" | "none" | "gone" | "refused" | unknown> {
  let options: { rpId: string } | undefined, credential: unknown;
  try {
    options = await passkeyOptions();
    credential = await askPasskey(options, quiet);
    const is = await signInWithPasskey(credential);
    notePasskey(is.user.id);
    keepSession(is);
    return "in";
  } catch (e) {
    if (e instanceof NoPasskey) { if (e.why === "failed") log("warn", "passkey not read", { error: e.message }); return "none"; }
    const reason = e instanceof ApiError ? (e.body as { reason?: string } | null)?.reason : undefined;
    if (reason === "passkey-gone") { signalPasskeys("unknown", { rpId: options!.rpId, credentialId: (credential as { id: string }).id }); kept.set((k) => ({ ...k, has: [] })); return "gone"; }
    return reason === "passkey" ? "refused" : e;
  }
}
/** Makes one for the account that is signed in. */
export async function makePasskey(): Promise<{ id: string; name: string }> {
  const user = signedInUserId(), made = await addPasskey(await createPasskey(await newPasskeyOptions()), nameHere());
  if (user) notePasskey(user);
  return made;
}
