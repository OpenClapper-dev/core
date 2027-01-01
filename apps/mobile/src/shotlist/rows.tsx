// The rows and cards of a shot list on the phone and the tablet (docs/features/shot-list.md, "Phone and tablet"): how a
// shot that is left, done or skipped looks, read at arm's length in the sun, so never by colour alone. A phone's row leads
// with a small picture and has the mark at its end; a tablet's has room for the grip, the time and the row's menu too.
import type { ReactNode } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import { clockOf, isHeadingRow, STATE_LABELS, type BlockRow, type Light, type ShotChip, type ShotFacts, type ShotRow, type ShotState, type Slot } from "@openclapper/model";
import type { FileRec } from "../api";
import { coverOf } from "../places/cover";
import { Picture, useSeen } from "../places/picture";
import { FIXED, Icon, IconButton, makeStyles, num, RADIUS, type, useTheme, type IconName } from "../ui";
import { IdPill, LightTag, mins } from "./timing";

export const live = (files: ReadonlyMap<string, FileRec>, id: string | null | undefined) => { const x = id ? files.get(id) : undefined; return x && !x.deleted_at ? x : undefined; };
export const STATE_ICON: Record<ShotState, IconName> = { left: "circle", done: "check", skipped: "skip-forward" };

/** A shot's picture (or the one of its pictures given: `pic`) fitted into a box, or its glyph. `fill`: it fills the box, cut at its edges (a small one in a row). */
export function Thumb({ shot, files, w, h, pic, dim, fill }: { shot: FileRec | undefined; files: ReadonlyMap<string, FileRec>; w: number; h: number; pic?: string; dim?: boolean; fill?: boolean }) {
  const s = useStyles();
  const id = pic ?? (shot ? coverOf(shot, files)?.to : null) ?? null;
  const seen = useSeen(id, files);
  const pw = fill && seen ? Math.max(w, h * seen.aspect) : w, ph = fill && seen ? pw / seen.aspect : h;
  return (
    <View style={[s.pic, { width: w, height: h }]}>
      <View style={dim && { opacity: 0.4 }}>{id ? <Picture seen={seen} width={pw} height={ph} /> : <Icon name={shot ? "film-frame" : "alert"} size={Math.min(32, h / 2)} color={FIXED.white} />}</View>
    </View>
  );
}

/** The mark of a row, 56 dp: empty while it is left, filled with a check when done, dashed with the skip glyph when skipped. Works offline. */
export function Mark({ state, name, small, onPress }: { state: ShotState; name: string; small?: boolean; onPress: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  // Android keeps a removed border style: it is set in every state.
  const look = state === "done" ? { borderColor: c.ok, backgroundColor: c.ok, borderStyle: "solid" as const } : state === "skipped" ? { borderColor: c.textDim, backgroundColor: "transparent", borderStyle: "dashed" as const } : { borderColor: c.border, backgroundColor: c.surface, borderStyle: "solid" as const };
  return (
    <Pressable onPress={onPress} hitSlop={small ? 10 : 6} accessibilityRole="checkbox" accessibilityLabel={`${name}: ${STATE_LABELS[state]}`} accessibilityState={{ checked: state === "skipped" ? "mixed" : state === "done" }}
      style={({ pressed }) => [s.mark, small && s.markSmall, look, pressed && { backgroundColor: state === "done" ? c.okPressed : c.surfaceSunken }]}>
      {state !== "left" && <Icon name={STATE_ICON[state]} size={small ? 22 : 30} color={state === "done" ? c.onOk : c.text} />}
    </Pressable>
  );
}

/** The bar at a row's left edge: green when done, dashed when skipped, red where it is out of its light. */
function Edge({ state, out }: { state: ShotState; out?: boolean }) {
  const s = useStyles();
  const { c } = useTheme();
  if (state === "skipped") return <View pointerEvents="none" style={[s.edge, { overflow: "hidden", gap: 6 }]}>{Array.from({ length: 24 }, (_, i) => <View key={i} style={{ width: 6, height: 6, backgroundColor: c.textDim }} />)}</View>;
  const color = state === "done" ? c.ok : out ? c.danger : null;
  return color && <View pointerEvents="none" style={[s.edge, { backgroundColor: color }]} />;
}
const groundOf = (c: ReturnType<typeof useTheme>["c"], state: ShotState, out?: boolean) => (state === "done" ? c.okTint : state === "skipped" ? c.bg : out ? c.dangerTint : c.surface);

/** The word for a state with its glyph, and whether the server has it yet. */
function StateWord({ state, pending }: { state: ShotState; pending?: boolean }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <View style={s.line2}>
      {state !== "left" && <><Icon name={STATE_ICON[state]} size={16} color={c.text} /><Text style={s.strong}>{STATE_LABELS[state]}</Text></>}
      {pending && <><Icon name="cloud-off" size={16} color={c.text} /><Text style={s.strong} numberOfLines={1}>Not sent yet</Text></>}
    </View>
  );
}
function Problem({ text }: { text: string }) {
  const s = useStyles();
  const { c } = useTheme();
  return <View style={s.problem}><Icon name="warning" size={18} color={c.danger} /><Text style={s.problemText} numberOfLines={2}>{text}</Text></View>;
}

