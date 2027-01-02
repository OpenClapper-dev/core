import { useEffect, useState } from "react";
import { Linking, ScrollView, Text, View } from "react-native";
import { ApiError, sendConfirmationAgain, signIn, signInOptions } from "../api";
import { API_URL } from "../config";
import { log } from "../log";
import { isHome } from "../place";
import { activePlace, createProject, HOME_ENTRY, projects as projectStore, type ProjectEntry } from "../projects";
import { ActionBar, Banner, Button, Header, Hint, Icon, Input, ListRow, makeStyles, Mark, PasswordInput, SectionLabel, Sheet, toast, type, type IconName } from "../ui";
import { useBack } from "./back";

/** On launch without a session, and whenever a request finds it gone. Buttons at the thumb. */
export function SignInGate({ onSignIn, onSkip }: { onSignIn: () => void; onSkip: () => void }) {
  const s = useStyles();
  return (
    <View style={s.root}>
      <ScrollView contentContainerStyle={s.body}>
        <View style={s.brandRow}><Mark size={32} /><Text style={s.brand}>OpenClapper</Text></View>
        <Text style={s.title}>Sign in</Text>
        <Text style={s.text}>Sign in with your Studio account to send photos to your projects.</Text>
      </ScrollView>
      <ActionBar style={{ flexDirection: "column" }}>
        <Button icon="login" label="Sign in" onPress={onSignIn} />
        <Button kind="secondary" label="Continue without an account" onPress={onSkip} />
        <Hint>Without an account, photos stay on this device.</Hint>
      </ActionBar>
    </View>
  );
}

/** What a failed sign-in tells the person: ours for a wrong password or no network, the server's for the rest. */
function problem(e: unknown): string {
  if (e instanceof ApiError) return e.status === 401 ? "Wrong email or password." : e.message;
  return "Couldn't reach the server. Check the connection; photos you take meanwhile stay on this device.";
}

/** A page of the Studio in this device's browser: registering and a new password have their forms there alone (#749). */
async function openStudio(page: "register" | "forgot") {
  try { await Linking.openURL(`${API_URL}/#/${page}`); } catch (e) { log("info", "the browser did not open", e); toast("No browser opened on this device", "neutral"); }
}

