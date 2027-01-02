// The same on the phone (#544): the sign-in form with a passkey, the code after the password, the offer of a passkey,
// Security under Settings › Account, and what the app says after an administrator's reset. On the design system's
// phone parts; the phone app's own are React Native (`apps/mobile/src/shell/Gates.tsx`, `apps/Setup.tsx`). Android's
// sheet is Credential Manager's and only marked. Drawn only.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Badge, Banner, FormField, Icon, PasswordInput, Screen, ScreenHeader, TextInput, TouchButton, type IconName } from "@openclapper/design";
import { clock, CodeInput, MIRA, Platform } from "./kit";
import { PASSKEYS } from "./Security";

const Hint = ({ children }: { children: ComponentChildren }) => <p className="sf-m-hint">{children}</p>;
const Page = ({ title, children, over }: { title: string; children: ComponentChildren; over?: ComponentChildren }) => <div className="sf-m-wrap"><Screen padded header={<ScreenHeader title={title} onBack={() => {}} />}>{children}</Screen>{over}</div>;
const State = ({ icon, title, children }: { icon: IconName; title: string; children: ComponentChildren }) => <div className="sf-m-state"><Icon name={icon} size={40} /><strong>{title}</strong><span>{children}</span></div>;
const SHEET = { by: "Android's own sheet (Credential Manager)", sheet: true } as const;

/** What the form says above its fields after something ended the session or a passkey did not sign in. */
export const PHONE_NOTICES = {
  reset: <Banner tone="warning" icon="lock" title="You were signed out">An administrator reset the second factor of your account. Sign in with your password and the code we send by mail. Photos you took stay on this phone until then.</Banner>,
  gone: <Banner tone="warning" icon="key" title="This passkey no longer works here">It was removed from your account. Sign in with your password; you can create a new one afterwards.</Banner>,
  factor: <Banner tone="info" icon="lock" title="You were signed out">A second factor was turned on for your account in another place. Sign in again.</Banner>,
} as const;

/**
 * The phone's sign-in form (`LoginForm`). `passkey`: the installation serves the association file, so the app can ask
 * Android for a passkey; `first`: this phone made one before; `sheet`: Android's sheet is open.
 */
export const phoneSignIn = ({ passkey = true, first, sheet, notice }: { passkey?: boolean; first?: boolean; sheet?: boolean; notice?: ComponentChildren } = {}) => function PhoneSignIn() {
  const [email, setEmail] = useState(""), [pw, setPw] = useState("");
  const key = <TouchButton variant={first ? "primary" : "secondary"} icon="key" block loading={sheet}>Sign in with a passkey</TouchButton>;
  return (
    <Page title="Sign in" over={sheet && <Platform {...SHEET} asks="Which passkey, then the screen lock or a fingerprint." />}>
      {notice}
      {passkey && first && <>{key}<div className="sf-or">or</div></>}
      <FormField label="Email" htmlFor="sf-m-email"><TextInput id="sf-m-email" type="email" value={email} onInput={(e) => setEmail(e.currentTarget.value)} /></FormField>
      <FormField label="Password" htmlFor="sf-m-pw"><PasswordInput id="sf-m-pw" value={pw} onInput={(e) => setPw(e.currentTarget.value)} /></FormField>
      <TouchButton variant={first ? "secondary" : "primary"} icon="login" block>Sign in</TouchButton>
      {passkey && !first && <><div className="sf-or">or</div>{key}</>}
      <TouchButton variant="quiet" block>Forgot password?</TouchButton>
    </Page>
  );
};

