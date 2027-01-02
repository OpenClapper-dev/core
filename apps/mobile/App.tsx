import { useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, useColorScheme, useWindowDimensions, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
// One module per weight, so only the weights in use are bundled.
import { AtkinsonHyperlegibleNext_400Regular } from "@expo-google-fonts/atkinson-hyperlegible-next/400Regular";
import { AtkinsonHyperlegibleNext_500Medium } from "@expo-google-fonts/atkinson-hyperlegible-next/500Medium";
import { AtkinsonHyperlegibleNext_600SemiBold } from "@expo-google-fonts/atkinson-hyperlegible-next/600SemiBold";
import { AtkinsonHyperlegibleNext_700Bold } from "@expo-google-fonts/atkinson-hyperlegible-next/700Bold";
import { AtkinsonHyperlegibleNext_800ExtraBold } from "@expo-google-fonts/atkinson-hyperlegible-next/800ExtraBold";
import "./src/apps";
import "./src/extensions";
import { ChangesHost } from "./src/apps/Changes";
import { appOf, needsPlace, usableApp, type PhoneApp } from "./src/apps/registry";
import { device } from "./src/device";
import { usePrefs } from "./src/prefs";
import { showCompositionParts } from "@openclapper/model";
import { usePlace, useWhere } from "./src/projects";
import { apply as applySettings, settings } from "./src/settings";
import { handleBack } from "./src/shell/back";
import { PasskeyOffer } from "./src/shell/Factor";
import { LoginForm, PlaceGate, SignInGate } from "./src/shell/Gates";
import { PlacesHost } from "./src/shell/places";
import { useHeld } from "./src/shell/hold";
import { VersionGate } from "./src/shell/VersionGate";
import { initialLogin, login as loginState, skipped } from "./src/shell/signin";
import { setTabOpener } from "./src/shell/nav";
import { startSync } from "./src/sync";
import { useOtherRelease } from "./src/net";
import { previewLayout, startLink } from "./src/link";
import * as ScreenOrientation from "expo-screen-orientation";
import { log } from "./src/log";
import { BootClapper, ConfirmHost, Icon, makeStyles, PALETTES, resolveTheme, SIZE, ThemeProvider, ToastHost, type, useTheme } from "./src/ui";

// Offline mode and logging take effect before the first request; the sign-in gate is decided once.
applySettings();
initialLogin();

export default function Root() {
  // The UI font; render nothing for the few frames it takes to load (and carry on with the system font if it fails).
  const [fontsLoaded, fontError] = useFonts({
    AtkinsonHyperlegibleNext_400Regular, AtkinsonHyperlegibleNext_500Medium, AtkinsonHyperlegibleNext_600SemiBold,
    AtkinsonHyperlegibleNext_700Bold, AtkinsonHyperlegibleNext_800ExtraBold,
  });
  const prefs = usePrefs();
  const ready = fontsLoaded || !!fontError;
  // The start-up clapper (#523) over the app while it starts, once: not when it opens on the sign-in gate, and gone
  // at once if the gate comes up meanwhile (a screen that needs the person shows as it is).
  const login = loginState.use(), other = useOtherRelease(), gated = login !== null || !!other;
  const [starting, setStarting] = useState(!gated);
  useEffect(() => { if (gated) setStarting(false); }, [gated]);
  return (
    <SafeAreaProvider>
      <ThemeProvider choice={prefs.theme} searchMark={prefs.searchMark}>
        {ready && <App />}
        {starting && <StartUp ready={ready} onDone={() => setStarting(false)} />}
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

/**
 * The start-up's slate (#523): the step the app is at while it starts (its fonts; the rest of the shell reads what
 * it keeps on the phone at once), then Action, the clap, and the app, already drawn underneath.
 */
function StartUp({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const { c } = useTheme();
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: c.bg, alignItems: "center", justifyContent: "center" }]}>
      <BootClapper step="Fonts" done={ready} onDone={onDone} ground={c.bg} />
    </View>
  );
}

/** The tabs this device shows: its choice, without apps this build does not have, that do not work in the place one is in or whose extension is off, and Settings always last. */
function useTabs(): PhoneApp[] {
  const dev = device.use();
  const where = useWhere(), { on } = where;
  // What the place's extensions put on compositions (lights) is read from here on, by whatever draws one.
  showCompositionParts(on);
  const key = dev.tabs.join(",");
  return useMemo(() => [...dev.tabs.filter((t) => t !== "setup").map((t) => usableApp(t, where)).filter((a): a is PhoneApp => !!a), appOf("setup")!], [key, where]);
}

