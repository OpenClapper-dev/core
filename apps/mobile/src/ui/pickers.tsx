/**
 * The phone's date and time pickers (#620; docs/design.md, "Dates and times"): the Studio's conventions in the
 * bottom sheet. What a typed text means, how a day is shown and the calendar's weeks are @openclapper/model's.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { addMonths, calendarWeeks, inRange, localDate, localTime, MONTHS, readDate, readTime, showDate, timeColumns, WEEKDAYS, withHour } from "@openclapper/model";
import { Button, IconButton } from "./actions";
import { Hint, Icon } from "./core";
import { Input } from "./forms";
import { Sheet } from "./overlays";
import { BORDER, makeStyles, num, RADIUS, SIZE, type, useTheme } from "./theme";

interface PickerProps {
  title: string;
  value: string | null;
  /** May be emptied: offers Clear. */
  clearable?: boolean;
  /** The first and the last value that can be entered, both included. */
  min?: string;
  max?: string;
  /** Called once, with what was picked; the sheet closes with it. */
  onPick: (value: string | null) => void;
  onClose: () => void;
}

/** The value typed instead of picked; handed on with the keyboard's Done, marked while it cannot be read. */
function Typed({ read, placeholder, hint, keyboard, onLive, onRead }: { read: (text: string) => string | null; placeholder: string; hint: string; keyboard?: "numbers-and-punctuation"; /** Every readable text on the way. */ onLive?: (value: string) => void; onRead: (value: string) => void }) {
  const { c } = useTheme();
  const [text, setText] = useState("");
  const got = read(text), bad = text.trim() !== "" && got === null;
  return (
    <View style={{ gap: 4 }}>
      <Input value={text} onChangeText={(t) => { setText(t); const v = read(t); if (v !== null) onLive?.(v); }} placeholder={placeholder} autoCapitalize="none" autoCorrect={false} returnKeyType="done" keyboardType={keyboard} accessibilityLabel={placeholder}
        submitBehavior={got === null ? "submit" : "blurAndSubmit"} onSubmitEditing={() => { if (got !== null) onRead(got); }} style={bad && { borderColor: c.danger }} />
      <Hint>{bad ? hint : got ?? " "}</Hint>
    </View>
  );
}

/** A day (YYYY-MM-DD) from a calendar, or typed. A tap on a day picks it. */
export function DateSheet({ title, value, clearable, min, max, onPick, onClose }: PickerProps) {
  const s = useStyles();
  const today = localDate();
  const within = (d: string) => (min && d < min ? min : max && d > max ? max : d);
  const [cur, setCur] = useState(() => within(value ?? today));
  const [months, setMonths] = useState(false);
  const [y, m] = cur.split("-").map(Number);
  const pick = (d: string | null) => { onPick(d); onClose(); };
  const page = months ? 12 : 1, unit = months ? "year" : "month";
  /** The day a page back or on, null when that page has none that can be picked. */
  const turned = (by: number) => { const d = within(addMonths(cur, by * page)), n = months ? 4 : 7; return d.slice(0, n) === cur.slice(0, n) ? null : d; };
  const back = turned(-1), on = turned(1);
  const read = (t: string) => { const d = readDate(t, today); return d !== null && inRange(d, min, max) ? d : null; };
  return (
    <Sheet visible title={title} sub={value ? showDate(value) : "No date"} onClose={onClose} leadLabel="Cancel" doneLabel={null}>
      <Typed read={(t) => { const d = read(t); return d && showDate(d); }} placeholder="Type a day: 22.12., 5 jan, +3" hint="Not a day that can be picked" onRead={(shown) => pick(read(shown))} />
      <View style={s.head}>
        <IconButton icon="chevron-left" label={`Previous ${unit}`} disabled={!back} onPress={() => setCur(back!)} />
        <Pressable onPress={() => setMonths(!months)} accessibilityRole="button" accessibilityHint={months ? "Back to the days" : "Choose a month"} accessibilityState={{ expanded: months }} style={({ pressed }) => [s.title, pressed && s.pressed]}>
          <Text style={s.titleText} accessibilityLiveRegion="polite">{months ? y : `${MONTHS[m - 1]} ${y}`}</Text>
        </Pressable>
        <IconButton icon="chevron-right" label={`Next ${unit}`} disabled={!on} onPress={() => setCur(on!)} />
      </View>
      {months ? (
        <View style={s.months}>
          {MONTHS.map((name, i) => {
            const ym = `${cur.slice(0, 4)}-${String(i + 1).padStart(2, "0")}`;
            return (
              <View key={name} style={s.month}>
                <Cell text={name.slice(0, 3)} label={`${name} ${y}`} on={i + 1 === m} today={ym === today.slice(0, 7)} disabled={(!!min && ym < min.slice(0, 7)) || (!!max && ym > max.slice(0, 7))}
                  onPress={() => { setCur(within(addMonths(cur, i + 1 - m))); setMonths(false); }} />
              </View>
            );
          })}
        </View>
      ) : (
        <View>
          <View style={s.week}>{WEEKDAYS.map((d) => <Text key={d} style={s.weekday} accessibilityLabel={d}>{d.slice(0, 2)}</Text>)}</View>
          {calendarWeeks(cur).map((week) => (
            <View key={week[0]} style={s.week}>
              {week.map((d) => <View key={d} style={s.day}><Cell text={String(Number(d.slice(8)))} label={showDate(d, true)} on={d === value} today={d === today} dim={d.slice(0, 7) !== cur.slice(0, 7)} disabled={!inRange(d, min, max)} onPress={() => pick(d)} /></View>)}
            </View>
          ))}
        </View>
      )}
      <Foot>
        <Button kind="secondary" label="Today" disabled={!inRange(today, min, max)} onPress={() => pick(today)} style={{ flex: 1 }} />
        {clearable && <Button kind="secondary" label="Clear" disabled={value === null} onPress={() => pick(null)} style={{ flex: 1 }} />}
      </Foot>
    </Sheet>
  );
}

