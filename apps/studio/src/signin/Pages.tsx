/**
 * The pages before one is signed in (#749, docs/features/accounts.md), but signing in itself (SignIn.tsx): registering, "Check your mail", what the link of a mail opens, and a new password. The server's answers
 * never say whether an address has an account, and neither do these pages.
 */
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { BootText, BootTitle, Button, FormField, Link, NewPassword, newPasswordReady, Spinner, TextInput } from "@openclapper/design";
import { emailProblem, MAX_NAME, nameProblem } from "@openclapper/model";
import { ApiError, checkConfirm, checkOpen, checkReset, confirmEmail, forgotPassword, openWith, register, resetPassword, sendAgain, type ConfirmLink } from "../api";
import { main } from "../pages";
import { boot } from "../user";
import { forgetToken, go, Page, refusal, Spent, ToSignIn, useLeft, useOptions } from "./parts";
import { clock, type Entry } from "./route";
import { Turnstile } from "./Turnstile";

interface Sent { what: "confirm" | "reset"; email: string; again: string; wait: number }
/** After a form, the same for an address that is new and one that is known. `other`: to the form again, where the installation has it. */
function CheckMail({ sent: { what, email, again, wait }, other }: { sent: Sent; other?: () => void }) {
  const [left, setLeft] = useLeft(wait), [notice, setNotice] = useState<ComponentChildren>(null), [spent, setSpent] = useState(false), [busy, setBusy] = useState(false);
  const send = async () => {
    if (busy) return;
    setBusy(true); setNotice(null);
    try { setLeft((await sendAgain(again)).wait); } catch (e) {
      const b = e instanceof ApiError ? e.body : {};
      if (b.reason === "wait") setLeft(Number(b.retry_after));
      else if (b.reason === "spent") setSpent(true);
      else if (b.reason === "gone") (other ?? (() => go("#/")))();
      else setNotice(refusal(e));
    } finally { setBusy(false); }
  };
  return (
    <Page notice={notice} links={<>{what === "confirm" && other && <Link role="button" href="#/register" onClick={(e) => { e.preventDefault(); other(); }}>Use another address</Link>}<ToSignIn /></>}>
      <BootTitle icon="mail">Check your mail</BootTitle>
      {what === "confirm"
        ? <BootText>We sent a mail to <strong>{email}</strong>. Open the link in it to confirm your address and set your password. It works for 24 hours.</BootText>
        : <BootText>If <strong>{email}</strong> has an account here, a mail with a link to set a new password is on its way. It works for 1 hour.</BootText>}
      {spent ? <Spent /> : <Button icon="send" disabled={left > 0} loading={busy} onClick={() => void send()}>{left > 0 ? `Send again in ${clock(left)}` : "Send again"}</Button>}
    </Page>
  );
}

// ---------- Registering ----------

