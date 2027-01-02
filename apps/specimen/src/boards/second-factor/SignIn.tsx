// The Studio's pages between the password and the desktop (#544): the code by e-mail or from an authenticator app with
// what they refuse, a recovery code, the page for somebody who can get no code, the set-up an installation asks for,
// the offer of a passkey after the first full sign-in, and the sign-in page with a passkey. All on the design
// system's `BootPanel`. Drawn only: nothing is sent, and no browser dialog opens.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Banner, BootText, BootTitle, Button, FormField, Icon, PasswordInput, TextInput } from "@openclapper/design";
import { Boot, clock, CodeInput, Go, HOST, MIRA, Platform, QrPlaceholder } from "./kit";

/** The seconds left of a wait; it counts down on the board. */
function useLeft(wait: number): [number, (s: number) => void] {
  const [left, setLeft] = useState(wait);
  useEffect(() => { if (left <= 0) return; const t = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(t); }, [left]);
  return [left, setLeft];
}

type Refused = "wrong" | "tries" | "expired" | "spent" | "limit";
/**
 * The step after the right password on a device without a passkey. `by`: a code sent to the account's address, or one
 * from the authenticator app the account set up. `wait`: the seconds until "Send again" works. `state`: what the
 * server refused.
 */
export const codeStep = ({ by = "mail", wait = 0, state }: { by?: "mail" | "app"; wait?: number; state?: Refused } = {}) => function CodeStep() {
  const [code, setCode] = useState(state === "wrong" ? "482 913" : ""), [left, setLeft] = useLeft(wait);
  const dead = state === "tries" || state === "expired", shut = dead || state === "limit";
  const notice = state === "tries" ? <Banner tone="danger" title="Too many wrong codes">This code no longer works. Send a new one.</Banner>
    : state === "expired" ? <Banner tone="warning" icon="clock" title="This code is too old">A code works for 10 minutes.</Banner>
    : state === "spent" ? <Banner tone="warning" title="No more codes by mail for now">Try again in 38 minutes, or use a recovery code.</Banner>
    : state === "limit" ? <Banner tone="danger" title="Too many tries">Try again in 12 minutes.</Banner> : undefined;
  const wrong = state === "wrong" ? (by === "mail" ? "Not the right code. 4 tries left." : "Not the right code. Wait for the next one and try again.") : undefined;
  return (
    <Boot sub="Sign in to the Studio" notice={notice} links={<><Go>Use a recovery code</Go><Go>{by === "mail" ? "No access to this mail?" : "No access to the app?"}</Go></>}>
      {by === "mail"
        ? <><BootTitle icon="mail">Enter the code from your mail</BootTitle><BootText>We sent a code to <strong>{MIRA.masked}</strong>. It works for 10 minutes.</BootText></>
        : <><BootTitle icon="mobile">Enter the code from your authenticator app</BootTitle><BootText>The app shows a new code for OpenClapper every 30 seconds.</BootText></>}
      <FormField label="Code" htmlFor="sf-code" error={wrong}><CodeInput id="sf-code" value={code} onValue={setCode} invalid={!!wrong} disabled={shut} /></FormField>
      {dead
        ? <Button variant="primary" icon="send">Send a new code</Button>
        : <Button variant="primary" type="submit" disabled={shut}>Sign in</Button>}
      {by === "mail" && !dead && <Button icon="send" disabled={left > 0 || state === "spent" || state === "limit"} onClick={() => setLeft(60)}>{left > 0 ? `Send again in ${clock(left)}` : "Send again"}</Button>}
    </Boot>
  );
};

/** A recovery code in place of the code, once. */
export const recovery = ({ wrong }: { wrong?: boolean } = {}) => function Recovery() {
  const [code, setCode] = useState(wrong ? "K7Q2M-9XDPT-4HWRC" : "");
  return (
    <Boot sub="Sign in to the Studio" links={<><Go>Back to the code</Go><Go>No recovery code either?</Go></>}>
      <BootTitle icon="key">Use a recovery code</BootTitle>
      <BootText>One of the codes you kept when you made them. Each works once.</BootText>
      <FormField label="Recovery code" htmlFor="sf-rec" error={wrong ? "Not a recovery code of this account, or used before." : undefined}><CodeInput id="sf-rec" words value={code} onValue={setCode} invalid={wrong} /></FormField>
      <Button variant="primary" type="submit">Sign in</Button>
    </Boot>
  );
};
/** After a recovery code signed in: how many are left, and where a lost authenticator is set up again. */
export function RecoveryDone() {
  return (
    <Boot>
      <BootTitle icon="success">You are signed in</BootTitle>
      <BootText>That recovery code is used up. <strong>7 are left.</strong></BootText>
      <BootText>Lost your authenticator app? Set it up again in Settings › Security.</BootText>
      <Button variant="primary">Continue</Button>
      <Button icon="lock">Open Security</Button>
    </Boot>
  );
}

/** Somebody who can get no code and has no recovery code. `mail`: whether the installation sends mail. */
export const noAccess = ({ mail = true }: { mail?: boolean } = {}) => function NoAccess() {
  return (
    <Boot links={<><Go>Back to the code</Go><Go>Sign in</Go></>}>
      <BootTitle icon="lock">No way to get a code?</BootTitle>
      <BootText>Ask an administrator of this installation to reset your second factor.</BootText>
      <BootText>{mail ? "After that you sign in with your password and a code by e-mail, and set up the rest again." : "After that you sign in with your password, and set it up again."} Your files stay as they are.</BootText>
    </Boot>
  );
};