/** The shot's filled short properties in one line. What does not fit is left out whole (it wraps out of sight): cut at the edge, "Lens 50 mm" read "Lens 5". */
function Chips({ chips }: { chips: ShotChip[] }) {
  const s = useStyles();
  const { c } = useTheme();
  const { fontScale } = useWindowDimensions();
  if (!chips.length) return null;
  return (
    <View style={[s.chips, { height: Math.ceil(type("caption").lineHeight! * fontScale) + 5 }]}>
      {/* Stands first in the line, so that a chip as wide as the line wraps, too. */}
      <View style={s.chipsStart} />
      {chips.map((p) => (
        <View key={p.name} style={s.chip}>
          {"yes" in p ? <><Icon name={p.yes ? "check" : "close"} size={14} /><Text style={s.chipText} numberOfLines={1}>{p.name}</Text></> : <Text style={s.chipText} numberOfLines={1}><Text style={{ color: c.textDim }}>{p.name} </Text>{p.value}</Text>}
        </View>
      ))}
    </View>
  );
}

/** When a row starts and how long it takes, as one button that sets the duration (off without `onPress`: offline). */
export function When({ slot, minutes, state, end, onPress }: { slot: Slot | null | undefined; minutes: number | null; state: ShotState; /** At the end of a bar: right-aligned. */ end?: boolean; onPress?: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <Pressable disabled={!onPress} onPress={onPress} hitSlop={4} accessibilityRole="button" accessibilityLabel={`Duration: ${mins(minutes)}`} style={({ pressed }) => [s.when, end && { alignItems: "flex-end", width: undefined, minWidth: 60 }, pressed && { backgroundColor: c.surfaceSunken }]}>
      {slot && <Text style={s.whenAt} numberOfLines={1}>{clockOf(slot.start)}</Text>}
      {!slot && state !== "left" ? <Text style={s.strong} numberOfLines={1}>{STATE_LABELS[state]}</Text> : <Text style={s.whenMin} numberOfLines={1}>{mins(minutes)}</Text>}
    </Pressable>
  );
}

/** What a row or card is drawn with; `wide`: a tablet's. */
export interface RowLook {
  wide: boolean;
  slot: Slot | null | undefined;
  /** The mark is kept on the device and not sent yet. */
  pending: boolean;
  /** The list is being put in order on a phone: the row's menu in place of the mark. */
  arrange: boolean;
  /** The handle to drag it by; null where the order cannot be changed. */
  grip: ReactNode; lifted: boolean;
  onMark: () => void; onOpen: () => void;
  /** Both need a connection: absent without one. */
  onMenu?: () => void; onMinutes?: () => void;
}
export interface ShotLook { r: ShotRow; shot: FileRec | undefined; files: ReadonlyMap<string, FileRec>; name: string; own: string | null; id: { text: string; repeated: boolean } | null; no: number; facts: ShotFacts; light: Light | null; /** Shots have a Light property. */ lit: boolean; problem: string | null }

