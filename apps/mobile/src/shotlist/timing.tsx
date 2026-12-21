// INTERIM (#617): the timing of a shot list on the tablet (docs/features/shot-list.md, "Timing"): a light as a tag, a
// shot's ID as a pill, the plan on the band, a budget per light, the sum of the day, the lines between the rows, and
// the sheets for a duration, a block and the crew call. The rules are @openclapper/model's, shared with the Studio.
import { useEffect, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import {
  clockOf, crossed, fmtLeft, LIGHT_LABELS, MAX_BLOCK_NAME, MAX_MINUTES, parseClock, slotProblem, windowsOf,
  type Budget, type DayMinutes, type Light, type Plan, type ShotListRow, type Slot,
} from "@openclapper/model";
import { Button, FIXED, Icon, IconButton, Input, makeStyles, num, RADIUS, Sheet, type, useTheme, type IconName, type Palette } from "../ui";

export const LIGHT_ICON: Record<Light | "any", IconName> = { dawn: "sunrise", golden: "sun-low", day: "sun", dusk: "sunset", night: "moon", any: "bulb" };
export const lightLabel = (l: Light | null) => (l ? LIGHT_LABELS[l] : "Any time");
/** A light's colour as on the band: blue hour for dawn and dusk, golden, day light, night dark; fixed over both themes. */
export const lightColors = (c: Palette, l: Light | null): { bg: string; fg: string } =>
  l === "dawn" || l === "dusk" ? { bg: c.accent, fg: c.onAccent } : l === "golden" ? { bg: c.warn, fg: FIXED.black } : l === "day" ? { bg: FIXED.white, fg: FIXED.black } : l === "night" ? { bg: FIXED.black, fg: FIXED.white } : { bg: c.surfaceSunken, fg: c.text };
/** A span of minutes; nothing planned reads "0 min". */
export const span = (m: number) => (m <= 0 ? "0 min" : fmtLeft(m));
const spans = (ws: readonly (readonly [number, number])[]) => ws.map((w) => `${clockOf(w[0])}–${clockOf(w[1])}`).join(", ");
/** The blocks offered by name, with a usual duration; any other name can be typed. */
export const BLOCK_NAMES: [string, number][] = [["Pause", 15], ["Lens switch", 15], ["Meal", 30], ["Company move", 30], ["Rework the scene", 30]];
const PRESETS = [5, 10, 15, 20, 30, 45, 60, 90, 120];

/** The light a shot needs: the band's colour as a key, an icon and the word. */
export function LightTag({ light }: { light: Light | null }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <View style={s.tag}>
      <View style={[s.key, { backgroundColor: lightColors(c, light).bg }]} />
      <Icon name={LIGHT_ICON[light ?? "any"]} size={16} />
      <Text style={s.tagText}>{lightLabel(light)}</Text>
    </View>
  );
}

/**
 * What names a shot in the list: its ID as a pill (thin outline, sunken, bold tabular digits), so it does not run
 * into the time beside it; without an ID the running number "#9" in the same shape, dashed and muted.
 */
export function IdPill({ id, no, done, big }: { id: string | null; no: number; done?: boolean; big?: boolean }) {
  const s = useStyles();
  const plain = id == null;
  return (
    <View style={[s.pill, big && s.pillBig, plain && s.pillPlain]}>
      <Text style={[s.pillText, big && s.pillTextBig, (plain || done) && s.pillTextDim]} numberOfLines={1}>{id ?? `#${no}`}</Text>
    </View>
  );
}

/** A piece of the plan on the band's axis: a shot in its light's colour with its label, or a block. */
export interface StripItem { key: string; start: number; end: number; label: string; light: Light | null; block: boolean; out: boolean }