/** Why the right password does not sign in (#749). `again`: what has the confirmation mail sent once more. */
interface Refused { status: "unconfirmed" | "pending" | "rejected" | "blocked"; again?: string }
const refusedBy = (e: unknown): Refused | null => { const b = e instanceof ApiError && e.status === 403 ? (e.body as Partial<Refused> | null) : null; return b?.status && b.status in SAYS ? (b as Refused) : null; };
const SAYS: Record<Refused["status"], { icon: IconName; title: string; text: (email: string) => string }> = {
  unconfirmed: { icon: "mail", title: "Confirm your email first", text: (email) => `The link in the mail we sent to ${email} does that.` },
  pending: { icon: "hourglass", title: "Waiting for approval", text: () => "An administrator has not decided on your account yet. A mail tells you when you can sign in." },
  rejected: { icon: "ban", title: "Registration declined", text: () => "An administrator declined this account. You cannot sign in here." },
  blocked: { icon: "ban", title: "This account is blocked", text: () => "Ask whoever runs this installation." },
};
/** Instead of the form while the account is not active; what was typed is kept, so "Check again" signs in. */
function NotActive({ refused, email, busy, error, onRetry, onBack, onSkip }: { refused: Refused; email: string; busy: boolean; error: string | null; onRetry: () => void; onBack: () => void; onSkip: () => void }) {
  const s = useStyles(), says = SAYS[refused.status];
  const [until, setUntil] = useState(0), [, tick] = useState(0), [note, setNote] = useState<string | null>(null), [sending, setSending] = useState(false);
  const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
  useEffect(() => { if (left <= 0) return; const t = setTimeout(() => tick((n) => n + 1), 1000); return () => clearTimeout(t); });
  useBack(onBack);
  const again = async () => {
    if (!refused.again || sending) return;
    setSending(true); setNote(null);
    try { setUntil(Date.now() + (await sendConfirmationAgain(refused.again)) * 1000); setNote("Sent. The link works for 24 hours and opens in your browser."); } catch (e) {
      const b = (e instanceof ApiError ? e.body : null) as { reason?: string; retry_after?: number } | null;
      if (b?.reason === "wait") { setUntil(Date.now() + (b.retry_after ?? 60) * 1000); setNote("A mail went out less than a minute ago."); }
      else setNote(b?.reason === "spent" || b?.reason === "limit" ? "No more mails to this address for now. Look in the spam folder, or try again tomorrow." : b?.reason === "gone" ? "Sign in again to have the link sent." : problem(e));
    } finally { setSending(false); }
  };
  return (
    <View style={s.root}>
      <Header title="Sign in" onBack={onBack} offline={false} />
      <ScrollView contentContainerStyle={s.body}>
        <View style={s.state}><Icon name={says.icon} size={40} /><Text style={s.stateTitle}>{says.title}</Text><Text style={s.stateText}>{says.text(email)}</Text></View>
        {error && <Banner kind="danger" title={error} />}
        {refused.status === "pending" && <Button icon="refresh" label={busy ? "Checking…" : "Check again"} busy={busy} onPress={onRetry} />}
        {refused.status === "unconfirmed" && refused.again && <Button icon="send" label={left > 0 ? `Send again in 0:${String(Math.min(left, 59)).padStart(2, "0")}` : "Send the link again"} busy={sending} disabled={left > 0} onPress={() => void again()} />}
        {refused.status === "unconfirmed" && <Button kind="secondary" icon="login" label={busy ? "Signing in…" : "Sign in"} busy={busy} onPress={onRetry} />}
        {note && <Hint>{note}</Hint>}
        <Button kind="secondary" label="Continue without an account" onPress={onSkip} />
        <Hint>Without an account, photos stay on this device.</Hint>
      </ScrollView>
    </View>
  );
}

/** Email and password, the same account as the Studio. The button sits under the fields, so the keyboard never covers it. */
export function LoginForm({ onDone, onCancel, onSkip }: { onDone: () => void; onCancel: () => void; onSkip: () => void }) {
  const s = useStyles();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refused, setRefused] = useState<Refused | null>(null);
  // Unreachable: neither is offered, and nothing is said about it.
  const [offers, setOffers] = useState<{ registration: boolean; reset: boolean } | null>(null);
  useEffect(() => { signInOptions().then(setOffers, (e) => log("debug", "sign-in options not read", e)); }, []);
  useBack(onCancel);
  const ready = !!email.trim() && !!password && !busy;
  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try { await signIn(email.trim(), password); onDone(); } catch (e) {
      const why = refusedBy(e);
      // Nothing heard: what was known of the account stays on screen.
      if (why || (e instanceof ApiError && e.status > 0)) setRefused(why);
      if (!why) setError(problem(e));
      setBusy(false);
    }
  };
  if (refused) return <NotActive refused={refused} email={email.trim()} busy={busy} error={error} onRetry={() => void submit()} onBack={() => { setRefused(null); setError(null); }} onSkip={onSkip} />;
  return (
    <View style={s.root}>
      <Header title="Sign in" onBack={onCancel} offline={false} />
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <SectionLabel>Email</SectionLabel>
        <Input value={email} onChangeText={setEmail} editable={!busy} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" textContentType="username" returnKeyType="next" />
        <SectionLabel>Password</SectionLabel>
        <PasswordInput value={password} onChangeText={setPassword} editable={!busy} autoComplete="password" textContentType="password" returnKeyType="go" onSubmitEditing={() => void submit()} />
        {error && <Banner kind="danger" title={error} />}
        <Button icon="login" label={busy ? "Signing in…" : "Sign in"} busy={busy} disabled={!ready} onPress={() => void submit()} />
        {offers?.reset && <Button kind="ghost" label="Forgot password?" onPress={() => void openStudio("forgot")} />}
        {offers?.registration && <View style={s.or}><Hint>No account yet? Registering opens in your browser.</Hint><Button kind="secondary" icon="external" label="Create an account" onPress={() => void openStudio("register")} /></View>}
        {offers && !offers.registration && <Hint>There is no sign-up: an administrator makes accounts.</Hint>}
      </ScrollView>
    </View>
  );
}