const range = (x: Slot) => (x.end > x.start ? `${clockOf(x.start)}–${clockOf(x.end)}` : clockOf(x.start));

/** A shot's row. */
export function ShotItem({ r, shot, files, name, own, id, no, facts, light, lit, problem, ...x }: ShotLook & RowLook) {
  const s = useStyles();
  const { c } = useTheme();
  const left = r.state === "left", short = id?.text ?? `#${no}`;
  const title = (
    <View style={s.line1}>
      <IdPill id={id} no={no} state={r.state} />
      <Text style={[s.name, x.wide && s.nameWide, r.state === "done" && s.nameDone, r.state === "skipped" && s.nameSkipped]} numberOfLines={1}>{name}</Text>
      {/* Beside the name, where it shows on a row that is out of its light too and takes no room from the facts. */}
      {x.wide && x.pending && <View accessible accessibilityLabel="Not sent yet"><Icon name="cloud-off" size={20} color={c.text} /></View>}
    </View>
  );
  const menu = x.onMenu && <IconButton plain icon="more-vertical" label={`More for ${short}`} onPress={x.onMenu} />;
  const tag = lit && <LightTag light={light} bare />;
  const second = problem ? <Problem text={problem} />
    : x.arrange ? <Text style={s.text2} numberOfLines={1}>{left ? "" : `${STATE_LABELS[r.state]} · `}{x.slot ? `${range(x.slot)} · ` : ""}{mins(r.minutes)}</Text>
    : x.wide ? <View style={s.line2}>{tag}<Text style={[s.text2, { flexShrink: 0, maxWidth: "62%" }]} numberOfLines={1}>{[own, facts.set ?? (shot ? "No set" : null)].filter(Boolean).join(" · ")}</Text><Chips chips={facts.chips} /></View>
    : !left ? <StateWord state={r.state} pending={x.pending} />
    : <View style={s.line2}>{x.pending && <Icon name="cloud-off" size={16} />}{x.slot && <Text style={s.strong}>{clockOf(x.slot.start)}</Text>}<Text style={s.text2} numberOfLines={1}>{mins(r.minutes)}</Text>{tag}</View>;
  return (
    <Pressable onPress={x.onOpen} accessibilityRole="button" accessibilityLabel={`${short}, ${name}`}
      style={({ pressed }) => [s.row, x.wide && s.rowWide, { backgroundColor: pressed ? c.surfaceSunken : groundOf(c, r.state, !!problem) }, x.lifted && s.lifted]}>
      <Edge state={r.state} out={!!problem} />
      {x.grip}
      {x.wide && <When slot={x.slot} minutes={r.minutes} state={r.state} onPress={x.onMinutes} />}
      {!x.arrange && <Thumb fill shot={shot} files={files} w={x.wide ? 104 : 72} h={x.wide ? 58 : 40} dim={!left} />}
      <View style={s.main}>{title}{second}</View>
      {(x.wide || x.arrange) && menu}
      {!x.arrange && <Mark state={r.state} name={short} onPress={x.onMark} />}
    </Pressable>
  );
}

