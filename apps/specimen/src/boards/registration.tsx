// To decide on (#749): registration with a confirmed e-mail address and the administrator's approval. Decided already:
// sign-up with approval only (no invitations), approval in the admin plane only, mail through Resend behind a small
// seam, registration off by default. The parts are in `registration/`. Nothing in the Studio, the phone, the admin
// board, the model or the Workers changes here.
import { defineBoard } from "../board";
import { AdminAudit, adminBoard, adminSettings } from "./registration/Admin";
import { themed } from "./registration/kit";
import { mail } from "./registration/Mails";
import { Defaults, Questions } from "./registration/Notes";
import { inBrowser, PhoneCheck, PhoneForgot, phoneRefused, phoneSignIn, PhoneSignUp } from "./registration/Phone";
import { checkMail, Confirmed, Forgot, LinkExpired, LinkUnknown, LinkUsed, REFUSALS, reset, ResetDone, ResetExpired, signIn, signUp, SignUpOff, SIGNUP_BANNERS } from "./registration/Studio";

const BOOT = { w: 520, h: 560 }, FORM = { w: 520, h: 800 }, MAIL = { w: 560, h: 440 }, NOTES = { w: 1280, h: 1160 };
const typed = { email: "mira@example", name: "Mira Okafor", password: "clapper" };

