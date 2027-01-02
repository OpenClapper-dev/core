// The same on the phone (#749): the sign-in form with its two links, the sign-up form, "Check your mail", what the
// app says while the account waits, and the phone's browser, where the link of the mail opens. On the design
// system's phone parts; the phone app's own are React Native (`apps/mobile/src/shell/Gates.tsx`). Drawn only.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Banner, FormField, Icon, PasswordInput, Screen, ScreenHeader, TextInput, TouchButton } from "@openclapper/design";
import { HOST, MIRA, Turnstile } from "./kit";

const Hint = ({ children }: { children: ComponentChildren }) => <p className="rg-m-hint">{children}</p>;
const Page = ({ title, children }: { title: string; children: ComponentChildren }) => <Screen padded header={<ScreenHeader title={title} onBack={() => {}} />}>{children}</Screen>;

/** The phone's sign-in form (`LoginForm`). `register`: the installation has registration on. */
export const phoneSignIn = ({ register = true, filled }: { register?: boolean; filled?: boolean } = {}) => function PhoneSignIn() {
  const [email, setEmail] = useState(filled ? MIRA.email : ""), [pw, setPw] = useState(filled ? "a long password" : "");
  return (
    <Page title="Sign in">
      <FormField label="Email" htmlFor="rg-m-email"><TextInput id="rg-m-email" type="email" value={email} onInput={(e) => setEmail(e.currentTarget.value)} /></FormField>
      <FormField label="Password" htmlFor="rg-m-pw"><PasswordInput id="rg-m-pw" value={pw} onInput={(e) => setPw(e.currentTarget.value)} /></FormField>
      <TouchButton variant="primary" icon="login" block>Sign in</TouchButton>
      <TouchButton variant="quiet" block>Forgot password?</TouchButton>
      {register ? <div className="rg-m-or"><Hint>No account yet?</Hint><TouchButton block>Create an account</TouchButton></div> : <Hint>There is no sign-up: an administrator makes accounts.</Hint>}
    </Page>
  );
};

/** The sign-up form in the app. */
export function PhoneSignUp() {
  const [email, setEmail] = useState(""), [name, setName] = useState(""), [pw, setPw] = useState("");
  return (
    <Page title="Create an account">
      <FormField label="Email" htmlFor="rg-m-up-email"><TextInput id="rg-m-up-email" type="email" value={email} onInput={(e) => setEmail(e.currentTarget.value)} /></FormField>
      <FormField label="Name" htmlFor="rg-m-up-name" hint="How others see you in projects."><TextInput id="rg-m-up-name" value={name} onInput={(e) => setName(e.currentTarget.value)} /></FormField>
      <FormField label="Password" htmlFor="rg-m-up-pw" hint="At least 10 characters."><PasswordInput id="rg-m-up-pw" value={pw} onInput={(e) => setPw(e.currentTarget.value)} /></FormField>
      <Turnstile />
      <Hint>An administrator gives access. You can sign in once they have approved your account.</Hint>
      <TouchButton variant="primary" block>Create account</TouchButton>
      <Hint>OpenClapper keeps your email and your name, and your password in a form nobody can read. Not confirmed within 7 days, all three are deleted.</Hint>
    </Page>
  );
}

/** After the form: the link opens in the phone's browser, so the app can only wait for the person to come back. */
export function PhoneCheck() {
  const [left, setLeft] = useState(42);
  useEffect(() => { if (left <= 0) return; const t = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(t); }, [left]);
  return (
    <Page title="Check your mail">
      <div className="rg-m-state"><Icon name="mail" size={40} /><strong>We sent a mail to {MIRA.email}</strong><span>Open the link in it to confirm your address. It works for 24 hours and opens in your browser.</span></div>
      <TouchButton icon="send" block disabled={left > 0} onClick={() => setLeft(60)}>{left > 0 ? `Send again in 0:${String(left).padStart(2, "0")}` : "Send again"}</TouchButton>
      <TouchButton variant="primary" icon="login" block>Sign in</TouchButton>
      <Hint>Signing in works once your address is confirmed and an administrator has approved your account. Photos you take meanwhile stay on this device.</Hint>
    </Page>
  );
}

/** Signing in on the phone while the account waits: the app keeps what was typed and asks again on a tap. */
export const phoneRefused = (state: "pending" | "unconfirmed" | "rejected") => function PhoneRefused() {
  const SAYS = {
    pending: { icon: "hourglass", title: "Waiting for approval", text: "An administrator has not decided on your account yet. A mail tells you when you can sign in." },
    unconfirmed: { icon: "mail", title: "Confirm your email first", text: `The link in the mail we sent to ${MIRA.email} does that.` },
    rejected: { icon: "ban", title: "Registration declined", text: "An administrator declined this account. You cannot sign in here." },
  } as const;
  const s = SAYS[state];
  return (
    <Page title="Sign in">
      <div className="rg-m-state"><Icon name={s.icon} size={40} /><strong>{s.title}</strong><span>{s.text}</span></div>
      {state === "pending" && <TouchButton variant="primary" icon="refresh" block>Check again</TouchButton>}
      {state === "unconfirmed" && <TouchButton variant="primary" icon="send" block>Send the link again</TouchButton>}
      <TouchButton block>Continue without an account</TouchButton>
      <Hint>Without an account, photos stay on this device.</Hint>
    </Page>
  );
};

/** Forgot password in the app: it asks for the address; the link of the mail opens in the browser. */
export function PhoneForgot() {
  const [email, setEmail] = useState<string>(MIRA.email), [sent, setSent] = useState(false);
  return (
    <Page title="Forgot password">
      <FormField label="Email" htmlFor="rg-m-fg-email" hint="We send a link to set a new password. It opens in your browser."><TextInput id="rg-m-fg-email" type="email" value={email} onInput={(e) => setEmail(e.currentTarget.value)} /></FormField>
      <TouchButton variant="primary" icon="send" block onClick={() => setSent(true)}>Send the link</TouchButton>
      {sent && <Banner tone="info" icon="mail" title="Check your mail">If {email} has an account here, a mail with the link is on its way. It works for 1 hour.</Banner>}
    </Page>
  );
}

/** A page of the Studio in the phone's browser: the address bar, and the page below it. */
export const inBrowser = (path: string, Inner: () => ComponentChildren) => function InBrowser() {
  return <div className="rg-m-browser"><div className="rg-m-url"><Icon name="lock" size={14} /><span>{HOST}/{path}</span></div><div className="rg-m-web"><Inner /></div></div>;
};