function Register() {
  const options = useOptions();
  const [email, setEmail] = useState(""), [name, setName] = useState("");
  const [wrong, setWrong] = useState<{ email?: string; name?: string }>({}), [notice, setNotice] = useState<ComponentChildren>(null);
  const [person, setPerson] = useState<string | null>(null), [round, setRound] = useState(0), [busy, setBusy] = useState(false), [sent, setSent] = useState<Sent | null>(null);
  if (!options) return <Page><Spinner /></Page>;
  if (!options.registration) return <Page links={<ToSignIn />}><BootTitle icon="lock">No sign-up here</BootTitle><BootText>An administrator of this installation makes accounts.</BootText></Page>;
  if (sent) return <CheckMail sent={sent} other={() => setSent(null)} />;
  const ready = !!email.trim() && !!name.trim() && (!options.turnstile || person !== null);
  const submit = async () => {
    const at = { email: email.trim(), name: name.trim() }, bad = { email: emailProblem(at.email) ?? undefined, name: nameProblem(at.name) ?? undefined };
    setWrong(bad);
    if (!ready || busy || bad.email || bad.name) return;
    setBusy(true); setNotice(null);
    try { setSent({ what: "confirm", email: at.email, ...(await register({ ...at, turnstile: person })) }); } catch (e) {
      const b = e instanceof ApiError ? e.body : {};
      if (b.reason === "field") setWrong({ [String(b.field)]: String(b.error) }); else setNotice(refusal(e));
    } finally { setBusy(false); setPerson(null); setRound((n) => n + 1); }
  };
  return (
    <Page sub="Create an account" wide notice={notice} onSubmit={() => void submit()} links={<><span>Have an account?</span><ToSignIn /></>}>
      <FormField label="Email" htmlFor="oc-up-email" error={wrong.email}><TextInput id="oc-up-email" type="email" autoComplete="username" invalid={!!wrong.email} value={email} disabled={busy} onInput={(e) => { setEmail(e.currentTarget.value); setWrong({ ...wrong, email: undefined }); }} /></FormField>
      <FormField label="Name" htmlFor="oc-up-name" hint="How others see you in projects." error={wrong.name}><TextInput id="oc-up-name" autoComplete="name" maxLength={MAX_NAME} invalid={!!wrong.name} value={name} disabled={busy} onInput={(e) => { setName(e.currentTarget.value); setWrong({ ...wrong, name: undefined }); }} /></FormField>
      {options.turnstile && <Turnstile key={round} siteKey={options.turnstile} action="register" onToken={setPerson} />}
      <BootText>We send you a mail with a link to set your password. Then an administrator gives access: you can sign in once they have approved your account.</BootText>
      <Button variant="primary" type="submit" loading={busy} disabled={!ready}>Create account</Button>
      <BootText fine>OpenClapper keeps your email and your name, and the password you set later in a form nobody can read. Not confirmed within 7 days, all of it is deleted.{options.privacy && <> <Link href={options.privacy} external>Privacy</Link></>}</BootText>
    </Page>
  );
}

/**
 * What the link of the confirmation mail opens: the password is set here, by who reads the address's mail, and that
 * confirms the address. Opening the page changes nothing, so a mail scanner that does confirms nothing.
 */