/** A block's row: one with a time stands in the day like a shot, one without is a heading between the shots. */
export function BlockItem({ r, ...x }: { r: BlockRow } & RowLook) {
  const s = useStyles();
  const { c } = useTheme();
  const end = <>{(x.wide || x.arrange) && x.onMenu && <IconButton plain icon="more-vertical" label={`More for ${r.name}`} onPress={x.onMenu} />}{!x.arrange && <Mark small state={r.state} name={r.name || "Block"} onPress={x.onMark} />}</>;
  const done = r.state === "done";
  if (isHeadingRow(r)) {
    return (
      <Pressable onPress={x.onOpen} accessibilityRole="header" accessibilityLabel={r.name} style={({ pressed }) => [s.row, s.heading, x.wide && s.rowWide, { minHeight: 48, backgroundColor: pressed ? c.surfaceSunken : c.bg }, x.lifted && s.lifted]}>
        {x.grip}
        <View style={[s.rule, { flex: 0, width: 18 }]} />
        <Text style={[s.headingText, done && s.nameDone]} numberOfLines={2}>{r.name || "Block"}</Text>
        <View style={s.rule} />
        {x.pending && <Icon name="cloud-off" size={16} />}
        {end}
      </Pressable>
    );
  }
  return (
    <Pressable onPress={x.onOpen} accessibilityRole="button" accessibilityLabel={`Block: ${r.name}`} style={({ pressed }) => [s.row, x.wide && s.rowWide, { minHeight: 56, backgroundColor: pressed ? c.surfaceSunken : done ? c.okTint : c.bg }, x.lifted && s.lifted]}>
      <Edge state={r.state} />
      {x.grip}
      {x.wide && <When slot={x.slot} minutes={r.minutes} state={r.state} onPress={x.onMinutes} />}
      {!x.arrange && <View style={{ width: x.wide ? 104 : 72, alignItems: "center" }}><View style={s.tile}><Icon name="hourglass" size={20} /></View></View>}
      <View style={s.main}>
        <Text style={[s.name, x.wide && s.nameWide, { fontFamily: type("body").fontFamily, flex: undefined }, done && s.nameDone]} numberOfLines={1}>{r.name || "Block"}</Text>
        {!x.wide && (done && !x.arrange ? <StateWord state="done" pending={x.pending} /> : <Text style={s.text2} numberOfLines={1}>{x.slot ? `${range(x.slot)} · ` : ""}{mins(r.minutes)}</Text>)}
        {x.wide && x.pending && <StateWord state="left" pending />}
      </View>
      {end}
    </Pressable>
  );
}

