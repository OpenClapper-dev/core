/**
 * Outgoing mail (#749), behind one small seam: a `Mailer` sends one message. Deployed it is Resend's REST API; locally,
 * without a key, the mail is written to the Worker's log with its link, so every page can be walked through without
 * sending anything. An installation that sets none of it sends no mail, and what needs mail is off there.
 */
export interface Mail { to: string; subject: string; text: string; html: string }
export interface Mailer { send(message: Mail & { from: string }): Promise<unknown> }

export interface MailEnv {
  /** Resend's key (a Worker secret) and the sender, `Name <address>`, of a domain verified there. */
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  /** Where the Studio of this installation is: the links of the mails lead there. */
  APP_URL?: string;
  /** Tests put their own here. */
  MAILER?: Mailer;
}
/** An installation that can send: how, from whom, and the address its links start with. */
export interface Post { mailer: Mailer; from: string; app: string; host: string }

const RESEND = "https://api.resend.com/emails";
const LOCAL = new Set(["localhost", "127.0.0.1"]);

/** Resend's send endpoint: one JSON POST with the key as a bearer token; anything but 2xx is an error with Resend's message. */
export function resendMailer(key: string): Mailer {
  return {
    async send(m) {
      const res = await fetch(RESEND, { method: "POST", signal: AbortSignal.timeout(15_000), headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify({ from: m.from, to: [m.to], subject: m.subject, text: m.text, html: m.html }) });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(`Resend ${res.status}: ${body?.message ?? "no message"}`);
      }
    },
  };
}
const logMailer: Mailer = { async send(m) { console.log(`mail (local, not sent) to ${m.to}: "${m.subject}"\n${m.text}`); } };

/** The hostname a request came to; null where there is none (the cron). */
export type Asked = string | null;
/**
 * Local development: the Studio is on this machine, and the request came to this machine too. Only there a mail may be
 * written to the log, with the link in it. A Worker deployed with the tracked config names this machine as well, but is
 * asked under another name.
 */
export const isLocal = (env: Pick<MailEnv, "APP_URL">, asked: Asked): boolean => {
  const at = env.APP_URL && URL.canParse(env.APP_URL) ? new URL(env.APP_URL) : null;
  return at?.protocol === "http:" && LOCAL.has(at.hostname) && asked !== null && LOCAL.has(asked);
};
/** The installation's address, or null where none is set that a link may lead to: https, or this machine in local development. */
export function appUrl(env: Pick<MailEnv, "APP_URL">, asked: Asked): URL | null {
  const at = env.APP_URL && URL.canParse(env.APP_URL) ? new URL(env.APP_URL) : null;
  return at && (at.protocol === "https:" || isLocal(env, asked)) ? at : null;
}

/** How this installation sends mail, or null: it does not. */
export function postOf(env: MailEnv, asked: Asked): Post | null {
  const at = appUrl(env, asked);
  if (!at) return null;
  const where = { app: at.origin, host: at.host }, from = env.MAIL_FROM || "OpenClapper <no-reply@localhost>";
  if (env.MAILER) return { mailer: env.MAILER, from, ...where };
  if (env.RESEND_API_KEY && env.MAIL_FROM) return { mailer: resendMailer(env.RESEND_API_KEY), from, ...where };
  return isLocal(env, asked) ? { mailer: logMailer, from, ...where } : null;
}
/** What is missing for that, by name, for the operator. */
export const mailMissing = (env: MailEnv, asked: Asked): string[] => [...(env.RESEND_API_KEY ? [] : ["RESEND_API_KEY"]), ...(env.MAIL_FROM ? [] : ["MAIL_FROM"]), ...(appUrl(env, asked) ? [] : ["APP_URL"])];

/** Sends one mail; whether it went. A failure is logged without the address and without the text, which has the link. */
export async function post(by: Post, mail: Mail): Promise<boolean> {
  try { await by.mailer.send({ ...mail, from: by.from }); return true; } catch (e) { console.error(`mail not sent ("${mail.subject}"): ${(e as Error).message}`); return false; }
}

// ---------- The mails: the same words as plain text and as HTML, the link as a button; no pictures, nothing that tracks ----------

export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** A paragraph, lines under each other, a link with the words of its button, or a code to type. */
type Part = string | string[] | { link: string; label: string } | { code: string };
const isLink = (p: Part | undefined): p is { link: string; label: string } => typeof p === "object" && "link" in p;
const P = 'style="margin:0 0 16px"';
function compose(to: string, subject: string, parts: Part[]): Mail {
  const text = parts.map((p, i) => {
    return (typeof p === "string" ? p : Array.isArray(p) ? p.join("\n") : isLink(p) ? p.link : p.code) + (isLink(parts[i + 1]) ? "\n" : "\n\n");
  }).join("").trimEnd();
  const html = parts.map((p) => {
    if (typeof p === "string") return `<p ${P}>${escapeHtml(p)}</p>`;
    if (Array.isArray(p)) return `<p ${P}>${p.map(escapeHtml).join("<br>")}</p>`;
    if (!isLink(p)) return `<p ${P}><strong style="font:700 28px/1.2 ui-monospace,monospace;letter-spacing:.12em">${escapeHtml(p.code)}</strong></p>`;
    const href = escapeHtml(p.link);
    return `<p ${P}><a href="${href}" style="display:inline-block;padding:10px 16px;background:#0B45D9;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">${escapeHtml(p.label)}</a><br><span style="color:#52524F;font-size:14px">Or open this link: <a href="${href}">${href}</a></span></p>`;
  }).join("\n");
  return { to, subject, text, html: `<!doctype html><html lang="en"><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#141415">\n${html}\n</body></html>` };
}

