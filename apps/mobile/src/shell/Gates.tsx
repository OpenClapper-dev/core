import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { ApiError, signIn } from "../api";
import { isHome } from "../place";
import { activePlace, createProject, HOME_ENTRY, projects as projectStore, type ProjectEntry } from "../projects";
import { ActionBar, Banner, Button, Header, Hint, Input, ListRow, makeStyles, Mark, PasswordInput, SectionLabel, Sheet, type } from "../ui";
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

/** What a failed sign-in tells the person: ours for a wrong password or no network, the server's for the rest (blocked). */
function problem(e: unknown): string {
  if (e instanceof ApiError) return e.status === 401 ? "Wrong email or password." : e.message;
  return "Couldn't reach the server. Check the connection; photos you take meanwhile stay on this device.";
}

/** Email and password, the same account as the Studio. The button sits under the fields, so the keyboard never covers it. */
export function LoginForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const s = useStyles();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useBack(onCancel);
  const ready = !!email.trim() && !!password && !busy;
  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try { await signIn(email.trim(), password); onDone(); } catch (e) { setError(problem(e)); setBusy(false); }
  };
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
        <Hint>There is no sign-up: an administrator makes accounts.</Hint>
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
}));
