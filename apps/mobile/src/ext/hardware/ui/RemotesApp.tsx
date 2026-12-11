import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, Text, View } from "react-native";
import { dragShares, remoteRows, remoteShares, REMOTES_AT_ONCE, type RemotesArrangement } from "@openclapper/ext-hardware";
import { persisted } from "../../../store";
import { Block, Button, Empty, Header, Hint, IconButton, ListRow, makeStyles, Screen, Seg, Sheet, SheetList, toast, type, type IconName } from "../../../ui";
import { useDevices } from "../library";
import { useHardware } from "../proxy";
import { loadRemotes, useRemotes, type PhoneRemote } from "../remotes";
import { linkOf } from "./parts";
import { RemoteView } from "./Remote";
import { RemoteFile } from "./RemoteFile";

/**
 * Which remotes this device shows in the tab, in order, and how they are arranged, and per arrangement the shares of
 * the room dragged (#607: by remote id, the grid's rows as `row:0`, `row:1`): kept on the device.
 */
interface TabView { ids: string[]; arrange: RemotesArrangement; shares?: Partial<Record<RemotesArrangement, Record<string, number>>> }
const ARRANGEMENTS: { id: RemotesArrangement; label: string; icon: IconName }[] = [
  { id: "side", label: "Side by side", icon: "columns" },
  { id: "stack", label: "Stacked", icon: "rows" },
  { id: "grid", label: "Grid", icon: "grid" },
];
const tabView = persisted<TabView>("hardware.remotesTab.v1", { ids: [], arrange: "side" },
  (v): v is TabView => typeof v === "object" && v !== null && Array.isArray((v as TabView).ids) && (v as TabView).ids.every((x) => typeof x === "string") && ARRANGEMENTS.some((a) => a.id === (v as TabView).arrange)
    && ((v as TabView).shares === undefined || (typeof (v as TabView).shares === "object" && (v as TabView).shares !== null && !Array.isArray((v as TabView).shares))));
/** How thick a border between two remotes is: the room the remotes share is the rest. */
const BORDER = 22;
/** The shares the device keeps for `keys` in the arrangement it shows now, read fresh (handlers outlive renders). */
const sharesNow = (keys: string[]) => { const x = tabView.get(); return remoteShares(keys, x.shares?.[x.arrange] ?? {}); };
/** Keeps `next` as the shares of `keys` in the arrangement shown, letting go of remotes no longer in the tab. */
function keepShares(keys: string[], next: number[]) {
  tabView.set((x) => {
    const cur = Object.entries(x.shares?.[x.arrange] ?? {}).filter(([k]) => k.startsWith("row:") || x.ids.includes(k));
    const set = keys.map((k, i) => [k, Math.round(next[i] * 1e4) / 1e4] as const);
    return { ...x, shares: { ...x.shares, [x.arrange]: Object.fromEntries([...cur, ...set]) } };
  });
}

