// The Studio's pages before one is signed in (#749): the sign-in page with its two new links, the sign-up form and
// its refusals, "Check your mail", what the confirmation link opens, what signing in says while an account is not
// active, and "Forgot password". All on the boot screen of the sign-in page. Drawn only: nothing is sent.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Banner, Button, FormField, PasswordInput, TextInput } from "@openclapper/design";
import { Boot, Fine, Foot, Go, MIRA, Text, Title, Turnstile } from "./kit";

/** Seconds as m:ss. */
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/**
 * The sign-in page as today, with what is new under its button. `links`: both with registration on, "Forgot password?"
 * alone with it off, none where the installation sends no mail (today's page). `notice`: what signing in answered.
 */
export const signIn = ({ links = "both", notice, filled }: { links?: "both" | "forgot" | "none"; notice?: ComponentChildren; filled?: boolean } = {}) => function SignInPage() {
  const [email, setEmail] = useState(filled ? MIRA.email : ""), [pw, setPw] = useState(filled ? "a long password" : "");
  return (
    <Boot sub="Sign in to the Studio">
      {notice}
      <FormField label="Email" htmlFor="rg-in-email"><TextInput id="rg-in-email" type="email" autoComplete="username" value={email} onInput={(e) => setEmail(e.currentTarget.value)} /></FormField>
      <FormField label="Password" htmlFor="rg-in-pw"><PasswordInput id="rg-in-pw" autoComplete="current-password" value={pw} onInput={(e) => setPw(e.currentTarget.value)} /></FormField>
      <Button variant="primary" type="submit">Sign in</Button>
      {links !== "none" && <Foot>{links === "both" && <Go>Create an account</Go>}<Go>Forgot password?</Go></Foot>}
    </Boot>
  );
};

/** What signing in says, after the right password only, while the account is not active. */
export const REFUSALS = {
  unconfirmed: <Banner tone="warning" title="Confirm your email first">The link in the mail we sent to {MIRA.email} does that.<div className="rg-banner-act"><Button size="sm" icon="send">Send the link again</Button></div></Banner>,
  pending: <Banner tone="info" icon="hourglass" title="Waiting for approval">An administrator has not decided on your account yet. A mail tells you when you can sign in.</Banner>,
  rejected: <Banner tone="danger" icon="ban" title="Registration declined">An administrator declined this account. You cannot sign in here.</Banner>,
  blocked: <Banner tone="danger" icon="ban" title="This account is blocked">Ask whoever runs this installation.</Banner>,
} as const;

type Wrong = { email?: string; name?: string; password?: string };
/** The sign-up form. `wrong`: what its fields refuse; `banner`: what the server refused. */
export const signUp = ({ wrong = {}, banner, filled }: { wrong?: Wrong; banner?: ComponentChildren; filled?: Partial<Record<keyof Wrong, string>> } = {}) => function SignUpPage() {
  const [email, setEmail] = useState(filled?.email ?? ""), [name, setName] = useState(filled?.name ?? ""), [pw, setPw] = useState(filled?.password ?? "");
  return (
    <Boot sub="Create an account" wide>
      {banner}
      <FormField label="Email" htmlFor="rg-up-email" error={wrong.email}><TextInput id="rg-up-email" type="email" autoComplete="username" invalid={!!wrong.email} value={email} onInput={(e) => setEmail(e.currentTarget.value)} /></FormField>
      <FormField label="Name" htmlFor="rg-up-name" hint="How others see you in projects." error={wrong.name}><TextInput id="rg-up-name" autoComplete="name" maxLength={80} invalid={!!wrong.name} value={name} onInput={(e) => setName(e.currentTarget.value)} /></FormField>
      <FormField label="Password" htmlFor="rg-up-pw" hint="At least 10 characters." error={wrong.password}><PasswordInput id="rg-up-pw" autoComplete="new-password" invalid={!!wrong.password} value={pw} onInput={(e) => setPw(e.currentTarget.value)} /></FormField>
      <Turnstile />
      <Text>An administrator gives access. You can sign in once they have approved your account.</Text>
      <Button variant="primary" type="submit">Create account</Button>
      <Fine>OpenClapper keeps your email and your name, and your password in a form nobody can read. Not confirmed within 7 days, all three are deleted. <Go>Privacy</Go></Fine>
      <Foot><span className="rg-quiet">Have an account?</span><Go>Sign in</Go></Foot>
    </Boot>
  );
};
export const SIGNUP_BANNERS = {
  limit: <Banner tone="danger" title="Too many tries">Try again in 15 minutes.</Banner>,
  person: <Banner tone="warning" title="Could not check that you are a person">Reload the page and try again.</Banner>,
  closed: <Banner tone="warning" icon="hourglass" title="Registration is closed for the moment">Too many people wait for approval. Try again in a few days.</Banner>,
} as const;

