/**
 * Settings › Security (#544): the password, the second factor in use, the passkeys by the name the person gave them, the
 * recovery codes. What weakens the account or lets somebody else into it asks for the factor again first (`proved`, for
 * ten minutes), then for the change itself. The server holds to all of it (apps/worker/src/authn/second-factor.ts).
 */
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Badge, Banner, Button, CodeInput, codeReady, Dialog, FormField, Icon, Link, NewPassword, newPasswordReady, PasswordInput, SettingsGroup, Spinner, useView } from "@openclapper/design";
import { passkeyNameProblem, type PasskeyEntry, type Proof, type SecurityState } from "@openclapper/model";
import { addPasskey, changePassword, confirmApp, fetchSecurity, newPasskeyOptions, newRecoveryCodes, proofOptions, prove, removeApp, removePasskey, renamePasskey, sendProofCode, setMailCode } from "../api";
import { confirm, openDialog, prompt, toast, toastError } from "../hosts";
import { canPasskey, createPasskey, keepPasskeys, NoPasskey, notePasskey, askPasskey } from "../passkey";
import { AppQr, AppSecret, reasonOf, RecoveryCodes, secondsOf, useAppKey, wrongCode } from "../signin/factorParts";
import { useLeft } from "../signin/parts";
import { clock } from "../signin/route";
import { useUser } from "../user";

const day = (iso: string) => new Date(iso).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
/** "today", "yesterday", or the day. */
function lately(iso: string): string {
  const ago = (n: number) => new Date(Date.now() - n * 86_400_000).toDateString(), at = new Date(iso).toDateString();
  return at === ago(0) ? "today" : at === ago(1) ? "yesterday" : day(iso);
}

/** Whether this page is where the passkeys of the account work. */
const worksHere = (s: SecurityState) => canPasskey(s.signal?.rp_id === location.hostname ? location.origin : null);

// ---------- Proving it again ----------