/** A shot as a card: the picture across the width with its state as a large mark on it, the row's bar under it. */
export function ShotCard({ r, shot, files, name, own, id, no, facts, light, lit, problem, width, ...x }: ShotLook & RowLook & { width: number }) {
  const s = useStyles();
  const { c } = useTheme();
  const left = r.state === "left", inner = width - 6, short = id?.text ?? `#${no}`;
  const edge = r.state === "done" ? { borderColor: c.ok, borderWidth: 3, borderStyle: "solid" as const } : r.state === "skipped" ? { borderColor: c.textDim, borderWidth: 3, borderStyle: "dashed" as const } : { borderColor: problem ? c.danger : c.border, borderWidth: 3, borderStyle: "solid" as const };
  return (
    <Pressable onPress={x.onOpen} accessibilityRole="button" accessibilityLabel={`${short}, ${name}`} style={[s.card, { width, backgroundColor: groundOf(c, r.state, !!problem) }]}>
      <View style={s.cardPic}>
        <Thumb shot={shot} files={files} w={inner} h={Math.round((inner * 9) / 16)} dim={!left} />
        {lit && <View style={s.cardLight}><LightTag light={light} bare /></View>}
        {!left && (
          <View style={s.over} pointerEvents="none">
            <View style={[s.big, r.state === "skipped" ? { borderStyle: "dashed", backgroundColor: FIXED.black } : { borderStyle: "solid", backgroundColor: c.ok }]}><Icon name={STATE_ICON[r.state]} size={48} color={r.state === "done" ? c.onOk : FIXED.white} /></View>
            <Text style={s.bigWord}>{STATE_LABELS[r.state]}{x.pending ? " · not sent yet" : ""}</Text>
          </View>
        )}
      </View>
      <View style={s.cardBar}>
        <View style={s.main}>
          <View style={s.line1}><IdPill id={id} no={no} state={r.state} /><Text style={[s.name, r.state === "done" && s.nameDone, r.state === "skipped" && s.nameSkipped]} numberOfLines={1}>{name}</Text></View>
          {problem ? <Problem text={problem} /> : <View style={s.line2}><Text style={[s.text2, { flexShrink: 0, maxWidth: "62%" }]} numberOfLines={1}>{[own, facts.set ?? (shot ? "No set" : null)].filter(Boolean).join(" · ")}</Text><Chips chips={facts.chips} /></View>}
        </View>
        <When end slot={x.slot} minutes={r.minutes} state="left" onPress={x.onMinutes} />
        <Mark state={r.state} name={short} onPress={x.onMark} />
      </View>
      {/* The outline is drawn last, over the picture and the bar: drawn by the card itself, Android lost its bottom edge. */}
      <View pointerEvents="none" style={[s.cardEdge, edge]} />
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  pic: { alignItems: "center", justifyContent: "center", backgroundColor: FIXED.photoBg, borderRadius: RADIUS.xs, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 72, paddingVertical: 6, paddingLeft: 14, paddingRight: 10, borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  rowWide: { gap: 12, minHeight: 88, paddingVertical: 8, paddingRight: 14 },
  lifted: { borderWidth: 2, borderColor: c.accent, borderRadius: RADIUS.sm },
  edge: { position: "absolute", left: 0, top: 0, bottom: 0, width: 6 },
  main: { flex: 1, minWidth: 0, gap: 2 },
  line1: { flexDirection: "row", alignItems: "center", gap: 8 },
  line2: { flexDirection: "row", alignItems: "center", gap: 6, overflow: "hidden" },
  name: { ...type("body", "bold"), color: c.text, flex: 1, minWidth: 0, textDecorationLine: "none" },
  nameWide: { ...type("title", "bold"), color: c.text },
  nameDone: { fontFamily: type("body").fontFamily, textDecorationLine: "line-through" },
  nameSkipped: { fontFamily: type("body").fontFamily, color: c.textDim },
  text2: { ...type("small"), ...num, color: c.textDim },
  strong: { ...type("small", "bold"), ...num, color: c.text },
  problem: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  problemText: { ...type("small", "bold"), color: c.text, flexShrink: 1 },
  mark: { width: 56, height: 56, borderRadius: 28, borderWidth: 3, alignItems: "center", justifyContent: "center" },
  markSmall: { width: 40, height: 40, borderRadius: 20, marginHorizontal: 8 },
  when: { width: 88, minHeight: 48, justifyContent: "center", borderRadius: RADIUS.sm },
  whenAt: { ...type("body", "bold"), ...num, color: c.text },
  whenMin: { ...type("caption"), ...num, color: c.textDim },
  chips: { flexDirection: "row", flexWrap: "wrap", alignContent: "flex-start", columnGap: 6, rowGap: 8, overflow: "hidden", flex: 1, minWidth: 0 },
  chipsStart: { width: 1, height: "100%", marginRight: -7 },
  chip: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 9, paddingVertical: 1, borderRadius: RADIUS.pill, borderWidth: 1.5, borderColor: c.border },
  chipText: { ...type("caption", "semibold"), color: c.text, flexShrink: 1 },
  tile: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: RADIUS.sm, borderWidth: 2, borderStyle: "dashed", borderColor: c.border },
  heading: { paddingVertical: 2 },
  headingText: { ...type("overline", "bold"), color: c.text, flexShrink: 1, textDecorationLine: "none" },
  rule: { flex: 1, height: 2, backgroundColor: c.border },
  // No overflow: "hidden" here: with it, the tablet drew the cards empty (seen on Android; cause not pinned down).
  card: { borderRadius: RADIUS.md, padding: 3 },
  cardEdge: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: RADIUS.md },
  cardPic: { overflow: "hidden", borderTopLeftRadius: RADIUS.md, borderTopRightRadius: RADIUS.md },
  cardLight: { position: "absolute", top: 10, left: 10, paddingHorizontal: 10, paddingVertical: 2, backgroundColor: c.surface, borderRadius: RADIUS.pill, borderWidth: 1.5, borderColor: c.border },
  cardBar: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8, paddingLeft: 10, paddingRight: 8 },
  over: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", gap: 8 },
  big: { width: 84, height: 84, borderRadius: 42, borderWidth: 4, borderColor: FIXED.white, alignItems: "center", justifyContent: "center" },
  bigWord: { ...type("small", "bold"), color: FIXED.white, backgroundColor: FIXED.black, paddingHorizontal: 12, borderRadius: RADIUS.pill, overflow: "hidden" },
}));
