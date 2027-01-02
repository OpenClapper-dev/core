// The board's pages of text (#749): every default with the setting that changes it, and the questions only the owner
// can answer, each with a recommendation.
import type { ComponentChildren } from "preact";
import { Badge, Icon } from "@openclapper/design";
import { Page, Rec, Veto } from "./kit";

const DEFAULTS: [string, ComponentChildren, ComponentChildren][] = [
  ["Registration", <>Off for every installation, as today. On, it is <strong>sign-up with approval</strong>: nobody signs in before the administrator approved them. No invitations.</>, <>Admin board › Registration: Off · With approval. Greyed with the reason while the installation sends no mail.</>],
  ["The links", <>“Create an account” shows with registration on. “Forgot password?” shows wherever the installation sends mail, also with registration off.</>, "None: they follow Registration and whether mail is set."],
  ["The form", <>Email, name (needed, up to 80 characters), password once with the eye button, at least 10 characters as everywhere.</>, "None."],
  ["The same answer", <>“Check your mail” for every address. One that has an account already gets a mail saying so, with the way to sign in and to a new password; nothing about it changes.</>, "None."],
  ["Registering twice", <>While an address is unconfirmed, a new registration replaces the first: its name, its password, its link. So nobody can park a password on an address that is not theirs.</>, "None."],
  ["The confirmation link", <>Works once, for 24 hours. It opens a page of the Studio that confirms by itself; a mail scanner that only fetches the link confirms nothing.</>, "A constant."],
  ["Send again", <>After 60 seconds; five mails per address a day.</>, "Constants."],
  ["Limits", <>Five registrations per network address an hour, ten tries to sign up or ask for a link per address a day. Beyond that: “Too many tries”.</>, "Constants."],
  ["Turnstile", <>On the sign-up form and on Forgot password when the installation has its keys; else the place is empty.</>, "The installation's environment (TURNSTILE_SITE_KEY, TURNSTILE_SECRET)."],
  ["Unconfirmed", <>Deleted 7 days after registering.</>, "A constant."],
  ["Waiting at most", <>50. With as many waiting, the form says registration is closed for the moment.</>, "Admin board › Registration: Waiting at most."],
  ["Approve", <>The account is active, its personal workspace is made, a mail tells the person. No features, no projects: somebody adds them.</>, "None."],
  ["Reject", <>The person cannot sign in and the address cannot register again for 30 days; then email, name and password are deleted. Until then “Approve after all” in Accounts. A short mail without a reason (question 1).</>, <>“Tell them by mail” in the dialog, on.</>],
  ["Mail to the administrator", <>Off until an address is set: operators sign in through Cloudflare Access and have no account to write to. At most one mail per hour, naming everyone who waits.</>, "Admin board › Registration: When someone waits."],
  ["Signing in while not active", <>Said after the right password only, as for a blocked account today: confirm first (with “Send the link again”), waiting, declined, blocked. A wrong password answers as for any address.</>, "None."],
  ["Forgot password", <>The link works once, for 1 hour. Mail only to active and waiting accounts; the screen says the same for every address. A new password ends every session and does not sign in. The administrator's “Password” button stays.</>, "A constant."],
  ["Accounts the administrator makes", <>Active at once with a password shown once, as today: no confirmation, no approval.</>, "None."],
  ["The mails", <>English, plain text and the same words as HTML with the link as a button; no pictures, nothing that tracks. They name the installation by its address.</>, "The installation's environment (RESEND_API_KEY, MAIL_FROM)."],
  ["The audit trail", <>Approve, reject and each change of these settings. A registration is not an operator's change: it shows in “Waiting for approval”, not there.</>, "None."],
  ["Accounts of today", <>Stay active or blocked; nobody confirms anything afterwards.</>, "None."],
];
const STATES: [string, "neutral" | "accent" | "success" | "warning" | "danger", "mail" | "hourglass" | "check" | "ban"][] = [["unconfirmed", "neutral", "mail"], ["pending", "accent", "hourglass"], ["active", "success", "check"], ["rejected", "warning", "ban"], ["blocked", "danger", "ban"]];
/** What was set without asking, each with the setting that would change it. */
export function Defaults() {
  return (
    <Page>
      <h3>Defaults and settings <Veto /></h3>
      <p>Everything here stands unless you say no. Where an installation could want it otherwise, the setting is named; “None” means one way only, “A constant” a number in the code.</p>
      <div className="rg-states">{STATES.map(([name, tone, icon], i) => <span key={name} className="rg-states__one">{i === 1 || i === 2 ? <Icon name="arrow-right" size={14} /> : i > 0 && <span className="rg-quiet">·</span>}<Badge tone={tone} icon={icon}>{name}</Badge></span>)}<span className="rg-quiet">an account's status: the first three in this order; rejected comes from pending, blocked from active</span></div>
      <table><thead><tr><th>Topic</th><th>Default</th><th>Setting</th></tr></thead><tbody>{DEFAULTS.map(([topic, is, setting]) => <tr key={topic}><th>{topic}</th><td>{is}</td><td>{setting}</td></tr>)}</tbody></table>
    </Page>
  );
}

const QUESTIONS: { q: string; why: ComponentChildren; options: [string, ComponentChildren, boolean?][] }[] = [
  { q: "1 · Does a rejected person get a mail?", why: <>Without one they wait for nothing and learn it only when they try to sign in. The frames “mail-rejected” and “admin-reject” show B.</>, options: [
    ["A · No mail", <>Signing in says “Registration declined”, nothing else.</>],
    ["B · A short mail without a reason, and a switch in the dialog", <>“Tell them by mail” is on; switched off for a registration that is plainly junk.</>, true],
    ["C · A mail with a note you type", <>A field in the dialog. More to write each time, and a sentence from you in a mail to a stranger.</>],
  ] },
  { q: "2 · Where does somebody register who starts on the phone?", why: <>Turnstile runs only in a browser; inside an app it needs a web view (Cloudflare's documentation, “Mobile implementation”). And the link of the mail opens in the browser either way. The frames “phone-signup” and “phone-check” show A, “phone-web” shows B.</>, options: [
    ["A · A form in the app", <>As drawn. With Turnstile on, the app loads it in a web view before it sends. A second form to keep, and a second way into the public route.</>],
    ["B · “Create an account” opens the Studio's page in the browser", <>One form, Turnstile as on the desktop. The person confirms there and comes back to the app to sign in. The app gets the two links and the answers while an account waits, nothing else.</>, true],
    ["C · Not on the phone", <>The app's form only says where to register. Least work, but a dead end for whoever installed the app first.</>],
  ] },
  { q: "3 · What does the privacy line point to?", why: <>The form says what is kept. Who keeps it differs per installation, and only whoever runs one can say.</>, options: [
    ["A · The line alone", <>No link. Enough for an installation among people who know each other.</>],
    ["B · The line, and a link “Privacy” when the installation sets an address for it", <>An address in the environment (PRIVACY_URL); for openclapper.app the website's privacy page, which then needs a paragraph on accounts.</>, true],
    ["C · A text of its own in the admin board", <>The operator writes it there and the Studio shows it. A small editor to build and to keep.</>],
  ] },
];
/** What only the owner can say. */
export function Questions() {
  return (
    <Page>
      <h3>Open questions</h3>
      <p>Three. Everything else is a default in the frame beside this one.</p>
      <div className="rg-questions">
        {QUESTIONS.map(({ q, why, options }) => (
          <section key={q}>
            <h4>{q}</h4>
            <p>{why}</p>
            <ul>{options.map(([name, says, rec]) => <li key={name} className={rec ? "is-pick" : undefined}><strong>{name}</strong>{rec && <Rec />}<br /><span>{says}</span></li>)}</ul>
          </section>
        ))}
      </div>
    </Page>
  );
}
