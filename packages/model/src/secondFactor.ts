/**
 * The second factor of an account (#544): its limits, what the installation asks for, which step follows the right
 * password, and how a passkey is named. The Worker, the admin plane, the Studio and the phone go by the same rules.
 */
const MINUTE = 60, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
/** In seconds, or how many. */
export const SECOND_FACTOR = {
  /** How long the step between the right password and the second factor is open. */
  stepFor: 30 * MINUTE,
  /** A code by e-mail: how long it works, the wrong tries that end it, the time to the next one, and the mails of an account. */
  codeFor: 10 * MINUTE, codeTries: 5, mailWait: MINUTE, mailsPerHour: 5, mailsPerDay: 20,
  /** An authenticator's code: how long one is shown, and how many before the current one still count. */
  period: 30, periodsBack: 1,
  /**
   * Wrong codes of any kind of an account, after the right password, before it has to wait; a day long, so that few at a time
   * do not go on for ever. The wait grows with each time in a row; signing in starts all of it anew.
   */
  wrongCodes: 10, wrongWindow: DAY, lockWaits: [15 * MINUTE, HOUR, 4 * HOUR, DAY], locksKept: 30 * DAY,
  /** Recovery codes made at a time. */
  recoveryCodes: 10,
  /** How long what was proved holds for changes that weaken the account. */
  againFor: 10 * MINUTE,
  /** How long a passkey's challenge, the key of an authenticator being set up, and the way from the phone into the browser work. */
  challengeFor: 5 * MINUTE, setupFor: 15 * MINUTE, openFor: MINUTE,
  passkeys: 20, passkeyName: 60,
  /** Challenges a network asks for, in a quarter of an hour: one comes with every sign-in page. */
  challengesPerNetwork: 300, challengeWindow: 15 * MINUTE,
} as const;

/** What the installation requires: nothing, any second factor, or one that is no code by e-mail. */
export const REQUIRES = ["off", "any", "strong"] as const;
export type Requires = (typeof REQUIRES)[number];
/** One JSON in `admin_settings`. */
export interface SignInSettings { require: Requires }
export const SIGN_IN_KEY = "sign_in";
export const SIGN_IN_DEFAULT: Readonly<SignInSettings> = { require: "off" };
const isRequires = (v: unknown): v is Requires => REQUIRES.includes(v as Requires);
/** What is wrong with a change of the settings, or null. */
export function signInProblem(v: unknown): string | null {
  if (typeof v !== "object" || v === null || Array.isArray(v) || Object.keys(v).join() !== "require") return "sign_in is { require }";
  return isRequires((v as SignInSettings).require) ? null : `require is ${REQUIRES.join(", ")}`;
}
/**
 * The stored settings. A value that cannot be read is the strictest one, not the default: what the operator asked for is
 * never dropped by a mistake.
 */
export function readSignIn(json: string | null | undefined): SignInSettings {
  if (json === null || json === undefined) return { ...SIGN_IN_DEFAULT };
  try { const v = JSON.parse(json) as SignInSettings | null; if (v && isRequires(v.require)) return { require: v.require }; } catch { /* below */ }
  return { require: "strong" };
}

/** What an account has. `mail`: its switch for the code by e-mail; `passkeys`: those that work at this address. */
export interface Factors { mail: boolean; app: boolean; passkeys: number }
/**
 * What follows the right password where no passkey signed in: a code by e-mail, one of the authenticator app, a passkey
 * and nothing less, setting a factor up, or nothing.
 */
export type Ask = "mail" | "app" | "passkey" | "setup" | "none";
/**
 * The one rule for it. `canMail`: the installation sends mail. The password alone (or with a code by mail where that does
 * not count) never sets up a factor for an account that has a better one: whoever knows it could then bring their own.
 */
export function askAfterPassword(has: Factors, requires: Requires, canMail: boolean): Ask {
  if (has.app) return "app";
  const mail = canMail && (has.mail || requires !== "off");
  if (requires === "strong" && has.passkeys > 0) return "passkey";
  if (mail) return "mail";
  if (requires === "off") return "none";
  return has.passkeys > 0 ? "passkey" : "setup";
}
/** Whether a change of the setting asks for more than before. */
export const isStricter = (next: Requires, was: Requires): boolean => REQUIRES.indexOf(next) > REQUIRES.indexOf(was);
/** Whether what an account has is as much as the installation asks for; else its sign-in ends with setting something up. */
export function enough(has: Factors, requires: Requires, canMail: boolean): boolean {
  return requires === "off" || has.app || has.passkeys > 0 || (requires === "any" && canMail);
}

/** An address as the code step shows it: "m•••@example.com". */
export const maskedEmail = (email: string): string => email.replace(/^([\s\S])[\s\S]*(@[^@]*)$/u, "$1•••$2");
/** A code as it is typed: without the spaces and hyphens one may put between. */
export const typedCode = (v: unknown): string => (typeof v === "string" && v.length <= 64 ? v.replace(/[\s-]/g, "").toUpperCase() : "");
export const isCode = (code: string): boolean => /^\d{6}$/.test(code);
/** "482913" as "482 913". */
export const spacedCode = (code: string): string => code.replace(/^(\d{3})(\d{3})$/, "$1 $2");
/** Letters and digits of a recovery code: none that is easily taken for another, and 32 of them, so that each holds 5 bits. */
export const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const isRecoveryCode = (code: string): boolean => new RegExp(`^[${RECOVERY_ALPHABET}]{15}$`).test(code);
export const spacedRecovery = (code: string): string => code.replace(/^(.{5})(.{5})(.{5})$/, "$1-$2-$3");