/** What one should know of a project before going there. */
const about = (p: ProjectEntry) => (p.refused ? `Not made: ${p.refused}` : !p.synced ? "Not on the server yet" : p.role === "viewer" ? "You can only look" : undefined);

/** The places to choose from: Home, the projects, and a new one (works offline and without an account). `onNew`: where the list stands in a sheet already, which makes room for the new project's. */
export function ProjectList({ onPicked, onNew }: { onPicked?: () => void; onNew?: () => void }) {
  const list = projectStore.use();
  const active = activePlace.use();
  const [naming, setNaming] = useState(false);
  const go = (id: string) => { activePlace.set(id); onPicked?.(); };
  return (
    <>
      <ListRow icon="home" title="Home" meta="Yours alone" selected={isHome(active)} trailing={null} onPress={() => go(HOME_ENTRY.id)} />
      <View style={{ paddingHorizontal: 16, paddingTop: 12 }}><SectionLabel>Projects</SectionLabel></View>
      {!list.length && <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}><Hint>No project yet. One that somebody adds you to shows here by itself.</Hint></View>}
      {list.map((p) => <ListRow key={p.id} icon="reel" title={p.name} meta={about(p)} selected={p.id === active} trailing={null} onPress={() => go(p.id)} />)}
      <ListRow icon="plus" title="New project" meta="Also works offline" trailing={null} onPress={onNew ?? (() => setNaming(true))} />
      {!onNew && <NewProjectSheet visible={naming} onClose={() => setNaming(false)} onMade={onPicked} />}
    </>
  );
}

/** The name of a new project; made, it is the place one is in. */
export function NewProjectSheet({ visible, onClose, onMade }: { visible: boolean; onClose: () => void; onMade?: () => void }) {
  const [name, setName] = useState("");
  const close = () => { setName(""); onClose(); };
  const make = () => { if (!name.trim()) return; createProject(name); close(); onMade?.(); };
  return (
    <Sheet visible={visible} title="New project" onClose={close} doneLabel="Create" onDone={make}>
      <SectionLabel>Name</SectionLabel>
      <Input value={name} onChangeText={setName} autoFocus returnKeyType="done" onSubmitEditing={make} />
      <Hint>Created on the server once this device is online. If you are in a project of that name there, its photos go into that one.</Hint>
    </Sheet>
  );
}

/** Shown instead of an app that works in a place while none is chosen. Settings stays reachable. */
export function PlaceGate({ app }: { app: string }) {
  const s = useStyles();
  return (
    <View style={s.root}>
      <Header title={app} />
      <ScrollView>
        <View style={s.body}>
          <Text style={s.title}>Where to?</Text>
          <Text style={s.text}>Home is yours alone. A project is shared with everyone in it.</Text>
        </View>
        <ProjectList />
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.bg },
  body: { paddingHorizontal: 16, paddingTop: 24, paddingBottom: 16, gap: 10 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 },
  brand: { ...type("title", "heavy"), color: c.text },
  title: { ...type("heading", "heavy"), color: c.text },
  text: { ...type("body"), color: c.textDim },
  state: { alignItems: "center", gap: 8, paddingTop: 24, paddingBottom: 16 },
  stateTitle: { ...type("heading", "heavy"), color: c.text, textAlign: "center" },
  stateText: { ...type("body"), color: c.textDim, textAlign: "center" },
  or: { gap: 10, paddingTop: 16, marginTop: 6, borderTopWidth: 1, borderTopColor: c.border },
}));
