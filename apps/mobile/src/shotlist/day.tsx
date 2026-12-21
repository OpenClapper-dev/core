// INTERIM (#617): the head of a shot list on the tablet (docs/features/shot-list.md): the six sun times, the day's
// light as a band, the forecast in one line with the Weather button (weather.tsx), and on the list's own day where the day is now. Scrolled,
// it shrinks to the now line and the band. The rules are @openclapper/model's, shared with the Studio.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import {
  bandCuts, dayMinutes, DAY_TIMES, fmtLeft, fmtMin, hoursShown, localDate, minutesNow, nextTime, nowLine, type Forecast,
} from "@openclapper/model";
import { Banner, Button, FIXED, Icon, makeStyles, num, RADIUS, type, useTheme, type IconName } from "../ui";
import { forecastFor, WeatherLine, WeatherSheet } from "./weather";

/** The clock, read again every 30 s while the tab is in front: the now marker and the countdowns follow it. */
export function useNow(active: boolean): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!active) return;
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

const TIME_ICON: Record<string, IconName> = { dawn: "moon-stars", sunrise: "sunrise", goldenEnd: "sun-low", goldenStart: "sun-low", sunset: "sunset", dusk: "moon-stars" };

export interface DayProps {
  date: string;
  place: { name: string; position: { lat: number; lng: number } | null } | null;
  now: Date;
  /** The forecast kept for this list (fetched now or earlier); `offline`: it could not be fetched again. */
  forecast: Forecast | null;
  offline: boolean;
  portrait: boolean;
  /** Scrolled: only the now line and the band. */
  slim?: boolean;
  /** Opens where the list's location is chosen; absent offline. */
  onChoosePlace?: () => void;
  /**
   * The list's plan (timing.tsx): the axis widened to its start and wrap, drawn under the band (`band`, given minutes
   * to percent; `mark`: a label above it), its budgets and sum under the weather line (`after`), and in the slim bar `slimAfter`.
   */
  plan?: { from: number; wrap: number; mark: boolean; band: (at: (min: number) => number, slim: boolean) => ReactNode; after: ReactNode; slimAfter: ReactNode };
}

/**
 * What a list shows above its shots: the light at its location on its date and the forecast in one line, or what is
 * missing for them. The forecast's hours are in the weather sheet.
 */