/** The plan under the band, on the same axis (`at`: minutes to percent), with the crew call marked. */
export function PlanStrip({ items, at, call, slim }: { items: StripItem[]; at: (min: number) => number; call: number | null; slim?: boolean }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <View style={{ marginTop: 3 }}>
      <View style={[s.plan, slim && { height: 22 }]} accessibilityLabel="The shots and blocks on the day's time axis">
        {items.map((x) => {
          const col = lightColors(c, x.light);
          return (
            <View key={x.key} style={[s.piece, { left: `${at(x.start)}%`, width: `${Math.max(0.3, at(x.end) - at(x.start))}%` },
              x.block ? s.pieceBlock : { backgroundColor: col.bg }, x.out && s.pieceOut]}>
              {!x.block && <Text style={[s.pieceText, { color: x.out ? c.text : col.fg }]} numberOfLines={1}>{x.label}</Text>}
            </View>
          );
        })}
      </View>
      {call != null && !slim && (
        <View style={[s.call, { left: `${at(call)}%` }]} pointerEvents="none">
          <View style={s.callTag}><Text style={s.callTagText}>Crew call {clockOf(call)}</Text></View>
        </View>
      )}
    </View>
  );
}

/** What a light has left: over its budget, shots pushed out of it by the order, or what is spare. */
function BudgetState({ b }: { b: Budget }) {
  const s = useStyles();
  const { c } = useTheme();
  const [icon, text, tone] = b.capacity == null ? ["clock", "No window", c.textDim] as const
    : b.over > 0 ? ["warning", `${fmtLeft(b.over)} over`, c.danger] as const
      : b.out > 0 ? ["alert", `${b.out} out of the light`, c.warn] as const
        : ["check", `${span(b.capacity - b.planned - b.between)} spare`, c.ok] as const;
  return <View style={[s.state, { borderColor: tone }]}><Icon name={icon} size={16} color={tone} /><Text style={s.stateText}>{text}</Text></View>;
}

/** One light's budget: what its shots need and what stands between them, against how long the light lasts from the start. */
function BudgetCard({ b, sun, from, width }: { b: Budget; sun: DayMinutes; from: number; width: `${number}%` }) {
  const s = useStyles();
  const { c } = useTheme();
  const need = b.planned + b.between, scale = Math.max(need, b.capacity ?? 0, 1);
  const wins = b.light ? windowsOf(sun, b.light).filter((w) => w[1] > from).map((w) => [Math.max(w[0], from), w[1]] as const) : [];
  const w = (m: number) => `${Math.min(100, (m / scale) * 100)}%` as const;
  return (
    <View style={[s.budget, { width }, b.over > 0 && s.budgetOver]}>
      <View style={s.budgetTop}><LightTag light={b.light} /><Text style={s.dim}>{b.shots} {b.shots === 1 ? "shot" : "shots"}</Text><View style={{ flex: 1 }} /><BudgetState b={b} /></View>
      {b.capacity != null && (
        <View style={s.meter}>
          <View style={[s.meterPart, { left: 0, width: w(b.planned), backgroundColor: c.text }]} />
          {b.between > 0 && <View style={[s.meterPart, s.meterMid, { left: w(b.planned), width: w(b.between) }]} />}
          {b.over > 0 && <View style={[s.meterPart, { left: w(b.capacity), right: 0, backgroundColor: c.danger }]} />}
        </View>
      )}
      <Text style={s.nums}>
        <Text style={s.strong}>{span(b.planned)}</Text>{b.between > 0 && <> + <Text style={s.strong}>{span(b.between)}</Text> in between</>}
        {b.capacity != null ? <> of {span(b.capacity)} <Text style={s.dim}>({spans(wins) || "none left"})</Text></> : " at any time"}
        {b.over === 0 && b.out > 0 && <Text style={s.dim}> · fits in sum, not in this order</Text>}
        {b.unset > 0 && <Text style={s.dim}> · {b.unset} without a duration</Text>}
      </Text>
    </View>
  );
}

/** The budgets of the lights the list's shots need: two or three a row in landscape, one upright. */
export function Budgets({ p, sun, portrait }: { p: Plan; sun: DayMinutes; portrait: boolean }) {
  if (!p.budgets.length) return null;
  const width = portrait ? "100%" : p.budgets.length === 2 ? "49.4%" : "32.6%";
  return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{p.budgets.map((b) => <BudgetCard key={b.light ?? "any"} b={b} sun={sun} from={p.from} width={width} />)}</View>;
}

