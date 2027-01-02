import { useEffect, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { ApiError, signIn, signInOptions, type SignInAnswer, type SignInOptions, type SignInStep } from "../api";
import { endedWhy, type Ended } from "../auth";
import { hasPasskeys } from "../../modules/passkeys";
import { log } from "../log";
import { passkeyHere, signInByPasskey } from "../passkeys";
import { isHome } from "../place";
import { activePlace, createProject, HOME_ENTRY, projects as projectStore, type ProjectEntry } from "../projects";
import { ActionBar, Banner, Button, Header, Hint, Icon, Input, ListRow, makeStyles, Mark, PasswordInput, SectionLabel, Sheet, type, type IconName } from "../ui";
import { useBack } from "./back";
import { finish, openStudio, Or, problem, SignInStepPage } from "./Factor";

/** On launch without a session, and whenever a request finds it gone. Buttons at the thumb. */
export function SignInGate({ onSignIn, onSkip }: { onSignIn: () => void; onSkip: () => void }) {
  const s = useStyles(), ended = endedWhy.use();
  return (
    <View style={s.root}>
      <ScrollView contentContainerStyle={s.body}>
        <View style={s.brandRow}><Mark size={32} /><Text style={s.brand}>OpenClapper</Text></View>
        <Text style={s.title}>Sign in</Text>
        <Text style={s.text}>Sign in with your Studio account to send photos to your projects.</Text>
        {ended && <Notice of={ended} />}
      </ScrollView>
      <ActionBar style={{ flexDirection: "column" }}>
        <Button icon="login" label="Sign in" onPress={onSignIn} />
        <Button kind="secondary" label="Continue without an account" onPress={onSkip} />
        <Hint>Without an account, photos stay on this device.</Hint>
      </ActionBar>
    </View>
  );
}

/** Why the right password does not sign in (#749). */
type Refused = "pending" | "rejected" | "blocked";
const SAYS: Record<Refused, { icon: IconName; title: string; text: string }> = {
  pending: { icon: "hourglass", title: "Waiting for approval", text: "An administrator has not decided on your account yet. A mail tells you when you can sign in." },
  rejected: { icon: "ban", title: "Registration declined", text: "An administrator declined this account. You cannot sign in here." },
  blocked: { icon: "ban", title: "This account is blocked", text: "Ask whoever runs this installation." },
};
const refusedBy = (e: unknown): Refused | null => { const status = e instanceof ApiError && e.status === 403 ? (e.body as { status?: string } | null)?.status : undefined; return status && Object.hasOwn(SAYS, status) ? (status as Refused) : null; };
/** Instead of the form while the account is not active; what was typed is kept, so "Check again" signs in. */
function NotActive({ refused, busy, error, onRetry, onBack, onSkip }: { refused: Refused; busy: boolean; error: string | null; onRetry: () => void; onBack: () => void; onSkip: () => void }) {
  const s = useStyles(), says = SAYS[refused];
  useBack(onBack);
  return (
    <View style={s.root}>
      <Header title="Sign in" onBack={onBack} offline={false} />
      <ScrollView contentContainerStyle={s.body}>
        <View style={s.state}><Icon name={says.icon} size={40} /><Text style={s.stateTitle}>{says.title}</Text><Text style={s.stateText}>{says.text}</Text></View>
        {error && <Banner kind="danger" title={error} />}
        {refused === "pending" && <Button icon="refresh" label={busy ? "Checking…" : "Check again"} busy={busy} onPress={onRetry} />}
        <Button kind="secondary" label="Continue without an account" onPress={onSkip} />
        <Hint>Without an account, photos stay on this device.</Hint>
      </ScrollView>
    </View>
  );
}

/** What the sign-in says first, after the server ended the session or a passkey did not sign in (#544). */
type Said = Ended | "gone" | "none" | "refused" | "long";
const NOTICE: Record<Said, { kind: "info" | "warn"; icon: IconName; title: string; meta: string }> = {
  reset: { kind: "warn", icon: "lock", title: "You were signed out", meta: "An administrator reset the second factor of your account. Sign in with your password again. Photos you took stay on this device until then." },
  factor: { kind: "info", icon: "lock", title: "You were signed out", meta: "A second factor was turned on for your account in another place. Sign in again." },
  gone: { kind: "warn", icon: "key", title: "This passkey no longer works here", meta: "It was removed from your account. Sign in with your password; you can create a new one afterwards." },
  none: { kind: "info", icon: "key", title: "No passkey was used", meta: "Sign in with your password, or try the passkey again." },
  refused: { kind: "warn", icon: "key", title: "This passkey was not accepted", meta: "Sign in with your password, or try the passkey again." },
  long: { kind: "warn", icon: "clock", title: "This sign-in took too long", meta: "Start again with your password." },
};
const Notice = ({ of }: { of: Said }) => <Banner {...NOTICE[of]} />;

/**
 * Email and password, the same account as the Studio, or a passkey where this build, this phone and the installation have
 * them (#544). The button sits under the fields, so the keyboard never covers it. What follows the right password is in Factor.tsx.
 */
export function LoginForm({ onCancel, onSkip }: { onCancel: () => void; onSkip: () => void }) {
  const s = useStyles(), ended = endedWhy.use();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"password" | "passkey" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refused, setRefused] = useState<Refused | null>(null), [said, setSaid] = useState<Said | null>(ended), [step, setStep] = useState<SignInStep | null>(null);
  // Unreachable: neither is offered, and nothing is said about it.
  const [offers, setOffers] = useState<SignInOptions | null>(null);
  const keys = !!offers?.phone_passkeys && hasPasskeys(), first = passkeyHere(), asked = useRef(false);
  /** `quiet`: asked by the form itself, so nothing is said where there is none. */
  const passkey = async (quiet: boolean) => {
    if (busy) return;
    // Asked by itself it holds nobody up: the form stays open to type in.
    if (!quiet) { setBusy("passkey"); setError(null); setRefused(null); setSaid(null); }
    const r = await signInByPasskey(quiet);
    if (r === "in") return;
    if (!quiet) setBusy(null);
    if (r === "none") { if (!quiet) setSaid("none"); } else if (r === "gone" || r === "refused") setSaid(r);
    else { const why = refusedBy(r); setRefused(why); if (!why) setError(problem(r)); }
  };
  useEffect(() => {
    signInOptions().then((o) => {
      setOffers(o);
      // Android asks by itself when this phone has one at hand; after something that has to be read first, it waits for the button.
      if (o.phone_passkeys && hasPasskeys() && !ended && !asked.current) { asked.current = true; void passkey(true); }
    }, (e) => log("debug", "sign-in options not read", e));
  }, []);
  useBack(onCancel);
  const ready = !!email.trim() && !!password && !busy;
  const answered = (a: SignInAnswer) => { if ("step" in a) setStep(a.step); else finish(a, !!offers?.phone_passkeys); };
  const submit = async () => {
    if (!ready) return;
    setBusy("password"); setError(null); setSaid(null);
    try { const a = await signIn(email.trim(), password); setRefused(null); setBusy(null); answered(a); } catch (e) {
      const why = refusedBy(e);
      // Nothing heard: what was known of the account stays on screen.
      if (why || (e instanceof ApiError && e.status > 0)) setRefused(why);
      if (!why) setError(problem(e));
      setBusy(null);
    }
  };
  if (step) return <SignInStepPage key={step.ask} step={step} offers={offers} onAnswer={answered} onBack={(long) => { setStep(null); setSaid(long ? "long" : null); }} />;
  if (refused) return <NotActive refused={refused} busy={!!busy} error={error} onRetry={() => void submit()} onBack={() => { setRefused(null); setError(null); }} onSkip={onSkip} />;
  const key = <Button kind={first ? "primary" : "secondary"} icon="key" label={busy === "passkey" ? "Waiting for the passkey…" : "Sign in with a passkey"} busy={busy === "passkey"} disabled={!!busy} onPress={() => void passkey(false)} />;
  return (
    <View style={s.root}>
      <Header title="Sign in" onBack={onCancel} offline={false} />
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        {said && <Notice of={said} />}
        {keys && first && <>{key}<Or /></>}
        <SectionLabel>Email</SectionLabel>
        <Input value={email} onChangeText={setEmail} editable={!busy} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" textContentType="username" returnKeyType="next" />
        <SectionLabel>Password</SectionLabel>
        <PasswordInput value={password} onChangeText={setPassword} editable={!busy} autoComplete="password" textContentType="password" returnKeyType="go" onSubmitEditing={() => void submit()} />
        {error && <Banner kind="danger" title={error} />}
        <Button kind={keys && first ? "secondary" : "primary"} icon="login" label={busy === "password" ? "Signing in…" : "Sign in"} busy={busy === "password"} disabled={!ready} onPress={() => void submit()} />
        {keys && !first && <><Or />{key}</>}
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
