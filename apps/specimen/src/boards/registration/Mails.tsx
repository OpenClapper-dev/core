// The mails of the registration (#749), as plain text the way they would be sent: the confirmation, the one to an
// address that has an account already, approved, declined, "someone is waiting" to the administrator, and the link to
// set a new password. The HTML part says the same with the link as a button, as the website's mails do.
import { ADMIN_HOST, FROM, HOST, MIRA, OPERATOR, Page } from "./kit";

const at = `OpenClapper at ${HOST}`, first = MIRA.name.split(" ")[0];
export const MAILS = {
  confirm: { to: MIRA.email, subject: "Confirm your email for OpenClapper", text: [
    `Hello ${first},`, "",
    `you asked for an account on ${at}. Confirm your email address:`,
    `https://${HOST}/#/confirm/3kQ9xV7mTz2LrA8w`, "",
    "The link works once, for 24 hours. After that an administrator decides on your account; a second mail tells you when you can sign in.", "",
    "If this was not you, ignore this mail: without a confirmation the registration is deleted after 7 days.",
  ] },
  known: { to: MIRA.email, subject: "You already have an OpenClapper account", text: [
    `Somebody, hopefully you, tried to create an account on ${at} with this address. There is one already, so nothing was changed.`, "",
    "Sign in:", `https://${HOST}/`, "",
    "Forgot the password? Set a new one:", `https://${HOST}/#/forgot`, "",
    "If it was not you, there is nothing to do.",
  ] },
  approved: { to: MIRA.email, subject: "Your OpenClapper account is ready", text: [
    `Hello ${first},`, "",
    `an administrator approved your account on ${at}. Sign in with ${MIRA.email} and the password you chose:`,
    `https://${HOST}/`, "",
    "The phone app takes the same account.", "",
    "You start with a workspace of your own. Projects of others show once somebody adds you to them.",
  ] },
  rejected: { to: MIRA.email, subject: "Your registration at OpenClapper", text: [
    `Hello ${first},`, "",
    `an administrator declined your registration on ${at}. You cannot sign in there.`, "",
    "Your email, your name and your password are deleted after 30 days. Until then this address cannot register again.",
  ] },
  admin: { to: OPERATOR, subject: `2 registrations wait for approval – ${HOST}`, text: [
    `Waiting on ${at}:`, "",
    `${MIRA.name} <${MIRA.email}>, confirmed 2 Jan 2027, 14:12`,
    "Jonas Brandt <jonas@example.net>, confirmed 2 Jan 2027, 14:40", "",
    "Approve or reject them in the admin board:", `https://${ADMIN_HOST}/`, "",
    "At most one of these mails comes per hour. They are switched off in the admin board, under Registration.",
  ] },
  reset: { to: MIRA.email, subject: "Set a new password for OpenClapper", text: [
    `Somebody, hopefully you, asked to set a new password for your account on ${at}:`,
    `https://${HOST}/#/reset/Zp4cN1uYh6QeW0sD`, "",
    "The link works once, for 1 hour. With a new password every phone and browser signed in to your account is signed out.", "",
    "If it was not you, ignore this mail: your password stays as it is.",
  ] },
} as const;

/** One mail: who it is from and to, its subject, its text. */
export const mail = (id: keyof typeof MAILS) => function Mail() {
  const m = MAILS[id];
  return (
    <Page className="rg-mail">
      <dl><dt>From</dt><dd>{FROM}</dd><dt>To</dt><dd>{m.to}</dd><dt>Subject</dt><dd><strong>{m.subject}</strong></dd></dl>
      <pre>{m.text.join("\n")}</pre>
    </Page>
  );
};