/**
 * The remotes as a tab of their own (#603, docs/features/hardware.md "Remotes"): up to four of the account's remotes
 * at once, side by side, stacked or as a grid, each scrolling on its own. They share the room equally to start with;
 * the border between two is dragged to give one more of it (#607), kept per arrangement on the device. One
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
  // The shares of the room (#607): the rows' (in side by side the columns'), and in the grid each pair's.
  const rows = remoteRows(ids, tv.arrange), across = tv.arrange === "side";
  const rowKeys = tv.arrange === "grid" ? rows.map((_, i) => `row:${i}`) : rows.map((r) => r[0]);
  const kept = tv.shares?.[tv.arrange] ?? {}, rowShares = remoteShares(rowKeys, kept), dragged = Object.keys(kept).length > 0;
  const room = useRef({ width: 0, height: 0 }), rowWidth = useRef<number[]>([]), dragAt = useRef<number[]>([]);
  // The border behind item `after` of `keys`, sharing the pixels `px()` less the borders among them.
  const border = (keys: string[], after: number, px: () => number, bar: boolean, label: string) => (
    <Border across={bar} label={label} room={() => px() - (keys.length - 1) * BORDER}
      onStart={() => { dragAt.current = sharesNow(keys); }} onDrag={(by) => keepShares(keys, dragShares(dragAt.current, after, by))} />
  );
  const slot = (id: string, flex: number) => {
    const r = shown.find((x) => x.id === id)!;
    return (
      <View style={[s.slot, { flex }]}>
        <View style={s.head}>
          <Text style={s.name} numberOfLines={1}>{r.name}</Text>
          <IconButton plain icon="repeat" label={`Another remote in the place of ${r.name}`} onPress={() => open(id)} />
          <IconButton plain icon="close" label={`Take ${r.name} off`} onPress={() => setIds(ids.filter((x) => x !== id))} />
        </View>
        <RemoteView remote={r} side source={`remotes:${id}`} held={active} hint={false} />
      </View>
    );
  };

  return (
    <Screen scroll={false} header={<Header title="Remotes" sub={shown.length > 1 ? ARRANGEMENTS[at].label : undefined} actions={[
      shown.length > 1 && { icon: ARRANGEMENTS[at].icon, label: `Arranged ${ARRANGEMENTS[at].label.toLowerCase()}: change to ${next.label.toLowerCase()}`, onPress: () => tabView.set((x) => ({ ...x, arrange: next.id })) },
      { icon: "plus", label: "Add or take off a remote", onPress: () => open() },
    ]} />}>
      {!shown.length && <Block><Empty icon="sliders" title="No remote here yet" body={remotes.length ? "Up to four of your remotes at once, side by side, stacked or as a grid." : "A remote is made in the Studio (Remotes) from the controls of your devices; up to four show here at once."} /><Button icon="plus" label="Add a remote" onPress={() => open()} /></Block>}
      {shown.length > 0 && !state?.proxy && <Block style={s.note}><Hint>No device holds the connections: the controls answer once one does (Hardware).</Hint></Block>}
      {shown.length > 0 && (
        <View style={[s.room, across && s.across]} onLayout={(e) => { room.current = e.nativeEvent.layout; }}>
          {rows.map((row, i) => (
            <Fragment key={row.join(",")}>
              {i > 0 && border(rowKeys, i - 1, () => (across ? room.current.width : room.current.height), across, across ? "Drag to share the room between the remotes beside each other" : "Drag to share the room between the remotes above and below")}
              <View style={[s.row, { flex: rowShares[i] }, !across && s.across]} onLayout={(e) => { rowWidth.current[i] = e.nativeEvent.layout.width; }}>
                {row.length === 1 ? slot(row[0], 1) : (() => {
                  const shares = remoteShares(row, kept);
                  return row.map((id, j) => (
                    <Fragment key={id}>
                      {j > 0 && border(row, j - 1, () => rowWidth.current[i] ?? 0, true, "Drag to share the room between the remotes beside each other")}
                      {slot(id, shares[j])}
                    </Fragment>
                  ));
                })()}
              </View>
            </Fragment>
          ))}
        </View>
      )}
      <Sheet visible={!!sheet} title={swapping ? `In the place of ${swapping.name}` : "Remotes"} sub={swapping ? undefined : `Up to ${REMOTES_AT_ONCE} at once; a tap adds one or takes it off`} onClose={() => setSheet(null)} height={0.7} keep="hardware.remotesTab">
        {!swapping && (
          <Block>
            <Seg accessibilityLabel="How the remotes are arranged" block value={tv.arrange} onChange={(v) => tabView.set((x) => ({ ...x, arrange: v }))} options={ARRANGEMENTS.map((a) => ({ id: a.id, label: a.label }))} />
            {dragged && <Button kind="secondary" label="Equal shares again" onPress={() => tabView.set((x) => { const { [x.arrange]: _, ...rest } = x.shares ?? {}; return { ...x, shares: rest }; })} />}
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

/**
 * The border between two remotes, dragged to share the room between them (#607); it looks and takes a touch like the
 * one between a flow and its remote. `across` is a bar between columns, dragged sideways; `onDrag` gets the whole
 * movement since the start as a fraction of `room()`, the pixels being shared.
 */
function Border({ across, room, onStart, onDrag, label }: { across: boolean; room: () => number; onStart: () => void; onDrag: (by: number) => void; label: string }) {
  const s = useStyles();
  const at = useRef({ across, room, onStart, onDrag });
  at.current = { across, room, onStart, onDrag };
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { at.current.onStart(); },
    onPanResponderMove: (_e, g) => { const px = at.current.room(); if (px > 0) at.current.onDrag((at.current.across ? g.dx : g.dy) / px); },
  }).panHandlers, []);
  return <View {...pan} style={[s.divider, across ? s.dividerV : s.dividerH]} accessibilityLabel={label}><View style={across ? s.gripV : s.gripH} /></View>;
}

const useStyles = makeStyles((c) => ({
  note: { paddingVertical: 8 },
  // Rows of the room, and the remotes of a row beside each other, each with its share as its weight (#607).
  room: { flex: 1, backgroundColor: c.surfaceSunken },
  across: { flexDirection: "row" },
  row: { flexBasis: 0, minWidth: 0, minHeight: 0 },
  slot: { flexBasis: 0, minWidth: 0, minHeight: 0 },
  divider: { alignItems: "center", justifyContent: "center", backgroundColor: c.surface, borderColor: c.borderSubtle },
  dividerH: { height: BORDER, borderTopWidth: 1, borderBottomWidth: 1 },
  dividerV: { width: BORDER, borderLeftWidth: 1, borderRightWidth: 1 },
  gripH: { width: 44, height: 4, borderRadius: 2, backgroundColor: c.border },
  gripV: { width: 4, height: 44, borderRadius: 2, backgroundColor: c.border },
  head: { flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 12, paddingRight: 4, borderBottomWidth: 1, borderBottomColor: c.borderSubtle, backgroundColor: c.surface },
  name: { ...type("label", "semibold"), color: c.text, flex: 1 },
}));
