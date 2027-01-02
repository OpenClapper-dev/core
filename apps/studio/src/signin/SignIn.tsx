/**
 * Signing in (#749, #544, docs/features/accounts.md): the form with a passkey beside it, the step after the right password
 * (a code by e-mail or from an authenticator app, a recovery code, a passkey, or setting one up where the installation asks
 * for it), and after it the offer of a passkey for this device. Until the last of these pages is left the Studio does not
 * show: `boot()` (user.ts) reads who is signed in only then.
 */
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Banner, BootOr, BootText, BootTitle, Button, CodeInput, codeReady, FormField, Link, SignIn, TextInput } from "@openclapper/design";
import { inWords, SECOND_FACTOR, type AccountStatus } from "@openclapper/model";
import { addPasskey, ApiError, confirmStepApp, giveCode, newPasskeyOptions, passkeyOptions, renamePasskey, sendStepCode, signIn, signInWithPasskey, type SignedIn, type SignInAnswer, type SignInOptions, type SignInStep } from "../api";
import { envOf, useInstance } from "../instance";
import { main } from "../pages";
import { canOffer, canPasskey, createPasskey, dontOffer, forgetPasskey, NoPasskey, noPasskeyHere, notePasskey, passkeyHere, shouldOffer, askPasskey, type Credential } from "../passkey";
import { boot } from "../user";
import { AppQr, AppSecret, reasonOf, RecoveryCodes, secondsOf, useAppKey, wrongCode } from "./factorParts";
import { Limit, Page, refusal, useLeft, useOptions } from "./parts";
import { clock } from "./route";

const SUB = "Sign in to the Studio";
/** A link that turns to another page of the sign-in, which has no address. */
const To = ({ onClick, children }: { onClick: () => void; children: ComponentChildren }) => <Link role="button" href="#/" onClick={(e) => { e.preventDefault(); onClick(); }}>{children}</Link>;

/** What the right password, or a passkey, answers while the account is not active. */
type Refused = Exclude<AccountStatus, "active" | "unconfirmed">;
function NotActive({ status }: { status: Refused }) {
  if (status === "pending") return <Banner tone="info" icon="hourglass" title="Waiting for approval">An administrator has not decided on your account yet. A mail tells you when you can sign in.</Banner>;
  if (status === "rejected") return <Banner tone="danger" icon="ban" title="Registration declined">An administrator declined this account. You cannot sign in here.</Banner>;
  return <Banner tone="danger" icon="ban" title="This account is blocked">Ask whoever runs this installation.</Banner>;
}
const NONE = <Banner tone="info" icon="key" title="No passkey was used">Sign in with your password, or try the passkey again.</Banner>;
const GONE = <Banner tone="warning" icon="key" title="This passkey no longer works here">It was removed from your account. Sign in with your password; you can create a new one afterwards.</Banner>;
const REFUSED = <Banner tone="warning" icon="key" title="This passkey was not accepted">Sign in with your password, or try the passkey again.</Banner>;
const LONG = <Banner tone="warning" icon="clock" title="This sign-in took too long">Start again with your password.</Banner>;

/** Where one is between the form and the desktop. `by`: whether a passkey signed in, which needs no offer. */
type At = { page: "form"; notice?: ComponentChildren } | { page: "step"; step: SignInStep } | { page: "done"; is: SignedIn };

export function SignInPage() {
  const options = useOptions(), [at, setAt] = useState<At>({ page: "form" });
  const answered = (a: SignInAnswer) => setAt("step" in a ? { page: "step", step: a.step } : { page: "done", is: a });
  if (at.page === "done") return <After is={at.is} able={canPasskey(options?.passkeys)} />;
  if (at.page === "step") return <Step key={at.step.ask} step={at.step} options={options} onAnswer={answered} onBack={(notice) => setAt({ page: "form", notice })} />;
  return <Form options={options} notice={at.notice} onAnswer={answered} />;
}

// ---------- The form ----------

/** Signs in with the passkey the browser gives; what it says when that does not work. */
async function withPasskey(ask: () => Promise<Credential>, rpId: () => string): Promise<ComponentChildren> {
  let credential: Credential | undefined;
  try {
    credential = await ask();
    const { user } = await signInWithPasskey(credential);
    notePasskey(user.id);
    await boot();
    return null;
  } catch (e) {
    if (e instanceof NoPasskey) return e.why === "replaced" ? null : NONE;
    const status = e instanceof ApiError ? (e.body.status as Refused | undefined) : undefined, reason = reasonOf(e);
    if (status) return <NotActive status={status} />;
    if (reason === "passkey-gone") { forgetPasskey(rpId(), credential!.id); noPasskeyHere(); return GONE; }
    return reason === "passkey" ? REFUSED : refusal(e);
  }
}

