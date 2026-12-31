import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useKeepAwake } from "expo-keep-awake";
import { controlGroups, deviceGroupsOf, groupDevices, groupSleepActions, modelName, modelOf, type DeviceFilter, type DeviceGroup, type FixtureLive } from "@openclapper/ext-hardware";
import { reach } from "../../../api";
import { useLinkStatus } from "../../../link";
import { useBack } from "../../../shell/back";
import { persisted } from "../../../store";
import { Block, Button, Chip, ChipRow, Empty, Header, Highlight, Hint, Icon, Input, useTheme, makeStyles, num, Screen, SectionLabel, Seg, toast, Toggle, type } from "../../../ui";
import { usePrefs } from "../../../prefs";
import { setAsleep, syncDevices, useDevices, type HardwareDevice } from "../library";
import { syncMeshNetworks } from "../meshNetworks";
import { claim, command, hello, reconnectAll, request, startProxy, stopProxy, useHardware } from "../proxy";
import { AddDevice } from "./AddDevice";
import { ControlView, useHeld } from "./Controls";
import { DeviceScreen } from "./Device";
import { Keys } from "./Keys";
import { LightParams } from "./LightParams";
import { BatteryBar, KeepOn, LinkMark, ReconnectButton, SleepButton, TypeTag, chargeOf, linkOf, savedLater } from "./parts";

/** How the list shows, kept on this device. */
const view = persisted<"table" | "cards">("hardware.view.v1", "table");
/** The groups folded away (#520), kept on this device like the view. */
const folded = persisted<string[]>("hardware.folded.v1", [], Array.isArray);
const fold = (key: string) => folded.set(folded.get().includes(key) ? folded.get().filter((x) => x !== key) : [...folded.get(), key]);

/** Sleep or wake a whole group (#520): those not yet so, at once on this phone (library.ts setAsleep), one toast. */
function sleepGroup(g: DeviceGroup<HardwareDevice>, asleep: boolean) {
  const todo = g.devices.filter((d) => !!d.body.asleep !== asleep);
  for (const d of todo) setAsleep(d, asleep);
  if (todo.length) toast(`${g.label}: ${todo.length} ${asleep ? "asleep" : "woken"}${savedLater()}`, "neutral");
}

/**
 * Hardware on the phone and tablet (docs/features/hardware.md, U6 "On the device"): the account's lights, batteries,
 * cameras and transmitters as a table (a tap opens a device) or as cards with their controls; the proxy switch
 * (this phone holds the connections, for itself, the Studio and other phones); adding a device; Reconnect all; the
 * hardware settings (what shows of a light, the mesh keys as a file).
 */
