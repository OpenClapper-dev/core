import { useEffect, useRef, useState, type ReactElement } from "react";
import { Text, View } from "react-native";
import { passkeyNameProblem, type PasskeyEntry, type Proof, type SecurityState } from "@openclapper/model";
import { askPasskey, hasPasskeys, NoPasskey, signalPasskeys } from "../../modules/passkeys";
import { openInBrowser, proofOptions, prove, removePasskey, renamePasskey, security, sendProofCode, signInOptions } from "../api";
import { log } from "../log";
import { makePasskey } from "../passkeys";
import { clock, CodeField, codeReady, openStudio, problem, reasonOf, useLeft, wrongCode } from "../shell/Factor";
import { Banner, Block, Button, confirm, ErrorText, Header, Hint, IconButton, Input, makeStyles, PasswordInput, Screen, SectionLabel, Sheet, Tag, toast, type } from "../ui";

/**
 * Settings › Account › Security (#544): what is asked after the password, and the passkeys with this phone's own. The
 * authenticator app and the recovery codes are set up in the Studio, opened from here in the browser, signed in.
 */

// ---------- Proving it again ----------

type Ask = { s: SecurityState; before: string; done: (ok: boolean) => void };
/**
 * Asks for the factor again where the last time is too long ago: `prove(before)` answers whether it is proved, and the
 * element is its sheet. `password`: whether an account without a second factor is asked for its password.
 */
export function useProve(): readonly [(before: string, password?: boolean) => Promise<boolean>, ReactElement | null] {
  const [ask, setAsk] = useState<Ask | null>(null);
  const start = async (before: string, password = true) => {
    const s = await security();
    // A little less than the server's ten minutes, so that it still holds when the change is sent.
    if (s.again.proved > 60 || (!password && s.again.ways.includes("password"))) return true;
    return new Promise<boolean>((done) => setAsk({ s, before, done: (ok) => { setAsk(null); done(ok); } }));
  };
  const sheet = ask && <Again {...ask} />;
  return [start, sheet];
}
function Again({ s, before, done }: Ask) {
  const st = useStyles(), ways = s.again.ways.filter((w) => w !== "passkey" || hasPasskeys()), typed = ways.find((w) => w !== "passkey");
  const [how, setHow] = useState<Proof | "recovery" | undefined>(ways[0] ?? (s.again.recovery ? "recovery" : undefined)), [value, setValue] = useState(""), [wrong, setWrong] = useState<string | null>(null), [busy, setBusy] = useState(false), [left, setLeft] = useLeft(0), [sent, setSent] = useState(false);
  const send = async () => { setWrong(null); try { setLeft((await sendProofCode()).wait); setSent(true); } catch (e) { setWrong(reasonOf(e) === "spent" ? "No more codes by mail for now. Try again later, or use a recovery code." : problem(e)); } };
  useEffect(() => { if (how === "mail" && !sent) void send(); }, [how]);
  const turn = (v: typeof how) => { setValue(""); setWrong(null); setHow(v); };
  const give = async (by: () => Promise<Parameters<typeof prove>[0]>) => {
    setBusy(true); setWrong(null);
    try { await prove(await by()); done(true); } catch (e) {
      setWrong(e instanceof NoPasskey ? "No passkey was used. Try again." : reasonOf(e) === "password" ? "The password is wrong." : reasonOf(e) === "passkey" ? "This passkey was not accepted." : how === "passkey" || how === "password" ? problem(e) : wrongCode(e, how ?? "app")); setBusy(false);
    }
  };
  const ready = how === "password" ? !!value : codeReady(value, how === "recovery");
  const submit = () => { if (ready && !busy) void give(async () => (how === "password" ? { password: value } : how === "recovery" ? { recovery: value } : { code: value })); };
  return (
    <Sheet visible title="Confirm it is you" sub={before} leadLabel="Cancel" doneLabel={null} onClose={() => done(false)} footer={how !== "passkey" && how ? <Button style={{ flex: 1 }} label="Continue" busy={busy} disabled={!ready || busy} onPress={submit} /> : undefined}>
      <View style={st.form}>
        {how === "passkey" && <Button icon="key" label="Use your passkey" busy={busy} onPress={() => void give(async () => ({ credential: await askPasskey(await proofOptions()) }))} />}
        {how === "password" && <><SectionLabel>Your password</SectionLabel><PasswordInput value={value} onChangeText={setValue} editable={!busy} autoFocus returnKeyType="go" onSubmitEditing={submit} /></>}
        {(how === "app" || how === "mail" || how === "recovery") && <><SectionLabel>{how === "recovery" ? "Recovery code" : how === "app" ? "Code from your authenticator app" : "Code"}</SectionLabel><CodeField words={how === "recovery"} value={value} onChange={(v) => { setValue(v); setWrong(null); }} busy={busy} onSubmit={submit} /></>}
        {wrong && <ErrorText>{wrong}</ErrorText>}
        {how === "mail" && <><Hint>{sent ? `We sent it to ${s.masked}. It works for 10 minutes.` : "Sending…"}</Hint><Button kind="secondary" icon="send" label={left > 0 ? `Send again in ${clock(left)}` : "Send again"} disabled={left > 0} onPress={() => void send()} /></>}
        {how === "passkey" && typed && <Button kind="ghost" label={typed === "password" ? "Use your password instead" : "Use a code instead"} onPress={() => turn(typed)} />}
        {how === "recovery" && typed && <Button kind="ghost" label="Use a code" onPress={() => turn(typed)} />}
        {how !== "recovery" && how !== "password" && s.again.recovery && <Button kind="ghost" label="Use a recovery code" onPress={() => turn("recovery")} />}
        {!how && <Hint>This asks for a passkey, which this app cannot use here. Do it in the Studio.</Hint>}
        <Hint>Not asked again for 10 minutes.</Hint>
      </View>
    </Sheet>
  );
}

