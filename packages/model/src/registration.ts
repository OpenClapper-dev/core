/**
 * Registration (#749): the states of an account, what a sign-up form takes, its limits, and the installation's settings
 * for it. The Worker, the admin plane and the Studio go by the same rules.
 */
export const ACCOUNT_STATUSES = ["unconfirmed", "pending", "active", "rejected", "blocked"] as const;
/** `unconfirmed` → `pending` (the address is confirmed, the operator has not decided) → `active`; `rejected` from pending, `blocked` from active. */
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

const MINUTE = 60, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
/** In seconds, or how many. */
export const REGISTRATION = {
  /** How long the link that confirms an address works, and the one that sets a new password. */
  confirmFor: DAY, resetFor: HOUR,
  /** Registrations of a network per hour; what else makes it send a mail, per hour. */
  perNetwork: 5, mailsPerNetwork: 20, networkWindow: HOUR,
  /** Addresses a network confirms per day: a crew in one office, not a whole waiting list. */
  confirmsPerNetwork: 20, confirmWindow: DAY,
  /** Tries to sign in of a network in a quarter of an hour that did not sign in. */
  signInsPerNetwork: 50, signInWindow: 15 * MINUTE,
  /** Tries of an address per day, and how many of them send a mail: to register and for a new password each on their own. */
  triesPerAddress: 10, mailsPerAddress: 5, addressWindow: DAY,
  /** Between two mails to an address. */
  mailWait: MINUTE,
  /** When an account nobody confirmed, and one that was rejected, is deleted. */
  keepUnconfirmed: 7 * DAY, keepRejected: 30 * DAY,
  /** At most one mail to the operator in this time. */
  noticeEvery: HOUR,
} as const;

const LABEL = "[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?";
const ADDRESS = new RegExp(`^[A-Za-z0-9.!#$%&'*+/=?^_\`{|}~-]{1,64}@${LABEL}(?:\\.${LABEL})+$`);
/** What is wrong with an address mail is to go to, or null: one address, nothing around it. */
export const emailProblem = (v: unknown): string | null => (typeof v === "string" && v.length <= 254 && ADDRESS.test(v) ? null : "Not an email address.");

/** The mailbox an address is counted as: however it is written, and without the `+tag` many mail services ignore. Only for the limits, never for who somebody is. */
export const mailbox = (email: string): string => email.toLowerCase().replace(/^([^+@]+)\+[^@]*(?=@)/, "$1");
/** "in 15 minutes", "in 3 hours"; rounded up, so that trying again then works. */
export function inWords(seconds: number): string {
  const minutes = Math.ceil(seconds / 60), hours = Math.ceil(seconds / 3600);
  return minutes < 90 ? `in ${minutes} minute${minutes === 1 ? "" : "s"}` : `in ${hours} hours`;
}

export const MAX_NAME = 80;
/** What is wrong with the name somebody gives themselves, or null. It stands in mails to others, so: no line breaks, nothing that turns the direction of writing, no web address. */
export function nameProblem(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim()) return "A name is needed.";
  if (v.trim().length > MAX_NAME) return `Too long: at most ${MAX_NAME} characters.`;
  // oxlint-disable-next-line no-control-regex
  return /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069<>]|:\/\/|www\./i.test(v) ? "Not a name." : null;
}

/** The installation's settings for registration, one JSON in `admin_settings`. */
export interface RegistrationSettings {
  /** `off`: only the operator makes accounts. `approval`: anyone registers, nobody signs in before the operator approved them. */
  mode: "off" | "approval";
  /** Whether the operator gets a mail when someone waits, and where. */
  notify: boolean;
  notify_to: string;
  /** With as many waiting, the form says that registration is closed for the moment. */
  cap: number;
}
export const REGISTRATION_KEY = "registration";
export const REGISTRATION_DEFAULT: Readonly<RegistrationSettings> = { mode: "off", notify: false, notify_to: "", cap: 50 };
export const MAX_WAITING = 500;

const CHECKS: { [K in keyof RegistrationSettings]: (v: unknown) => string | null } = {
  mode: (v) => (v === "off" || v === "approval" ? null : "mode is off or approval"),
  notify: (v) => (typeof v === "boolean" ? null : "notify is true or false"),
  notify_to: (v) => (v === "" || !emailProblem(v) ? null : "notify_to is not an email address"),
  cap: (v) => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= MAX_WAITING ? null : `cap is a whole number from 1 to ${MAX_WAITING}`),
};
/** What is wrong with a change of the settings (some of the fields), or null. */
export function registrationProblem(v: unknown): string | null {
  if (typeof v !== "object" || v === null || Array.isArray(v) || !Object.keys(v).length) return "registration is an object of settings";
  for (const [k, x] of Object.entries(v)) {
    const problem = Object.hasOwn(CHECKS, k) ? CHECKS[k as keyof RegistrationSettings](x) : `${k} is no setting of registration`;
    if (problem) return problem;
  }
  return null;
}
/** The stored settings; what is missing or not valid is the default, which is off. */
export function readRegistration(json: string | null | undefined): RegistrationSettings {
  let stored: Record<string, unknown> = {};
  try { const v = JSON.parse(json ?? "{}") as unknown; if (typeof v === "object" && v !== null) stored = v as Record<string, unknown>; } catch { /* the defaults */ }
  const out = { ...REGISTRATION_DEFAULT } as Record<string, unknown>;
  for (const k of Object.keys(CHECKS) as (keyof RegistrationSettings)[]) if (k in stored && !CHECKS[k](stored[k])) out[k] = stored[k];
  return out as unknown as RegistrationSettings;
}