function Form({ options, notice: first, onAnswer }: { options: SignInOptions | null; notice?: ComponentChildren; onAnswer: (a: SignInAnswer) => void }) {
  const instance = useInstance(), able = canPasskey(options?.passkeys);
  const [busy, setBusy] = useState<"password" | "passkey" | null>(null), [wrong, setWrong] = useState<string | null>(null), [notice, setNotice] = useState<ComponentChildren>(first);
  // While nothing else asks, the browser may list passkeys under the email field. Its challenge is renewed before it is too old.
  const offered = useRef<AbortController | null>(null), [round, setRound] = useState(0);
  useEffect(() => {
    if (!able || busy === "passkey") return;
    let over = false, rpId = "";
    const stop = new AbortController(), renew = main.setTimeout(() => setRound((n) => n + 1), (SECOND_FACTOR.challengeFor - 30) * 1000);
    offered.current = stop;
    void (async () => {
      if (!(await canOffer()) || over) return;
      const o = await passkeyOptions().catch(() => null);
      if (!o || over) return;
      rpId = o.rpId;
      const said = await withPasskey(() => askPasskey(o, { offer: true, signal: stop.signal }), () => rpId);
      if (!over && said && said !== NONE) { setNotice(said); setRound((n) => n + 1); }
    })();
    return () => { over = true; main.clearTimeout(renew); stop.abort(); };
  }, [able, busy === "passkey", round]);

  const submit = async (email: string, password: string) => {
    if (busy) return;
    setBusy("password"); setWrong(null); setNotice(null);
    try { onAnswer(await signIn(email.trim(), password)); } catch (e) {
      const { status, reason } = (e instanceof ApiError ? e.body : {}) as { status?: Refused; reason?: string };
      if (status) setNotice(<NotActive status={status} />);
      else if (reason) setNotice(refusal(e));
      else setWrong(e instanceof ApiError && e.status === 401 ? "Email or password is not right" : (e as Error).message);
    } finally { setBusy(null); }
  };
  const passkey = async () => {
    if (busy) return;
    setBusy("passkey"); setWrong(null); setNotice(null);
    offered.current?.abort();
    let rpId = "";
    setNotice(await withPasskey(async () => { const o = await passkeyOptions(); rpId = o.rpId; return askPasskey(o); }, () => rpId));
    setBusy(null);
  };
  const links = options && (options.registration || options.reset) ? <>{options.registration && <Link href="#/register">Create an account</Link>}{options.reset && <Link href="#/forgot">Forgot password?</Link>}</> : undefined;
  return <SignIn env={envOf(instance)} notice={notice} links={links} error={wrong ?? undefined} loading={busy === "password"} onSubmit={(v) => void submit(v.email, v.password)} passkey={able ? { first: passkeyHere(), loading: busy === "passkey", onUse: () => void passkey() } : undefined} />;
}

// ---------- The step after the right password ----------

interface StepProps { step: SignInStep; options: SignInOptions | null; onAnswer: (a: SignInAnswer) => void; onBack: (notice?: ComponentChildren) => void }
function Step(p: StepProps) {
  const [page, setPage] = useState<"step" | "recovery" | "none">("step"), { ask } = p.step;
  if (page === "recovery") return <Recovery {...p} onStep={() => setPage("step")} onNone={() => setPage("none")} />;
  if (page === "none") return <NoAccess mail={!!p.options?.reset} onStep={() => setPage("step")} onBack={() => p.onBack()} />;
  const links = <><To onClick={() => setPage("recovery")}>Use a recovery code</To><To onClick={() => setPage("none")}>{ask === "mail" ? "No access to this mail?" : ask === "app" ? "No access to the app?" : "No passkey at hand?"}</To></>;
  if (ask === "setup") return <MustSetUp {...p} />;
  return ask === "passkey" ? <NeedsPasskey {...p} links={links} /> : <CodeStep {...p} links={links} />;
}

