import { TYPE_GLYPHS } from "@openclapper/design/glyphs";
import { useEffect, useState, type ComponentType, type ReactElement } from "react";
import { BLACKOUT_TINTS, FRAME_COLOURS, FRAME_WIDTHS, REFERENCE_STEPS } from "@openclapper/model";
import { allLayouts, chooseLayout, copyLayoutToChange, editLayout, useLayout, useOwnLayouts } from "../camera/layouts";
import { Pressable, Share, Text, View } from "react-native";
import { changePassword, signOut } from "../api";
import { isSignedIn, onAuthChange, signedInEmail } from "../auth";
import { API_URL, isConfigured } from "../config";
import { device, lenses, lensesOff, renameDevice, reportedModel, setLensOff, setTabs } from "../device";
import { clearLog, logCount, logText } from "../log";
import { isAsked } from "../media/available";
import { setPrefs, usePrefs, usePrefsPending, type Prefs } from "../prefs";
import { usePlace, useWhere } from "../projects";
import { setSettings, settings } from "../settings";
import { ProjectList } from "../shell/Gates";
import { useBack } from "../shell/back";
import { onOpen } from "../shell/nav";
import { restartApp, restartBlockers } from "../shell/restart";
import { startSignIn } from "../shell/signin";
import { syncAll } from "../sync";
import { APP_VERSION } from "../version";
import { Block, Button, confirm, ErrorText, FieldRow, Header, Hint, Icon, Input, ListRow, makeStyles, num, PasswordInput, ReorderList, Screen, SectionLabel, Seg, Sheet, toast, Toggle, type, useDragScroll, useTheme, type IconName } from "../ui";
import { appOf, catalogue, offeredApp, registerApp } from "./registry";
import { SecurityPage, useProve } from "./Security";
import { placeIcon } from "../shell/places";

/**
 * Settings (docs/rewrite/09-shells.md): always a tab and never removable, because the tabs are chosen
 * here. Project, account, this device, its tabs, the camera's and the look's preferences, offline,
 * the debug log. Pages of their own open over the hub; back returns to it.
 */
type Page = "project" | "account" | "password" | "security" | "device" | "tabs" | "camera" | "look" | "offline" | "log";
/** `useMeta` is a hook: it may subscribe to what the row reports. */
const extraRows: { id: string; icon: IconName; label: string; useMeta: () => string; open: () => void }[] = [];
/** Another module's row in the hub (the upload queue adds Uploads). */
export const addSetupRow = (row: (typeof extraRows)[number]) => { extraRows.push(row); };
/** Opens a page of Settings from elsewhere (the camera's uploads chip). */
let opener: ((p: string) => void) | null = null;
export const openSetup = (page: string) => opener?.(page);
const extraPages = new Map<string, (back: () => void) => ReactElement>();
export const addSetupPage = (id: string, render: (back: () => void) => ReactElement) => { extraPages.set(id, render); };

function Setup({ active }: { active: boolean }) {
  const [page, setPage] = useState<string | null>(null);
  useEffect(() => { opener = setPage; const off = onOpen("setup", setPage); return () => { opener = null; off(); }; }, []);
  const back = () => setPage(page === "password" || page === "security" ? "account" : null);
  useBack(page ? back : null, active);
  switch (page) {
    case "project": return <ProjectPage back={back} />;
    case "account": return <AccountPage back={back} open={setPage} />;
    case "password": return <PasswordPage back={back} />;
    case "security": return <SecurityPage back={back} />;
    case "device": return <DevicePage back={back} />;
    case "tabs": return <TabsPage back={back} />;
    case "camera": return <CameraPage back={back} />;
    case "look": return <LookPage back={back} />;
    case "offline": return <OfflinePage back={back} />;
    case "log": return <LogPage back={back} />;
    default: { const extra = page ? extraPages.get(page) : undefined; return extra ? extra(back) : <Hub open={setPage} />; }
  }
}

function useEmail() {
  const [email, setEmail] = useState(() => (isSignedIn() ? signedInEmail() : null));
  useEffect(() => onAuthChange(() => setEmail(isSignedIn() ? signedInEmail() : null)), []);
  return email;
}

/** Restart (#525): asks first only when something under way would be cut off. */
async function restart() {
  const busy = restartBlockers();
  if (busy.length && (await confirm({ title: "Restart now?", body: `Right now ${busy.join(" and ")}. A restart cuts that off; what waits on this device stays and goes on after.`, confirmLabel: "Restart", icon: "refresh" })) !== true) return;
  try { await restartApp(); } catch (e) { toast(`Not restarted: ${(e as Error).message}`, "danger"); }
}

