/**
 * The pages before one is signed in (#749, docs/features/accounts.md): signing in with what it answers while an account
 * is not active, registering, "Check your mail", what the link of a mail opens, and a new password. The server's answers
 * never say whether an address has an account, and neither do these pages.
 */
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Banner, BootPanel, BootText, BootTitle, Button, FormField, Link, NewPassword, newPasswordReady, SignIn, Spinner, TextInput, type BootPanelProps } from "@openclapper/design";
import { emailProblem, MAX_NAME, nameProblem, type AccountStatus } from "@openclapper/model";
import { ApiError, checkReset, confirmEmail, fetchSignInOptions, forgotPassword, register, resetPassword, sendAgain, type Confirmed, type SignInOptions } from "../api";
import { envOf, useInstance } from "../instance";
import { main } from "../pages";
import { boot, signIn } from "../user";
import { clock, inWords, type Entry } from "./route";
import { Turnstile } from "./Turnstile";

const Page = (p: BootPanelProps) => <BootPanel env={envOf(useInstance())} {...p} />;
/** Leaves for another of these pages; said also where the address is that already, since a used link gave up its own. */
const go = (hash: string) => { if (main.location.hash === hash) main.dispatchEvent(new HashChangeEvent("hashchange")); else main.location.hash = hash; };
const ToSignIn = () => <Link href="#/" onClick={(e) => { e.preventDefault(); go("#/"); }}>Sign in</Link>;
/** Takes the token of a link out of the address, once it was used. */
const forgetToken = () => main.history.replaceState(main.history.state, "", `${main.location.pathname}${main.location.search}#/`);

/** What this installation offers here; null while it is asked, nothing of it when it cannot be. */
function useOptions(): SignInOptions | null {
  const [o, set] = useState<SignInOptions | null>(null);
  useEffect(() => { fetchSignInOptions().then(set, () => set({ registration: false, reset: false, turnstile: null, privacy: null })); }, []);
  return o;
}

const Limit = ({ seconds }: { seconds: number }) => <Banner tone="danger" title="Too many tries">Try again {inWords(seconds)}.</Banner>;
const Spent = () => <Banner tone="warning" title="No more mails to this address today">Look in the spam folder, or try again tomorrow.</Banner>;
/** What a refusal of the public routes says above the form (docs/api.md); a text that is not one of theirs as it is. */
function refusal(e: unknown): ComponentChildren {
  const b = e instanceof ApiError ? e.body : {}, seconds = typeof b.retry_after === "number" ? b.retry_after : 60;
  if (b.reason === "limit" || b.reason === "wait") return <Limit seconds={seconds} />;
  if (b.reason === "spent") return <Spent />;
  if (b.reason === "person") return <Banner tone="warning" title="Could not check that you are a person">Reload the page and try again.</Banner>;
  if (b.reason === "closed") return <Banner tone="warning" icon="hourglass" title="Registration is closed for the moment">Too many people wait for approval. Try again in a few days.</Banner>;
  return <Banner tone="danger" title="That did not work">{(e as Error).message}</Banner>;
}

/** The seconds left of a wait, counted down by the clock, so that a page in the background is right when one comes back. */
function useLeft(wait: number): [number, (seconds: number) => void] {
  const [until, setUntil] = useState(() => Date.now() + wait * 1000), [, tick] = useState(0), left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
  useEffect(() => { if (left <= 0) return; const t = main.setTimeout(() => tick((n) => n + 1), 1000); return () => main.clearTimeout(t); });
  return [left, (seconds) => setUntil(Date.now() + seconds * 1000)];
}

interface Sent { what: "confirm" | "reset"; email: string; again: string; wait: number }
/** After a form, the same for an address that is new and one that is known. */
function CheckMail({ sent: { what, email, again, wait }, other }: { sent: Sent; other: () => void }) {
  const [left, setLeft] = useLeft(wait), [notice, setNotice] = useState<ComponentChildren>(null), [spent, setSpent] = useState(false), [busy, setBusy] = useState(false);
  const send = async () => {
    if (busy) return;
    setBusy(true); setNotice(null);
    try { setLeft((await sendAgain(again)).wait); } catch (e) {
      const b = e instanceof ApiError ? e.body : {};
      if (b.reason === "wait") setLeft(Number(b.retry_after));
      else if (b.reason === "spent") setSpent(true);
      else if (b.reason === "gone") other();
      else setNotice(refusal(e));
    } finally { setBusy(false); }
  };
  return (
    <Page notice={notice} links={<>{what === "confirm" && <Link role="button" href="#/register" onClick={(e) => { e.preventDefault(); other(); }}>Use another address</Link>}<ToSignIn /></>}>
      <BootTitle icon="mail">Check your mail</BootTitle>
      {what === "confirm"
        ? <BootText>We sent a mail to <strong>{email}</strong>. Open the link in it to confirm your address. It works for 24 hours.</BootText>
        : <BootText>If <strong>{email}</strong> has an account here, a mail with a link to set a new password is on its way. It works for 1 hour.</BootText>}
      {spent ? <Spent /> : <Button icon="send" disabled={left > 0} loading={busy} onClick={() => void send()}>{left > 0 ? `Send again in ${clock(left)}` : "Send again"}</Button>}
    </Page>
  );
}