/** The start, the sum and the wrap; with `problems` (the slim bar) also what does not fit. */
export function Summary({ p, call, live, noLight, problems }: { p: Plan; call: number | null; live: boolean; noLight?: boolean; problems?: boolean }) {
  const s = useStyles();
  const { c } = useTheme();
  const over = p.budgets.filter((b) => b.over > 0);
  return (
    <View style={s.sum}>
      <View style={s.sumItem}><Icon name="clock" size={16} color={c.textDim} /><Text style={s.sumText}>{live ? "From now" : call != null ? "Crew call" : "No crew call: starts with the light"} <Text style={s.strong}>{clockOf(p.from)}</Text></Text></View>
      <Text style={s.sumText}><Text style={s.strong}>{span(p.total)}</Text> planned{live ? " for what is left" : ""}{p.blocks > 0 ? `, ${span(p.blocks)} of it blocks` : ""}</Text>
      <Text style={s.sumText}>Wrap <Text style={s.strong}>{clockOf(p.wrap)}</Text></Text>
      {p.unset > 0 && <Text style={s.sumText}>{p.unset} {p.unset === 1 ? "shot" : "shots"} without a duration</Text>}
      {noLight && <Text style={s.sumText}>No Light property on shots: make one in the Studio to plan by the light.</Text>}
      {problems && over.map((b) => <View key={b.light ?? "any"} style={[s.state, { borderColor: c.danger }]}><Icon name="warning" size={16} color={c.danger} /><Text style={s.stateText}>{lightLabel(b.light)}: {fmtLeft(b.over)} over</Text></View>)}
      {problems && p.out > 0 && <View style={[s.state, { borderColor: c.warn }]}><Icon name="alert" size={16} color={c.warn} /><Text style={s.stateText}>{p.out} {p.out === 1 ? "shot" : "shots"} out of the light</Text></View>}
    </View>
  );
}

/** The lines the agenda draws above a row: the crew call, the sun's times passed since the row before, the wait. */
export function Marks({ first, call, sun, after, slot, light }: { first: boolean; call: number | null; sun: DayMinutes; after: number; slot: Slot; light: Light | null | undefined }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <>
      {first && call != null && <View style={[s.mark, s.markCall]}><Icon name="clock" size={16} color={c.accent} /><Text style={s.markStrong}>Crew call {clockOf(call)}</Text><View style={s.markRule} /></View>}
      {crossed(sun, after, slot.start).map((x) => <View key={x.key} style={s.mark}><View style={[s.markRule, { flex: 0, width: 40 }]} /><Text style={s.markStrong}>{x.label} {clockOf(x.at)}</Text><View style={s.markRule} /></View>)}
      {light !== undefined && slot.wait > 0 && slot.window && <View style={[s.mark, { paddingLeft: 64 }]}><Icon name="hourglass" size={16} color={c.textDim} /><Text style={s.markWait}>Waits {fmtLeft(slot.wait)} for {lightLabel(light).toLowerCase()} ({clockOf(slot.window[0])})</Text></View>}
    </>
  );
}

/** A row's time and its duration, as one button: a tap sets the duration (a block: opens it). */
export function When({ slot, minutes, out, live, onPress }: { slot: Slot | null | undefined; minutes: number | null; out?: boolean; live: boolean; onPress?: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <Pressable style={({ pressed }) => [s.when, out && { borderColor: c.danger, borderWidth: 2 }, pressed && { backgroundColor: c.surfaceSunken }]} accessibilityRole="button" accessibilityLabel={`Duration: ${minutes == null ? "not set" : fmtLeft(minutes)}`} onPress={onPress} disabled={!onPress} hitSlop={4}>
      {slot ? <Text style={s.whenAt}>{clockOf(slot.start)}<Text style={s.whenTo}>–{clockOf(slot.end)}</Text></Text> : <Text style={s.whenTo}>{live ? "done" : "–"}</Text>}
      <View style={s.whenMin}><Icon name="hourglass" size={14} color={c.textDim} /><Text style={s.dim}>{minutes == null ? "Set" : fmtLeft(minutes)}</Text></View>
    </Pressable>
  );
}