/** The step after the right password. `by`: the code by e-mail, or the authenticator app's. */
export const phoneCode = ({ by = "mail", wrong }: { by?: "mail" | "app"; wrong?: boolean } = {}) => function PhoneCode() {
  const [code, setCode] = useState(wrong ? "482 913" : ""), [left, setLeft] = useState(42);
  useEffect(() => { if (left <= 0) return; const t = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(t); }, [left]);
  return (
    <Page title="Sign in">
      {by === "mail"
        ? <State icon="mail" title="Enter the code from your mail">We sent a code to {MIRA.masked}. It works for 10 minutes.</State>
        : <State icon="mobile" title="Enter the code from your authenticator app">The app shows a new code for OpenClapper every 30 seconds.</State>}
      <FormField label="Code" htmlFor="sf-m-code" error={wrong ? (by === "mail" ? "Not the right code. 4 tries left." : "Not the right code. Wait for the next one and try again.") : undefined}><CodeInput id="sf-m-code" value={code} onValue={setCode} invalid={wrong} /></FormField>
      <TouchButton variant="primary" icon="login" block>Sign in</TouchButton>
      {by === "mail" && <TouchButton icon="send" block disabled={left > 0} onClick={() => setLeft(60)}>{left > 0 ? `Send again in ${clock(left)}` : "Send again"}</TouchButton>}
      <TouchButton variant="quiet" block>Use a recovery code</TouchButton>
      <Hint>No way to get a code? Ask an administrator of this installation to reset your second factor.</Hint>
    </Page>
  );
};

/** After the first sign-in with password and code on this phone: the offer. `step`: as in the Studio. */
export const phoneOffer = ({ step }: { step?: "sheet" | "done" | "failed" } = {}) => function PhoneOffer() {
  if (step === "done") return (
    <Page title="Passkey">
      <State icon="success" title="This phone has a passkey">From now on choose “Sign in with a passkey” here. It is listed as “My phone” in Settings › Account › Security.</State>
      <TouchButton variant="primary" block>Continue</TouchButton>
    </Page>
  );
  return (
    <Page title="Passkey" over={step === "sheet" && <Platform {...SHEET} asks="Where to keep the passkey (Google Password Manager or another one set on the phone), then the screen lock or a fingerprint." />}>
      {step === "failed" && <Banner tone="warning" title="No passkey was created">Android's sheet was closed or did not finish. You are signed in all the same.</Banner>}
      <State icon="key" title="Is this phone yours?">Create a passkey, and from now on this phone signs you in with its screen lock or fingerprint: no password, no code.</State>
      <TouchButton variant="primary" icon="key" block loading={step === "sheet"}>{step === "failed" ? "Try again" : "Create a passkey"}</TouchButton>
      <TouchButton block>Not now</TouchButton>
      <TouchButton variant="quiet" block>Don't ask on this phone</TouchButton>
      <Hint>Kept in a password manager, it also signs you in on your other devices that use that manager.</Hint>
    </Page>
  );
};

/**
 * Settings › Account › Security on the phone: what is asked, the passkeys with this phone's own, and the way to the
 * Studio's page for the authenticator app and the recovery codes. `own`: whether this phone made a passkey.
 */
export const phoneSecurity = ({ own = true }: { own?: boolean } = {}) => function PhoneSecurity() {
  const keys = PASSKEYS.filter((k) => own || k.id !== "k2");
  return (
    <Page title="Security">
      <div className="sf-m-group">
        <p className="sf-m-label">Second factor</p>
        <div className="sf-m-card"><strong>Code by e-mail<Badge tone="success" icon="check">In use</Badge></strong><span>Sent to {MIRA.email}. Asked after your password on a device without a passkey.</span></div>
      </div>
      <div className="sf-m-group">
        <p className="sf-m-label">Passkeys</p>
        {keys.map((k) => (
          <div key={k.id} className="sf-m-card sf-m-card--row">
            <div className="sf-m-card">
              <strong>{k.name}{k.id === "k2" && <Badge tone="accent" icon="mobile">This phone</Badge>}<Badge icon={k.synced ? "cloud" : "desktop"}>{k.synced ? "Synced" : "On one device"}</Badge></strong>
              <span>Created {k.made} in {k.where}{k.provider && <> · {k.provider}</>} · Last used {k.used}</span>
            </div>
            <button type="button" className="oc-m-btn" aria-label={`Rename ${k.name}`}><Icon name="edit" size={24} /></button>
            <button type="button" className="oc-m-btn" aria-label={`Remove ${k.name}`}><Icon name="trash" size={24} /></button>
          </div>
        ))}
        {!own && <TouchButton icon="key" block>Create a passkey on this phone</TouchButton>}
      </div>
      <div className="sf-m-group">
        <p className="sf-m-label">In the Studio</p>
        <TouchButton icon="external" block>Authenticator app and recovery codes</TouchButton>
        <Hint>Opens Settings › Security of the Studio in your browser, signed in as you.</Hint>
      </div>
    </Page>
  );
};