function Hub({ open }: { open: (p: Page | string) => void }) {
  const s = useStyles();
  const project = usePlace();
  const email = useEmail();
  const dev = device.use();
  const prefs = usePrefs();
  const local = settings.use();
  // The rows are fixed once the app is loaded, so these hooks run in the same order every time.
  const extraMetas = extraRows.map((r) => ({ r, meta: r.useMeta() }));
  const where = useWhere(), tabCount = dev.tabs.filter((t) => t !== "setup" && offeredApp(t, where)).length + 1;
  const rows: { id: string; icon: IconName; label: string; meta: string; open?: () => void }[] = [
    { id: "project", icon: placeIcon(project), label: "Place", meta: project?.name ?? "None chosen" },
    { id: "account", icon: "user", label: "Account", meta: email ?? "Not signed in" },
    { id: "device", icon: "mobile", label: "This device", meta: dev.file?.name ?? reportedModel() },
    { id: "tabs", icon: "apps", label: "Tabs on this device", meta: `${tabCount} tabs` },
    ...extraMetas.map(({ r, meta }) => ({ id: r.id, icon: r.icon, label: r.label, meta, open: r.open })),
    { id: "camera", icon: "camera", label: "Camera", meta: prefs.lensNames === "phone" ? "Lenses by the phone's names" : "Lenses by focal length" },
    { id: "look", icon: "palette", label: "Appearance", meta: prefs.theme === "auto" ? "Theme follows the device" : prefs.theme === "dark" ? "Dark" : "Light" },
    { id: "offline", icon: "cloud-off", label: "Offline", meta: [local.offlineMode && "Offline mode is on", project && `${project.name} ${isAsked(project.id) ? "available" : "not available"} offline`].filter(Boolean).join(" · ") || "Off" },
    { id: "log", icon: "notes", label: "Debug log", meta: local.logging ? "Recording" : "Off" },
  ];
  return (
    <Screen header={<Header title="Settings" />} onRefresh={syncAll}>
      {rows.map((r) => <ListRow key={r.id} icon={r.icon} title={r.label} meta={r.meta} onPress={r.open ?? (() => open(r.id))} />)}
      <ListRow icon="refresh" title="Restart" meta="Loads the app again; what waits on this device stays" trailing={null} onPress={() => void restart()} />
      <Block><Text style={s.foot}>OpenClapper {APP_VERSION}{isConfigured ? ` · ${API_URL.replace(/^https?:\/\//, "")}` : " · no server in this build"}</Text></Block>
    </Screen>
  );
}

function ProjectPage({ back }: { back: () => void }) {
  return (
    <Screen header={<Header title="Where to?" onBack={back} />} onRefresh={syncAll}>
      <Block><Hint>New photos go into the selected one.</Hint></Block>
      <ProjectList onPicked={back} />
    </Screen>
  );
}

function AccountPage({ back, open }: { back: () => void; open: (p: Page) => void }) {
  const s = useStyles();
  const email = useEmail();
  return (
    <Screen header={<Header title="Account" onBack={back} />}>
      <Block>
        {!isConfigured ? <Hint>This build has no server configured; photos stay on this device.</Hint> : email ? (
          <>
            <SectionLabel>Signed in as</SectionLabel>
            <Text style={s.value}>{email}</Text>
            <Button kind="secondary" icon="key" label="Security" onPress={() => open("security")} />
            <Button kind="secondary" icon="lock" label="Change password" onPress={() => open("password")} />
            <Button kind="secondary" icon="logout" label="Sign out" onPress={() => { void signOut(); toast("Signed out", "neutral"); }} />
            <Hint>Signing out keeps what waits on this device: photos upload after the next sign-in, changes after the next with this account.</Hint>
          </>
        ) : (
          <>
            <Text style={s.value}>Not signed in</Text>
            <Hint>With your OpenClapper account, the same as in the Studio. Until then, photos stay on this device.</Hint>
            <Button icon="login" label="Sign in" onPress={startSignIn} />
          </>
        )}
      </Block>
    </Screen>
  );
}

