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

/** The installation's address, or null where none is set that a link may lead to: https, or this machine. */
export function appUrl(env: Pick<MailEnv, "APP_URL">): URL | null {
  const at = env.APP_URL && URL.canParse(env.APP_URL) ? new URL(env.APP_URL) : null;
  return at && (at.protocol === "https:" || isLocal(at)) ? at : null;
}
/** Local development: the Studio is on this machine. Only there a mail may be written to the log, with the link in it. */
export const isLocal = (at: URL) => at.protocol === "http:" && LOCAL.has(at.hostname);

/** How this installation sends mail, or null: it does not. */
export function postOf(env: MailEnv): Post | null {
  const at = appUrl(env);
  if (!at) return null;
  const where = { app: at.origin, host: at.host }, from = env.MAIL_FROM || "OpenClapper <no-reply@localhost>";
  if (env.MAILER) return { mailer: env.MAILER, from, ...where };
  if (env.RESEND_API_KEY && env.MAIL_FROM) return { mailer: resendMailer(env.RESEND_API_KEY), from, ...where };
  return isLocal(at) ? { mailer: logMailer, from, ...where } : null;
}
/** What is missing for that, by name, for the operator. */
export const mailMissing = (env: MailEnv): string[] => [...(env.RESEND_API_KEY ? [] : ["RESEND_API_KEY"]), ...(env.MAIL_FROM ? [] : ["MAIL_FROM"]), ...(appUrl(env) ? [] : ["APP_URL"])];

/** Sends one mail; whether it went. A failure is logged without the address and without the text, which has the link. */
export async function post(by: Post, mail: Mail): Promise<boolean> {
  try { await by.mailer.send({ ...mail, from: by.from }); return true; } catch (e) { console.error(`mail not sent ("${mail.subject}"): ${(e as Error).message}`); return false; }
}

// ---------- The mails: the same words as plain text and as HTML, the link as a button; no pictures, nothing that tracks ----------

export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** A paragraph, lines under each other, or a link with the words of its button. */
type Part = string | string[] | { link: string; label: string };
const P = 'style="margin:0 0 16px"';
function compose(to: string, subject: string, parts: Part[]): Mail {
  const text = parts.map((p, i) => {
    const after = typeof parts[i + 1] === "object" && !Array.isArray(parts[i + 1]);
    return (typeof p === "string" ? p : Array.isArray(p) ? p.join("\n") : p.link) + (after ? "\n" : "\n\n");
  }).join("").trimEnd();
  const html = parts.map((p) => {
    if (typeof p === "string") return `<p ${P}>${escapeHtml(p)}</p>`;
    if (Array.isArray(p)) return `<p ${P}>${p.map(escapeHtml).join("<br>")}</p>`;
    const href = escapeHtml(p.link);
    return `<p ${P}><a href="${href}" style="display:inline-block;padding:10px 16px;background:#0B45D9;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">${escapeHtml(p.label)}</a><br><span style="color:#52524F;font-size:14px">Or open this link: <a href="${href}">${href}</a></span></p>`;
  }).join("\n");
  return { to, subject, text, html: `<!doctype html><html lang="en"><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#141415">\n${html}\n</body></html>` };
}

/**
 * "Hello Mira,": the first word of the name, where it is letters only. Whoever registers types both the name and the
 * address, so nothing else of it goes into a mail to an address nobody confirmed.
 */
export function greeting(name: string | null): string {
  const first = (name ?? "").trim().split(/\s+/)[0];
  return /^[\p{L}\p{M}'’-]{1,40}$/u.test(first) ? `Hello ${first},` : "Hello,";
}
const at = (by: Post) => `OpenClapper at ${by.host}`;

export interface Person { email: string; name: string | null }
export const mails = {
  confirm: (by: Post, to: Person, token: string) => compose(to.email, "Confirm your email for OpenClapper", [
    greeting(to.name), `you asked for an account on ${at(by)}. Confirm your email address:`, { link: `${by.app}/#/confirm/${token}`, label: "Confirm my email" },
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
  /** To the operator: who waits. `admin`: where the admin board is. */
  waiting: (by: Post, to: string, list: (Person & { confirmed_at: string })[], admin: string) => {
    const shown = list.slice(0, 50), more = list.length - shown.length;
    return compose(to, `${list.length} ${list.length === 1 ? "registration waits" : "registrations wait"} for approval – ${by.host}`, [
      `Waiting on ${at(by)}:`, [...shown.map((p) => `${p.name ?? ""} <${p.email}>, confirmed ${p.confirmed_at.slice(0, 16).replace("T", " ")} UTC`.trim()), ...(more > 0 ? [`and ${more} more`] : [])],
      "Approve or reject them in the admin board:", ...(admin ? [{ link: admin, label: "Open the admin board" }] : []), "At most one of these mails comes per hour. They are switched off in the admin board, under Registration.",
    ]);
  },
  test: (by: Post, to: string) => compose(to, `Test mail – ${by.host}`, [`This is the test mail of ${at(by)}. Mail works.`]),
};