/** Where the columns stand while there is no time yet. */
const START = "09:00";

/** A time of day (HH:MM, 24 hours) from an hour and a minute column, or typed. Done hands on what the columns show. */
export function TimeSheet({ title, value, clearable, min, max, step = 5, onPick, onClose }: PickerProps & { /** Minutes between two entries of the minute column; any minute can be typed. */ step?: number }) {
  const s = useStyles();
  const [at, setAt] = useState(value ?? (min && START < min ? min : max && START > max ? max : START));
  // Counts the typed times: the columns go to them, and Done hands them on too.
  const [typed, setTyped] = useState(0);
  const hour = Number(at.slice(0, 2)), minute = Number(at.slice(3));
  const { hours, minutes } = timeColumns(hour, step, min, max);
  const now = localTime();
  const pick = (t: string | null) => { onPick(t); onClose(); };
  const read = (t: string) => { const v = readTime(t); return v !== null && inRange(v, min, max) ? v : null; };
  return (
    <Sheet visible title={title} sub={at} onClose={onClose} leadLabel="Cancel" doneLabel="Done" onDone={() => pick(at)}>
      <Typed read={read} placeholder="Type a time: 730, 7.15, 10" hint="Not a time that can be picked" keyboard="numbers-and-punctuation" onLive={(t) => { setAt(t); setTyped((n) => n + 1); }} onRead={pick} />
      <View style={s.columns}>
        <Column label="Hour" seek={typed} items={hours} chosen={hour} onPick={(n) => setAt(withHour(at, n, step, min, max))} />
        <Text style={s.colon}>:</Text>
        <Column label="Minute" seek={typed} items={minutes} chosen={minute} onPick={(n) => setAt(`${at.slice(0, 3)}${String(n).padStart(2, "0")}`)} />
      </View>
      <Foot>
        <Button kind="secondary" label="Now" disabled={!inRange(now, min, max)} onPress={() => pick(now)} style={{ flex: 1 }} />
        {clearable && <Button kind="secondary" label="Clear" disabled={value === null} onPress={() => pick(null)} style={{ flex: 1 }} />}
      </Foot>
    </Sheet>
  );
}

const ROW = SIZE.touchMin, SHOWN = 5;
/** One column, the chosen entry (or the one before it) in its middle when it opens and whenever `seek` changes; a tap does not move it. */
function Column({ label, seek, items, chosen, onPick }: { label: string; seek: number; items: { n: number; can: boolean }[]; chosen: number; onPick: (n: number) => void }) {
  const s = useStyles();
  const list = useRef<ScrollView>(null), placed = useRef(false);
  const near = Math.max(0, items.filter((x) => x.n <= chosen).length - 1);
  const middle = () => list.current?.scrollTo({ y: Math.max(0, (near - (SHOWN - 1) / 2) * ROW), animated: false });
  useEffect(() => { if (placed.current) middle(); }, [seek]);
  return (
    <ScrollView ref={list} nestedScrollEnabled showsVerticalScrollIndicator={false} onContentSizeChange={() => { if (!placed.current) { placed.current = true; middle(); } }} style={s.column} accessibilityLabel={label}>
      {items.map(({ n, can }) => <View key={n} style={{ height: ROW }}><Cell text={String(n).padStart(2, "0")} label={`${label} ${n}`} on={n === chosen} disabled={!can} onPress={() => onPick(n)} /></View>)}
    </ScrollView>
  );
}