function CodeStep({ step, onAnswer, onBack, links }: StepProps & { links: ComponentChildren }) {
  const mail = step.ask === "mail", [code, setCode] = useState(""), [wrong, setWrong] = useState<string | null>(null), [busy, setBusy] = useState<"code" | "send" | null>(null);
  const [left, setLeft] = useLeft(step.wait ?? 0), [state, setState] = useState<"tries" | "expired" | "spent" | "unsent" | { limit: number } | null>(step.spent ? "spent" : step.unsent ? "unsent" : null), [spent, setSpent] = useState(step.spent ?? 0);
  const limited = state !== null && typeof state === "object", dead = state === "tries" || state === "expired";
  // No code is on its way: there is nothing to type yet.
  const none = state === "unsent" || (state === "spent" && step.spent !== undefined), shut = dead || limited || none;
  const submit = async () => {
    if (busy || shut || !codeReady(code)) return;
    setBusy("code"); setWrong(null);
    try { onAnswer(await giveCode({ code })); } catch (e) {
      const reason = reasonOf(e);
      if (reason === "gone") onBack(LONG);
      else if (reason === "limit") setState({ limit: secondsOf(e) });
      else if (reason === "tries" || reason === "expired") setState(reason);
      else setWrong(wrongCode(e, mail ? "mail" : "app"));
    } finally { setBusy(null); }
  };
  const send = async () => {
    if (busy) return;
    setBusy("send"); setWrong(null);
    try { setLeft((await sendStepCode()).wait); setState(null); setCode(""); } catch (e) {
      const reason = reasonOf(e);
      if (reason === "gone") onBack(LONG);
      else if (reason === "spent") { setSpent(secondsOf(e)); setState("spent"); }
      else if (reason === "unsent") setState("unsent");
      else setWrong((e as Error).message);
    } finally { setBusy(null); }
  };
  const notice = state === "tries" ? <Banner tone="danger" title="Too many wrong codes">This code no longer works. Send a new one.</Banner>
    : state === "expired" ? <Banner tone="warning" icon="clock" title="This code is too old">A code works for 10 minutes.</Banner>
    : state === "spent" ? <Banner tone="warning" title="No more codes by mail for now">Try again {inWords(spent)}, or use a recovery code.</Banner>
    : state === "unsent" ? <Banner tone="danger" title="The mail was not sent">The installation could not send it. Try again, or use a recovery code.</Banner>
    : limited ? <Limit seconds={state.limit} /> : undefined;
  return (
    <Page sub={SUB} notice={notice} onSubmit={() => void submit()} links={links}>
      {mail
        ? <><BootTitle icon="mail">Enter the code from your mail</BootTitle>{state !== "spent" && state !== "unsent" && <BootText>We sent a code to <strong>{step.to}</strong>. It works for 10 minutes.</BootText>}</>
        : <><BootTitle icon="mobile">Enter the code from your authenticator app</BootTitle><BootText>The app shows a new code for OpenClapper every 30 seconds.</BootText></>}
      <FormField label="Code" htmlFor="oc-in-code" error={wrong ?? undefined}><CodeInput id="oc-in-code" autoFocus value={code} invalid={!!wrong} disabled={shut || busy === "code"} onValue={(v) => { setCode(v); setWrong(null); }} /></FormField>
      {dead
        ? <Button variant="primary" icon="send" loading={busy === "send"} disabled={left > 0} onClick={() => void send()}>{left > 0 ? `Send a new code in ${clock(left)}` : "Send a new code"}</Button>
        : <Button variant="primary" type="submit" loading={busy === "code"} disabled={shut || !codeReady(code)}>Sign in</Button>}
      {mail && !dead && <Button icon="send" loading={busy === "send"} disabled={left > 0 || state === "spent" || limited} onClick={() => void send()}>{left > 0 ? `Send again in ${clock(left)}` : "Send again"}</Button>}
    </Page>
  );
}

function Recovery({ step, onAnswer, onBack, onStep, onNone }: StepProps & { onStep: () => void; onNone: () => void }) {
  const [code, setCode] = useState(""), [wrong, setWrong] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const submit = async () => {
    if (busy || !codeReady(code, true)) return;
    setBusy(true); setWrong(null);
    try { onAnswer(await giveCode({ recovery: code })); } catch (e) { if (reasonOf(e) === "gone") onBack(LONG); else setWrong(wrongCode(e, "recovery")); } finally { setBusy(false); }
  };
  return (
    <Page sub={SUB} onSubmit={() => void submit()} links={<><To onClick={onStep}>{step.ask === "passkey" ? "Back to the passkey" : "Back to the code"}</To><To onClick={onNone}>No recovery code either?</To></>}>
      <BootTitle icon="key">Use a recovery code</BootTitle>
      <BootText>One of the codes you kept when you made them. Each works once.</BootText>
      <FormField label="Recovery code" htmlFor="oc-in-rec" error={wrong ?? undefined}><CodeInput id="oc-in-rec" words autoFocus value={code} invalid={!!wrong} disabled={busy} onValue={(v) => { setCode(v); setWrong(null); }} /></FormField>
      <Button variant="primary" type="submit" loading={busy} disabled={!codeReady(code, true)}>Sign in</Button>
    </Page>
  );
}

