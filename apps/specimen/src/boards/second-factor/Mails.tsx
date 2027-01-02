// The mails of the second factor (#544), as plain text the way they would be sent: the code, "a passkey was added",
// "the second factor was changed", "a recovery code was used" and the administrator's reset. The HTML part says the
// same, as the mails of the registration do (`packages/service-kit/src/mail.ts`).
import { FROM, HOST, MIRA, Page, TODAY } from "./kit";

const at = `OpenClapper at ${HOST}`, first = MIRA.name.split(" ")[0], security = `https://${HOST}/#/settings/security`;
const notYou = ["If this was you, there is nothing to do. If not, somebody has your password: set a new one, then look at Settings › Security.", `https://${HOST}/#/forgot`];
export const MAILS = {
  code: { subject: "Your code to sign in to OpenClapper", text: [
    "482 913", "",
    `is the code to sign in to ${at}. It works once, for 10 minutes.`, "",
    `Asked for on ${TODAY} at 14:09 from Chrome on Windows.`, "",
    "Nobody from OpenClapper asks you for this code. If it was not you who signed in, somebody has your password: set a new one.",
    `https://${HOST}/#/forgot`,
  ], also: "The same mail carries the code that is asked before a change in Settings › Security; its first sentence then says “to confirm a change to your account”." },
  passkey: { subject: "A passkey was added to your OpenClapper account", text: [
    `Hello ${first},`, "",
    `a passkey was added to your account on ${at}: “Chrome on Windows”, on ${TODAY} at 14:12 from Chrome on Windows.`, "",
    "It signs in without password and code, wherever it is kept.", "",
    "If this was you, there is nothing to do. If not, remove it and set a new password:", security,
  ] },
  changed: { subject: "The second factor of your OpenClapper account was changed", text: [
    `Hello ${first},`, "",
    `on ${TODAY} at 14:20 an authenticator app was set up for your account on ${at}. Signing in on a device without a passkey now asks for its code, no longer for one by e-mail. Your other browsers and phones were signed out.`, "",
    ...notYou,
  ], also: "One mail for each of: the second factor turned on or off, an authenticator app set up or removed, new recovery codes made, a passkey removed. Its middle sentence says which." },
  recovery: { subject: "A recovery code was used to sign in to OpenClapper", text: [
    `Hello ${first},`, "",
    `on ${TODAY} at 09:41 a recovery code signed in to your account on ${at}, from Firefox on Linux. That code is used up; 7 are left.`, "",
    "Lost your authenticator app? Set it up again, and make new recovery codes:", security, "",
    ...notYou,
  ] },
  reset: { subject: "An administrator reset the second factor of your OpenClapper account", text: [
    `Hello ${first},`, "",
    `an administrator reset the second factor of your account on ${at}. Your authenticator app, your passkeys and your recovery codes were removed, and every browser and phone was signed out.`, "",
    "Sign in with your password and the code we send to this address, then set up again:", security, "",
    "If you did not ask for this, tell whoever runs this installation.",
  ] },
} as const;

/** One mail: who it is from and to, its subject, its text; under it what else the same mail is sent for. */
export const mail = (id: keyof typeof MAILS) => function Mail() {
  const m = MAILS[id];
  return (
    <Page className="sf-mail">
      <dl><dt>From</dt><dd>{FROM}</dd><dt>To</dt><dd>{MIRA.email}</dd><dt>Subject</dt><dd><strong>{m.subject}</strong></dd></dl>
      <pre>{m.text.join("\n")}</pre>
      {"also" in m && <p className="sf-mail__also">{m.also}</p>}
    </Page>
  );
};