function App() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const portrait = height >= width;
  const tabs = useTabs();
  const [tab, setTab] = useState(() => tabs[0].id);
  // Apps stay mounted once opened, so their state survives a switch of tabs.
  const [opened, setOpened] = useState<string[]>([tab]);
  const login = loginState.use();
  // The server is on another release: its gate stands in place of everything, once a photo that is being taken is kept.
  const other = useOtherRelease(), held = useHeld(), blocked = !!other && !held;
  const place = usePlace();
  const os = useColorScheme();
  const prefs = usePrefs();
  const themeName = resolveTheme(prefs.theme, os);

  useEffect(() => { startSync(); startLink(); }, []);
  // The tab in front was taken off this device: the first tab instead.
  const current = tabs.find((t) => t.id === tab) ?? tabs[0];
  const go = (id: string) => { setTab(id); setOpened((o) => (o.includes(id) ? o : [...o, id])); };
  useEffect(() => { setTabOpener((id) => { if (!tabs.some((t) => t.id === id)) return false; go(id); return true; }); return () => setTabOpener(null); }, [tabs]);

  // The screen's orientation, one owner for the whole app (#426): while the Studio previews a layout, the app is
  // turned to the orientation picked there, as the first app did; else the Camera tab holds its own setting while in
  // front; else the app turns as the device is held.
  const preview = previewLayout.use();
  const cameraOrientation = settings.use().cameraOrientation ?? "auto";
  const lockTo = blocked ? null : preview ? preview.orientation : current.id === "camera" && cameraOrientation !== "auto" ? cameraOrientation : null;
  useEffect(() => {
    const p = lockTo === "landscape" ? ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE)
      : lockTo === "portrait" ? ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP)
        : ScreenOrientation.unlockAsync();
    p.catch((e) => log("warn", "orientation not locked", { lockTo, error: e }));
  }, [lockTo]);

  // Android back: a screen that can go back takes it; then the first tab; then out of the app.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (blocked) return false;
      // The form takes it itself: from why the account does not sign in back to the fields, from there to where it was opened.
      if (login === "form" || login === "formFromApp" || login === "offer") return handleBack();
      if (login) return false;
      if (handleBack()) return true;
      if (current.id !== tabs[0].id) { go(tabs[0].id); return true; }
      return false;
    });
    return () => sub.remove();
  }, [blocked, login, current.id, tabs]);

  const bg = PALETTES[themeName];
  if (blocked || login !== null) {
    return (
      <View style={{ flex: 1, backgroundColor: bg.bg, paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }}>
        <StatusBar style={themeName === "dark" ? "light" : "dark"} />
        {blocked ? <VersionGate other={other!} /> : login === "offer" ? <PasskeyOffer onDone={() => loginState.set(null)} /> : login === "gate"
          ? <SignInGate onSignIn={() => loginState.set("form")} onSkip={() => { skipped.set(true); loginState.set(null); }} />
          : <LoginForm onCancel={() => loginState.set(login === "form" ? "gate" : null)} onSkip={() => { skipped.set(true); loginState.set(null); }} />}
        <ToastHost bottom={SIZE.edgePad + 64} />
        <ConfirmHost />
      </View>
    );
  }

  const bar = portrait ? Math.max(insets.bottom, 8) : Math.max(insets.right, 8);
  // Held in landscape the status bar stays on top and a tablet's (or a gesture) navigation bar at the bottom (#426):
  // the screen and the tab bar beside it keep clear of both, as they do of the bars upright.
  return (
    <View style={{ flex: 1, flexDirection: portrait ? "column" : "row", backgroundColor: bg.surface, ...(portrait ? {} : { paddingTop: insets.top, paddingBottom: insets.bottom }) }}>
      <StatusBar style={themeName === "dark" ? "light" : "dark"} />
      <View style={{ flex: 1, backgroundColor: bg.bg, paddingTop: portrait ? insets.top : 0, paddingLeft: portrait ? 0 : insets.left }}>
        {tabs.filter((t) => opened.includes(t.id) || t.id === current.id).map((t) => (
          <View key={t.id} style={[{ flex: 1 }, t.id !== current.id && { display: "none" }]}>
            {needsPlace(t) && !place ? <PlaceGate app={t.label} /> : <t.Screen active={t.id === current.id} />}
          </View>
        ))}
      </View>
      <TabBar tabs={tabs} value={current.id} onChange={go} side={!portrait} pad={bar} />
      <ChangesHost off={current.id === "camera"} />
      <PlacesHost />
      <ToastHost bottom={portrait ? SIZE.tabBar + bar : 16 + insets.bottom} />
      <ConfirmHost />
    </View>
  );
}

