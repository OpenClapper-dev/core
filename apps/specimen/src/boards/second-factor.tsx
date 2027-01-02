// To decide on (#544): a second factor for app accounts. Decided already: a code by e-mail (on for everyone where the
// installation sends mail), an authenticator app, passkeys; after one sign-in with password and code the person is
// offered a passkey for the device, which then signs in alone; passkeys in the phone app too; recovery codes and a
// reset by the administrator; an installation setting "Require a second factor". The parts are in `second-factor/`.
// Nothing in the Studio, the phone, the admin board, the model or the Workers changes here.
import { defineBoard } from "../board";
import { AdminAudit, adminAccounts, adminSettings } from "./second-factor/Admin";
import { themed, TODAY } from "./second-factor/kit";
import { mail } from "./second-factor/Mails";
import { Defaults, Hosts, Lookups, Questions } from "./second-factor/Notes";
import { PHONE_NOTICES, phoneCode, phoneOffer, phoneSecurity, phoneSignIn } from "./second-factor/Phone";
import { MOVED, PASSKEYS, security } from "./second-factor/Security";
import { codeStep, MustSetUp, noAccess, offer, PASSKEY_NOTICES, recovery, RecoveryDone, signIn } from "./second-factor/SignIn";

const BOOT = { w: 520, h: 600 }, TALL = { w: 520, h: 700 }, MAIL = { w: 560, h: 470 }, ADMIN = { w: 1600, h: 620 }, SETTINGS = { w: 1280, h: 640 }, DESK = { w: 1280, h: 940 };
const FULL = { factor: "app", keys: PASSKEYS, codes: { left: 8, made: "28 Dec 2026" } } as const;