/** Nothing else lets one in. `mail`: whether the installation sends any. */
const NoAccess = ({ mail, onStep, onBack }: { mail: boolean; onStep: () => void; onBack: () => void }) => (
  <Page links={<><To onClick={onStep}>Back</To><To onClick={onBack}>Sign in</To></>}>
    <BootTitle icon="lock">No way to get a code?</BootTitle>
    <BootText>Ask an administrator of this installation to reset your second factor.</BootText>
    <BootText>{mail ? "After that you sign in with your password and a code by e-mail, and set up the rest again." : "After that you sign in with your password, and set it up again."} Your files stay as they are.</BootText>
  </Page>
);

/** Where the installation asks for an authenticator app or a passkey, and the account has a passkey and no app: a code by mail does not count. */
function NeedsPasskey({ options, links, onBack }: StepProps & { links: ComponentChildren }) {
  const able = canPasskey(options?.passkeys), [busy, setBusy] = useState(false), [notice, setNotice] = useState<ComponentChildren>(null);
  const use = async () => {
    setBusy(true); setNotice(null);
    let rpId = "";
    const said = await withPasskey(async () => { const o = await passkeyOptions(); rpId = o.rpId; return askPasskey(o); }, () => rpId);
    setNotice(said === NONE ? <Banner tone="info" icon="key" title="No passkey was used">Try again, or use a recovery code.</Banner> : said); setBusy(false);
  };
  return (
    <Page sub={SUB} notice={notice} links={links}>
      <BootTitle icon="key">Use your passkey</BootTitle>
      <BootText>This installation asks for more than a password here. Your browser can also take the passkey from your phone.</BootText>
      {able ? <Button variant="primary" icon="key" loading={busy} onClick={() => void use()}>Sign in with a passkey</Button> : <Button onClick={() => onBack()}>Back</Button>}
    </Page>
  );
}