export function HardwareApp({ active }: { active: boolean }) {
  const devices = useDevices();
  const { state, running } = useHardware();
  const link = useLinkStatus();
  const v = view.use();
  const shut = folded.use();
  const [asked, setFilter] = useState<DeviceFilter>({});
  const pick = <K extends "link" | "sleep">(k: K, x: DeviceFilter[K]) => setFilter((f) => ({ ...f, [k]: f[k] === x ? undefined : x }));
  const [page, setPage] = useState<string | null>(null);
  // Where the search field stands in the list: the block it is in, and its place there.
  const searchAt = useRef(0), blockY = useRef(0), fieldY = useRef(0);
  const placed = () => { searchAt.current = blockY.current + Math.max(0, fieldY.current - 8); };
  // The light parameters are a page of the hardware settings: back goes there.
  const back = () => setPage(page === "params" ? "keys" : null);
  useBack(page ? back : null, active);
  useEffect(() => { void syncDevices(); hello(); }, []);
  // In front, every light answers its controls; elsewhere a light nothing else holds goes passive (#426).
  useEffect(() => { claim("hardware", active ? { hand: true } : null); return () => claim("hardware", null); }, [active]);
  const live = (id: string): FixtureLive | undefined => state?.devices.find((x) => x.id === id);
  // Pulled down: the networks first (a light names its network), then the devices, and the proxy's state again.
  const refresh = async () => { hello(); if (!(await reach())) return; await syncMeshNetworks(); await syncDevices(); if (state?.proxy) request({ type: "sync" }); };

  const open = page ? devices.find((d) => d.id === page) : undefined;
  // Connected is what the row's mark calls Connected (#520).
  // The tabs: every group there is, whatever the filter; a group in focus that is gone is All.
  const tabs = deviceGroupsOf(devices);
  const filter: DeviceFilter = tabs.some((t) => t.key === asked.group) ? asked : { ...asked, group: undefined };
  const groups = groupDevices(devices, (d) => linkOf(d, live(d.id), !!state?.proxy).tone === "ok", filter);
  const passed = new Set(groups.flatMap((g) => g.devices.map((d) => d.id)));
  const shown = devices.filter((d) => passed.has(d.id));
  const item = (d: HardwareDevice) => (v === "table"
    ? <TableRow key={d.id} query={filter.query} d={d} all={devices} live={live} proxy={!!state?.proxy} onPress={() => setPage(d.id)} />
    : <Card key={d.id} query={filter.query} d={d} all={devices} live={live} proxy={!!state?.proxy} onOpen={() => setPage(d.id)} />);
  if (page === "add") return <AddDevice back={() => setPage(null)} opened={(id) => setPage(id)} />;
  if (page === "keys") return <Keys back={back} openParams={() => setPage("params")} />;
  if (page === "params") return <Screen header={<Header title="Light parameters" onBack={back} />}><Block><LightParams first={devices.map((d) => d.body.model)} /></Block></Screen>;
  if (open) return <DeviceScreen d={open} back={() => setPage(null)} />;

  return (
    <Screen header={<Header title="Hardware" sub={`${devices.length} device${devices.length === 1 ? "" : "s"}`} actions={[{ icon: "plus", label: "Add a device", onPress: () => setPage("add") }, { icon: "settings", label: "Hardware settings", onPress: () => setPage("keys") }]} />} onRefresh={refresh} typeAt={searchAt}>
      <Block>
        <Toggle label="This device is the proxy" value={running} onChange={(on) => (on ? startProxy() : stopProxy())}
          meta={running ? `Proxy on · ${link.studios ? `the Studio is open in ${link.studios} tab${link.studios === 1 ? "" : "s"}` : "no Studio open"} · the screen stays on` : state?.proxy ? `The proxy is ${state.phone.name || "another device"}` : "Off. The proxy holds the Bluetooth connections to the lights and cameras."} />
        {running && <KeepAwake />}
        {running && !link.open && <Hint>Not connected to the server: only this phone can control the lights and cameras now.</Hint>}
      </Block>
      <Block onLayout={(e) => { blockY.current = e.nativeEvent.layout.y; placed(); }}>
        <Seg block accessibilityLabel="View" value={v} onChange={(x) => view.set(x)} options={[{ id: "table", label: "Table" }, { id: "cards", label: "Cards" }]} />
        {devices.length > 0 && (
          <>
            <Input onLayout={(e) => { fieldY.current = e.nativeEvent.layout.y; placed(); }} value={filter.query ?? ""} onChangeText={(q) => setFilter((f) => ({ ...f, query: q }))} placeholder="Search by name" accessibilityLabel="Search devices by name" autoCorrect={false} returnKeyType="search" />
            <ChipRow>
              <Chip label="Connected" selected={filter.link === "connected"} onPress={() => pick("link", "connected")} />
              <Chip label="Not connected" selected={filter.link === "not"} onPress={() => pick("link", "not")} />
              <Chip label="Awake" selected={filter.sleep === "awake"} onPress={() => pick("sleep", "awake")} />
              <Chip label="Asleep" selected={filter.sleep === "asleep"} onPress={() => pick("sleep", "asleep")} />
            </ChipRow>
            {tabs.length > 1 && (
              <ChipRow>
                <Chip label="All" check={false} selected={!filter.group} onPress={() => setFilter((f) => ({ ...f, group: undefined }))} />
                {tabs.map((t) => <Chip key={t.key} label={t.label} check={false} selected={filter.group === t.key} onPress={() => setFilter((f) => ({ ...f, group: t.key }))} />)}
              </ChipRow>
            )}
          </>
        )}
      </Block>
      {!devices.length && <Block><Empty icon="light-fixture" title="No devices yet" body="Add lights, a battery, a camera or a transmitter." /><Button icon="plus" label="Add a device" onPress={() => setPage("add")} /></Block>}
      {devices.length > 0 && !shown.length && <Block><Empty icon="search" title="No device matches" /><Button kind="secondary" icon="close" label="Clear the filters" onPress={() => setFilter({})} /></Block>}
      {groups.map((g) => {
        // Folding is for the whole list; a group in focus is open, and so is one in which a search found something.
        const folds = !filter.group && !filter.query?.trim(), isShut = folds && shut.includes(g.key);
        return <View key={g.key}><GroupHead g={g} folded={folds ? isShut : undefined} />{!isShut && g.devices.map(item)}</View>;
      })}
      {running && devices.some((d) => !d.body.asleep) && (
        <Block>
          <Button kind="secondary" icon="refresh" label="Reconnect all" onPress={() => { reconnectAll(); toast("Reconnecting, one device at a time"); }} />
          <Hint>Drops every connection and connects again. The lights keep their state.</Hint>
        </Block>
      )}
    </Screen>
  );

}

/**
 * A group's heading (#520): its name and count, Sleep all while any is awake, Wake all while any sleeps. A tap on
 * the name folds or unfolds the group (`folded` absent: it does not fold, the group is in focus or the list is searched).
 */
