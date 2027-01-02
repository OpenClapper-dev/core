import { requireOptionalNativeModule } from "expo";

/** Passkeys through Android's Credential Manager (#544), in WebAuthn's JSON; missing in a build from before. */
interface Native {
  available(): boolean;
  create(options: string): Promise<string>;
  get(options: string, quiet: boolean): Promise<string>;
  signal(kind: "unknown" | "accepted", options: string): Promise<void>;
}
const native = requireOptionalNativeModule<Native>("Passkeys");

/** Whether this build and this Android have passkeys. */
export const hasPasskeys = (): boolean => { try { return native?.available() === true; } catch { return false; } };

/** Why there is none: the person closed Android's sheet, there is none at hand, this phone has one already, or it failed. */
export type Why = "closed" | "none" | "there" | "failed";
export class NoPasskey extends Error { constructor(public why: Why, message: string) { super(message); } }
const WHY: Record<string, Why> = { PASSKEY_CANCELLED: "closed", PASSKEY_NONE: "none", PASSKEY_THERE: "there" };
async function ask(call: (m: Native) => Promise<string>): Promise<unknown> {
  if (!native) throw new NoPasskey("failed", "this build has no passkeys");
  try { return JSON.parse(await call(native)) as unknown; } catch (e) { throw new NoPasskey(WHY[(e as { code?: string }).code ?? ""] ?? "failed", (e as Error).message); }
}
export const createPasskey = (options: object) => ask((m) => m.create(JSON.stringify(options)));
/** `quiet`: no sheet when this phone has nothing at hand. */
export const askPasskey = (options: object, quiet = false) => ask((m) => m.get(JSON.stringify(options), quiet));
/** Tells the phone's password manager that a passkey is gone, or which ones are left; it may do nothing. */
export const signalPasskeys = (kind: "unknown" | "accepted", options: object): void => { void native?.signal(kind, JSON.stringify(options)).catch(() => {}); };