/** `#/register` where the installation has registration off. */
export function SignUpOff() {
  return <Boot><Title icon="lock">No sign-up here</Title><Text>An administrator of this installation makes accounts.</Text><Foot><Go>Sign in</Go></Foot></Boot>;
}

/**
 * After the form, the same for an address that is new and one that is known. `wait`: the seconds until "Send again"
 * works; it counts down here. `spent`: the day's mails to this address are used up.
 */
export const checkMail = ({ wait = 0, spent, what = "confirm" }: { wait?: number; spent?: boolean; what?: "confirm" | "reset" } = {}) => function CheckMail() {
  const [left, setLeft] = useState(wait);
  useEffect(() => { if (left <= 0) return; const t = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(t); }, [left]);
  return (
    <Boot>
      <Title icon="mail">Check your mail</Title>
      {what === "confirm"
        ? <Text>We sent a mail to <strong>{MIRA.email}</strong>. Open the link in it to confirm your address. It works for 24 hours.</Text>
        : <Text>If <strong>{MIRA.email}</strong> has an account here, a mail with a link to set a new password is on its way. It works for 1 hour.</Text>}
      {spent
        ? <Banner tone="warning" title="No more mails to this address today">Look in the spam folder, or try again tomorrow.</Banner>
        : <Button icon="send" disabled={left > 0} onClick={() => setLeft(60)}>{left > 0 ? `Send again in ${clock(left)}` : "Send again"}</Button>}
      <Foot>{what === "confirm" ? <Go>Use another address</Go> : <span />}<Go>Sign in</Go></Foot>
    </Boot>
  );
};

/** What the link of the confirmation mail opens: the page confirms by itself. */
export function Confirmed() {
  return <Boot><Title icon="success">Your email is confirmed</Title><Text>An administrator now decides on your account. A mail to <strong>{MIRA.email}</strong> tells you when you can sign in, in the Studio and in the phone app.</Text><Text>You can close this page.</Text></Boot>;
}
export function LinkExpired() {
  return <Boot><Title icon="clock">This link is too old</Title><Text>A link to confirm an address works for 24 hours.</Text><Button variant="primary" icon="send">Send a new link</Button><Foot><Go>Sign in</Go></Foot></Boot>;
}
export function LinkUsed() {
  return <Boot><Title icon="success">Your email is confirmed already</Title><Text>This link was used before. If an administrator has approved your account, you can sign in; else a mail tells you when.</Text><Foot><span /><Go>Sign in</Go></Foot></Boot>;
}
export function LinkUnknown() {
  return <Boot><Title icon="warning">This link does not work</Title><Text>It is incomplete, or the registration was deleted because it was not confirmed within 7 days.</Text><Foot><Go>Create an account</Go><Go>Sign in</Go></Foot></Boot>;
}

/** Forgot password: asking for the link. */
export function Forgot() {
  const [email, setEmail] = useState("");
  return (
    <Boot sub="Set a new password">
      <FormField label="Email" htmlFor="rg-fg-email" hint="We send a link to it."><TextInput id="rg-fg-email" type="email" autoComplete="username" value={email} onInput={(e) => setEmail(e.currentTarget.value)} /></FormField>
      <Turnstile />
      <Button variant="primary" type="submit" icon="send">Send the link</Button>
      <Foot><span /><Go>Sign in</Go></Foot>
    </Boot>
  );
}
/** What the link of that mail opens. */
export const reset = ({ short }: { short?: boolean } = {}) => function Reset() {
  const [pw, setPw] = useState(short ? "too short" : "");
  return (
    <Boot sub={<>Set a new password for {MIRA.email}</>}>
      <FormField label="New password" htmlFor="rg-rs-pw" hint="At least 10 characters." error={short ? "Too short: at least 10 characters." : undefined}><PasswordInput id="rg-rs-pw" autoComplete="new-password" invalid={short} value={pw} onInput={(e) => setPw(e.currentTarget.value)} /></FormField>
      <Text>Every phone and browser signed in to your account is signed out.</Text>
      <Button variant="primary" type="submit">Set password</Button>
    </Boot>
  );
};
export function ResetDone() {
  return <Boot><Title icon="success">Your password is changed</Title><Text>Sign in with the new one, also on your phone.</Text><Button variant="primary" icon="login">Sign in</Button></Boot>;
}
export function ResetExpired() {
  return <Boot><Title icon="clock">This link does not work any more</Title><Text>A link to set a new password works once, for 1 hour.</Text><Button variant="primary" icon="send">Send a new link</Button><Foot><span /><Go>Sign in</Go></Foot></Boot>;
}