export default defineBoard({
  name: "Second factor",
  issue: 544,
  rows: [
    {
      heading: "1 · Signing in on a new device",
      note: <>
        <p><strong>Decided:</strong> a code by e-mail for everyone where the installation sends mail, an authenticator app in its place for who sets one up, passkeys; recovery codes and the administrator's reset. The board draws the pages; the apps are unchanged.</p>
        <p>The step comes after the right password, on the same panel. “Send again” counts down in the first frame. What a wrong code, too many of them and an old code say; a recovery code in its place; and the page for somebody who can get none.</p>
      </>,
      frames: [
        { id: "code-mail", title: "The code by e-mail, just sent", size: BOOT, Component: codeStep({ wait: 60 }) },
        { id: "code-mail-dark", title: "The same, Dark", size: BOOT, Component: themed(codeStep({ wait: 60 }), "dark") },
        { id: "code-wrong", title: "A wrong code", size: BOOT, Component: codeStep({ state: "wrong" }) },
        { id: "code-tries", title: "Five wrong codes", size: TALL, Component: codeStep({ state: "tries" }) },
        { id: "code-expired", title: "Older than 10 minutes", size: TALL, Component: codeStep({ state: "expired" }) },
        { id: "code-spent", title: "The hour's mails are used up", size: TALL, Component: codeStep({ state: "spent" }) },
        { id: "code-limit", title: "Too many tries on the account", size: TALL, Component: codeStep({ state: "limit" }) },
        { id: "code-app", title: "With an authenticator app", size: BOOT, Component: codeStep({ by: "app" }) },
        { id: "code-app-wrong", title: "The app's code is wrong", size: BOOT, Component: codeStep({ by: "app", state: "wrong" }) },
        { id: "recovery", title: "Use a recovery code", size: BOOT, Component: recovery() },
        { id: "recovery-wrong", title: "Not one of them", size: BOOT, Component: recovery({ wrong: true }) },
        { id: "recovery-done", title: "Signed in with a recovery code", size: BOOT, Component: RecoveryDone },
        { id: "no-access", title: "No access to any of them", size: BOOT, Component: noAccess() },
        { id: "must-setup", title: "Required, no mail, none set up yet", size: { w: 520, h: 760 }, Component: MustSetUp },
      ],
    },
    {
      heading: "2 · After the first full sign-in: “Is this device yours?”",
      note: <p>Once, before the desktop, on a browser that can keep passkeys. Creating one is optional: not on a device one shares or borrows. The dashed box is where the browser or the system draws its own dialog; what it looks like is theirs. A dialog that was closed and one that failed get the same page.</p>,
      frames: [
        { id: "offer", title: "The offer", size: BOOT, Component: offer() },
        { id: "offer-dark", title: "The same, Dark", size: BOOT, Component: themed(offer(), "dark") },
        { id: "offer-dialog", title: "The browser's dialog is open", size: BOOT, Component: offer({ step: "dialog" }) },
        { id: "offer-done", title: "Done: the name", size: BOOT, Component: offer({ step: "done" }) },
        { id: "offer-failed", title: "Closed or failed", size: TALL, Component: offer({ step: "failed" }) },
      ],
    },
    {
      heading: "3 · Signing in on a device with a passkey",
      note: <p>The button stands under the form, and first in a browser that made a passkey before. The email field also lets the browser offer passkeys by itself, beside the passwords it saved. A passkey that is not used, or was removed from the account, leaves the form as the way in: password, then the code.</p>,
      frames: [
        { id: "passkey-first", title: "A browser that made a passkey", size: BOOT, Component: signIn({ first: true }) },
        { id: "passkey-signin", title: "Any other browser", size: BOOT, Component: signIn() },
        { id: "passkey-signin-dark", title: "The same, Dark", size: BOOT, Component: themed(signIn(), "dark") },
        { id: "passkey-autofill", title: "Offered by the browser itself", size: BOOT, Component: signIn({ first: true, autofill: true }) },
        { id: "passkey-dialog", title: "The browser's dialog is open", size: BOOT, Component: signIn({ first: true, dialog: true }) },
        { id: "passkey-none", title: "No passkey was used", size: TALL, Component: signIn({ first: true, notice: PASSKEY_NOTICES.none }) },
        { id: "passkey-gone", title: "The passkey was removed from the account", size: TALL, Component: signIn({ notice: PASSKEY_NOTICES.gone }) },
        { id: "passkey-unable", title: "A browser without passkeys: as today", size: BOOT, Component: signIn({ passkey: false }) },
      ],
    },
    {
      heading: "4 · Settings › Security",
      note: <p>Proposed: a new page under You, beside Account, and the password moves there. The second factor in use, the passkeys by the name the person gave them (never a claimed device), the recovery codes. Signed-in sessions are not listed today and are not added. Turning something off asks first, and before that for the factor (row 5).</p>,
      frames: [
        { id: "security", title: "A new account: the code by e-mail", size: "desktop", Component: security() },
        { id: "security-dark", title: "The same, Dark", size: "desktop", Component: themed(security(), "dark") },
        { id: "security-full", title: "An authenticator app, three passkeys, recovery codes", size: DESK, Component: security(FULL) },
        { id: "app-setup", title: "Setting up an authenticator app", size: "desktop", Component: security({ asks: "app-setup" }) },
        { id: "recovery-codes", title: "The recovery codes, shown once", size: DESK, Component: security({ ...FULL, codes: { left: 10, made: TODAY }, asks: "codes" }) },
        { id: "recovery-new", title: "Making new ones asks", size: DESK, Component: security({ ...FULL, asks: "codes-new" }) },
        { id: "passkey-rename", title: "Renaming a passkey", size: DESK, Component: security({ ...FULL, asks: "rename" }) },
        { id: "passkey-remove", title: "Removing a passkey asks", size: DESK, Component: security({ ...FULL, asks: "remove" }) },
        { id: "factor-off", title: "Turning the second factor off asks", size: "desktop", Component: security({ asks: "off" }) },
        { id: "app-remove", title: "Removing the authenticator app asks", size: DESK, Component: security({ ...FULL, asks: "app-remove" }) },
        { id: "security-required", title: "The installation requires a second factor", size: "desktop", Component: security({ required: true, keys: [PASSKEYS[0]] }) },
        { id: "security-nomail", title: "An installation without mail", size: "desktop", Component: security({ factor: "none", mail: false }) },
        { id: "security-off", title: "Turned off", size: "desktop", Component: security({ factor: "none" }) },
      ],
    },
    {
      heading: "5 · Asked again before a change",
      note: <p>Before the password changes, the second factor is turned off, the authenticator app or a passkey is removed, or new recovery codes are made. With a passkey in the session that is the quick way; else the code. Then the dialog of the change itself follows.</p>,
      frames: [
        { id: "again-passkey", title: "With a passkey", size: DESK, Component: security({ ...FULL, asks: "again-passkey" }) },
        { id: "again-app", title: "With the authenticator app", size: DESK, Component: security({ ...FULL, asks: "again-app" }) },
        { id: "again-wrong", title: "A wrong code", size: DESK, Component: security({ ...FULL, asks: "again-wrong" }) },
        { id: "again-mail", title: "With a code by e-mail", size: "desktop", Component: security({ asks: "again-mail" }) },
      ],
    },
    {
      heading: "6 · The mails",
      note: <p>Plain text, as sent; the HTML part has the same words. The code stands first and is not in the subject, so it does not show on a lock screen. No mail can be switched off: each tells of something that lets somebody in.</p>,
      frames: [
        { id: "mail-code", title: "The code", size: MAIL, Component: mail("code") },
        { id: "mail-passkey", title: "A passkey was added", size: MAIL, Component: mail("passkey") },
        { id: "mail-changed", title: "The second factor was changed", size: MAIL, Component: mail("changed") },
        { id: "mail-recovery", title: "A recovery code was used", size: MAIL, Component: mail("recovery") },
        { id: "mail-reset", title: "Reset by an administrator", size: MAIL, Component: mail("reset") },
      ],
    },
    {
      heading: "7 · The admin plane",
      note: <p>Accounts gets the column “Second factor” with “Reset” where there is something to reset; for it the page grows from 1240 to 1560 px, and a narrower window scrolls the table sideways as today. The reset asks first and is in the audit trail. The settings are a new section “Sign-in” of the Board tab.</p>,
      frames: [
        { id: "admin-accounts", title: "Accounts with their second factor", size: ADMIN, Component: adminAccounts() },
        { id: "admin-accounts-dark", title: "The same, Dark", size: ADMIN, Component: themed(adminAccounts(), "dark") },
        { id: "admin-reset", title: "Reset asks", size: ADMIN, Component: adminAccounts({ asks: true }) },
        { id: "admin-nomail", title: "Accounts on an installation without mail", size: ADMIN, Component: adminAccounts({ mail: false }) },
        { id: "admin-reset-nomail", title: "Reset asks, without mail", size: ADMIN, Component: adminAccounts({ asks: true, mail: false }) },
        { id: "admin-audit", title: "The audit trail", size: { w: 1600, h: 480 }, Component: AdminAudit },
        { id: "admin-settings", title: "Sign-in: not required, the default", size: SETTINGS, Component: adminSettings() },
        { id: "admin-settings-on", title: "Sign-in: required", size: SETTINGS, Component: adminSettings({ required: true }) },
        { id: "admin-settings-nomail", title: "Sign-in: no mail, no phone settings", size: SETTINGS, Component: adminSettings({ mail: false, phone: false }) },
        { id: "admin-settings-nomail-on", title: "Sign-in: no mail, required", size: { w: 1280, h: 740 }, Component: adminSettings({ mail: false, required: true }) },
      ],
    },
    {
      heading: "8 · On the phone",
      note: <p>The same steps in the app: the code after the password, the offer, and a passkey through Android's own sheet (the dashed box). Proposed: Security under Settings › Account lists the passkeys, with this phone's own; the authenticator app and the recovery codes are set up in the Studio, opened from there. After a reset the app is signed out and says why; photos stay on the phone.</p>,
      frames: [
        { id: "phone-signin", title: "Sign in, a phone without a passkey", size: "phone", device: true, Component: phoneSignIn() },
        { id: "phone-code", title: "The code by e-mail", size: "phone", device: true, Component: phoneCode() },
        { id: "phone-code-wrong", title: "A wrong code", size: "phone", device: true, Component: phoneCode({ wrong: true }) },
        { id: "phone-code-app", title: "With an authenticator app", size: "phone", device: true, Component: phoneCode({ by: "app" }) },
        { id: "phone-offer", title: "The offer", size: "phone", device: true, Component: phoneOffer() },
        { id: "phone-offer-dark", title: "The same, Dark", size: "phone", device: true, Component: themed(phoneOffer(), "dark") },
        { id: "phone-offer-sheet", title: "Android's sheet is open", size: "phone", device: true, Component: phoneOffer({ step: "sheet" }) },
        { id: "phone-offer-done", title: "Done", size: "phone", device: true, Component: phoneOffer({ step: "done" }) },
        { id: "phone-offer-failed", title: "Closed or failed", size: "phone", device: true, Component: phoneOffer({ step: "failed" }) },
        { id: "phone-passkey", title: "Sign in, a phone with a passkey", size: "phone", device: true, Component: phoneSignIn({ first: true }) },
        { id: "phone-passkey-sheet", title: "Android's sheet is open", size: "phone", device: true, Component: phoneSignIn({ first: true, sheet: true }) },
        { id: "phone-security", title: "Settings › Account › Security", size: "phone", device: true, Component: phoneSecurity() },
        { id: "phone-security-none", title: "Security, this phone has no passkey", size: "phone", device: true, Component: phoneSecurity({ own: false }) },
        { id: "phone-reset", title: "After an administrator's reset", size: "phone", device: true, Component: phoneSignIn({ notice: PHONE_NOTICES.reset }) },
        { id: "phone-passkey-gone", title: "The passkey was removed", size: "phone", device: true, Component: phoneSignIn({ first: true, notice: PHONE_NOTICES.gone }) },
        { id: "phone-factor-on", title: "A second factor was turned on elsewhere", size: "phone", device: true, Component: phoneSignIn({ first: true, notice: PHONE_NOTICES.factor }) },
        { id: "phone-no-passkeys", title: "An installation without the phone settings: as today", size: "phone", device: true, Component: phoneSignIn({ passkey: false }) },
      ],
    },
    {
      heading: "9 · Local development and self-hosters",
      note: <p>A passkey is made for one hostname. What somebody sees on localhost, on a self-hosted installation, and after its hostname changed.</p>,
      frames: [
        { id: "hosts", title: "What the person sees", size: { w: 1280, h: 500 }, Component: Hosts },
        { id: "moved", title: "Settings › Security after a move", size: DESK, Component: security({ keys: MOVED }) },
      ],
    },
    {
      heading: "10 · Looked up, defaults and questions",
      frames: [
        { id: "lookups", title: "Looked up, with where", size: { w: 1280, h: 1060 }, Component: Lookups },
        { id: "defaults", title: "Defaults and settings", size: { w: 1280, h: 1240 }, Component: Defaults },
        { id: "questions", title: "Open questions", size: { w: 1280, h: 520 }, Component: Questions },
      ],
    },
  ],
});