// ---------- Signing in ----------

/** What the right password answers while the account is not active. */
function NotActive({ status, email, resend }: { status: Exclude<AccountStatus, "active">; email: string; resend?: () => void }) {
  if (status === "unconfirmed") return <Banner tone="warning" title="Confirm your email first">The link in the mail we sent to {email} does that.{resend && <div style={{ marginTop: "var(--space-4)" }}><Button size="sm" icon="send" onClick={resend}>Send the link again</Button></div>}</Banner>;
  if (status === "pending") return <Banner tone="info" icon="hourglass" title="Waiting for approval">An administrator has not decided on your account yet. A mail tells you when you can sign in.</Banner>;
  if (status === "rejected") return <Banner tone="danger" icon="ban" title="Registration declined">An administrator declined this account. You cannot sign in here.</Banner>;
  return <Banner tone="danger" icon="ban" title="This account is blocked">Ask whoever runs this installation.</Banner>;
}

export function SignInPage() {
  const options = useOptions(), instance = useInstance();
  const [busy, setBusy] = useState(false), [wrong, setWrong] = useState<string | null>(null), [notice, setNotice] = useState<ComponentChildren>(null), [sent, setSent] = useState<Sent | null>(null);
  // "Sign in" on "Check your mail" leads to this same page.
  useEffect(() => { const back = () => setSent(null); main.addEventListener("hashchange", back); return () => main.removeEventListener("hashchange", back); }, []);
  if (sent) return <CheckMail sent={sent} other={() => go("#/register")} />;
  const submit = async (typed: string, password: string) => {
    const email = typed.trim();
    if (busy) return;
    setBusy(true); setWrong(null); setNotice(null);
    try { await signIn(email, password); } catch (e) {
      const { status, again } = (e instanceof ApiError ? e.body : {}) as { status?: Exclude<AccountStatus, "active">; again?: string };
      const resend = async (token: string) => {
        try { setSent({ what: "confirm", email, again: token, wait: (await sendAgain(token)).wait }); } catch (x) {
          // One went out within the last minute: the page that counts down says it better than a refusal.
          if (x instanceof ApiError && x.body.reason === "wait") setSent({ what: "confirm", email, again: token, wait: Number(x.body.retry_after) }); else setNotice(refusal(x));
        }
      };
      if (status) setNotice(<NotActive status={status} email={email} resend={again ? () => void resend(again) : undefined} />);
      else setWrong(e instanceof ApiError && e.status === 401 ? "Email or password is not right" : (e as Error).message);
    } finally { setBusy(false); }
  };
  const links = options && (options.registration || options.reset) ? <>{options.registration && <Link href="#/register">Create an account</Link>}{options.reset && <Link href="#/forgot">Forgot password?</Link>}</> : undefined;
  return <SignIn env={envOf(instance)} notice={notice} links={links} error={wrong ?? undefined} loading={busy} onSubmit={(v) => void submit(v.email, v.password)} />;
}

// ---------- Registering ----------