/** The current password, the new one twice. Every other browser and phone of the account is signed out. */
function PasswordPage({ back }: { back: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null), [prove, asking] = useProve();
  const short = next !== "" && next.length < 10;
  const mismatch = again !== "" && again !== next;
  const ready = !!current && next.length >= 10 && next === again && !busy;
  const save = async () => {
    if (!ready) return;
    setBusy(true); setError(null);
    // With a second factor that is asked for first (#544); the current password is the form's own.
    try { if (!(await prove("Before your password is changed.", false))) { setBusy(false); return; } await changePassword(current, next); toast("Password changed. Other sessions are signed out."); back(); } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return (
    <Screen header={<Header title="Change password" onBack={back} />} footer={<Button style={{ flex: 1 }} icon="check" label="Change password" onPress={() => void save()} busy={busy} disabled={!ready} />}>
      <Block>
        <SectionLabel>Current password</SectionLabel>
        <PasswordInput value={current} onChangeText={setCurrent} editable={!busy} autoComplete="current-password" textContentType="password" />
        <SectionLabel>New password</SectionLabel>
        <PasswordInput value={next} onChangeText={setNext} editable={!busy} autoComplete="new-password" textContentType="newPassword" />
        {short ? <ErrorText>Too short: at least 10 characters.</ErrorText> : <Hint>At least 10 characters.</Hint>}
        <SectionLabel>New password again</SectionLabel>
        <PasswordInput value={again} onChangeText={setAgain} editable={!busy} autoComplete="new-password" textContentType="newPassword" returnKeyType="go" onSubmitEditing={() => void save()} />
        {mismatch && <ErrorText>Not the same as above.</ErrorText>}
        {error && <ErrorText>{error}</ErrorText>}
        <Hint>Every other phone and browser signed in to your account is signed out; this one stays signed in.</Hint>
      </Block>
      {asking}
    </Screen>
  );
}

/** Horizontal angle of view of a full-frame-equivalent focal length (36 mm wide). */
const hAov = (f: number) => Math.round((2 * Math.atan(36 / (2 * f)) * 180) / Math.PI);

function DevicePage({ back }: { back: () => void }) {
  const dev = device.use();
  const set = lenses.use();
  const off = lensesOff.use();
  const email = useEmail();
  const [naming, setNaming] = useState<string | null>(null);
  const body = dev.file?.body as { kind?: string; screen?: { portrait: { w: number; h: number } } | null } | undefined;
  return (
    <Screen header={<Header title="This device" onBack={back} />} onRefresh={syncAll}>
      <Block><Hint>{dev.file ? "Registered." : email ? "Registers at the next sync." : "Registers once you are signed in."}</Hint></Block>
      <FieldRow icon="edit" label="Name" value={dev.file?.name ?? reportedModel()} onPress={dev.file ? () => setNaming(dev.file!.name) : undefined} />
      <FieldRow label="Model" value={reportedModel()} />
      {body?.kind && <FieldRow label="Kind" value={body.kind === "tablet" ? "Tablet" : "Phone"} />}
      {body?.screen && <FieldRow label="Screen" value={`${body.screen.portrait.w} × ${body.screen.portrait.h} dp`} />}
      {email && <FieldRow label="Belongs to" value={email} />}
      <Block><SectionLabel>Real lenses, as the camera reports them</SectionLabel><Hint>Switch off a lens the camera reports but the device does not have: no app offers it any more.</Hint></Block>
      {set.lenses.length ? set.lenses.map((l) => (
        <Toggle key={l.id} icon="lens" label={l.name + (l.main ? " · main" : "")} meta={(l.focal35 ? `${l.focal35} mm equivalent · ${hAov(l.focal35)}° wide` : "No 35 mm equivalent known (this app build reads no lens optics; update it): no optics frame on this lens") + (l.main ? " · the main lens is always on" : off.includes(l.id) ? " · switched off: no app offers it" : "")}
          value={l.main || !off.includes(l.id)} disabled={l.main} onChange={(on) => setLensOff(l.id, !on)} />
      )) : <Block><Hint>Not read yet: open the camera once.</Hint></Block>}
      <Sheet visible={naming !== null} title="Name of this device" onClose={() => setNaming(null)} doneLabel="Save" onDone={() => { renameDevice(naming ?? ""); setNaming(null); }}>
        <Input value={naming ?? ""} onChangeText={setNaming} autoFocus returnKeyType="done" onSubmitEditing={() => { renameDevice(naming ?? ""); setNaming(null); }} />
      </Sheet>
    </Screen>
  );
}

/** Which apps are tabs on this device, in order. Settings is always there; apps this build lacks stay in the choice, unseen. Not pulled down to refresh: its rows are dragged (ReorderList). */
function TabsPage({ back }: { back: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const dev = device.use();
  const where = useWhere();
  const shown = dev.tabs.filter((t) => t !== "setup" && offeredApp(t, where));
  const all = catalogue().filter((a) => offeredApp(a.id, where));
  const drag = useDragScroll();
  // The device's own order, with apps of other builds kept where they were.
  const move = (from: number, to: number) => {
    const next = [...shown]; next.splice(to, 0, ...next.splice(from, 1));
    setTabs([...next, ...dev.tabs.filter((t) => t !== "setup" && !offeredApp(t, where))]);
  };
  const toggle = (id: string, on: boolean) => setTabs(on ? [...dev.tabs.filter((t) => t !== "setup"), id] : dev.tabs.filter((t) => t !== id && t !== "setup"));
  return (
    <Screen header={<Header title="Tabs on this device" onBack={back} />} drag={drag}>
      <Block><Hint>Kept with the device, not the account. At home, the tabs that work in projects only wait.</Hint></Block>
      <ReorderList items={shown} keyOf={(id) => id} enabled={shown.length > 1} scroll={drag} onMove={move} render={(id, _i, grip, lifted) => { const a = appOf(id)!; return (
        <View style={[s.tabRow, lifted && { backgroundColor: c.surfaceSunken }]}>
          {grip}
          <Icon name={a.icon} />
          <Text style={s.tabLabel}>{a.label}</Text>
          {a.lives === "project" && <Text style={s.meta}>In projects</Text>}
          <Pressable onPress={() => toggle(id, false)} hitSlop={8} accessibilityRole="switch" accessibilityState={{ checked: true }} accessibilityLabel={`${a.label} is a tab`} style={s.check}><Icon name="check" color={c.onAccent} /></Pressable>
        </View>
      ); }} />
      <ListRow icon="settings" title="Settings" meta="Always there: tabs are chosen here" trailing={<Icon name="lock" color={c.textDim} />} />
      <Block><SectionLabel>Not a tab on this device</SectionLabel></Block>
      {all.filter((a) => !shown.includes(a.id)).map((a) => <ListRow key={a.id} icon={a.icon} title={a.label} meta={a.lives === "project" ? "In projects" : undefined} trailing={<Icon name="plus" />} onPress={() => toggle(a.id, true)} />)}
      <Block><Hint>Also set in the Studio, under Devices.</Hint></Block>
    </Screen>
  );
}

function PrefSeg<K extends keyof Prefs>({ k, label, options, hint }: { k: K; label: string; options: { id: Prefs[K] & string; label: string }[]; hint?: string }) {
  const prefs = usePrefs();
  return (
    <Block>
      <SectionLabel>{label}</SectionLabel>
      <Seg block options={options} value={prefs[k] as Prefs[K] & string} onChange={(v) => setPrefs({ [k]: v } as Partial<Prefs>)} accessibilityLabel={label} />
      {hint && <Hint>{hint}</Hint>}
    </Block>
  );
}

function PendingNote() {
  const pending = usePrefsPending();
  const email = useEmail();
  return <Block><Hint>{!email ? "Kept on this device until you sign in; then they follow your account." : pending ? "Changed here; not saved to your account yet." : "Saved with your account: the same in the Studio and on your other devices."}</Hint></Block>;
}

function CameraPage({ back }: { back: () => void }) {
  const local = settings.use();
  const { layout } = useLayout();
  const own = useOwnLayouts();
  const { c } = useTheme();
  const look = layout.body.look, opts = layout.body.options;
  const edit = (p: Parameters<typeof editLayout>[1]) => editLayout(layout.id, p);
  return (
    <Screen header={<Header title="Camera" onBack={back} />} onRefresh={syncAll}>
      <Block>
        <SectionLabel>Buttons on this device</SectionLabel>
        <Seg accessibilityLabel="Camera button size" block value={local.cameraButtons ?? "m"} onChange={(v) => setSettings({ cameraButtons: v })} options={[{ id: "s", label: "Small" }, { id: "m", label: "Medium" }, { id: "l", label: "Large" }]} />
        <SectionLabel>Orientation of the camera</SectionLabel>
        <Seg accessibilityLabel="Camera orientation" block value={local.cameraOrientation ?? "auto"} onChange={(v) => setSettings({ cameraOrientation: v })} options={[{ id: "auto", label: "As held" }, { id: "landscape", label: "Landscape" }, { id: "portrait", label: "Portrait" }]} />
        <Hint>Only while the Camera tab is open.</Hint>
      </Block>
      <Toggle icon="folder" label="A folder per day in Photos" meta="New photos of a day lie together, unless the camera has another folder chosen" value={!!local.dayFolders} onChange={(v) => setSettings({ dayFolders: v })} />
      <Block><SectionLabel>Camera layout on this device</SectionLabel></Block>
      {allLayouts().map((l) => <ListRow key={l.id} icon={l.builtin ? "lock" : "camera-layout"} title={l.name} meta={l.builtin ? "Built in" : undefined} selected={layout.id === l.id} trailing={null} onPress={() => chooseLayout(l.id)} />)}
      <Block><Hint>{own.length ? "Its controls are arranged in the Studio (Camera layouts)." : "Layouts of your own are made in the Studio (Camera layouts)."}</Hint></Block>
      {layout.builtin ? (
        <Block><Hint>{`“${layout.name}” is built in and cannot be changed.`}</Hint><Button kind="secondary" icon="copy" label="Duplicate to change" onPress={() => copyLayoutToChange(layout)} /></Block>
      ) : (
        <>
          <Block>
            <SectionLabel>{`The frame of “${layout.name}”`}</SectionLabel>
            <View style={{ flexDirection: "row", gap: 12, flexWrap: "wrap", marginBottom: 8 }}>
              {FRAME_COLOURS.map(([n, col]) => <Pressable key={col} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Frame colour ${n}`} onPress={() => edit({ look: { frameColor: col } })}
                style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: col, borderWidth: look.frameColor.toLowerCase() === col ? 4 : 2, borderColor: look.frameColor.toLowerCase() === col ? c.accent : c.border }} />)}
            </View>
            <Seg block options={FRAME_WIDTHS.map((w) => ({ id: String(w), label: `${w}` }))} value={String(look.frameWidth)} onChange={(v) => edit({ look: { frameWidth: Number(v) } })} accessibilityLabel="Frame width" />
          </Block>
          <Block>
            <SectionLabel>Blackout</SectionLabel>
            <Seg block options={BLACKOUT_TINTS.map(([n, col]) => ({ id: col, label: n }))} value={look.blackoutColor} onChange={(v) => edit({ look: { blackoutColor: v } })} accessibilityLabel="Blackout tint" />
          </Block>
          <Toggle label="Blackout on when the camera opens" value={look.blackoutOn} onChange={(v) => edit({ look: { blackoutOn: v } })} />
          <Block>
            <SectionLabel>Reference frame</SectionLabel>
            <Seg block options={[{ id: "cycle", label: "35 · 43 · 50" }, ...REFERENCE_STEPS.map((mm) => ({ id: String(mm), label: `${mm} mm` }))]} value={opts.reference.mode === "cycle" ? "cycle" : String(opts.reference.mm)}
              onChange={(v) => edit({ options: { reference: v === "cycle" ? { mode: "cycle", mm: opts.reference.mm } : { mode: "toggle", mm: Number(v) } } })} accessibilityLabel="Reference frame" />
            <Hint>Steps through full frame at 35, 43 and 50 mm, or switches one of them on and off.</Hint>
          </Block>
          <Block>
            <SectionLabel>Phone lenses</SectionLabel>
            <Seg block options={[{ id: "all", label: "Every real lens" }, { id: "main", label: "The main lens" }]} value={opts.lenses.mode === "main" ? "main" : "all"} onChange={(v) => edit({ options: { lenses: { mode: v as "all" | "main", pick: opts.lenses.pick } } })} accessibilityLabel="Phone lenses" />
            {opts.lenses.mode === "pick" && <Hint>This layout offers lenses picked in the Studio.</Hint>}
          </Block>
          <Block>
            <SectionLabel>Lens names in this layout</SectionLabel>
            <Seg block options={[{ id: "account", label: "As below" }, { id: "phone", label: "0.5×, 1×" }, { id: "focal", label: "13, 24" }]} value={opts.lensNames} onChange={(v) => edit({ options: { lensNames: v as "account" | "phone" | "focal" } })} accessibilityLabel="Lens names in this layout" />
          </Block>
        </>
      )}
      <Block><SectionLabel>Your preferences</SectionLabel></Block>
      <PrefSeg k="lensNames" label="Lens names" options={[{ id: "phone", label: "0.5×, 1×, 5×" }, { id: "focal", label: "13, 24, 120" }]} hint="As the phone calls them, or by the full-frame focal length the camera reports for each lens." />
      <PrefSeg k="askCollectionName" label="A collection's name" options={[{ id: "never", label: "By the pattern" }, { id: "start", label: "Ask at start" }, { id: "end", label: "Ask at end" }]} hint="For the camera's collection mode: a switch that starts a collection and ends it." />
      <PendingNote />
    </Screen>
  );
}

function LookPage({ back }: { back: () => void }) {
  return (
    <Screen header={<Header title="Appearance" onBack={back} />} onRefresh={syncAll}>
      <PrefSeg k="theme" label="Theme" options={[{ id: "auto", label: "Like the device" }, { id: "light", label: "Light" }, { id: "dark", label: "Dark" }]} />
      <PrefSeg k="collectionMark" label="Collection mark" options={[{ id: "bar", label: "Bar" }, { id: "barleft", label: "Bar left" }, { id: "dot", label: "Dot" }, { id: "frame", label: "Frame" }]} hint="Seen in Media when collections are spread out." />
      <PendingNote />
    </Screen>
  );
}

const offlineExtras: ComponentType[] = [];
/** More on the Offline page (making projects available offline). */
export const addOfflineSection = (c: (typeof offlineExtras)[number]) => { offlineExtras.push(c); };

function OfflinePage({ back }: { back: () => void }) {
  const local = settings.use();
  return (
    <Screen header={<Header title="Offline" onBack={back} />}>
      <Toggle icon="cloud-off" label="Offline mode" meta="Nothing is sent. Photos and changes wait until it is off." value={local.offlineMode} onChange={(v) => setSettings({ offlineMode: v })} />
      {offlineExtras.map((C, i) => <C key={i} />)}
    </Screen>
  );
}

function LogPage({ back }: { back: () => void }) {
  const local = settings.use();
  const [entries, setEntries] = useState(() => logCount());
  const project = usePlace();
  const dev = device.use();
  const share = async () => {
    const text = logText({
      exported: new Date().toISOString(),
      device: `${dev.file?.name ?? "not registered"} · ${reportedModel()}`,
      lenses: lenses.get().lenses.map((l) => `${l.name} ${l.focal35 ?? "?"} mm (${l.camera}${l.zoom !== null ? ` @${l.zoom}` : ""})`).join(", "),
      build: `${APP_VERSION} · API: ${isConfigured ? API_URL.replace(/^https?:\/\//, "") : "not configured"}`,
      project: project ? `${project.name} (${project.id})` : "none",
      signedIn: signedInEmail() ?? "no",
      settings: local,
    });
    await Share.share({ message: text, title: "OpenClapper debug log" });
  };
  const clear = async () => {
    const r = await confirm({ title: "Clear the debug log?", body: `Deletes all ${entries} entries. Share it first if you still need it.`, confirmLabel: "Clear", danger: true, icon: "trash", altLabel: "Share first" });
    if (r === "alt") void share();
    else if (r === true) { clearLog(); setEntries(0); toast("Log cleared", "neutral"); }
  };
  return (
    <Screen header={<Header title="Debug log" sub={`${entries} entries`} onBack={back} />}
      footer={<>
        <Button style={{ flex: 1 }} kind="danger" icon="trash" label="Clear" onPress={() => void clear()} disabled={entries === 0} />
        <Button style={{ flex: 1 }} kind="secondary" icon="share" label="Share log" onPress={() => void share()} disabled={entries === 0 && !local.logging} />
      </>}>
      <Toggle icon="record" label="Record a detailed log" value={local.logging} onChange={(v) => { setSettings({ logging: v }); setEntries(logCount()); }} />
      <Block><Hint>Turn on, repeat the problem, then share the log. It holds no photos and no passwords.</Hint></Block>
      {__DEV__ && <Toggle icon="cloud-off" label="Pretend the server is away" meta="Development builds only. Every request fails, as on a dead network." value={!!local.serverAway} onChange={(v) => setSettings({ serverAway: v })} />}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  value: { ...type("body", "bold"), color: c.text },
  meta: { ...type("small"), color: c.textDim, ...num },
  foot: { ...type("caption"), color: c.textDim, ...num },
  tabRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 64, paddingLeft: 16, paddingRight: 12, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  tabLabel: { ...type("body", "semibold"), color: c.text, flex: 1, marginLeft: 6 },
  check: { width: 40, height: 40, borderRadius: 8, backgroundColor: c.accent, alignItems: "center", justifyContent: "center", marginLeft: 4 },
}));

registerApp({ id: "setup", label: "Settings", icon: TYPE_GLYPHS.settings, lives: "any", Screen: Setup });