const LABEL: Record<Exclude<Proof, "passkey">, string> = { app: "Code from your authenticator app", mail: "Code", password: "Your password" };
/** Asks for the factor: a passkey where this session has one, else the code; the password where the account has none. */
function Again({ s, before, done }: { s: SecurityState; before: string; done: (ok: boolean) => void }) {
  const able = worksHere(s), ways = s.again.ways.filter((w) => w !== "passkey" || able), typed = ways.find((w) => w !== "passkey") as Exclude<Proof, "passkey"> | undefined;
  const [how, setHow] = useState<Proof | "recovery" | undefined>(ways[0] ?? (s.again.recovery ? "recovery" : undefined)), [value, setValue] = useState(""), [wrong, setWrong] = useState<string | null>(null), [busy, setBusy] = useState(false), [left, setLeft] = useLeft(0), [sent, setSent] = useState(false);
  const view = useView();
  const send = async () => { try { setLeft((await sendProofCode()).wait); setSent(true); } catch (e) { const r = reasonOf(e); if (r === "wait") setLeft(secondsOf(e)); setWrong(r === "spent" ? "No more codes by mail for now. Try again later, or use a recovery code." : (e as Error).message); } };
  useEffect(() => { if (how === "mail" && !sent) void send(); view.document.getElementById("st-again")?.focus(); }, [how]);
  const ready = how === "password" ? !!value : codeReady(value, how === "recovery");
  const give = async (by: Parameters<typeof prove>[0]) => { await prove(by); done(true); };
  const submit = async () => {
    if (busy || !ready || !how || how === "passkey") return;
    setBusy(true); setWrong(null);
    try { await give(how === "password" ? { password: value } : how === "recovery" ? { recovery: value } : { code: value }); } catch (e) {
      setWrong(how === "password" ? (reasonOf(e) === "password" ? "The password is wrong." : wrongCode(e, "app")) : wrongCode(e, how)); setBusy(false);
    }
  };
  const passkey = async () => {
    setBusy(true); setWrong(null);
    try { await give({ credential: await askPasskey(await proofOptions()) }); } catch (e) { setWrong(e instanceof NoPasskey ? "No passkey was used. Try again." : reasonOf(e) === "passkey" ? "This passkey was not accepted." : (e as Error).message); setBusy(false); }
  };
  const to = (v: typeof how, label: string) => <Link role="button" tabIndex={0} href="#" onClick={(e) => { e.preventDefault(); setValue(""); setWrong(null); setHow(v); }}>{label}</Link>;
  return (
    <Dialog fixed title="Confirm it is you" className="st-again" onClose={() => done(false)} footer={<><Button onClick={() => done(false)}>Cancel</Button>{how !== "passkey" && <Button variant="primary" loading={busy} disabled={!ready} onClick={() => void submit()}>Continue</Button>}</>}>
      <form className="st-form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <p className="st-note">{before}</p>
        {how === "passkey" && <>
          <Button variant="primary" icon="key" loading={busy} onClick={() => void passkey()}>Use your passkey</Button>
          {wrong && <p className="oc-field__error" role="alert"><Icon name="warning" size={12} />{wrong}</p>}
          {typed ? to(typed, typed === "password" ? "Use your password instead" : "Use a code instead") : s.again.recovery && to("recovery", "Use a recovery code")}
        </>}
        {how === "password" && <FormField label={LABEL.password} htmlFor="st-again" error={wrong ?? undefined}><PasswordInput id="st-again" autoComplete="current-password" value={value} disabled={busy} invalid={!!wrong} onInput={(e) => { setValue(e.currentTarget.value); setWrong(null); }} /></FormField>}
        {(how === "app" || how === "mail" || how === "recovery") && (
          <FormField label={how === "recovery" ? "Recovery code" : LABEL[how]} htmlFor="st-again" error={wrong ?? undefined} hint={how === "mail" ? (sent ? <>We sent it to {s.masked}. It works for 10 minutes.</> : "Sending…") : undefined}>
            <CodeInput id="st-again" words={how === "recovery"} value={value} disabled={busy} invalid={!!wrong} onValue={(v) => { setValue(v); setWrong(null); }} />
          </FormField>
        )}
        {how === "mail" && <Button icon="send" disabled={left > 0} onClick={() => { setWrong(null); void send(); }}>{left > 0 ? `Send again in ${clock(left)}` : "Send again"}</Button>}
        {(how === "app" || how === "mail") && s.again.recovery && to("recovery", "Use a recovery code")}
        {how === "recovery" && typed && to(typed, "Use a code")}
        {!how && <p className="st-note">This browser cannot use your passkey. Open the Studio at the address it was made for.</p>}
        <p className="st-note">Not asked again for 10 minutes.</p>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

/** Whether it is proved that this is the person: asked again where the last time is too long ago. */
async function proved(before: string): Promise<boolean> {
  const s = await fetchSecurity();
  // A little less than the server's ten minutes, so that it still holds when the change is sent.
  if (s.again.proved > 60) return true;
  return new Promise((done) => openDialog((close) => <Again s={s} before={before} done={(ok) => { close(); done(ok); }} />));
}

// ---------- The dialogs of the changes ----------

/** Change password: the current one, the new one twice. The hidden username lets password managers file the new one. */
function PasswordDialog({ email, close }: { email: string; close: () => void }) {
  const [current, setCurrent] = useState(""), [next, setNext] = useState(""), [again, setAgain] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), view = useView();
  useEffect(() => { view.document.getElementById("oc-pw-current")?.focus(); }, []);
  const ready = !!current && newPasswordReady(next, again) && !busy;
  const save = async () => {
    if (!ready) return;
    setBusy(true);
    try { await changePassword(current, next); toast("Password changed. Other sessions are signed out."); close(); } catch (e) { setError(reasonOf(e) === "limit" ? wrongCode(e, "app") : (e as Error).message); setBusy(false); }
  };
  return (
    <Dialog fixed title="Change password" onClose={close} footer={<><Button onClick={close}>Cancel</Button><Button variant="primary" disabled={!ready} loading={busy} onClick={() => void save()}>Change password</Button></>}>
      <form className="st-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <input type="text" autoComplete="username" value={email} readOnly hidden />
        <FormField label="Current password" htmlFor="oc-pw-current" error={error ?? undefined}><PasswordInput id="oc-pw-current" autoComplete="current-password" value={current} disabled={busy} invalid={!!error} onInput={(e) => { setCurrent(e.currentTarget.value); setError(null); }} /></FormField>
        <NewPassword id="oc-pw-new" value={next} again={again} disabled={busy} onValue={setNext} onAgain={setAgain} />
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

/** Scanning the key into an authenticator app and proving it with the first code; then the recovery codes that were made with it. */
function AppSetup({ done }: { done: (codes: string[] | null) => void }) {
  const { app, error } = useAppKey("security"), [code, setCode] = useState(""), [wrong, setWrong] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const save = async () => {
    if (busy || !codeReady(code)) return;
    setBusy(true); setWrong(null);
    try { done(await confirmApp(code)); } catch (e) { setWrong(wrongCode(e, "app")); setBusy(false); }
  };
  return (
    <Dialog fixed title="Set up an authenticator app" className="st-appsetup" onClose={() => done(null)} footer={<><Button onClick={() => done(null)}>Cancel</Button><Button variant="primary" loading={busy} disabled={!app || !codeReady(code)} onClick={() => void save()}>Turn on</Button></>}>
      <form className="st-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {error ? <Banner tone="danger" title="That did not work">{(error as Error).message}</Banner> : (
          <div className="st-setup">
            <AppQr app={app} />
            <ol>
              <li>Scan this with the app. Or type the key into it:<AppSecret app={app} /></li>
              <li><FormField label="Enter the code the app shows" htmlFor="st-app-code" error={wrong ?? undefined}><CodeInput id="st-app-code" value={code} invalid={!!wrong} disabled={!app || busy} onValue={(v) => { setCode(v); setWrong(null); }} /></FormField></li>
            </ol>
          </div>
        )}
        <p className="st-note">Turning it on signs out your other browsers and phones. Codes by e-mail stop; your passkeys keep working.</p>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
/** The codes, until the person says they have them: they are nowhere else from then on. */
function CodesDialog({ codes, close }: { codes: string[]; close: () => void }) {
  const [kept, setKept] = useState(false);
  return <Dialog fixed title="Your recovery codes" className="st-again" footer={<Button variant="primary" disabled={!kept} onClick={close}>Done</Button>}><div className="st-form"><RecoveryCodes codes={codes} kept={kept} onKept={setKept} /></div></Dialog>;
}
const showCodes = (codes: string[]) => openDialog((close) => <CodesDialog codes={codes} close={close} />);

// ---------- The page ----------

const Row = ({ title, badge, note, children }: { title: string; badge?: ComponentChildren; note: ComponentChildren; children?: ComponentChildren }) => (
  <div className="st-setrow"><span><strong>{title}</strong>{badge}<br /><span className="st-note">{note}</span></span>{children}</div>
);
const InUse = () => <Badge tone="success" icon="check">In use</Badge>;

function KeyRow({ k, last, onRename, onRemove }: { k: PasskeyEntry; last: boolean; onRename: () => void; onRemove: () => void }) {
  return (
    <li>
      <Icon name="key" />
      <span className="st-pk__main">
        <span><strong>{k.name}</strong>{k.now && <Badge tone="accent" icon="check">Signed in with it now</Badge>}{k.host ? <Badge tone="warning" icon="warning">Made for {k.host}</Badge> : <Badge icon={k.synced ? "cloud" : "desktop"}>{k.synced ? "Synced" : "On one device"}</Badge>}</span>
        <span className="st-note">{k.host ? "Does not work at this address." : <>Created {day(k.created_at)} in {k.made_in}{k.provider && <> · {k.provider}</>} · {k.last_used_at ? `Last used ${lately(k.last_used_at)}` : "Not used yet"}</>}</span>
      </span>
      <span className="st-pk__act"><Button size="sm" variant="quiet" icon="edit" label={`Rename ${k.name}`} onClick={onRename} /><Button size="sm" variant="quiet" icon="trash" label={last ? "This installation requires a second factor: set up another one first" : `Remove ${k.name}`} disabled={last} onClick={onRemove} /></span>
    </li>
  );
}

export function SecurityPage() {
  const user = useUser(), [s, setS] = useState<SecurityState | null>(null), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const load = () => fetchSecurity().then((x) => { setS(x); setError(null); if (x.signal) keepPasskeys(x.signal.rp_id, x.signal.user, x.signal.accepted); }, (e: Error) => setError(e.message));
  useEffect(() => { void load(); }, []);
  if (error) return <Banner tone="danger" title="Could not load" action={<Button size="sm" onClick={() => void load()}>Try again</Button>}>{error}</Banner>;
  if (!s || user.status !== "signed-in") return <Spinner />;
  const { can, may } = s, required = s.requires !== "off", able = worksHere(s), here = s.passkeys.filter((k) => !k.host);
  /** A change after the factor was asked; what it did is read again. */
  const change = async (before: string, fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try { if (await proved(before)) await fn(); } catch (e) { toastError(e); } finally { setBusy(false); void load(); }
  };
  const password = () => { const open = () => openDialog((close) => <PasswordDialog email={s.email} close={close} />); return s.again.ways.includes("password") ? open() : void change("Before your password is changed.", async () => open()); };
  const off = () => change("Before the second factor is turned off.", async () => { if (await confirm({ title: "Turn off the second factor?", message: "Your password alone then signs in on any device. Passkeys keep working.", confirmLabel: "Turn off", danger: true })) await setMailCode(false); });
  const on = () => { setBusy(true); void setMailCode(true).then(() => toast("The second factor is on. Other sessions are signed out."), toastError).finally(() => { setBusy(false); void load(); }); };
  const setup = () => change("Before an authenticator app is set up.", async () => { const codes = await new Promise<string[] | null>((done) => openDialog((close) => <AppSetup done={(c) => { close(); done(c); }} />)); if (codes) showCodes(codes); });
  const appOff = () => change("Before the authenticator app is removed.", async () => {
    const stays = can.mail ? "Signing in on a device without a passkey asks for a code by e-mail again." : "Your password alone then signs in on a device without a passkey.";
    if (await confirm({ title: "Remove the authenticator app?", message: `${stays} Your recovery codes stay.`, confirmLabel: "Remove", danger: true })) await removeApp();
  });
  const codes = () => change("Before recovery codes are made.", async () => {
    if (!s.recovery || (await confirm({ title: "Make new recovery codes?", message: `The ${s.recovery.left} that are left stop working.`, confirmLabel: "Make new ones" }))) showCodes(await newRecoveryCodes());
  });
  const add = () => change("Before a passkey is created.", async () => {
    try { const { passkey } = await addPasskey("passkeys", await createPasskey(await newPasskeyOptions("passkeys"))); notePasskey(user.me.user.id); toast(`Created “${passkey.name}”`); } catch (e) {
      if (!(e instanceof NoPasskey)) throw e;
      toast(e.why === "there" ? "This device has a passkey of your account already" : "No passkey was created", { tone: "warning" });
    }
  });
  const rename = async (k: PasskeyEntry) => { const name = await prompt({ title: "Rename passkey", label: "Name", value: k.name, confirmLabel: "Rename", check: passkeyNameProblem }); if (name && name !== k.name) await renamePasskey(k.id, name).then(load, toastError); };
  const remove = (k: PasskeyEntry) => change(`Before “${k.name}” is removed.`, async () => {
    if (await confirm({ title: `Remove “${k.name}”?`, message: "It stops signing in at once: where it was used, the password and a code are asked again. A browser or password manager that can be told forgets it too. Another may still list it; it does nothing here.", confirmLabel: "Remove", danger: true })) await removePasskey(k.id);
  });
  return (
    <>
      <SettingsGroup title="Password">
        <div className="st-setrow"><p className="st-note">Changing it signs out your other browsers and phones.</p><Button icon="lock" disabled={busy} onClick={password}>Change password</Button></div>
      </SettingsGroup>
      <SettingsGroup title="Second factor">
        {required && <Banner tone="info" icon="lock" title="This installation requires a second factor">{s.requires === "strong" ? "An authenticator app or a passkey. A code by e-mail is not enough." : can.mail ? "It can be changed, not turned off." : "The authenticator app can be set up again, not removed."}</Banner>}
        <p className="st-note">Asked after your password on a device without a passkey.</p>
        <Row title="Code by e-mail" badge={s.factor === "mail" && <InUse />} note={!can.mail ? "This installation sends no mail." : s.factor === "app" ? "Not used while an authenticator app is set up." : s.factor === "mail" ? `Sent to ${s.email}.` : required ? "Not enough here." : "Off: your password alone signs in."}>
          {s.factor === "mail" && <Button disabled={busy || !may.mail_off} onClick={() => void off()}>Turn off</Button>}
          {can.mail && s.factor === "none" && !required && <Button disabled={busy} onClick={on}>Turn on</Button>}
        </Row>
        <Row title="Authenticator app" badge={s.factor === "app" && <InUse />} note={s.app_since ? `Set up ${day(s.app_since)}.` : !can.app ? "This installation has no key to keep yours with. Ask an administrator." : can.mail ? "A code from an app on your phone, in place of the mail." : "A code from an app on your phone."}>
          {s.app_since ? (may.app_off ? <Button disabled={busy} onClick={() => void appOff()}>Remove</Button> : <Button disabled={busy || !can.app} onClick={() => void setup()}>Set up again</Button>) : can.app && <Button icon="mobile" disabled={busy} onClick={() => void setup()}>Set up</Button>}
        </Row>
      </SettingsGroup>
      <SettingsGroup title="Passkeys">
        <div className="st-setrow">
          <p className="st-note">{able ? "A device with a passkey signs in with its screen lock, without password and code." : can.passkeys ? `Passkeys work at ${s.signal?.rp_id} only, in a browser that has them.` : "This installation has no address passkeys could be made for."}</p>
          {able && <Button icon="plus" disabled={busy} onClick={() => void add()}>Create a passkey</Button>}
        </div>
        {s.passkeys.length ? <ul className="st-pk">{s.passkeys.map((k) => <KeyRow key={k.id} k={k} last={!k.host && here.length === 1 && !may.last_passkey} onRename={() => void rename(k)} onRemove={() => void remove(k)} />)}</ul> : <p className="st-note">No passkey yet.</p>}
      </SettingsGroup>
      <SettingsGroup title="Recovery codes">
        <div className="st-setrow">
          <p className="st-note">{s.recovery ? <><strong>{s.recovery.left} of 10 left</strong>, made {day(s.recovery.made)}. Each signs in once when you can get no code.</> : "None. A recovery code signs in once when you can get no code."}</p>
          <Button disabled={busy} onClick={() => void codes()}>{s.recovery ? "Make new ones" : "Make recovery codes"}</Button>
        </div>
      </SettingsGroup>
    </>
  );
}