/** A day, a month, an hour or a minute that can be picked: chosen is filled and bold, today outlined, off struck through. */
function Cell({ text, label, on, today, dim, disabled, onPress }: { text: string; label: string; on?: boolean; today?: boolean; dim?: boolean; disabled?: boolean; onPress: () => void }) {
  const s = useStyles();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={today ? `${label}, today` : label} accessibilityState={{ selected: !!on, disabled: !!disabled }}
      style={({ pressed }) => [s.cell, today && s.cellToday, pressed && s.pressed, on && s.cellOn, on && pressed && s.cellOnPressed]}>
      <Text style={[s.cellText, dim && s.cellDim, today && s.cellBold, disabled && s.cellOff, on && s.cellTextOn]}>{text}</Text>
    </Pressable>
  );
}

const Foot = ({ children }: { children: ReactNode }) => <View style={{ flexDirection: "row", gap: 8 }}>{children}</View>;

type FieldProps = Omit<PickerProps, "onClose">;
/** What shows a value and opens its sheet, looking like the inputs beside it. */
function Field({ title, icon, text, placeholder, onPress }: { title: string; icon: "calendar" | "clock"; text: string | null; placeholder: string; onPress: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${title}: ${text ?? placeholder}`} style={({ pressed }) => [s.field, pressed && s.pressed]}>
      <Icon name={icon} size={SIZE.iconSm} color={c.textDim} />
      <Text style={[s.fieldText, !text && { color: c.textDim }]} numberOfLines={1}>{text ?? placeholder}</Text>
    </Pressable>
  );
}
/** A day in a form: shown as "Tue 22 Dec 2026", a tap opens the calendar. */
export function DateField(p: FieldProps) {
  const [open, setOpen] = useState(false);
  return <><Field title={p.title} icon="calendar" text={p.value && showDate(p.value)} placeholder="No date" onPress={() => setOpen(true)} />{open && <DateSheet {...p} onClose={() => setOpen(false)} />}</>;
}
/** A time of day in a form, a tap opens the columns. */
export function TimeField(p: FieldProps & { step?: number }) {
  const [open, setOpen] = useState(false);
  return <><Field title={p.title} icon="clock" text={p.value} placeholder="No time" onPress={() => setOpen(true)} />{open && <TimeSheet {...p} onClose={() => setOpen(false)} />}</>;
}

const useStyles = makeStyles((c) => ({
  field: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, minHeight: SIZE.control, paddingHorizontal: 12, borderWidth: BORDER.control, borderColor: c.border, borderRadius: RADIUS.sm, backgroundColor: c.surface },
  fieldText: { ...type("body"), ...num, color: c.text, flexShrink: 1 },
  pressed: { backgroundColor: c.surfaceSunken },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, minHeight: SIZE.touchMin, alignItems: "center", justifyContent: "center", borderRadius: RADIUS.sm },
  titleText: { ...type("title", "bold"), color: c.text },
  week: { flexDirection: "row" },
  weekday: { ...type("caption"), flex: 1, textAlign: "center", color: c.textDim, paddingVertical: 4 },
  day: { flex: 1, height: SIZE.touchMin },
  months: { flexDirection: "row", flexWrap: "wrap" },
  // Four rows as high as the weekdays and the six weeks, so the sheet keeps its height.
  month: { width: "33.33%", height: (6 * SIZE.touchMin + 26) / 4, padding: 2 },
  columns: { flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "center" },
  column: { height: ROW * SHOWN, width: 96, flexGrow: 0 },
  colon: { ...type("title", "bold"), color: c.text },
  cell: { flex: 1, alignItems: "center", justifyContent: "center", borderRadius: RADIUS.sm, borderWidth: BORDER.control, borderColor: "transparent" },
  cellToday: { borderColor: c.border },
  cellOn: { backgroundColor: c.accent, borderColor: c.accent },
  cellOnPressed: { backgroundColor: c.accentPressed },
  cellText: { ...type("body"), ...num, color: c.text },
  cellBold: { fontFamily: type("body", "bold").fontFamily },
  cellDim: { color: c.textDim },
  cellOff: { color: c.textDisabled, textDecorationLine: "line-through" },
  cellTextOn: { fontFamily: type("body", "bold").fontFamily, color: c.onAccent },
}));