/** What the plan says of a row: for a shot its light and window, when it is planned, and what is wrong. */
export function PlanLine({ row, slot, light, sun, live }: { row: ShotListRow; slot: Slot | null | undefined; light: Light | null; sun: DayMinutes | null; live: boolean }) {
  const s = useStyles();
  const { c } = useTheme();
  const prob = row.kind === "shot" && slot ? slotProblem(light, slot) : null;
  const planned = slot ? <Text style={s.lineText}>Planned <Text style={s.strong}>{clockOf(slot.start)}–{clockOf(slot.end)}</Text></Text> : <Text style={s.lineText}>{live ? "Done" : sun ? "" : "No times: the list's location has no Position"}</Text>;
  if (row.kind === "block") return <View style={s.line}>{planned}<Text style={[s.lineText, s.dim]}>Everything after it moves with its duration.</Text></View>;
  return (
    <View style={s.line}>
      <LightTag light={light} />
      {sun && <Text style={s.lineText}>{light ? spans(windowsOf(sun, light)) || "Not on this day" : "No window: any time"}</Text>}
      {planned}
      {prob && <View style={s.prob}><Icon name="warning" size={16} color={c.danger} /><Text style={s.probText}>{prob}</Text></View>}
    </View>
  );
}

/** Minutes with five back and forth. */
export function Stepper({ value, onSet }: { value: number | null; onSet: (m: number | null) => void }) {
  const s = useStyles();
  return (
    <View style={s.stepper}>
      <IconButton icon="minus" label="5 minutes less" disabled={!value} onPress={() => onSet(Math.max(0, (value ?? 0) - 5) || null)} />
      <Text style={s.stepValue}>{value == null ? "Not set" : fmtLeft(value)}</Text>
      <IconButton icon="plus" label="5 minutes more" disabled={(value ?? 0) >= MAX_MINUTES} onPress={() => onSet(Math.min(MAX_MINUTES, (value ?? 0) + 5))} />
    </View>
  );
}

/**
 * A tap on a row's time: how long a shot takes, or a block's name and duration (ticked and removed here too). Each
 * change is saved at once and needs a connection; a block's tick works offline as a shot's does.
 */