// ---------- The page ----------

const day = (iso: string) => new Date(iso).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
const about = (k: PasskeyEntry) => (k.host ? "Does not work at this address." : `Created ${day(k.created_at)} in ${k.made_in}${k.provider ? ` · ${k.provider}` : ""} · ${k.last_used_at ? `Last used ${day(k.last_used_at)}` : "Not used yet"}`);

export function SecurityPage({ back }: { back: () => void }) {
  const st = useStyles(), [s, setS] = useState<SecurityState | null>(null), [error, setError] = useState<string | null>(null), [able, setAble] = useState(false), [busy, setBusy] = useState(false), [naming, setNaming] = useState<{ k: PasskeyEntry; name: string } | null>(null), [ask, asking] = useProve(), on = useRef(true);
  const load = async () => {
    try {
      const x = await security();
      if (!on.current) return;
      setS(x); setError(null);
      if (x.signal) signalPasskeys("accepted", { rpId: x.signal.rp_id, userId: x.signal.user, allAcceptedCredentialIds: x.signal.accepted });
    } catch (e) { if (on.current) setError(problem(e)); }
  };
  useEffect(() => { void load(); if (hasPasskeys()) void signInOptions().then((o) => { if (on.current) setAble(o.phone_passkeys); }, () => {}); return () => { on.current = false; }; }, []);
  const run = async (fn: () => Promise<unknown>) => { if (busy) return; setBusy(true); try { await fn(); } catch (e) { toast(problem(e), "danger"); } finally { setBusy(false); void load(); } };
  const create = () => run(async () => {
    if (!(await ask("Before a passkey is created."))) return;
    try { toast(`Created “${(await makePasskey()).name}”`); } catch (e) {
      if (!(e instanceof NoPasskey)) throw e;
      log("warn", "passkey not made", { why: e.why, error: e.message });
      toast(e.why === "there" ? "This phone has a passkey of your account already" : "No passkey was created", "neutral");
    }
  });
  const remove = (k: PasskeyEntry) => run(async () => {
    if (!(await ask(`Before “${k.name}” is removed.`))) return;
    if ((await confirm({ title: `Remove “${k.name}”?`, body: "It stops signing in at once: where it was used, the password and a code are asked again. Your password manager may still list it; it does nothing here.", confirmLabel: "Remove", danger: true, icon: "trash" })) === true) await removePasskey(k.id);
  });
  const rename = () => { const n = naming; setNaming(null); if (n && !passkeyNameProblem(n.name) && n.name.trim() !== n.k.name) void run(() => renamePasskey(n.k.id, n.name.trim())); };
  const here = s?.passkeys.filter((k) => !k.host) ?? [], own = here.some((k) => k.here);
  return (
    <Screen header={<Header title="Security" onBack={back} />} onRefresh={load}>
      <Block>
        {error && <Banner kind="danger" title={error} />}
        {!s ? !error && <Hint>Loading…</Hint> : (
          <>
            <SectionLabel>Second factor</SectionLabel>
            <View style={st.card}>
              <View style={st.head}><Text style={st.title}>{s.factor === "app" ? "Authenticator app" : s.factor === "mail" ? "Code by e-mail" : "None"}</Text>{s.factor !== "none" && <Tag tone="ok" icon="check" label="In use" />}</View>
              <Text style={st.meta}>{s.factor === "mail" ? `Sent to ${s.email}. Asked after your password on a device without a passkey.` : s.factor === "app" ? "Its code is asked after your password on a device without a passkey." : s.requires === "off" ? "Your password alone signs in on a device without a passkey." : "This installation asks for an authenticator app or a passkey."}</Text>
            </View>
            <SectionLabel>Passkeys</SectionLabel>
            {!s.passkeys.length && <Hint>No passkey yet.</Hint>}
            {s.passkeys.map((k) => (
              <View key={k.id} style={[st.card, st.row]}>
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={st.head}><Text style={st.title}>{k.name}</Text>{k.here && <Tag tone="accent" icon="mobile" label="This phone" />}{k.host ? <Tag tone="warn" icon="warning" label={`Made for ${k.host}`} /> : <Tag icon={k.synced ? "cloud" : "desktop"} label={k.synced ? "Synced" : "On one device"} />}</View>
                  <Text style={st.meta}>{about(k)}</Text>
                </View>
                <IconButton plain icon="edit" label={`Rename ${k.name}`} disabled={busy} onPress={() => setNaming({ k, name: k.name })} />
                <IconButton plain icon="trash" label={`Remove ${k.name}`} disabled={busy || (!k.host && here.length === 1 && !s.may.last_passkey)} onPress={() => void remove(k)} />
              </View>
            ))}
            {able && !own && <Button icon="key" label="Create a passkey on this phone" busy={busy} onPress={() => void create()} />}
            <SectionLabel>In the Studio</SectionLabel>
            <Button kind="secondary" icon="external" label="Authenticator app and recovery codes" disabled={busy} onPress={() => void run(async () => openStudio(await openInBrowser()))} />
            <Hint>Opens Settings › Security of the Studio in your browser, signed in as you.</Hint>
          </>
        )}
      </Block>
      <Sheet visible={naming !== null} title="Rename passkey" onClose={() => setNaming(null)} doneLabel="Rename" onDone={rename}>
        <SectionLabel>Name</SectionLabel>
        <Input value={naming?.name ?? ""} onChangeText={(name) => setNaming((n) => n && { ...n, name })} maxLength={60} autoFocus returnKeyType="done" onSubmitEditing={rename} />
      </Sheet>
      {asking}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  form: { gap: 10 },
  card: { gap: 4, padding: 14, borderWidth: 1, borderColor: c.border, borderRadius: 12, backgroundColor: c.surface },
  row: { flexDirection: "row", alignItems: "center", gap: 0, paddingVertical: 10, paddingRight: 4 },
  head: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  title: { ...type("body", "bold"), color: c.text },
  meta: { ...type("small"), color: c.textDim },
}));