/** A word of letters only: nothing a mail program makes a link of. Whoever registers types the name, so nothing else of it goes into a mail. */
const plainWord = (word: string) => /^[\p{L}\p{M}'’-]{1,40}$/u.test(word);
const wordsOf = (name: string | null) => (name ?? "").trim().split(/\s+/);
/** "Hello Mira,": the first word of the name, where it is a plain one. */
export const greeting = (name: string | null): string => (plainWord(wordsOf(name)[0]) ? `Hello ${wordsOf(name)[0]},` : "Hello,");
/** Somebody in the operator's mail: with their name where every word of it is a plain one, else the address alone. */
const called = (p: Person) => (wordsOf(p.name).every(plainWord) ? `${wordsOf(p.name).join(" ")} <${p.email}>` : p.email);
const at = (by: Post) => `OpenClapper at ${by.host}`;
/** "2 Jan 2027 at 14:09 UTC": the Worker does not know where the person is. */
const moment = (when: Date) => `${when.getUTCDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][when.getUTCMonth()]} ${when.getUTCFullYear()} at ${when.toISOString().slice(11, 16)} UTC`;
const security = (by: Post): Part => ({ link: `${by.app}/#/settings/security`, label: "Open Security" });
const notYou = (by: Post): Part[] => ["If this was you, there is nothing to do. If not, somebody has your password: set a new one, then look at Settings › Security.", { link: `${by.app}/#/forgot`, label: "Set a new password" }];

/** What changed about an account's second factor (#544), in the words of the mail that says so. */
export type FactorChange = "app-on" | "app-off" | "app-off-none" | "mail-on" | "mail-off" | "codes" | "passkey-off";
const CHANGED: Record<FactorChange, (at: string) => string> = {
  "app-on": (at) => `an authenticator app was set up for your account on ${at}. Signing in on a device without a passkey now asks for its code, no longer for one by e-mail. Your other browsers and phones were signed out.`,
  "app-off": (at) => `the authenticator app was removed from your account on ${at}. Signing in on a device without a passkey asks for a code by e-mail again.`,
  "app-off-none": (at) => `the authenticator app was removed from your account on ${at}. Your password alone now signs in on a device without a passkey.`,
  "mail-on": (at) => `the second factor was turned on for your account on ${at}. Signing in on a device without a passkey now asks for a code by e-mail. Your other browsers and phones were signed out.`,
  "mail-off": (at) => `the second factor was turned off for your account on ${at}. Your password alone now signs in on any device.`,
  codes: (at) => `new recovery codes were made for your account on ${at}. The ones from before no longer work.`,
  "passkey-off": (at) => `a passkey was removed from your account on ${at}. It no longer signs in.`,
};

export interface Person { email: string; name: string | null }
export const mails = {
  confirm: (by: Post, to: Person, token: string) => compose(to.email, "Confirm your email for OpenClapper", [
    greeting(to.name), `you asked for an account on ${at(by)}. Confirm your email address and set your password:`, { link: `${by.app}/#/confirm/${token}`, label: "Set my password" },
    "The link works once, for 24 hours. After that an administrator decides on your account; a second mail tells you when you can sign in.",
    "If this was not you, ignore this mail: without a confirmation the registration is deleted after 7 days.",
  ]),
  known: (by: Post, to: Person) => compose(to.email, "You already have an OpenClapper account", [
    `Somebody, hopefully you, tried to create an account on ${at(by)} with this address. There is one already, so nothing was changed.`,
    "Sign in:", { link: `${by.app}/`, label: "Sign in" }, "Forgot the password? Set a new one:", { link: `${by.app}/#/forgot`, label: "Set a new password" }, "If it was not you, there is nothing to do.",
  ]),
  approved: (by: Post, to: Person) => compose(to.email, "Your OpenClapper account is ready", [
    greeting(to.name), `an administrator approved your account on ${at(by)}. Sign in with ${to.email} and the password you chose:`, { link: `${by.app}/`, label: "Sign in" },
    "The phone app takes the same account.", "You start with a workspace of your own. Projects of others show once somebody adds you to them.",
  ]),
  rejected: (by: Post, to: Person) => compose(to.email, "Your registration at OpenClapper", [
    greeting(to.name), `an administrator declined your registration on ${at(by)}. You cannot sign in there.`,
    "Your email, your name and your password are deleted after 30 days. Until then this address cannot register again.",
  ]),
  reset: (by: Post, to: Person, token: string) => compose(to.email, "Set a new password for OpenClapper", [
    `Somebody, hopefully you, asked to set a new password for your account on ${at(by)}:`, { link: `${by.app}/#/reset/${token}`, label: "Set a new password" },
    "The link works once, for 1 hour. With a new password every phone and browser signed in to your account is signed out.", "If it was not you, ignore this mail: your password stays as it is.",
  ]),
  // ---------- The second factor (#544). None can be switched off: each tells of something that lets somebody in ----------
  /** The code stands in the text only, never in the subject, which shows on a lock screen. `where`: the browser and system that asked. */
  code: (by: Post, to: Person, code: string, why: "signin" | "change", where: string, when = new Date()) => compose(to.email, why === "signin" ? "Your code to sign in to OpenClapper" : "Your code to confirm a change at OpenClapper", [
    { code }, `is the code to ${why === "signin" ? "sign in to" : "confirm a change to your account on"} ${at(by)}. It works once, for 10 minutes.`, `Asked for on ${moment(when)} from ${where}.`,
    `Nobody from OpenClapper asks you for this code. If it was not you who ${why === "signin" ? "signed in" : "asked for it"}, somebody has your password: set a new one.`, { link: `${by.app}/#/forgot`, label: "Set a new password" },
  ]),
  passkeyAdded: (by: Post, to: Person, name: string, where: string, when = new Date()) => compose(to.email, "A passkey was added to your OpenClapper account", [
    greeting(to.name), `a passkey was added to your account on ${at(by)}${name.split(/\s+/).every(plainWord) ? `: “${name}”` : ""}, on ${moment(when)} from ${where}.`, "It signs in without password and code, wherever it is kept.",
    "If this was you, there is nothing to do. If not, remove it and set a new password:", security(by),
  ]),
  factorChanged: (by: Post, to: Person, what: FactorChange, when = new Date()) => compose(to.email, "The second factor of your OpenClapper account was changed", [greeting(to.name), `on ${moment(when)} ${CHANGED[what](at(by))}`, ...notYou(by)]),
  recoveryUsed: (by: Post, to: Person, left: number, why: "signin" | "change", where: string, when = new Date()) => compose(to.email, why === "signin" ? "A recovery code was used to sign in to OpenClapper" : "A recovery code was used at OpenClapper", [
    greeting(to.name), `on ${moment(when)} a recovery code ${why === "signin" ? "signed in to" : "confirmed a change to"} your account on ${at(by)}, from ${where}. That code is used up; ${left} ${left === 1 ? "is" : "are"} left.`,
    "Lost your authenticator app? Set it up again, and make new recovery codes:", security(by), ...notYou(by),
  ]),
  factorReset: (by: Post, to: Person) => compose(to.email, "An administrator reset the second factor of your OpenClapper account", [
    greeting(to.name), `an administrator reset the second factor of your account on ${at(by)}. Your authenticator app, your passkeys and your recovery codes were removed, and every browser and phone was signed out.`,
    "Sign in with your password and the code we send to this address, then set up again:", security(by), "If you did not ask for this, tell whoever runs this installation.",
  ]),
  /** Somebody typed too many wrong codes, or passwords, and the account waits: once per wait, whoever it was. */
  tooManyWrong: (by: Post, to: Person, what: "codes" | "passwords", wait: string, where: string, when = new Date()) => compose(to.email, `Too many wrong ${what} at your OpenClapper account`, [
    greeting(to.name), `too many wrong ${what} were typed for your account on ${at(by)}, the last one on ${moment(when)} from ${where}. ${what === "codes" ? "Whoever did this has your password, or is signed in as you." : "Whoever did this is signed in as you."}`,
    `It can be tried again ${wait}. A passkey signs in all the same.`, "If this was you, there is nothing to do. If not, set a new password now: it signs out every browser and phone, and ends the wait.", { link: `${by.app}/#/forgot`, label: "Set a new password" },
  ]),
  /** To the operator: who waits. `admin`: where the admin board is. */
  waiting: (by: Post, to: string, list: (Person & { confirmed_at: string })[], admin: string) => {
    const shown = list.slice(0, 50), more = list.length - shown.length;
    return compose(to, `${list.length} ${list.length === 1 ? "registration waits" : "registrations wait"} for approval – ${by.host}`, [
      `Waiting on ${at(by)}:`, [...shown.map((p) => `${called(p)}, confirmed ${p.confirmed_at.slice(0, 16).replace("T", " ")} UTC`), ...(more > 0 ? [`and ${more} more`] : [])],
      "Approve or reject them in the admin board:", ...(admin ? [{ link: admin, label: "Open the admin board" }] : []), "At most one of these mails comes per hour. They are switched off in the admin board, under Registration.",
    ]);
  },
  test: (by: Post, to: string) => compose(to, `Test mail – ${by.host}`, [`This is the test mail of ${at(by)}. Mail works.`]),
};
