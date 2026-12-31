import { useEffect, useState } from "react";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import { modelOf, offCommands, offSwitches, onCommands, switchesOn, pickCommands, pickValue, splitTools, remoteControl, remoteControls, switchKey, switchLabel, toolCommands, toolLabel, toolValue, type FixtureLive, type RemoteItem, type RemotePane, type RemoteSwitch } from "@openclapper/ext-hardware";
import { persisted } from "../../../store";
import { Hint, makeStyles, Seg, ToggleButton, type } from "../../../ui";
import { useDevices, type HardwareDevice } from "../library";
import { claim, command, useHardware } from "../proxy";
import type { PhoneRemote } from "../remotes";
import { ControlView, useHeld } from "./Controls";
import { LinkMark, linkOf } from "./parts";

/**
 * A remote in use (#426): its panes, each one device with the controls picked for it in the Studio, live. A general
 * part: Flows shows it beside a flow or over it. While shown, the devices on it are held by hand (passive mode), so a
 * light on it that no flow drives answers its slider. Several can show at once (the Remotes tab, #603; a flow's remote
 * stays mounted behind another tab): each holds under a `source` of its own, so one closing does not let go of another's.
 */
export function RemoteView({ remote, side, source = "remote", held = true, hint = true }: {
  remote: PhoneRemote;
  /** Panes side by side (room across) or one under the other. */
  side?: boolean;
  /** The name its hold on the devices goes under (proxy.ts `claim`): one per place a remote shows. */
  source?: string;
  /** false: shown but not in front (its tab is behind another), so its devices are let go. */
  held?: boolean;
  /** false when the screen around it says itself that no device holds the connections. */
  hint?: boolean;
}) {
  const s = useStyles();
  const devices = useDevices();
  const { state } = useHardware();
  const onIt = remote.body.panes.flatMap((p) => (p.device ? [p.device] : [])).join(",");
  useEffect(() => { claim(source, held && onIt ? { hands: onIt.split(",") } : null); return () => claim(source, null); }, [onIt, source, held]);
  const live = (id: string): FixtureLive | undefined => state?.devices.find((x) => x.id === id);
  return (
    <ScrollView style={s.fill} contentContainerStyle={[s.panes, side && s.side]}>
      {remote.body.panes.map((p) => <Pane key={p.id} pane={p} panes={remote.body.panes} remoteId={remote.id} d={devices.find((x) => x.id === p.device)} live={p.device ? live(p.device) : undefined} proxy={!!state?.proxy} grow={!!side} />)}
      {!remote.body.panes.length && <Hint>Nothing on this remote yet: add panes and controls in the Studio (Remotes).</Hint>}
      {hint && !state?.proxy && <Hint>No proxy: the controls answer once a phone or tablet is the proxy (Hardware).</Hint>}
    </ScrollView>
  );
}

/** The least a control of half the width needs, in dp at the normal letter size. */
const HALF_MIN = 180;

/** What each off button switched off that was on (by remote, pane and label), while it is pressed: kept on the device. */
const offKept = persisted<Record<string, RemoteSwitch[]>>("hardware.remoteOff.v1", {}, (v) => typeof v === "object" && v !== null && !Array.isArray(v));

