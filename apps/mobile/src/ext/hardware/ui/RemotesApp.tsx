import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { remoteRows, REMOTES_AT_ONCE, type RemotesArrangement } from "@openclapper/ext-hardware";
import { persisted } from "../../../store";
import { Block, Button, Empty, Header, Hint, IconButton, ListRow, makeStyles, Screen, Seg, Sheet, SheetList, toast, type, type IconName } from "../../../ui";
import { useDevices } from "../library";
import { useHardware } from "../proxy";
import { loadRemotes, useRemotes, type PhoneRemote } from "../remotes";
import { linkOf } from "./parts";
import { RemoteView } from "./Remote";
import { RemoteFile } from "./RemoteFile";

/** Which remotes this device shows in the tab, in order, and how they are arranged: kept on the device. */
interface TabView { ids: string[]; arrange: RemotesArrangement }
const ARRANGEMENTS: { id: RemotesArrangement; label: string; icon: IconName }[] = [
  { id: "side", label: "Side by side", icon: "columns" },
  { id: "stack", label: "Stacked", icon: "rows" },
  { id: "grid", label: "Grid", icon: "grid" },
];
const tabView = persisted<TabView>("hardware.remotesTab.v1", { ids: [], arrange: "side" },
  (v): v is TabView => typeof v === "object" && v !== null && Array.isArray((v as TabView).ids) && (v as TabView).ids.every((x) => typeof x === "string") && ARRANGEMENTS.some((a) => a.id === (v as TabView).arrange));

/**
 * The remotes as a tab of their own (#603, docs/features/hardware.md "Remotes"): up to four of the account's remotes
 * at once, side by side, stacked or as a grid, each with the same share of the room and scrolling on its own. One
 * remote per device is the use: the camera's under a light's, two lights beside each other. Which remotes and how
 * they are arranged is kept on the device; a remote the account no longer has is left out. Their devices are held by
 * hand while the tab is in front (passive mode), and let go behind another tab.
 */