/**
 * One tab bar for every app (docs/rewrite/ux-5-phone.md): under the screen held upright, at its right
 * edge held in landscape. The tab in front has its glyph on an accent pill. A tab is as wide as its label (at
 * least 48 dp) and the rest of the width is shared out; tabs that do not all fit scroll, and the one in front is
 * brought into view. The label keeps one weight, so no tab changes its width when it is chosen.
 */
function TabBar({ tabs, value, onChange, side, pad }: { tabs: PhoneApp[]; value: string; onChange: (id: string) => void; side: boolean; pad: number }) {
  const s = useStyles();
  const { c } = useTheme();
  const { fontScale } = useWindowDimensions();
  const scroller = useRef<ScrollView>(null);
  // Where the bar is scrolled to, how much of it shows and how long it is, and where each tab lies in it, along the bar.
  const view = useRef({ at: 0, size: 0, all: 0 }), places = useRef(new Map<string, { from: number; to: number }>());
  // It fades out only at an end past which more tabs lie.
  const [more, setMore] = useState({ start: false, end: false });
  const look = (x: Partial<typeof view.current>) => {
    const v = Object.assign(view.current, x), start = v.at > 1, end = v.at + v.size < v.all - 1;
    setMore((m) => (m.start === start && m.end === end ? m : { start, end }));
  };
  const reveal = () => {
    const p = places.current.get(value), v = view.current;
    if (!p || !v.size) return;
    const to = p.from - EDGE < v.at ? p.from - EDGE : p.to + EDGE > v.at + v.size ? p.to + EDGE - v.size : null;
    if (to !== null) scroller.current?.scrollTo(side ? { y: Math.max(0, to), animated: true } : { x: Math.max(0, to), animated: true });
  };
  useEffect(reveal, [value, side]);
  return (
    <View style={[s.bar, side ? { width: 80 * Math.max(1, fontScale) + pad, paddingRight: pad, borderLeftWidth: 1 } : { height: SIZE.tabBar + pad, paddingBottom: pad, borderTopWidth: 1 }]}>
      <ScrollView key={side ? "side" : "foot"} ref={scroller} horizontal={!side} accessibilityRole="tablist" contentContainerStyle={[s.tabs, { flexDirection: side ? "column" : "row" }]}
        showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false} fadingEdgeLength={more.start || more.end ? { start: more.start ? EDGE : 0, end: more.end ? EDGE : 0 } : 0} scrollEventThrottle={1}
        onLayout={(e) => { look({ size: side ? e.nativeEvent.layout.height : e.nativeEvent.layout.width }); reveal(); }}
        onContentSizeChange={(w, h) => {
          look({ all: side ? h : w });
          // Tabs were taken away: Android leaves the bar scrolled past its new end.
          const v = view.current, end = Math.max(0, v.all - v.size);
          if (v.size && v.at > end) scroller.current?.scrollTo(side ? { y: end, animated: false } : { x: end, animated: false });
        }}
        onScroll={(e) => look({ at: side ? e.nativeEvent.contentOffset.y : e.nativeEvent.contentOffset.x })}>
        {tabs.map((t) => {
          const on = t.id === value;
          return (
            <Pressable key={t.id} onPress={() => onChange(t.id)} style={s.tab}
              onLayout={(e) => { const l = e.nativeEvent.layout; places.current.set(t.id, side ? { from: l.y, to: l.y + l.height } : { from: l.x, to: l.x + l.width }); if (on) reveal(); }} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}>
              {/* Never flattened away: Android makes the view anew when it gets its colour, and then drew it without its round corners. */}
              <View collapsable={false} style={[s.pill, on && { backgroundColor: c.accent }]}><Icon name={t.icon} size={22} color={on ? c.onAccent : c.text} /></View>
              <Text style={s.label} numberOfLines={1}>{t.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** How far the bar fades out where tabs lie past its end, and how much of the next tab is shown beside the one in front. */
const EDGE = 24;

const useStyles = makeStyles((c) => ({
  bar: { backgroundColor: c.surface, borderColor: c.borderSubtle, paddingHorizontal: 4, paddingTop: 4 },
  tabs: { flexGrow: 1, justifyContent: "space-around", alignItems: "stretch" },
  tab: { flexGrow: 1, flexShrink: 0, alignItems: "center", justifyContent: "center", gap: 3, minWidth: SIZE.touchMin, minHeight: 56, maxHeight: 88 },
  pill: { width: SIZE.touchMin, height: 32, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  label: { ...type("caption", "medium"), fontSize: 12, lineHeight: 14, paddingHorizontal: 4, color: c.text },
}));