/** The installation requires a second factor, and the account has none that counts: an authenticator app, or a passkey, before the desktop opens. */
function MustSetUp({ options, onAnswer, onBack }: StepProps) {
  const { app, error } = useAppKey("step"), [code, setCode] = useState(""), [wrong, setWrong] = useState<string | null>(null), [busy, setBusy] = useState<"app" | "passkey" | null>(null), [notice, setNotice] = useState<ComponentChildren>(null);
  const none = reasonOf(error) === "off";
  useEffect(() => { if (reasonOf(error) === "gone") onBack(LONG); }, [error]);
  const submit = async () => {
    if (busy || !codeReady(code)) return;
    setBusy("app"); setWrong(null);
    try { onAnswer(await confirmStepApp(code)); } catch (e) { if (reasonOf(e) === "gone" || reasonOf(e) === "expired") onBack(LONG); else setWrong(wrongCode(e, "app")); } finally { setBusy(null); }
  };
  const passkey = async () => {
    if (busy) return;
    setBusy("passkey"); setNotice(null);
    try { const is = await addPasskey<SignedIn>("step/passkey", await createPasskey(await newPasskeyOptions("step/passkey"))); notePasskey(is.user.id); onAnswer(is); } catch (e) {
      if (reasonOf(e) === "gone") onBack(LONG); else setNotice(e instanceof NoPasskey ? <Banner tone="warning" title="No passkey was created">The browser's dialog was closed or did not finish.</Banner> : refusal(e));
    } finally { setBusy(null); }
  };
  const key = canPasskey(options?.passkeys) && <Button variant={none ? "primary" : "secondary"} icon="key" loading={busy === "passkey"} onClick={() => void passkey()}>{none ? "Create a passkey" : "Create a passkey instead"}</Button>;
  return (
    <Page sub={SUB} notice={notice ?? (error && !none && reasonOf(error) !== "gone" ? refusal(error) : undefined)} onSubmit={() => void submit()} links={<To onClick={() => onBack()}>Sign in as someone else</To>}>
      <BootTitle icon="lock">Set up a second factor</BootTitle>
      {none ? <BootText>This installation requires one.{!key && " Ask an administrator: it cannot be set up here."}</BootText> : (
        <>
          <BootText>This installation requires one. Scan this with an authenticator app, then enter the code it shows.</BootText>
          <div className="st-qr"><AppQr app={app} /></div>
          <AppSecret app={app} />
          <FormField label="Code from the app" htmlFor="oc-in-app" error={wrong ?? undefined}><CodeInput id="oc-in-app" value={code} invalid={!!wrong} disabled={!app || busy === "app"} onValue={(v) => { setCode(v); setWrong(null); }} /></FormField>
          <Button variant="primary" type="submit" loading={busy === "app"} disabled={!app || !codeReady(code)}>Turn on and sign in</Button>
        </>
      )}
      {key && <>{!none && <BootOr />}{key}</>}
    </Page>
  );
}

// ---------- Signed in, before the desktop ----------

/** What is said once: recovery codes that were made, a recovery code that is used up; then the offer of a passkey, where this browser can keep one and has none of the account. */
function After({ is, able }: { is: SignedIn; able: boolean }) {
  const [seen, setSeen] = useState(false), [kept, setKept] = useState(false), offer = able && !is.passkey && shouldOffer(is.user.id), done = !seen && (is.recovery || is.recovery_left !== undefined) ? "first" : offer ? "offer" : "desktop";
  useEffect(() => { if (done === "desktop") void boot(); }, [done]);
  if (done === "desktop") return <Page />;
  if (done === "offer") return <Offer user={is.user.id} />;
  if (is.recovery) return <Page wide><BootTitle icon="key">Your recovery codes</BootTitle><RecoveryCodes codes={is.recovery} kept={kept} onKept={setKept} /><Button variant="primary" disabled={!kept} onClick={() => setSeen(true)}>Continue</Button></Page>;
  const left = is.recovery_left!;
  return (
    <Page>
      <BootTitle icon="success">You are signed in</BootTitle>
      <BootText>That recovery code is used up. <strong>{left} {left === 1 ? "is" : "are"} left.</strong></BootText>
      <BootText>Lost your authenticator app? Set it up again in Settings › Security.</BootText>
      <Button variant="primary" onClick={() => setSeen(true)}>Continue</Button>
      <Button icon="lock" onClick={() => { main.location.hash = "#/settings/security"; void boot(); }}>Open Security</Button>
    </Page>
  );
}

function Offer({ user }: { user: string }) {
  const [made, setMade] = useState<{ id: string; name: string } | null>(null), [name, setName] = useState(""), [busy, setBusy] = useState(false), [notice, setNotice] = useState<ComponentChildren>(null);
  const create = async () => {
    if (busy) return;
    setBusy(true); setNotice(null);
    try { const { passkey } = await addPasskey("passkeys", await createPasskey(await newPasskeyOptions("passkeys"))); notePasskey(user); setName(passkey.name); setMade(passkey); } catch (e) {
      // This device has one of the account already: nothing to make, and its button may stand first.
      if (e instanceof NoPasskey && e.why === "there") { notePasskey(user); void boot(); return; }
      setNotice(e instanceof NoPasskey ? <Banner tone="warning" title="No passkey was created">The browser's dialog was closed or did not finish. You are signed in all the same.</Banner> : refusal(e));
    } finally { setBusy(false); }
  };
  const on = async () => {
    if (busy) return;
    setBusy(true);
    // A name that was not saved is no reason to keep anybody here: it is renamed in Settings.
    if (made && name.trim() && name.trim() !== made.name) await renamePasskey(made.id, name.trim()).catch(() => {});
    void boot();
  };
  if (made) return (
    <Page onSubmit={() => void on()}>
      <BootTitle icon="success">This device has a passkey</BootTitle>
      <BootText>From now on choose “Sign in with a passkey” here.</BootText>
      <FormField label="Name" htmlFor="oc-pk-name" hint="As it is listed in Settings › Security."><TextInput id="oc-pk-name" maxLength={SECOND_FACTOR.passkeyName} value={name} onInput={(e) => setName(e.currentTarget.value)} /></FormField>
      <Button variant="primary" type="submit" loading={busy}>Continue</Button>
    </Page>
  );
  return (
    <Page notice={notice} links={<To onClick={() => { dontOffer(user); void boot(); }}>Don't ask on this device</To>}>
      <BootTitle icon="key">Is this device yours?</BootTitle>
      <BootText>Create a passkey, and from now on this device signs you in with its screen lock or fingerprint: no password, no code.</BootText>
      <BootText>Not on a device you share or borrow.</BootText>
      <Button variant="primary" icon="key" loading={busy} onClick={() => void create()}>{notice ? "Try again" : "Create a passkey"}</Button>
      <Button disabled={busy} onClick={() => void boot()}>Not now</Button>
      <BootText fine>Your browser asks where to keep it. Kept in a password manager, it also signs you in on your other devices that use that manager.</BootText>
    </Page>
  );
}