/** What is wrong with the name of a passkey, or null: one line. */
export function passkeyNameProblem(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim()) return "A name is needed.";
  // oxlint-disable-next-line no-control-regex
  if (v.trim().length > SECOND_FACTOR.passkeyName || /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/.test(v)) return `At most ${SECOND_FACTOR.passkeyName} characters, on one line.`;
  return null;
}

/** First match counts: Edge and Opera also say Chrome, and Chrome also says Safari. */
const BROWSERS: [RegExp, string][] = [[/\bEdgA?\//, "Edge"], [/\bOPR\//, "Opera"], [/\bFirefox\//, "Firefox"], [/\bSamsungBrowser\//, "Samsung Internet"], [/Chrome\/|Chromium\//, "Chrome"], [/\bSafari\//, "Safari"]];
const SYSTEMS: [RegExp, string][] = [[/\bAndroid\b/, "Android"], [/\biPhone\b/, "iPhone"], [/\biPad\b/, "iPad"], [/\bWindows\b/, "Windows"], [/\bCrOS\b/, "ChromeOS"], [/\bMacintosh\b|\bMac OS X\b/, "macOS"], [/\bLinux\b/, "Linux"]];
/** "Chrome on Windows": what a request says it comes from, in words of ours only, since it stands in mails. */
export function clientName(userAgent: string | null | undefined, client: "studio" | "phone" = "studio"): string {
  if (client === "phone") return "OpenClapper on Android";
  const of = (list: [RegExp, string][]) => list.find(([re]) => re.test(userAgent ?? ""))?.[1], browser = of(BROWSERS), system = of(SYSTEMS);
  return [browser ?? "A browser", system].filter(Boolean).join(" on ");
}

/**
 * The password managers a passkey's maker number (AAGUID) names, from the community list
 * github.com/passkeydeveloper/passkey-authenticator-aaguids (January 2027), the common ones. It is what the passkey says of
 * itself: for showing, never for deciding.
 */
const PROVIDERS: Record<string, string> = {
  "ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4": "Google Password Manager", "adce0002-35bc-c60a-648b-0b25f1f05503": "Chrome on Mac", "b5397666-4885-aa6b-cebf-e52262a439a2": "Chromium Browser",
  "08987058-cadc-4b81-b6e1-30de50dcbe96": "Windows Hello", "9ddd1817-af5a-4672-a2b9-3e3dd95000a9": "Windows Hello", "6028b017-b1d4-4c02-b4b3-afcdafc96bb2": "Windows Hello", "d3452668-01fd-4c12-926c-83a4204853aa": "Microsoft Password Manager",
  "771b48fd-d3d4-4f74-9232-fc157ab0507a": "Edge on Mac", "fbfc3007-154e-4ecc-8c0b-6e020557d7bd": "Apple Passwords", "dd4ec289-e01d-41c9-bb89-70fa845d4bf2": "iCloud Keychain",
  "53414d53-554e-4700-0000-000000000000": "Samsung Pass", "bada5566-a7aa-401f-bd96-45619a55120d": "1Password", "d548826e-79b4-db40-a3d8-11116f7e8349": "Bitwarden", "531126d6-e717-415c-9320-3d9aa6981239": "Dashlane",
  "50726f74-6f6e-5061-7373-50726f746f6e": "Proton Pass", "b84e4048-15dc-4dd0-8640-f4f60813c8af": "NordPass", "0ea242b4-43c4-4a1b-8b17-dd6d0b6baec6": "Keeper", "b78a0a55-6ef8-d246-a042-ba0f6d55050c": "LastPass",
  "f3809540-7f14-49c1-a8b3-8f813b225541": "Enpass", "fdb141b2-5d84-443e-8a35-4698c205a502": "KeePassXC", "eaecdef2-1c31-5634-8639-f1cbd9c00a08": "KeePassDX",
};
export const passkeyProvider = (aaguid: string | null | undefined): string | null => PROVIDERS[aaguid ?? ""] ?? null;

/** A passkey as the account's security page lists it. `host`: the address it was made for, where that is not this one. */
export interface PasskeyEntry {
  id: string; name: string; made_in: string; created_at: string; last_used_at: string | null; provider: string | null;
  synced: boolean; host: string | null;
  /** Whether the caller's session was signed in with it, and whether that session made or used it. */
  now: boolean; here: boolean;
}
/** How one proves again that it is oneself. */
export type Proof = "passkey" | "app" | "mail" | "password";
/** The account's security page (docs/api.md, GET /api/auth/security). */
export interface SecurityState {
  email: string; masked: string;
  /** What the installation can do: mail, an authenticator app (it has a key to keep its secrets with), passkeys at this address. */
  can: { mail: boolean; app: boolean; passkeys: boolean };
  requires: Requires;
  /** What is asked after the password now. */
  factor: "mail" | "app" | "none";
  mail_on: boolean; app_since: string | null;
  /** Whether the installation lets each of them go. */
  may: { mail_off: boolean; app_off: boolean; last_passkey: boolean };
  passkeys: PasskeyEntry[]; recovery: { left: number; made: string } | null;
  /** The ways to prove it again, the quick one first; `proved`: for how many more seconds that is not asked. */
  again: { ways: Proof[]; recovery: boolean; proved: number };
  /** For the browser's password manager (Signal API): whom the passkeys belong to and which ones work here. */
  signal: { rp_id: string; user: string; accepted: string[] } | null;
}