function Register() {
  const options = useOptions();
  const [email, setEmail] = useState(""), [name, setName] = useState(""), [pw, setPw] = useState(""), [again, setAgain] = useState("");
  const [wrong, setWrong] = useState<{ email?: string; name?: string; password?: string }>({}), [notice, setNotice] = useState<ComponentChildren>(null);
  const [person, setPerson] = useState<string | null>(null), [round, setRound] = useState(0), [busy, setBusy] = useState(false), [sent, setSent] = useState<Sent | null>(null);
  if (!options) return <Page><Spinner /></Page>;
  if (!options.registration) return <Page links={<ToSignIn />}><BootTitle icon="lock">No sign-up here</BootTitle><BootText>An administrator of this installation makes accounts.</BootText></Page>;
  if (sent) return <CheckMail sent={sent} other={() => { setSent(null); setPw(""); setAgain(""); }} />;
  const ready = !!email.trim() && !!name.trim() && newPasswordReady(pw, again) && (!options.turnstile || person !== null);
  const submit = async () => {
    const at = { email: email.trim(), name: name.trim() }, bad = { email: emailProblem(at.email) ?? undefined, name: nameProblem(at.name) ?? undefined };
    setWrong(bad);
    if (!ready || busy || bad.email || bad.name) return;
    setBusy(true); setNotice(null);
    try { setSent({ what: "confirm", email: at.email, ...(await register({ ...at, password: pw, turnstile: person })) }); } catch (e) {
      const b = e instanceof ApiError ? e.body : {};
      if (b.reason === "field") setWrong({ [String(b.field)]: String(b.error) }); else setNotice(refusal(e));
    } finally { setBusy(false); setPerson(null); setRound((n) => n + 1); }
  };
  return (
    <Page sub="Create an account" wide notice={notice} onSubmit={() => void submit()} links={<><span>Have an account?</span><ToSignIn /></>}>
      <FormField label="Email" htmlFor="oc-up-email" error={wrong.email}><TextInput id="oc-up-email" type="email" autoComplete="username" invalid={!!wrong.email} value={email} disabled={busy} onInput={(e) => { setEmail(e.currentTarget.value); setWrong({ ...wrong, email: undefined }); }} /></FormField>
      <FormField label="Name" htmlFor="oc-up-name" hint="How others see you in projects." error={wrong.name}><TextInput id="oc-up-name" autoComplete="name" maxLength={MAX_NAME} invalid={!!wrong.name} value={name} disabled={busy} onInput={(e) => { setName(e.currentTarget.value); setWrong({ ...wrong, name: undefined }); }} /></FormField>
      <NewPassword id="oc-up-pw" label="Password" value={pw} again={again} error={wrong.password} disabled={busy} onValue={(v) => { setPw(v); setWrong({ ...wrong, password: undefined }); }} onAgain={setAgain} />
      {options.turnstile && <Turnstile key={round} siteKey={options.turnstile} action="register" onToken={setPerson} />}
      <BootText>An administrator gives access. You can sign in once they have approved your account.</BootText>
      <Button variant="primary" type="submit" loading={busy} disabled={!ready}>Create account</Button>
      <BootText fine>OpenClapper keeps your email and your name, and your password in a form nobody can read. Not confirmed within 7 days, all three are deleted.{options.privacy && <> <Link href={options.privacy} external>Privacy</Link></>}</BootText>
    </Page>
  );
}

/** What the link of the confirmation mail opens: it confirms by itself. */
function Confirm({ token }: { token: string }) {
  const [is, setIs] = useState<Confirmed | null>(null), [notice, setNotice] = useState<ComponentChildren>(null), [sent, setSent] = useState<Sent | null>(null), [round, setRound] = useState(0);
  useEffect(() => { confirmEmail(token).then((r) => { setIs(r); forgetToken(); }, (e) => setNotice(refusal(e))); }, [token, round]);
  if (sent) return <CheckMail sent={sent} other={() => go("#/register")} />;
  if (!is) return notice ? <Page notice={notice} links={<ToSignIn />}><Button onClick={() => { setNotice(null); setRound((n) => n + 1); }}>Try again</Button></Page> : <Page><Spinner /></Page>;
  if (is.state === "confirmed") return <Page><BootTitle icon="success">Your email is confirmed</BootTitle><BootText>An administrator now decides on your account. A mail to <strong>{is.email}</strong> tells you when you can sign in, in the Studio and in the phone app.</BootText><BootText>You can close this page.</BootText></Page>;
  if (is.state === "used") return <Page links={<ToSignIn />}><BootTitle icon="success">Your email is confirmed already</BootTitle><BootText>This link was used before. If an administrator has approved your account, you can sign in; else a mail tells you when.</BootText></Page>;
  if (is.state === "unknown") return <Page links={<><Link href="#/register">Create an account</Link><ToSignIn /></>}><BootTitle icon="warning">This link does not work</BootTitle><BootText>It is incomplete, a newer registration replaced it, or the registration was deleted because it was not confirmed within 7 days.</BootText></Page>;
  const { email, again } = is;
  const renew = async () => { try { setSent({ what: "confirm", email, again, wait: (await sendAgain(again)).wait }); } catch (e) { setNotice(refusal(e)); } };
  return <Page notice={notice} links={<ToSignIn />}><BootTitle icon="clock">This link is too old</BootTitle><BootText>A link to confirm an address works for 24 hours.</BootText><Button variant="primary" icon="send" onClick={() => void renew()}>Send a new link</Button></Page>;
}

// ---------- A new password ----------