export function RemotesApp({ active }: { active: boolean }) {
  const s = useStyles();
  const remotes = useRemotes();
  const devices = useDevices();
  const { state } = useHardware();
  const tv = tabView.use();
  // The picker: adding (null) or another remote in the place of one shown (its id).
  const [sheet, setSheet] = useState<{ swap: string | null } | null>(null);
  useEffect(() => { if (active) void loadRemotes(); }, [active]);

  const shown = tv.ids.map((id) => remotes.find((r) => r.id === id)).filter((r): r is PhoneRemote => !!r).slice(0, REMOTES_AT_ONCE);
  const ids = shown.map((r) => r.id), full = ids.length >= REMOTES_AT_ONCE;
  const setIds = (next: string[]) => tabView.set((x) => ({ ...x, ids: next }));
  const take = (id: string) => {
    const swap = sheet?.swap;
    if (ids.includes(id)) { if (!swap) setIds(ids.filter((x) => x !== id)); else if (swap !== id) setIds(ids.map((x) => (x === swap ? id : x === id ? swap : x))); }
    else if (swap) setIds(ids.map((x) => (x === swap ? id : x)));
    else if (full) { toast(`${REMOTES_AT_ONCE} remotes at once: take one off first`, "neutral"); return; }
    else setIds([...ids, id]);
    if (swap) setSheet(null);
  };
  const open = (swap: string | null = null) => { void loadRemotes(); setSheet({ swap }); };
  const status = (x: PhoneRemote) => x.body.panes.map((pn) => { const d = devices.find((y) => y.id === pn.device); return d ? `${d.name}: ${linkOf(d, state?.devices.find((y) => y.id === d.id), !!state?.proxy).label}` : "no device"; }).join(" · ") || "Nothing on it yet";
  const at = ARRANGEMENTS.findIndex((a) => a.id === tv.arrange), next = ARRANGEMENTS[(at + 1) % ARRANGEMENTS.length];
  const swapping = sheet?.swap ? shown.find((r) => r.id === sheet.swap) ?? null : null;

  return (
    <Screen scroll={false} header={<Header title="Remotes" sub={shown.length > 1 ? ARRANGEMENTS[at].label : undefined} actions={[
      shown.length > 1 && { icon: ARRANGEMENTS[at].icon, label: `Arranged ${ARRANGEMENTS[at].label.toLowerCase()}: change to ${next.label.toLowerCase()}`, onPress: () => tabView.set((x) => ({ ...x, arrange: next.id })) },
      { icon: "plus", label: "Add or take off a remote", onPress: () => open() },
    ]} />}>
      {!shown.length && <Block><Empty icon="sliders" title="No remote here yet" body={remotes.length ? "Up to four of your remotes at once, side by side, stacked or as a grid." : "A remote is made in the Studio (Remotes) from the controls of your devices; up to four show here at once."} /><Button icon="plus" label="Add a remote" onPress={() => open()} /></Block>}
      {shown.length > 0 && !state?.proxy && <Block style={s.note}><Hint>No device holds the connections: the controls answer once one does (Hardware).</Hint></Block>}
      {shown.length > 0 && (
        <View style={[s.room, tv.arrange === "side" && s.across]}>
          {remoteRows(ids, tv.arrange).map((row) => (
            <View key={row.join(",")} style={[s.row, tv.arrange !== "side" && s.across]}>
              {row.map((id) => {
                const r = shown.find((x) => x.id === id)!;
                return (
                  <View key={id} style={s.slot}>
                    <View style={s.head}>
                      <Text style={s.name} numberOfLines={1}>{r.name}</Text>
                      <IconButton plain icon="repeat" label={`Another remote in the place of ${r.name}`} onPress={() => open(id)} />
                      <IconButton plain icon="close" label={`Take ${r.name} off`} onPress={() => setIds(ids.filter((x) => x !== id))} />
                    </View>
                    <RemoteView remote={r} side source={`remotes:${id}`} held={active} hint={false} />
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      )}
      <Sheet visible={!!sheet} title={swapping ? `In the place of ${swapping.name}` : "Remotes"} sub={swapping ? undefined : `Up to ${REMOTES_AT_ONCE} at once; a tap adds one or takes it off`} onClose={() => setSheet(null)} height={0.7} keep="hardware.remotesTab">
        {!swapping && (
          <Block>
            <Seg accessibilityLabel="How the remotes are arranged" block value={tv.arrange} onChange={(v) => tabView.set((x) => ({ ...x, arrange: v }))} options={ARRANGEMENTS.map((a) => ({ id: a.id, label: a.label }))} />
          </Block>
        )}
        <SheetList flushTop={false}>
          {remotes.map((x) => <ListRow key={x.id} icon="sliders" title={x.name} meta={status(x)} selected={swapping ? x.id === swapping.id : ids.includes(x.id)} disabled={!swapping && full && !ids.includes(x.id)} onPress={() => take(x.id)} />)}
        </SheetList>
        {!remotes.length && <Hint>No remotes yet: make one in the Studio (Remotes), from the controls of your devices, or import one below.</Hint>}
        <RemoteFile remote={swapping ?? (shown.length === 1 ? shown[0] : null)} imported={(r) => { if (swapping) setIds(ids.map((x) => (x === swapping.id ? r.id : x))); else if (!full) setIds([...ids, r.id]); setSheet(null); }} />
      </Sheet>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  note: { paddingVertical: 8 },
  // Every remote the same share: rows of the room, and the remotes of a row beside each other.
  room: { flex: 1, backgroundColor: c.surfaceSunken },
  across: { flexDirection: "row" },
  row: { flex: 1, minWidth: 0, minHeight: 0 },
  slot: { flex: 1, minWidth: 0, minHeight: 0, borderLeftWidth: 1, borderTopWidth: 1, borderColor: c.borderSubtle },
  head: { flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 12, paddingRight: 4, borderBottomWidth: 1, borderBottomColor: c.borderSubtle, backgroundColor: c.surface },
  name: { ...type("label", "semibold"), color: c.text, flex: 1 },
}));