export default defineBoard({
  name: "Registration",
  issue: 749,
  rows: [
    {
      heading: "1 · The sign-in page",
      note: <>
        <p><strong>Decided:</strong> sign-up with approval only, the administrator approves in the admin plane, mail through Resend, registration off by default. The board draws the pages; the apps are unchanged.</p>
        <p>Today's page with two links under its button. “Create an account” shows with registration on; “Forgot password?” wherever the installation sends mail. Without mail the page is as today.</p>
      </>,
      frames: [
        { id: "signin", title: "Registration on", size: BOOT, Component: signIn() },
        { id: "signin-dark", title: "The same, Dark", size: BOOT, Component: themed(signIn(), "dark") },
        { id: "signin-off", title: "Registration off", size: BOOT, Component: signIn({ links: "forgot" }) },
        { id: "signin-nomail", title: "No mail set: as today", size: BOOT, Component: signIn({ links: "none" }) },
      ],
    },
    {
      heading: "2 · The sign-up form",
      note: <p>Email, name, password, then what happens next and what is kept. The dashed box is where Cloudflare draws Turnstile when the installation has its keys (300 × 65, so this panel is 16 px wider than the sign-in's). What a field refuses stands under it; what the server refuses, above the form.</p>,
      frames: [
        { id: "signup", title: "The form", size: FORM, Component: signUp() },
        { id: "signup-dark", title: "The same, Dark", size: FORM, Component: themed(signUp(), "dark") },
        { id: "signup-errors", title: "Not an address, too short", size: FORM, Component: signUp({ filled: typed, wrong: { email: "Not an email address.", password: "Too short: at least 10 characters." } }) },
        { id: "signup-limit", title: "Too many tries", size: { w: 520, h: 880 }, Component: signUp({ filled: { ...typed, email: "mira@example.com" }, banner: SIGNUP_BANNERS.limit }) },
        { id: "signup-person", title: "Turnstile did not pass", size: { w: 520, h: 900 }, Component: signUp({ filled: { ...typed, email: "mira@example.com" }, banner: SIGNUP_BANNERS.person }) },
        { id: "signup-closed", title: "Too many waiting", size: { w: 520, h: 900 }, Component: signUp({ banner: SIGNUP_BANNERS.closed }) },
        { id: "signup-off", title: "The page with registration off", size: BOOT, Component: SignUpOff },
      ],
    },
    {
      heading: "3 · Check your mail",
      note: <p>The same page for an address that is new and one that has an account: the second gets the mail “You already have an account”. “Send again” waits a minute (it counts down in the first frame); five mails a day per address.</p>,
      frames: [
        { id: "check", title: "Just sent", size: BOOT, Component: checkMail({ wait: 60 }) },
        { id: "check-again", title: "After the wait", size: BOOT, Component: checkMail() },
        { id: "check-spent", title: "The day's mails are used up", size: BOOT, Component: checkMail({ spent: true }) },
      ],
    },
    {
      heading: "4 · The mails",
      note: <p>Plain text, as sent; the HTML part has the same words and the link as a button, like the website's mails. No mail carries a reason or anything about somebody else. The mail to a rejected person is question 1.</p>,
      frames: [
        { id: "mail-confirm", title: "Confirm your email", size: MAIL, Component: mail("confirm") },
        { id: "mail-known", title: "The address has an account", size: MAIL, Component: mail("known") },
        { id: "mail-approved", title: "Approved", size: MAIL, Component: mail("approved") },
        { id: "mail-rejected", title: "Rejected", size: MAIL, Component: mail("rejected") },
        { id: "mail-admin", title: "To the administrator: someone waits", size: MAIL, Component: mail("admin") },
        { id: "mail-reset", title: "Set a new password", size: MAIL, Component: mail("reset") },
      ],
    },
    {
      heading: "5 · The link of the mail, opened",
      note: <p>The link opens a page of the Studio, which confirms by itself. From then on the account waits for the administrator.</p>,
      frames: [
        { id: "confirmed", title: "Confirmed: waiting", size: BOOT, Component: Confirmed },
        { id: "link-expired", title: "Older than 24 hours", size: BOOT, Component: LinkExpired },
        { id: "link-used", title: "Used before: confirmed already", size: BOOT, Component: LinkUsed },
        { id: "link-unknown", title: "Nothing behind it", size: BOOT, Component: LinkUnknown },
      ],
    },
    {
      heading: "6 · Signing in while the account is not active",
      note: <p>Said after the right password only, as for a blocked account today, so a guesser learns nothing. A blocked account reads “this account is blocked” under the password field today; here it gets the same form as the other three.</p>,
      frames: [
        { id: "in-unconfirmed", title: "Unconfirmed", size: { w: 520, h: 680 }, Component: signIn({ filled: true, notice: REFUSALS.unconfirmed }) },
        { id: "in-pending", title: "Pending", size: { w: 520, h: 680 }, Component: signIn({ filled: true, notice: REFUSALS.pending }) },
        { id: "in-rejected", title: "Rejected", size: { w: 520, h: 680 }, Component: signIn({ filled: true, notice: REFUSALS.rejected }) },
        { id: "in-blocked", title: "Blocked", size: { w: 520, h: 680 }, Component: signIn({ filled: true, notice: REFUSALS.blocked }) },
      ],
    },
    {
      heading: "7 · Forgot password",
      note: <p>Ask, the same “Check your mail” for every address, the new password once (the eye button shows it), done. The link works once, for an hour; a new password signs out everywhere and does not sign in.</p>,
      frames: [
        { id: "forgot", title: "Ask for the link", size: BOOT, Component: Forgot },
        { id: "forgot-sent", title: "Sent", size: BOOT, Component: checkMail({ what: "reset", wait: 60 }) },
        { id: "reset", title: "The link, opened", size: BOOT, Component: reset() },
        { id: "reset-short", title: "Too short", size: BOOT, Component: reset({ short: true }) },
        { id: "reset-done", title: "Done", size: BOOT, Component: ResetDone },
        { id: "reset-expired", title: "The link is old or used", size: BOOT, Component: ResetExpired },
      ],
    },
    {
      heading: "8 · The admin plane",
      note: <p>On the Board tab, “Waiting for approval” stands above Accounts while registration is on; Accounts gets the statuses Unconfirmed and Rejected and a filter by status. Approve and Reject ask first and are in the audit trail. The settings are a section of the same tab.</p>,
      frames: [
        { id: "admin-waiting", title: "Two people wait", size: "desktop", Component: adminBoard() },
        { id: "admin-waiting-dark", title: "The same, Dark", size: "desktop", Component: themed(adminBoard(), "dark") },
        { id: "admin-approve", title: "Approve asks", size: "desktop", Component: adminBoard({ asks: "approve" }) },
        { id: "admin-reject", title: "Reject asks", size: "desktop", Component: adminBoard({ asks: "reject" }) },
        { id: "admin-none", title: "Nobody waits", size: "desktop", Component: adminBoard({ none: true }) },
        { id: "admin-audit", title: "The audit trail", size: { w: 1280, h: 520 }, Component: AdminAudit },
        { id: "admin-settings", title: "Settings: registration on", size: { w: 1280, h: 640 }, Component: adminSettings() },
        { id: "admin-settings-off", title: "Settings: off, the default", size: { w: 1280, h: 640 }, Component: adminSettings({ on: false, turnstile: false }) },
        { id: "admin-settings-nomail", title: "Settings: no mail set", size: { w: 1280, h: 720 }, Component: adminSettings({ mail: false, turnstile: false }) },
      ],
    },
    {
      heading: "9 · On the phone",
      note: <p>The app's sign-in form gets the two links. The link of a mail opens in the phone's browser, so the app cannot know when the address is confirmed or approved: it says what to do, and signing in answers as in the Studio, with “Check again” while waiting. Whether the form is in the app (“phone-signup”) or the Studio's page in the browser (“phone-web”) is question 2.</p>,
      frames: [
        { id: "phone-signin", title: "Sign in, registration on", size: "phone", device: true, Component: phoneSignIn() },
        { id: "phone-signin-off", title: "Sign in, registration off", size: "phone", device: true, Component: phoneSignIn({ register: false }) },
        { id: "phone-signup", title: "A · The form in the app", size: "phone", device: true, Component: PhoneSignUp },
        { id: "phone-web", title: "B · The Studio's page in the browser", size: "phone", device: true, Component: inBrowser("#/register", signUp()) },
        { id: "phone-check", title: "Check your mail", size: "phone", device: true, Component: PhoneCheck },
        { id: "phone-confirmed", title: "The link, in the browser", size: "phone", device: true, Component: inBrowser("#/confirm/3kQ9xV7mTz2LrA8w", Confirmed) },
        { id: "phone-waiting", title: "Back in the app: signing in while waiting", size: "phone", device: true, Component: phoneRefused("pending") },
        { id: "phone-unconfirmed", title: "Signing in before confirming", size: "phone", device: true, Component: phoneRefused("unconfirmed") },
        { id: "phone-rejected", title: "Signing in when rejected", size: "phone", device: true, Component: phoneRefused("rejected") },
        { id: "phone-forgot", title: "Forgot password", size: "phone", device: true, Component: PhoneForgot },
      ],
    },
    {
      heading: "10 · Defaults and questions",
      frames: [
        { id: "defaults", title: "Defaults and settings", size: NOTES, Component: Defaults },
        { id: "questions", title: "Open questions", size: { w: 1280, h: 600 }, Component: Questions },
      ],
    },
  ],
});