function Forgot() {
  const options = useOptions();
  const [email, setEmail] = useState(""), [wrong, setWrong] = useState<string | null>(null), [notice, setNotice] = useState<ComponentChildren>(null);
  const [person, setPerson] = useState<string | null>(null), [round, setRound] = useState(0), [busy, setBusy] = useState(false), [sent, setSent] = useState<Sent | null>(null);
  if (!options) return <Page><Spinner /></Page>;
  if (!options.reset) return <Page links={<ToSignIn />}><BootTitle icon="lock">No new password by mail</BootTitle><BootText>This installation sends no mail. An administrator can give you a new password.</BootText></Page>;
  if (sent) return <CheckMail sent={sent} other={() => setSent(null)} />;
  const ready = !!email.trim() && (!options.turnstile || person !== null);
  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true); setNotice(null); setWrong(null);
    try { setSent({ what: "reset", email: email.trim(), ...(await forgotPassword(email.trim(), person)) }); } catch (e) {
      if (e instanceof ApiError && e.body.reason === "field") setWrong(e.message); else setNotice(refusal(e));
    } finally { setBusy(false); setPerson(null); setRound((n) => n + 1); }
  };
  return (
    <Page sub="Set a new password" wide={!!options.turnstile} notice={notice} onSubmit={() => void submit()} links={<ToSignIn />}>
      <FormField label="Email" htmlFor="oc-fg-email" hint="We send a link to it." error={wrong ?? undefined}><TextInput id="oc-fg-email" type="email" autoComplete="username" invalid={!!wrong} value={email} disabled={busy} onInput={(e) => { setEmail(e.currentTarget.value); setWrong(null); }} /></FormField>
      {options.turnstile && <Turnstile key={round} siteKey={options.turnstile} action="forgot" onToken={setPerson} />}
      <Button variant="primary" type="submit" icon="send" loading={busy} disabled={!ready}>Send the link</Button>
    </Page>
  );
}

/** What the link of that mail opens. */
function Reset({ token }: { token: string }) {
  const [is, setIs] = useState<{ email: string } | "gone" | "done" | null>(null), [pw, setPw] = useState(""), [again, setAgain] = useState("");
  const [wrong, setWrong] = useState<string | null>(null), [notice, setNotice] = useState<ComponentChildren>(null), [busy, setBusy] = useState(false), [round, setRound] = useState(0);
  const gone = (e: unknown) => e instanceof ApiError && e.status === 410;
  useEffect(() => { checkReset(token).then(setIs, (e) => { if (gone(e)) setIs("gone"); else setNotice(refusal(e)); }); }, [token, round]);
  if (is === "gone") return <Page links={<ToSignIn />}><BootTitle icon="clock">This link does not work any more</BootTitle><BootText>A link to set a new password works once, for 1 hour.</BootText><Button variant="primary" icon="send" onClick={() => go("#/forgot")}>Send a new link</Button></Page>;
  if (is === "done") return <Page><BootTitle icon="success">Your password is changed</BootTitle><BootText>Sign in with the new one, also on your phone.</BootText><Button variant="primary" icon="login" onClick={() => go("#/")}>Sign in</Button></Page>;
  if (!is) return notice ? <Page notice={notice} links={<ToSignIn />}><Button onClick={() => { setNotice(null); setRound((n) => n + 1); }}>Try again</Button></Page> : <Page><Spinner /></Page>;
  const submit = async () => {
    if (busy || !newPasswordReady(pw, again)) return;
    setBusy(true); setNotice(null);
    try {
      await resetPassword(token, pw);
      // A session of this browser may have ended with it: who is signed in is asked again.
      void boot();
      setIs("done");
    } catch (e) { if (gone(e)) setIs("gone"); else if (e instanceof ApiError && e.body.reason === "field") setWrong(e.message); else setNotice(refusal(e)); } finally { setBusy(false); }
  };
  return (
    <Page sub={<>Set a new password for {is.email}</>} notice={notice} onSubmit={() => void submit()}>
      <input type="text" autoComplete="username" value={is.email} readOnly hidden />
      <NewPassword id="oc-rs-pw" value={pw} again={again} error={wrong ?? undefined} disabled={busy} onValue={(v) => { setPw(v); setWrong(null); }} onAgain={setAgain} />
      <BootText>Every phone and browser signed in to your account is signed out.</BootText>
      <Button variant="primary" type="submit" loading={busy} disabled={!newPasswordReady(pw, again)}>Set password</Button>
    </Page>
  );
}

/** The page an address names (route.ts). */
export function EntryPage({ entry }: { entry: Entry }) {
  if (entry.page === "register") return <Register />;
  if (entry.page === "forgot") return <Forgot />;
  return entry.page === "confirm" ? <Confirm key={entry.token} token={entry.token} /> : <Reset key={entry.token} token={entry.token} />;
}
