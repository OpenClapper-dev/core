import { useEffect, useState, type ReactNode } from "react";
import { Linking, ScrollView, Text, View } from "react-native";
import { inWords, isCode, isRecoveryCode, typedCode } from "@openclapper/model";
import { createPasskey, hasPasskeys, NoPasskey } from "../../modules/passkeys";
import { ApiError, giveCode, keepSession, sendStepCode, setupPasskey, setupPasskeyOptions, type SignedIn, type SignInAnswer, type SignInOptions, type SignInStep } from "../api";
import { signedInUserId } from "../auth";
import { API_URL } from "../config";
import { log } from "../log";
import { dontOffer, makePasskey, nameHere, notePasskey, shouldOffer, signInByPasskey } from "../passkeys";
import { Banner, Button, ErrorText, Header, Hint, Icon, Input, makeStyles, SectionLabel, toast, type, type IconName } from "../ui";
import { useBack } from "./back";
import { offerAfterSignIn } from "./signin";

/**
 * The second factor on the phone (#544): the step after the right password (a code by e-mail or from an authenticator app, a
 * recovery code, a passkey), and the offer of a passkey once signed in. The step grants nothing: its token is in this page's
 * state only, and the phone is signed in when the server gives the session.
 */

/** What a failed sign-in tells the person: ours for a wrong password or no network, the server's for the rest. */
export function problem(e: unknown): string {
  const wait = e instanceof ApiError && e.status === 429 ? (e.body as { retry_after?: number } | null)?.retry_after : undefined;
  if (wait) return `Too many tries. Try again ${inWords(wait)}.`;
  if (e instanceof ApiError) return e.status === 401 ? "Wrong email or password." : e.message;
  return "Couldn't reach the server. Check the connection; photos you take meanwhile stay on this device.";
}
export const reasonOf = (e: unknown): string => (e instanceof ApiError ? (e.body as { reason?: string } | null)?.reason ?? "" : "");
/** What stands under the field after a code was refused. */
export function wrongCode(e: unknown, by: "mail" | "app" | "recovery"): string {
  const reason = reasonOf(e), left = e instanceof ApiError ? (e.body as { left?: number } | null)?.left ?? 0 : 0;
  if (reason === "tries") return "Too many wrong codes. Send a new one.";
  if (reason === "expired") return "This code is too old. Send a new one.";
  if (reason !== "code") return problem(e);
  if (by === "recovery") return "Not a recovery code of this account, or used before.";
  return by === "app" ? "Not the right code. Wait for the next one and try again." : `Not the right code. ${left} ${left === 1 ? "try" : "tries"} left.`;
}

/** A page of the Studio in this device's browser: registering and a new password have their forms there alone (#749). */
export async function openStudio(page: string) {
  try { await Linking.openURL(page.startsWith("http") ? page : `${API_URL}/#/${page}`); } catch (e) { log("info", "the browser did not open", e); toast("No browser opened on this device", "neutral"); }
}
export function Or() { const s = useStyles(); return <View style={s.or}><View style={s.line} /><Text style={s.orText}>or</Text><View style={s.line} /></View>; }

/** The seconds left of a wait, by the clock. */
export function useLeft(wait: number): [number, (seconds: number) => void] {
  const [until, setUntil] = useState(() => Date.now() + wait * 1000), [, tick] = useState(0), left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
  useEffect(() => { if (left <= 0) return; const t = setTimeout(() => tick((n) => n + 1), 1000); return () => clearTimeout(t); });
  return [left, (seconds) => setUntil(Date.now() + seconds * 1000)];
}
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
/** The field a code is typed into; the keyboard may fill it from a message. `words`: a recovery code. */
export function CodeField({ value, onChange, words, busy, onSubmit }: { value: string; onChange: (v: string) => void; words?: boolean; busy?: boolean; onSubmit: () => void }) {
  const s = useStyles();
  return <Input value={value} onChangeText={onChange} editable={!busy} style={words ? s.words : s.code} placeholder={words ? "XXXXX-XXXXX-XXXXX" : "000 000"} maxLength={words ? 17 : 7} keyboardType={words ? "default" : "number-pad"} autoCapitalize={words ? "characters" : "none"} autoCorrect={false} autoComplete={words ? "off" : "one-time-code"} returnKeyType="go" onSubmitEditing={onSubmit} accessibilityLabel={words ? "Recovery code" : "Code"} />;
}
export const codeReady = (v: string, words?: boolean) => (words ? isRecoveryCode : isCode)(typedCode(v));