function Confirm({ token }: { token: string }) {
  const options = useOptions();
  const [is, setIs] = useState<ConfirmLink | null>(null), [pw, setPw] = useState(""), [again, setAgain] = useState(""), [wrong, setWrong] = useState<string | null>(null);
  const [notice, setNotice] = useState<ComponentChildren>(null), [sent, setSent] = useState<Sent | null>(null), [busy, setBusy] = useState(false), [round, setRound] = useState(0);
  useEffect(() => { checkConfirm(token).then(setIs, (e) => setNotice(refusal(e))); }, [token, round]);
  if (sent) return <CheckMail sent={sent} other={options?.registration ? () => go("#/register") : undefined} />;
  if (!is) return notice ? <Page notice={notice} links={<ToSignIn />}><Button onClick={() => { setNotice(null); setRound((n) => n + 1); }}>Try again</Button></Page> : <Page><Spinner /></Page>;
  if (is.state === "confirmed") return <Page><BootTitle icon="success">Your email is confirmed</BootTitle><BootText>An administrator now decides on your account. A mail to <strong>{is.email}</strong> tells you when you can sign in, in the Studio and in the phone app.</BootText><BootText>You can close this page.</BootText></Page>;
  if (is.state === "used") return <Page links={<ToSignIn />}><BootTitle icon="success">Your email is confirmed already</BootTitle><BootText>This link was used before. If an administrator has approved your account, you can sign in; else a mail tells you when.</BootText></Page>;
  if (is.state === "unknown") return <Page links={<>{options?.registration && <Link href="#/register">Create an account</Link>}<ToSignIn /></>}><BootTitle icon="warning">This link does not work</BootTitle><BootText>It is incomplete, a newer registration replaced it, or the registration was deleted because it was not confirmed within 7 days.</BootText></Page>;
  const { email } = is;
  if (is.state === "expired") {
    const renew = async () => {
      if (busy) return;
      setBusy(true); setNotice(null);
      try { setSent({ what: "confirm", email, again: token, wait: (await sendAgain(token)).wait }); } catch (e) {
        // One went out within the last minute: the page that counts down says it better than a refusal.
        if (e instanceof ApiError && e.body.reason === "wait") setSent({ what: "confirm", email, again: token, wait: Number(e.body.retry_after) }); else setNotice(refusal(e));
      } finally { setBusy(false); }
    };
    return <Page notice={notice} links={<ToSignIn />}><BootTitle icon="clock">This link is too old</BootTitle><BootText>A link to confirm an address works for 24 hours.</BootText>{options?.reset && <Button variant="primary" icon="send" loading={busy} onClick={() => void renew()}>Send a new link</Button>}</Page>;
  }
  const submit = async () => {
    if (busy || !newPasswordReady(pw, again)) return;
    setBusy(true); setNotice(null);
    try { const r = await confirmEmail(token, pw); setIs(r); if (r.state === "confirmed") forgetToken(); } catch (e) {
      if (e instanceof ApiError && e.body.reason === "field") setWrong(e.message); else setNotice(refusal(e));
    } finally { setBusy(false); }
  };
  return (
    <Page sub={<>Set your password for {email}</>} notice={notice} onSubmit={() => void submit()}>
      <input type="text" autoComplete="username" value={email} readOnly hidden />
      <NewPassword id="oc-cf-pw" label="Password" value={pw} again={again} error={wrong ?? undefined} disabled={busy} onValue={(v) => { setPw(v); setWrong(null); }} onAgain={setAgain} />
      <BootText>This also confirms your email. You can sign in once an administrator has approved your account.</BootText>
      <Button variant="primary" type="submit" loading={busy} disabled={!newPasswordReady(pw, again)}>Set password</Button>
    </Page>
  );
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
  const options = useOptions();
  const [is, setIs] = useState<{ email: string } | "gone" | "done" | null>(null), [pw, setPw] = useState(""), [again, setAgain] = useState("");
  const [wrong, setWrong] = useState<string | null>(null), [notice, setNotice] = useState<ComponentChildren>(null), [busy, setBusy] = useState(false), [round, setRound] = useState(0);
  const gone = (e: unknown) => e instanceof ApiError && e.status === 410;
  useEffect(() => { checkReset(token).then(setIs, (e) => { if (gone(e)) setIs("gone"); else setNotice(refusal(e)); }); }, [token, round]);
  if (is === "gone") return <Page links={<ToSignIn />}><BootTitle icon="clock">This link does not work any more</BootTitle><BootText>A link to set a new password works once, for 1 hour.{options && !options.reset && " An administrator can give you a new password."}</BootText>{options?.reset && <Button variant="primary" icon="send" onClick={() => go("#/forgot")}>Send a new link</Button>}</Page>;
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

// ---------- From the phone app ----------

/** What the phone app opens (#544): Settings › Security, signed in as whoever is signed in there. It asks, since a link of somebody else's would sign one in as them. */
function Open({ token }: { token: string }) {
  const [is, setIs] = useState<string | "gone" | null>(null), [notice, setNotice] = useState<ComponentChildren>(null), [busy, setBusy] = useState(false);
  const fail = (e: unknown) => { if (e instanceof ApiError && e.status === 410) setIs("gone"); else setNotice(refusal(e)); };
  useEffect(() => { checkOpen(token).then((r) => setIs(r.email), fail); }, [token]);
  // The address names the page that is meant from here on; whoever is signed in already goes there as they are.
  const on = () => { main.location.hash = "#/settings/security"; void boot(); };
  const use = async () => { if (busy) return; setBusy(true); setNotice(null); try { await openWith(token); on(); } catch (e) { fail(e); } finally { setBusy(false); } };
  if (is === "gone") return <Page><BootTitle icon="clock">This link does not work any more</BootTitle><BootText>It works once, for a minute. Open it again in the phone app.</BootText><Button onClick={on}>Go to the Studio</Button></Page>;
  if (!is) return <Page notice={notice}>{!notice && <Spinner />}</Page>;
  return <Page notice={notice} links={<Link role="button" href="#/" onClick={(e) => { e.preventDefault(); go("#/"); void boot(); }}>Not me</Link>}><BootTitle icon="mobile">Opened from the phone app</BootTitle><BootText>Sign in to this browser as <strong>{is}</strong>?</BootText><Button variant="primary" icon="login" loading={busy} onClick={() => void use()}>Sign in</Button></Page>;
}

/** The page an address names (route.ts). */
export function EntryPage({ entry }: { entry: Entry }) {
  if (entry.page === "register") return <Register />;
  if (entry.page === "forgot") return <Forgot />;
  if (entry.page === "open") return <Open key={entry.token} token={entry.token} />;
  return entry.page === "confirm" ? <Confirm key={entry.token} token={entry.token} /> : <Reset key={entry.token} token={entry.token} />;
}