function Pane({ pane, panes, remoteId, d, live, proxy, grow }: { pane: RemotePane; panes: readonly RemotePane[]; remoteId: string; d: HardwareDevice | undefined; live: FixtureLive | undefined; proxy: boolean; grow: boolean }) {
  const s = useStyles();
  // Two halves share a row where each has room for its words; in a narrow slot beside a flow every control takes the row.
  const { fontScale } = useWindowDimensions(), [room, setRoom] = useState(0), half = room && room < 2 * HALF_MIN * fontScale ? s.whole : s.half;
  const held = useHeld();
  offKept.use();
  const m = d ? modelOf(d.body.model) : undefined;
  if (!d || !m) return <View style={[s.pane, grow && s.grow]}><Text style={s.name}>{pane.title ?? "No device"}</Text><Hint>{pane.device ? "Its device is gone: pick another in the Studio." : "No device picked yet."}</Hint></View>;
  const split = splitTools(panes, pane.device);
  const link = linkOf(d, live, proxy), ready = live?.link === "ready";
  const row = (it: RemoteItem) => {
    if ("off" in it) {
      // Several things off at once (a clean feed). What was on is kept on the device, and a second press brings it
      // back; best effort: what is switched meanwhile is not followed.
      const key = `${remoteId}/${pane.id}/${it.label}`, kept = offKept.get()[key], members = offSwitches(pane, it.off);
      const press = () => {
        if (kept) { for (const c of onCommands(m, live, kept)) command(d.id, c); offKept.set((all) => { const { [key]: _was, ...rest } = all; void _was; return rest; }); }
        else { const on = switchesOn(m, live, members); for (const c of offCommands(m, live, members)) command(d.id, c); offKept.set((all) => ({ ...all, [key]: on })); }
      };
      return <View key={`off:${it.label}`} style={it.half ? half : s.whole}><ToggleButton on={!!kept} icon={kept ? "eye-off" : "eye"} label={it.label} disabled={!ready} onChange={press} /></View>;
    }
    if ("pick" in it) {
      // Switches that exclude each other: one button each and Off.
      const key = `pick:${it.pick.map(switchKey).join(",")}`, v = Number(held.get(key, pickValue(m, live, it.pick)));
      return (
        <View key={key} style={[it.half ? half : s.whole, s.pick]}>
          {!!it.label && <Text style={s.pickLabel}>{it.label}</Text>}
          <Seg block accessibilityLabel={it.label ?? "One of"} value={String(v)} disabled={!ready} onChange={(x) => { const i = Number(x); held.set(key, i); for (const c of pickCommands(m, live, it.pick, i)) command(d.id, c); }}
            options={[{ id: "-1", label: "Off" }, ...it.pick.map((sw, i) => ({ id: String(i), label: switchLabel(m, sw, split) }))]} />
        </View>
      );
    }
    if ("tool" in it) {
      // The camera does not report its tools: unknown until switched from here.
      const v = held.get(`tool:${it.tool}`, toolValue(live, it));
      return <View key={`t:${it.tool}`} style={[it.half ? half : s.whole, v === undefined && s.unknown]}><ToggleButton label={toolLabel(it, split)} on={!!v} disabled={!ready}
        onChange={(on) => { held.set(`tool:${it.tool}`, on); for (const c of toolCommands(live, it, on)) command(d.id, c); }} /></View>;
    }
    const c = remoteControls(m).find((x) => x.id === it.control);
    return c ? <View key={c.id} style={it.half ? half : s.whole}><ControlView m={m} c={remoteControl(c, it)} live={live} held={held} disabled={!ready} send={(cmd) => command(d.id, cmd)} /></View> : null;
  };
  // Said once for the pane, so that no switch needs a line of its own.
  const unknown = ready && pane.items.some((it) => "tool" in it && held.get(`tool:${it.tool}`, toolValue(live, it)) === undefined);
  return (
    <View style={[s.pane, grow && s.grow]}>
      <View style={s.head}><Text style={s.name} numberOfLines={1}>{pane.title ?? d.name}</Text><LinkMark tone={link.tone} label={link.label} /></View>
      {/* Each control the whole width, or half so two share a row (#426). */}
      <View style={s.grid} onLayout={(e) => setRoom(e.nativeEvent.layout.width)}>{pane.items.map(row)}</View>
      {unknown && <Hint>Dimmed: unknown until switched from here.</Hint>}
      {!pane.items.length && <Hint>No controls picked yet.</Hint>}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  panes: { padding: 8, gap: 8 },
  side: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start" },
  pane: { gap: 8, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: c.borderSubtle, backgroundColor: c.surface },
  grow: { flex: 1, minWidth: 260 },
  grid: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", marginHorizontal: -6, rowGap: 8 },
  whole: { width: "100%", paddingHorizontal: 6 },
  half: { width: "50%", paddingHorizontal: 6 },
  unknown: { opacity: 0.7 },
  pick: { gap: 4 },
  pickLabel: { ...type("caption"), color: c.textDim },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  name: { ...type("label"), color: c.text, flexShrink: 1 },
}));