export function DurSheet({ row, title, fresh, online, planLine, onPatch, onTick, onRemove, onClose }: {
  row: ShotListRow; title: string; fresh?: boolean; online: boolean; planLine: ReactNode;
  onPatch: (c: { minutes?: number | null; name?: string }) => void; onTick: () => void; onRemove: () => void; onClose: () => void;
}) {
  const s = useStyles();
  const [name, setName] = useState(row.kind === "block" ? row.name : "");
  useEffect(() => { if (row.kind === "block") setName(row.name); }, [row.kind === "block" ? row.name : ""]);
  const commitName = (n = name) => { if (row.kind === "block" && n !== row.name) onPatch({ name: n.slice(0, MAX_BLOCK_NAME) }); };
  return (
    <Sheet visible title={title} onClose={() => { commitName(); onClose(); }} height={0.7} keep="shotlist.duration" doneLabel="Done" onDone={() => { commitName(); onClose(); }}>
      {row.kind === "block" && (
        <>
          <Input value={name} onChangeText={setName} onEndEditing={() => commitName()} editable={online} placeholder="Name of the block" maxLength={MAX_BLOCK_NAME} />
          <View style={s.presets}>{BLOCK_NAMES.map(([n]) => <Button key={n} kind={row.name === n ? "primary" : "secondary"} label={n} disabled={!online} onPress={() => { setName(n); onPatch({ name: n }); }} style={s.preset} />)}</View>
        </>
      )}
      <View style={s.presets}>{PRESETS.map((m) => <Button key={m} kind={row.minutes === m ? "primary" : "secondary"} label={fmtLeft(m)} disabled={!online} onPress={() => onPatch({ minutes: m })} style={s.preset} />)}</View>
      {online && <Stepper value={row.minutes} onSet={(m) => onPatch({ minutes: row.kind === "block" ? m ?? 0 : m })} />}
      {planLine}
      {!online && <Text style={s.dim}>Durations and blocks change with a connection; the tick works offline.</Text>}
      {fresh && <Text style={[s.dim, { textAlign: "center" }]}>It is added at the end of the list: drag it to its place. "Add a block after this" in a row's menu puts one right there.</Text>}
      <View style={s.sheetActions}>
        {row.kind === "block"
          ? <><Button kind="secondary" icon="trash" label="Remove" disabled={!online} onPress={() => { onClose(); onRemove(); }} style={{ flex: 1 }} /><Button kind={row.done ? "secondary" : "primary"} icon="check" label={row.done ? "Done: undo" : "Mark as done"} onPress={onTick} style={{ flex: 1 }} /></>
          : <Button kind="secondary" label="No duration" disabled={!online || row.minutes == null} onPress={() => { onPatch({ minutes: null }); onClose(); }} style={{ flex: 1 }} />}
      </View>
    </Sheet>
  );
}

/** The crew call in the list's sheet: typed as HH:MM with a quarter of an hour back and forth (the app has no time picker). */
export function CrewCall({ value, onChange, sun }: { value: string | null; onChange: (v: string | null) => void; sun: DayMinutes | null }) {
  const s = useStyles();
  const { c } = useTheme();
  const [text, setText] = useState(value ?? "");
  useEffect(() => setText(value ?? ""), [value]);
  const m = value ? parseClock(value) : null;
  const bad = text.trim() !== "" && parseClock(text) == null;
  const set = (min: number) => onChange(clockOf(Math.max(0, Math.min(1439, min))));
  const day = sun?.sunrise != null && sun.sunset != null && m != null ? Math.max(0, sun.sunset - Math.max(m, sun.sunrise)) : null;
  return (
    <>
      <Text style={s.label}>Crew call · when the day starts for the crew</Text>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <IconButton icon="minus" label="A quarter of an hour earlier" disabled={m == null} onPress={() => set((m ?? 0) - 15)} />
        <Input value={text} onChangeText={setText} onEndEditing={() => { const v = parseClock(text); if (text.trim() === "") onChange(null); else if (v != null) set(v); }}
          placeholder="HH:MM" maxLength={5} keyboardType="numbers-and-punctuation" style={[{ flex: 1 }, bad && { borderColor: c.danger }]} />
        <IconButton icon="plus" label="A quarter of an hour later" disabled={m == null} onPress={() => set((m ?? 0) + 15)} />
        <Button kind="secondary" label="No crew call" disabled={value == null} onPress={() => onChange(null)} />
      </View>
      <Text style={s.hint}>{bad ? "Not a time yet: HH:MM" : m == null ? "Not set: the first shot starts when its light does." : `The plan starts at the crew call; a shot whose light begins later waits for it.${sun?.sunrise != null ? ` Sunrise ${clockOf(sun.sunrise)}.` : ""}${day != null ? ` Daylight from the crew call: ${span(day)}.` : ""}`}</Text>
    </>
  );
}

const useStyles = makeStyles((c) => ({
  tag: { flexDirection: "row", alignItems: "center", gap: 6, height: 30, paddingHorizontal: 10, borderRadius: RADIUS.pill, borderWidth: 1.5, borderColor: c.border, alignSelf: "flex-start" },
  key: { width: 12, height: 12, borderRadius: RADIUS.xs, borderWidth: 1, borderColor: c.border },
  tagText: { ...type("small", "semibold"), color: c.text },
  pill: { alignSelf: "center", minWidth: 44, maxWidth: 76, paddingHorizontal: 6, paddingVertical: 3, borderRadius: RADIUS.sm, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSunken, alignItems: "center" },
  pillBig: { maxWidth: 160, paddingHorizontal: 12, paddingVertical: 6 },
  pillPlain: { borderStyle: "dashed", backgroundColor: "transparent" },
  pillText: { ...type("label", "bold"), ...num, fontFamily: "monospace", fontWeight: "700", color: c.text },
  pillTextBig: { ...type("heading", "bold"), fontFamily: "monospace", fontWeight: "700" },
  pillTextDim: { color: c.textDim, fontWeight: "400" },
  plan: { height: 30, overflow: "hidden", borderRadius: RADIUS.xs, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  piece: { position: "absolute", top: 0, bottom: 0, alignItems: "center", justifyContent: "center", borderLeftWidth: 1, borderLeftColor: c.border },
  pieceBlock: { backgroundColor: c.surfaceSunken, borderWidth: 1, borderStyle: "dashed", borderColor: c.textDim },
  pieceOut: { backgroundColor: c.dangerTint, borderWidth: 2, borderColor: c.danger },
  pieceText: { ...type("caption", "bold"), fontFamily: "monospace", fontWeight: "700" },
  call: { position: "absolute", top: -4, bottom: -4, width: 2, marginLeft: -1, backgroundColor: c.accent, alignItems: "center" },
  callTag: { position: "absolute", top: -24, width: 140, alignItems: "center" },
  callTagText: { ...type("caption", "bold"), color: c.onAccent, backgroundColor: c.accent, paddingHorizontal: 6, borderRadius: RADIUS.xs, overflow: "hidden" },
  state: { flexDirection: "row", alignItems: "center", gap: 4, height: 30, paddingHorizontal: 10, borderRadius: RADIUS.pill, borderWidth: 1.5, backgroundColor: c.surface },
  stateText: { ...type("small", "semibold"), color: c.text },
  budget: { gap: 8, padding: 12, borderRadius: RADIUS.sm, borderWidth: 1, borderColor: c.borderSubtle, backgroundColor: c.surface },
  budgetOver: { borderWidth: 2, borderColor: c.danger, backgroundColor: c.dangerTint },
  budgetTop: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  meter: { height: 14, borderRadius: RADIUS.xs, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, overflow: "hidden" },
  meterPart: { position: "absolute", top: 0, bottom: 0 },
  meterMid: { backgroundColor: c.surfaceSunken, borderWidth: 1, borderStyle: "dashed", borderColor: c.textDim },
  nums: { ...type("small"), color: c.text },
  strong: { fontFamily: type("body", "bold").fontFamily, color: c.text, ...num },
  dim: { ...type("small"), color: c.textDim },
  sum: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, columnGap: 18 },
  sumItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  sumText: { ...type("small"), color: c.textDim },
  mark: { flexDirection: "row", alignItems: "center", gap: 10, height: 34, paddingHorizontal: 16, backgroundColor: c.surfaceSunken, borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  markCall: { backgroundColor: c.accentTint, paddingLeft: 64 },
  markRule: { flex: 1, height: 1, backgroundColor: c.border },
  markStrong: { ...type("small", "bold"), ...num, color: c.text },
  markWait: { ...type("small"), fontStyle: "italic", color: c.textDim },
  when: { minWidth: 172, height: 56, paddingHorizontal: 12, borderRadius: RADIUS.sm, borderWidth: 1.5, borderColor: c.border, backgroundColor: c.surface, alignItems: "flex-end", justifyContent: "center", gap: 2 },
  whenAt: { ...type("title", "bold"), ...num, color: c.text },
  whenTo: { ...type("small"), ...num, color: c.textDim },
  whenMin: { flexDirection: "row", alignItems: "center", gap: 4 },
  line: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
  lineText: { ...type("small"), ...num, color: c.text },
  prob: { flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1 },
  probText: { ...type("small", "bold"), color: c.text, flexShrink: 1 },
  stepper: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 16 },
  stepValue: { ...type("heading", "bold"), ...num, minWidth: 150, textAlign: "center", color: c.text },
  presets: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  preset: { minWidth: 120, flexGrow: 1 },
  sheetActions: { flexDirection: "row", gap: 8, marginTop: 8 },
  label: { ...type("small", "semibold"), color: c.textDim, marginBottom: 6, marginTop: 12 },
  hint: { ...type("small"), color: c.textDim, marginTop: 4 },
}));