export function Day({ date, place, now, forecast, offline, portrait, slim, onChoosePlace, plan }: DayProps) {
  const s = useStyles();
  const { c } = useTheme();
  const today = localDate(now);
  const pos = place?.position ?? null;
  const sun = useMemo(() => (pos ? dayMinutes(date, pos.lat, pos.lng) : null), [date, pos?.lat, pos?.lng]);
  const [wx, setWx] = useState(false);
  const fc = forecastFor(forecast, date, pos);
  const weather = !slim && place && (
    <>
      <WeatherLine forecast={fc} date={date} today={today} hasPos={!!pos} offline={offline} now={now} onOpen={() => setWx(true)} />
      {wx && <WeatherSheet forecast={fc} date={date} today={today} place={place} sun={sun} now={now} offline={offline} portrait={portrait} onClose={() => setWx(false)} />}
    </>
  );
  if (!place || !pos || !sun) {
    if (slim) return null;
    return (
      <View style={s.day}>
        {!place
          ? <Banner kind="info" icon="pin" title="No location yet" meta="The sun times and the forecast are for the list's location." action={onChoosePlace && <Button kind="secondary" label="Choose a location" onPress={onChoosePlace} />} />
          : <Banner kind="warn" icon="pin" title={`${place.name} has no Position`} meta="The sun times and the forecast need to know where the location is. Set its Position in Locations (or in the Studio), or choose another location."
              action={onChoosePlace && <Button kind="secondary" label="Another location" onPress={onChoosePlace} />} />}
        {weather}
      </View>
    );
  }
  const at = date === today ? minutesNow(now) : null;
  const shown = hoursShown(sun);
  const from = plan ? Math.max(0, Math.min(shown.from, Math.floor(plan.from / 60))) : shown.from, to = plan ? Math.max(shown.to, Math.ceil(plan.wrap / 60)) : shown.to;
  const at100 = (min: number) => ((min - from * 60) / ((to - from) * 60)) * 100;
  const pct = (min: number) => `${((min - from * 60) / ((to - from) * 60)) * 100}%` as const;
  const cuts = bandCuts(sun, from);
  const marked = at != null && at >= from * 60 && at <= to * 60;
  const next = at == null ? null : nextTime(sun, at);
  const line = at == null ? null : nowLine(sun, at);
  const bandColor = { night: FIXED.black, blue: c.accent, golden: c.warn, day: FIXED.white } as const;
  const nowRow = line && at != null && (
    <View style={s.nowLine}>
      <Icon name="clock" />
      <Text style={s.nowAt}>Now {fmtMin(at)}</Text>
      <View style={s.phase}><Icon name={line.phase === "Night" ? "moon" : line.phase === "Day" ? "sun" : "sun-low"} size={18} color={c.onAccent} /><Text style={s.phaseText}>{line.phase}</Text></View>
      <Text style={s.nowText}>{line.next ? <>{line.next.label} in <Text style={s.strong}>{line.next.in}</Text>{line.sunset && <>, sunset in <Text style={s.strong}>{line.sunset}</Text></>}</> : "The day's light is over."}</Text>
    </View>
  );
  const band = (
    <View style={(marked || plan?.mark) && !slim ? { marginTop: 26 } : null}>
      <View style={s.strip} accessibilityLabel="The day's light: night, blue hour, golden hour, day">
        {cuts.map((x, i) => <View key={i} style={[s.part, { left: pct(x.at), width: `${(((cuts[i + 1]?.at ?? to * 60) - x.at) / ((to - from) * 60)) * 100}%`, backgroundColor: bandColor[x.band] }]} />)}
        {[sun.sunrise, sun.sunset].map((m, i) => m != null && <View key={i} style={[s.sunLine, { left: pct(m) }]} />)}
      </View>
      {plan?.band(at100, !!slim)}
      {marked && (
        <View style={[s.now, { left: pct(at) }]} pointerEvents="none">
          {!slim && <View style={s.nowTag}><Text style={s.nowTagText}>Now {fmtMin(at)}</Text></View>}
        </View>
      )}
    </View>
  );
  if (slim) return <View style={[s.day, s.slim]}>{nowRow}{band}{plan?.slimAfter}</View>;
  return (
    <View style={s.day}>
      {nowRow}
      <View style={s.times}>
        {DAY_TIMES.map((t) => {
          const m = sun[t.key], past = at != null && m != null && m <= at, isNext = next?.key === t.key;
          return (
            <View key={t.key} style={[s.time, { width: portrait ? "32%" : "15.8%" }, isNext && s.timeNext]}>
              <View style={s.timeHead}><Icon name={TIME_ICON[t.key]} size={16} color={past ? c.textDisabled : isNext ? c.text : c.textDim} /><Text style={[s.timeLabel, past && { color: c.textDisabled }, isNext && { color: c.text }]} numberOfLines={1}>{t.label}</Text></View>
              <Text style={[s.timeAt, past && s.timePast]}>{m == null ? "–" : fmtMin(m)}{isNext && at != null && <Text style={s.timeIn}>{`  in ${fmtLeft(m! - at)}`}</Text>}</Text>
            </View>
          );
        })}
      </View>
      {band}
      <View style={s.axis}>
        {Array.from({ length: to - from }, (_, i) => from + i).filter((h) => (h - from) % 2 === 0).map((h) => <Text key={h} style={[s.axisAt, { left: pct(h * 60) }]}>{String(h % 24).padStart(2, "0")}</Text>)}
      </View>
      {weather}
      {plan?.after}
      <View style={s.foot}>
        <View style={s.legend}>
          {(["blue", "golden", "day"] as const).map((k) => <View key={k} style={s.legendItem}><View style={[s.key, { backgroundColor: bandColor[k] }]} /><Text style={s.footText}>{k === "blue" ? "Blue hour" : k === "golden" ? "Golden hour" : "Day"}</Text></View>)}
          <View style={s.legendItem}><View style={s.keySun} /><Text style={s.footText}>Sunrise, sunset</Text></View>
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  day: { gap: 12, padding: 16, backgroundColor: c.surfaceSunken, borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  slim: { gap: 8, paddingVertical: 10 },
  nowLine: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
  nowAt: { ...type("title", "bold"), ...num, color: c.text },
  phase: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, height: 30, borderRadius: RADIUS.pill, backgroundColor: c.accent },
  phaseText: { ...type("small", "bold"), color: c.onAccent },
  nowText: { ...type("body"), color: c.text, flexShrink: 1 },
  strong: { fontFamily: type("body", "bold").fontFamily, color: c.text },
  times: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "space-between" },
  time: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: RADIUS.sm, borderWidth: 1, borderColor: c.borderSubtle, backgroundColor: c.surface },
  timeNext: { borderWidth: 2, borderColor: c.accent, backgroundColor: c.accentTint },
  timeHead: { flexDirection: "row", alignItems: "center", gap: 4 },
  timeLabel: { ...type("caption"), color: c.textDim, flexShrink: 1 },
  timeAt: { ...type("heading", "bold"), ...num, color: c.text },
  timePast: { color: c.textDisabled, fontFamily: type("heading").fontFamily },
  timeIn: { ...type("small", "bold"), color: c.text },
  strip: { height: 18, overflow: "hidden", borderRadius: RADIUS.xs, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  part: { position: "absolute", top: 0, bottom: 0 },
  sunLine: { position: "absolute", top: 0, bottom: 0, width: 2, marginLeft: -1, backgroundColor: c.text },
  now: { position: "absolute", top: -5, bottom: -5, width: 4, marginLeft: -2, borderRadius: RADIUS.pill, backgroundColor: c.text, alignItems: "center" },
  nowTag: { position: "absolute", bottom: "100%", marginBottom: 3, width: 110, alignItems: "center" },
  nowTagText: { ...type("caption", "bold"), ...num, color: c.surface, backgroundColor: c.text, paddingHorizontal: 6, borderRadius: RADIUS.xs, overflow: "hidden" },
  axis: { height: 16, marginTop: -6 },
  axisAt: { position: "absolute", top: 0, paddingLeft: 3, borderLeftWidth: 1, borderLeftColor: c.border, ...type("caption"), ...num, fontSize: 12, lineHeight: 16, color: c.textDim },
  foot: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  legend: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 14 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  key: { width: 14, height: 14, borderRadius: RADIUS.xs, borderWidth: 1, borderColor: c.border },
  keySun: { width: 2, height: 14, backgroundColor: c.text },
  footText: { ...type("caption"), color: c.textDim, flexShrink: 1 },
}));