/**
 * The right password on an installation that requires a second factor, for an account that has none and cannot get
 * a code by e-mail (no mail there): the authenticator app is set up before the desktop opens.
 */
export function MustSetUp() {
  const [code, setCode] = useState("");
  return (
    <Boot sub="Sign in to the Studio" links={<Go>Sign in as someone else</Go>}>
      <BootTitle icon="lock">Set up a second factor</BootTitle>
      <BootText>This installation requires one. Scan this with an authenticator app, then enter the code it shows.</BootText>
      <div className="sf-qrbox"><QrPlaceholder size={132} /><span>Drawn for the board, not a code</span></div>
      <div className="sf-secret"><code>JBSW Y3DP EHPK 3PXP 6WQL N4RD GE2T SMZY</code><Button size="sm" variant="quiet" icon="copy" label="Copy the key" /></div>
      <FormField label="Code from the app" htmlFor="sf-must"><CodeInput id="sf-must" value={code} onValue={setCode} /></FormField>
      <Button variant="primary" type="submit">Turn on and sign in</Button>
    </Boot>
  );
}

// ---------- The passkey offer ----------

/**
 * After the first sign-in with password and code on a browser that can keep passkeys: the offer, before the desktop.
 * `step`: the browser's dialog is open, it gave a passkey, or it was closed or failed.
 */
export const offer = ({ step }: { step?: "dialog" | "done" | "failed" } = {}) => function Offer() {
  const [name, setName] = useState("Chrome on Windows");
  if (step === "done") return (
    <Boot>
      <BootTitle icon="success">This device has a passkey</BootTitle>
      <BootText>From now on choose “Sign in with a passkey” here.</BootText>
      <FormField label="Name" htmlFor="sf-pk-name" hint="As it is listed in Settings › Security."><TextInput id="sf-pk-name" maxLength={60} value={name} onInput={(e) => setName(e.currentTarget.value)} /></FormField>
      <Button variant="primary" type="submit">Continue</Button>
    </Boot>
  );
  return (
    <div className="sf-wrap">
    <Boot notice={step === "failed" ? <Banner tone="warning" title="No passkey was created">The browser's dialog was closed or did not finish. You are signed in all the same.</Banner> : undefined} links={<Go>Don't ask on this device</Go>}>
      <BootTitle icon="key">Is this device yours?</BootTitle>
      <BootText>Create a passkey, and from now on this device signs you in with its screen lock or fingerprint: no password, no code.</BootText>
      <BootText>Not on a device you share or borrow.</BootText>
      <Button variant="primary" icon="key" loading={step === "dialog"}>{step === "failed" ? "Try again" : "Create a passkey"}</Button>
      <Button>Not now</Button>
      <BootText fine>Your browser asks where to keep it. Kept in a password manager, it also signs you in on your other devices that use that manager.</BootText>
    </Boot>
    {step === "dialog" && <Platform by="The browser's or the system's own dialog" asks="Where to keep the passkey (this device, a password manager, a security key), then the screen lock, a fingerprint or a PIN." />}
    </div>
  );
};

// ---------- Signing in with a passkey ----------

/** What a passkey that was asked for answered. */
export const PASSKEY_NOTICES = {
  none: <Banner tone="info" icon="key" title="No passkey was used">Sign in with your password, or try the passkey again.</Banner>,
  gone: <Banner tone="warning" icon="key" title="This passkey no longer works here">It was removed from your account. Sign in with your password; you can create a new one afterwards.</Banner>,
} as const;

/**
 * The sign-in page with a passkey. `first`: this browser made a passkey before, so its button stands first. `autofill`:
 * the browser lists the passkeys itself under the email field. `dialog`: the browser's dialog is open. The design
 * system's `SignIn` has no place for the button yet.
 */
export const signIn = ({ first, autofill, dialog, notice, passkey = true }: { first?: boolean; autofill?: boolean; dialog?: boolean; notice?: ComponentChildren; passkey?: boolean } = {}) => function SignInPage() {
  const [email, setEmail] = useState(""), [pw, setPw] = useState("");
  const key = <Button variant={first ? "primary" : "secondary"} icon="key" loading={dialog}>Sign in with a passkey</Button>, or = <div className="sf-or">or</div>;
  return (
    <div className="sf-wrap">
    <Boot sub="Sign in to the Studio" notice={notice} links={<><Go>Create an account</Go><Go>Forgot password?</Go></>}>
      {passkey && first && <>{key}{or}</>}
      <FormField label="Email" htmlFor="sf-in-email">
        <div className="sf-under">
          <TextInput id="sf-in-email" type="email" autoComplete="username webauthn" value={email} onInput={(e) => setEmail(e.currentTarget.value)} />
          {autofill && <div className="sf-autofill" role="img" aria-label="The browser's own list"><strong><Icon name="key" size={14} />The browser's own list</strong><span>Your passkeys for {HOST}, beside the passwords it saved. Choosing one asks for the screen lock and signs in.</span><small>Drawn by it, not by OpenClapper</small></div>}
        </div>
      </FormField>
      <FormField label="Password" htmlFor="sf-in-pw"><PasswordInput id="sf-in-pw" autoComplete="current-password" value={pw} onInput={(e) => setPw(e.currentTarget.value)} /></FormField>
      <Button variant={first ? "secondary" : "primary"} type="submit">Sign in</Button>
      {passkey && !first && <>{or}{key}</>}
    </Boot>
    {dialog && <Platform by="The browser's or the system's own dialog" asks="Which passkey, then the screen lock, a fingerprint or a PIN." />}
    </div>
  );
};