const State = ({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) => { const s = useStyles(); return <View style={s.state}><Icon name={icon} size={40} /><Text style={s.stateTitle}>{title}</Text><Text style={s.stateText}>{children}</Text></View>; };
function Page({ title, onBack, children }: { title: string; onBack?: () => void; children: ReactNode }) {
  const s = useStyles();
  useBack(onBack);
  return <View style={s.root}><Header title={title} onBack={onBack} offline={false} /><ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">{children}</ScrollView></View>;
}

/** Signed in: keeps the session, and has the offer of a passkey come first where this phone can keep one and has none of the account. `passkeys`: whether the installation has them for this app. */
export function finish(is: SignedIn, passkeys: boolean) {
  if (is.recovery_left !== undefined) toast(`That recovery code is used up. ${is.recovery_left} ${is.recovery_left === 1 ? "is" : "are"} left.`, "neutral");
  offerAfterSignIn(passkeys && !is.passkey && hasPasskeys() && shouldOffer(is.user.id));
  keepSession(is);
}

interface StepProps { step: SignInStep; offers: SignInOptions | null; onAnswer: (a: SignInAnswer) => void; /** `long`: the step is over, one has to start again. */ onBack: (long?: boolean) => void }
export function SignInStepPage(p: StepProps) {
  const [recovery, setRecovery] = useState(false), { ask } = p.step;
  if (recovery) return <Recovery {...p} onStep={() => setRecovery(false)} />;
  const more = <><Button kind="ghost" label="Use a recovery code" onPress={() => setRecovery(true)} /><Hint>No way to get a code? Ask an administrator of this installation to reset your second factor.</Hint></>;
  if (ask === "setup") return <MustSetUp {...p} />;
  return ask === "passkey" ? <NeedsPasskey {...p} more={more} /> : <CodeStep {...p} more={more} />;
}

function CodeStep({ step, onAnswer, onBack, more }: StepProps & { more: ReactNode }) {
  const mail = step.ask === "mail", [code, setCode] = useState(""), [wrong, setWrong] = useState<string | null>(null), [busy, setBusy] = useState<"code" | "send" | null>(null), [left, setLeft] = useLeft(step.wait ?? 0);
  const [spent, setSpent] = useState(step.spent ?? 0), [unsent, setUnsent] = useState(!!step.unsent);
  const submit = async () => {
    if (busy || !codeReady(code)) return;
    setBusy("code"); setWrong(null);
    try { onAnswer(await giveCode(step.token, { code })); } catch (e) { if (reasonOf(e) === "gone") { onBack(true); return; } setWrong(wrongCode(e, mail ? "mail" : "app")); setBusy(null); }
  };
  const send = async () => {
    if (busy) return;
    setBusy("send"); setWrong(null);
    try { setLeft((await sendStepCode(step.token)).wait); setSpent(0); setUnsent(false); setCode(""); } catch (e) {
      const reason = reasonOf(e);
      if (reason === "gone") { onBack(true); return; }
      if (reason === "spent") setSpent((e as ApiError & { body: { retry_after: number } }).body.retry_after); else if (reason === "unsent") setUnsent(true); else setWrong(problem(e));
    }
    setBusy(null);
  };
  return (
    <Page title="Sign in" onBack={() => onBack()}>
      {spent > 0 && <Banner kind="warn" title="No more codes by mail for now" meta={`Try again ${inWords(spent)}, or use a recovery code.`} />}
      {unsent && <Banner kind="danger" title="The mail was not sent" meta="The installation could not send it. Try again, or use a recovery code." />}
      {mail ? <State icon="mail" title="Enter the code from your mail">{spent || unsent ? "No code is on its way." : `We sent a code to ${step.to}. It works for 10 minutes.`}</State> : <State icon="mobile" title="Enter the code from your authenticator app">The app shows a new code for OpenClapper every 30 seconds.</State>}
      <SectionLabel>Code</SectionLabel>
      <CodeField value={code} onChange={(v) => { setCode(v); setWrong(null); }} busy={busy === "code"} onSubmit={() => void submit()} />
      {wrong && <ErrorText>{wrong}</ErrorText>}
      <Button icon="login" label={busy === "code" ? "Signing in…" : "Sign in"} busy={busy === "code"} disabled={!codeReady(code) || !!busy} onPress={() => void submit()} />
      {mail && <Button kind="secondary" icon="send" label={left > 0 ? `Send again in ${clock(left)}` : "Send again"} busy={busy === "send"} disabled={left > 0 || !!busy} onPress={() => void send()} />}
      {more}
    </Page>
  );
}

function Recovery({ step, onAnswer, onBack, onStep }: StepProps & { onStep: () => void }) {
  const [code, setCode] = useState(""), [wrong, setWrong] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const submit = async () => {
    if (busy || !codeReady(code, true)) return;
    setBusy(true); setWrong(null);
    try { onAnswer(await giveCode(step.token, { recovery: code })); } catch (e) { if (reasonOf(e) === "gone") { onBack(true); return; } setWrong(wrongCode(e, "recovery")); setBusy(false); }
  };
  return (
    <Page title="Sign in" onBack={onStep}>
      <State icon="key" title="Use a recovery code">One of the codes you kept when you made them. Each works once.</State>
      <SectionLabel>Recovery code</SectionLabel>
      <CodeField words value={code} onChange={(v) => { setCode(v); setWrong(null); }} busy={busy} onSubmit={() => void submit()} />
      {wrong && <ErrorText>{wrong}</ErrorText>}
      <Button icon="login" label={busy ? "Signing in…" : "Sign in"} busy={busy} disabled={!codeReady(code, true) || busy} onPress={() => void submit()} />
      <Hint>No recovery code either? Ask an administrator of this installation to reset your second factor.</Hint>
    </Page>
  );
}

/** The installation asks for an authenticator app or a passkey, and the account has a passkey and no app. */
function NeedsPasskey({ offers, onBack, more }: StepProps & { more: ReactNode }) {
  const able = hasPasskeys() && !!offers?.phone_passkeys, [busy, setBusy] = useState(false), [wrong, setWrong] = useState<string | null>(null);
  const use = async () => {
    setBusy(true); setWrong(null);
    const r = await signInByPasskey(false);
    if (r === "in") return;
    setBusy(false); setWrong(r === "none" ? "No passkey was used. Try again, or use a recovery code." : r === "gone" || r === "refused" ? "This passkey does not work here." : problem(r));
  };
  return (
    <Page title="Sign in" onBack={() => onBack()}>
      <State icon="key" title="Use your passkey">{able ? "This installation asks for more than a password here." : "This installation asks for a passkey, which this app cannot use here. Sign in to the Studio with it and set up an authenticator app."}</State>
      {wrong && <ErrorText>{wrong}</ErrorText>}
      {able ? <Button icon="key" label="Sign in with a passkey" busy={busy} onPress={() => void use()} /> : <Button kind="secondary" icon="external" label="Open the Studio" onPress={() => void openStudio("")} />}
      {more}
    </Page>
  );
}

/** The installation requires a second factor, and the account has none that counts: a passkey here, or the authenticator app in the Studio. */
function MustSetUp({ step, offers, onAnswer, onBack }: StepProps) {
  const able = hasPasskeys() && !!offers?.phone_passkeys, [busy, setBusy] = useState(false), [wrong, setWrong] = useState<string | null>(null);
  const create = async () => {
    setBusy(true); setWrong(null);
    try { const is = await setupPasskey(step.token, await createPasskey(await setupPasskeyOptions(step.token)), nameHere()); notePasskey(is.user.id); onAnswer(is); } catch (e) {
      if (reasonOf(e) === "gone") { onBack(true); return; }
      if (e instanceof NoPasskey) log("warn", "passkey not made", { why: e.why, error: e.message });
      setWrong(e instanceof NoPasskey ? "No passkey was created. Android's sheet was closed or did not finish." : problem(e)); setBusy(false);
    }
  };
  return (
    <Page title="Sign in" onBack={() => onBack()}>
      <State icon="lock" title="Set up a second factor">{able ? "This installation requires one. Create a passkey on this device, or set up an authenticator app in the Studio and sign in here with its code." : "This installation requires one. Set it up in the Studio, then sign in here."}</State>
      {wrong && <ErrorText>{wrong}</ErrorText>}
      {able && <Button icon="key" label="Create a passkey" busy={busy} onPress={() => void create()} />}
      <Button kind={able ? "secondary" : "primary"} icon="external" label="Open the Studio" disabled={busy} onPress={() => void openStudio("")} />
    </Page>
  );
}

/** Once signed in with password and code: the offer of a passkey for this phone. */
export function PasskeyOffer({ onDone }: { onDone: () => void }) {
  const [made, setMade] = useState<string | null>(null), [busy, setBusy] = useState(false), [failed, setFailed] = useState<string | null>(null);
  const create = async () => {
    setBusy(true); setFailed(null);
    try { setMade((await makePasskey()).name); } catch (e) {
      const user = signedInUserId();
      // This phone has one of the account already: nothing to make.
      if (e instanceof NoPasskey && e.why === "there" && user) { notePasskey(user); onDone(); return; }
      log("warn", "passkey not made", { error: (e as Error).message });
      setFailed(e instanceof NoPasskey ? "Android's sheet was closed or did not finish. You are signed in all the same." : problem(e));
    }
    setBusy(false);
  };
  if (made) return <Page title="Passkey" onBack={onDone}><State icon="success" title="This phone has a passkey">{`From now on choose “Sign in with a passkey” here. It is listed as “${made}” in Settings › Account › Security.`}</State><Button label="Continue" onPress={onDone} /></Page>;
  return (
    <Page title="Passkey" onBack={busy ? undefined : onDone}>
      {failed && <Banner kind="warn" title="No passkey was created" meta={failed} />}
      <State icon="key" title="Is this phone yours?">Create a passkey, and from now on this phone signs you in with its screen lock or fingerprint: no password, no code.</State>
      <Button icon="key" label={failed ? "Try again" : "Create a passkey"} busy={busy} onPress={() => void create()} />
      <Button kind="secondary" label="Not now" disabled={busy} onPress={onDone} />
      <Button kind="ghost" label="Don't ask on this phone" disabled={busy} onPress={() => { const user = signedInUserId(); if (user) dontOffer(user); onDone(); }} />
      <Hint>Kept in a password manager, it also signs you in on your other devices that use that manager.</Hint>
    </Page>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.bg },
  body: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16, gap: 10 },
  state: { alignItems: "center", gap: 8, paddingTop: 20, paddingBottom: 16 },
  stateTitle: { ...type("heading", "heavy"), color: c.text, textAlign: "center" },
  stateText: { ...type("body"), color: c.textDim, textAlign: "center" },
  or: { flexDirection: "row", alignItems: "center", gap: 12 },
  line: { flex: 1, height: 1, backgroundColor: c.border },
  orText: { ...type("small"), color: c.textDim },
  code: { fontSize: 24, letterSpacing: 6, fontVariant: ["tabular-nums"] },
  words: { fontSize: 18, letterSpacing: 1.5 },
}));