function GroupHead({ g, folded: isShut }: { g: DeviceGroup<HardwareDevice>; folded?: boolean }) {
  const s = useStyles();
  const { c } = useTheme();
  const a = groupSleepActions(g);
  return (
    <View style={s.groupHead} accessibilityRole="header">
      <Pressable style={s.groupTitle} disabled={isShut === undefined} onPress={() => fold(g.key)} accessibilityRole="button" accessibilityState={{ expanded: !isShut }} accessibilityLabel={`${g.label}, ${isShut ? "folded" : "open"}`}>
        {isShut !== undefined && <Icon name={isShut ? "chevron-right" : "chevron-down"} size={18} color={c.textDim} />}
        <Text style={s.groupName} numberOfLines={1}>{g.label}</Text>
        <Text style={s.groupCount}>{g.asleep ? `${g.devices.length} · ${g.asleep === g.devices.length ? "all asleep" : `${g.asleep} asleep`}` : String(g.devices.length)}</Text>
      </Pressable>
      {a.sleep && <Button kind="ghost" icon="moon" label="Sleep all" onPress={() => sleepGroup(g, true)} />}
      {a.wake && <Button kind="ghost" icon="sun" label="Wake all" onPress={() => sleepGroup(g, false)} />}
    </View>
  );
}

/** A device's name with what the search found in it marked. */
function Name({ name, query, lines }: { name: string; query?: string; lines?: number }) {
  const s = useStyles();
  return <Text style={s.name} numberOfLines={lines}><Highlight text={name} query={query} /></Text>;
}

function TableRow({ d, all, live, proxy, onPress, query }: { query?: string; d: HardwareDevice; all: HardwareDevice[]; live: (id: string) => FixtureLive | undefined; proxy: boolean; onPress: () => void }) {
  const s = useStyles();
  const m = modelOf(d.body.model)!;
  const l = linkOf(d, live(d.id), proxy);
  const ch = chargeOf(d, all, live);
  return (
    <View style={s.row}>
      <Pressable onPress={onPress} style={({ pressed }) => [s.rowOpen, pressed && s.pressed, d.body.asleep && s.asleep]} accessibilityRole="button" accessibilityLabel={`${d.name}, ${l.label}`}>
        <View style={s.rowMain}><Name name={d.name} query={query} lines={1} /><TypeTag kind={m.type} /></View>
        <View style={s.rowSide}><LinkMark tone={l.tone} label={l.label} />{ch.charge !== undefined || ch.from ? <BatteryBar charge={ch.charge} minutes={ch.minutes} /> : null}</View>
      </Pressable>
      <ReconnectButton d={d} all={all} proxy={proxy} />
      <SleepButton d={d} />
    </View>
  );
}

/** A device across the width with its first controls ready to use (U6, cards). */
export function Card({ d, all, live, proxy, onOpen, query }: { query?: string; d: HardwareDevice; all: HardwareDevice[]; live: (id: string) => FixtureLive | undefined; proxy: boolean; onOpen: () => void }) {
  const s = useStyles();
  const m = modelOf(d.body.model)!;
  const l = live(d.id);
  const link = linkOf(d, l, proxy);
  const ch = chargeOf(d, all, live);
  const held = useHeld();
  const first = controlGroups(m, "phone", usePrefs().lightParamsHidden?.[m.id])[0]?.controls.filter((c) => c.kind === "switch" || c.kind === "range" || c.kind === "button").slice(0, 4) ?? [];
  return (
    <Block>
      <View style={s.cardHead}>
        <Pressable onPress={onOpen} style={[s.rowOpen, d.body.asleep && s.asleep]} accessibilityRole="button" accessibilityLabel={`Open ${d.name}, ${link.label}`}>
          <View style={s.rowMain}><Name name={d.name} query={query} /><TypeTag kind={m.type} /></View>
          <Text style={s.meta}>{modelName(m)}</Text>
          <View style={s.rowSide}><LinkMark tone={link.tone} label={link.label} />{ch.charge !== undefined || ch.from ? <BatteryBar charge={ch.charge} minutes={ch.minutes} /> : null}</View>
        </Pressable>
        <ReconnectButton d={d} all={all} proxy={proxy} />
        <SleepButton d={d} />
      </View>
      {/* Asleep: the controls stay out of the way until it is woken. */}
      {!d.body.asleep && first.map((c) => <ControlView key={c.id} m={m} c={c} live={l} held={held} disabled={l?.link !== "ready"} send={(cmd) => command(d.id, cmd)} />)}
      <KeepOn d={d} live={l} />
      {!d.body.asleep && m.feeds.length > 0 && <Button kind="secondary" icon="video" label="Show the picture" onPress={onOpen} />}
      {!d.body.asleep && !first.length && !m.feeds.length && <SectionLabel>{m.states.length ? "Open for its readings" : "Open"}</SectionLabel>}
    </Block>
  );
}

function KeepAwake() { useKeepAwake(); return null; }

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  rowOpen: { flex: 1, gap: 4, paddingVertical: 4 },
  cardHead: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  pressed: { backgroundColor: c.surfaceSunken },
  asleep: { opacity: 0.6 },
  rowMain: { flexDirection: "row", alignItems: "center", gap: 8 },
  rowSide: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 4 },
  name: { ...type("label"), color: c.text, flexShrink: 1 },
  meta: { ...type("caption"), color: c.textDim },
  groupHead: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, paddingHorizontal: 16, paddingTop: 20, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: c.border },
  groupTitle: { flex: 1, minWidth: 120, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 },
  groupName: { ...type("label", "bold"), color: c.text, flexShrink: 1 },
  groupCount: { ...type("caption"), color: c.textDim, ...num },
}));
