// The shot list's weather on the phone and the tablet (docs/features/shot-list.md, "The weather"): the day's
// forecast at the list's location, all 24 hours, with what matters for the gear, and which place it is for; offline
// the kept forecast with its age. The reading of Open-Meteo's answer is @openclapper/model's, shared with the Studio.
import { useMemo } from "react";
import { Modal, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  compass, fmtAge, fmtDate, fmtLatLng, fmtMin, forecastFrom, forecastPlace, forecastReach, forecastSummary, hourFlags, hourSpans, phaseAt, weatherOf,
  DEW_SPREAD, GUSTY_KMH, WET_MM, WET_POP, type DayMinutes, type Forecast, type ForecastHour, type WeatherKind,
} from "@openclapper/model";
import { MapWeb } from "../places/MapWeb";
import { Banner, Button, FIXED, Icon, IconButton, makeStyles, num, RADIUS, type, useTheme, type IconName } from "../ui";

const KIND_ICON: Record<WeatherKind, IconName> = { clear: "sun", partly: "haze", cloud: "cloud", fog: "haze", drizzle: "cloud-rain", rain: "cloud-rain", freezing: "snowflake", snow: "cloud-snow", storm: "cloud-storm" };
/** The icon of an hour or a day: its weather code's, the moon for a clear night. */
export const weatherIcon = (code: number | null, night = false): IconName => {
  const k = weatherOf(code)?.kind;
  return !k ? "cloud" : k === "clear" && night ? "moon" : KIND_ICON[k];
};
const clock = (iso: string) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const n0 = (v: number | null) => (v == null ? "–" : `${Math.round(v)}`);
const mm = (v: number | null) => (v == null ? "–" : v < 0.05 ? "0" : v.toFixed(1));
const km = (m: number | null) => (m == null ? "–" : m >= 10_000 ? `${Math.round(m / 1000)}` : (m / 1000).toFixed(1));

/** The forecast kept for a list, if it is for this day and place. */
export const forecastFor = (f: Forecast | null, date: string, pos: { lat: number; lng: number } | null): Forecast | null =>
  f && pos && f.date === date && Math.abs(f.lat - pos.lat) < 1e-4 && Math.abs(f.lng - pos.lng) < 1e-4 ? f : null;

/** The head's weather line: the day in one line and the button that opens the sheet. */
export function WeatherLine({ forecast, date, today, hasPos, offline, now, onOpen }: { forecast: Forecast | null; date: string; today: string; hasPos: boolean; offline: boolean; now: Date; onOpen: () => void }) {
  const s = useStyles();
  const reach = forecastReach(date, today);
  const text = !hasPos ? "No forecast: the location has no Position."
    : forecast ? forecastSummary(forecast)
    : reach === "past" ? "This day has passed: no forecast."
    : reach === "ahead" ? `No forecast yet: it starts on ${fmtDate(forecastFrom(date), today, true)}.`
    : offline ? "No forecast kept for this list: it is fetched when this device is online."
    : "Fetching the forecast…";
  return (
    <View style={s.line}>
      <Icon name={forecast ? weatherIcon(forecast.daily.code) : offline ? "cloud-off" : reach === "past" ? "history" : "hourglass"} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[s.lineText, forecast && s.strong]} numberOfLines={3}>{text}</Text>
        {forecast && <Text style={[s.small, offline && s.strong]} numberOfLines={1}>{offline ? `Kept from ${clock(forecast.fetchedAt)} (${fmtAge(forecast.fetchedAt, now)} old), offline` : `Open-Meteo, fetched at ${clock(forecast.fetchedAt)}`}</Text>}
      </View>
      <Button kind="secondary" icon="umbrella" label="Weather" onPress={onOpen} />
    </View>
  );
}

/**
 * The weather sheet, nearly full screen like the shot's: the place and the grid point on a small map, the day, and
 * every hour with its light. Inside the system bars (the modal is drawn under them).
 */
export function WeatherSheet({ forecast, date, today, place, sun, now, offline, portrait, onClose }: {
  forecast: Forecast | null; date: string; today: string; place: { name: string; position: { lat: number; lng: number } | null }; sun: DayMinutes | null;
  now: Date; offline: boolean; portrait: boolean; onClose: () => void;
}) {
  const s = useStyles();
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const pos = place.position, f = forecast;
  const reach = forecastReach(date, today);
  const pins = useMemo(() => (pos ? [{ id: "place", name: place.name, lat: pos.lat, lng: pos.lng }, ...(f && (Math.abs(f.grid.lat - pos.lat) > 1e-4 || Math.abs(f.grid.lng - pos.lng) > 1e-4) ? [{ id: "grid", name: "", lat: f.grid.lat, lng: f.grid.lng, ring: true }] : [])] : []),
    [pos?.lat, pos?.lng, f?.grid.lat, f?.grid.lng, place.name]);
  // A phone gives it the whole screen, a tablet nearly.
  const narrow = Math.min(width, height) < 600, margin = narrow ? 0 : 16, pad = narrow ? 14 : 24;
  const mapW = portrait ? width - 2 * margin - ins.left - ins.right - 2 * pad - (narrow ? 0 : 4) : 340;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={[s.scrim, { paddingTop: margin + ins.top, paddingBottom: margin + ins.bottom, paddingLeft: margin + ins.left, paddingRight: margin + ins.right }, narrow && { backgroundColor: c.surface }]} onPress={narrow ? undefined : onClose} accessible={false}>
        <Pressable style={[s.panel, narrow && { borderRadius: 0, borderWidth: 0 }]} onPress={() => undefined} accessible={false}>
          <View style={s.head}>
            <Icon name="umbrella" size={24} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.title} numberOfLines={1}>Weather · {fmtDate(date, today, true)}</Text>
              <Text style={s.small} numberOfLines={1}>{place.name}</Text>
            </View>
            <IconButton plain icon="close" label="Close" onPress={onClose} />
          </View>
          <ScrollView contentContainerStyle={[s.body, { padding: pad }]}>
            {!pos ? (
              <Banner kind="warn" icon="pin" title={`${place.name} has no Position`} meta="The forecast is asked for the location's Position. Set it in Locations (or in the Studio)." />
            ) : (
              <>
                <View style={[s.place, portrait && { flexDirection: "column" }]}>
                  <View style={[s.map, { width: mapW }]}>
                    {offline
                      ? <View style={s.noMap}><Icon name="cloud-off" /><Text style={[s.small, { textAlign: "center" }]}>The map needs a connection.</Text></View>
                      : <MapWeb pins={pins} zoom={13} />}
                  </View>
                  <View style={s.where}>
                    <Text style={s.placeName}>{place.name}</Text>
                    <Fact icon="pin" text={`Position ${fmtLatLng(pos.lat, pos.lng)}${f ? ": sent to Open-Meteo" : ""}`} />
                    {f && <Fact ring text={forecastPlace(f)} />}
                    {f && <Fact icon="clock" text={`Hours in the place's time${f.grid.tzAbbr ? ` (${f.grid.tzAbbr})` : ""}`} />}
                    {f && <Fact icon={offline ? "cloud-off" : "cloud-download"} strong={offline} text={offline ? `Kept from ${clock(f.fetchedAt)}, ${fmtAge(f.fetchedAt, now)} old: this device is offline, it is fetched again when it is online` : `Fetched at ${clock(f.fetchedAt)} by Open-Meteo`} />}
                  </View>
                </View>
                {f ? <Day f={f} sun={sun} at={date === today ? now.getHours() : null} tile={narrow && portrait ? "46%" : portrait ? "30%" : "18%"} />
                  : reach === "past" ? <Banner kind="info" icon="history" title="This day has passed" meta="Forecasts cover today and the 15 days after it." />
                  : reach === "ahead" ? <Banner kind="info" icon="hourglass" title="No forecast yet" meta={`It reaches about 16 days ahead: this day's forecast can be had from ${fmtDate(forecastFrom(date), today, true)}.`} />
                  : offline ? <Banner kind="offline" title="No forecast kept for this list" meta="It is fetched when this device is online, and kept for offline." />
                  : <Banner kind="info" icon="hourglass" title="Fetching the forecast…" />}
              </>
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Fact({ icon, ring, text, strong }: { icon?: IconName; ring?: boolean; text: string; strong?: boolean }) {
  const s = useStyles();
  return (
    <View style={s.fact}>
      {ring ? <View style={s.ring} /> : icon && <Icon name={icon} size={18} />}
      <Text style={[s.factText, strong && s.strong]}>{text}</Text>
    </View>
  );
}

/** The table's columns: name, unit, width. What matters most for the gear first: upright, the rest is scrolled to. */
const COLS: [string, string, number][] = [
  ["Hour", "", 74], ["Light", "", 136], ["Weather", "", 164], ["Temp", "°C", 62], ["Feels", "°C", 62], ["Chance", "% rain", 76], ["Precip.", "mm", 74],
  ["Dew pt", "°C", 78], ["Humid.", "%", 72], ["Gusts", "km/h", 66], ["Wind", "km/h", 62], ["From", "", 76], ["Cloud", "%", 62], ["Visib.", "km", 62],
];
const TABLE_W = COLS.reduce((a, c) => a + c[2], 0);

function Day({ f, sun, at, tile }: { f: Forecast; sun: DayMinutes | null; at: number | null; /** How wide a fact is at least. */ tile: `${number}%` }) {
  const s = useStyles();
  const { c } = useTheme();
  const d = f.daily, w = weatherOf(d.code);
  const dew = f.hours.filter((h) => hourFlags(h).dew).map((h) => h.hour);
  const tiles: [string, string, IconName?][] = [
    ["Day", w?.label ?? "–", weatherIcon(d.code)], ["Temperature", `${n0(d.tMin)}–${n0(d.tMax)} °C`], ["Precipitation", `${mm(d.precip)} mm`],
    ["Rain chance, at most", `${n0(d.popMax)} %`], ["Gusts, at most", `${n0(d.gustsMax)} km/h`],
  ];
  return (
    <>
      <View style={s.tiles}>
        {tiles.map(([k, v, icon]) => (
          <View key={k} style={[s.tile, { minWidth: tile }]}>
            <Text style={s.small} numberOfLines={1}>{k}</Text>
            <View style={s.tileRow}>{icon && <Icon name={icon} size={20} />}<Text style={s.tileValue} numberOfLines={1}>{v}</Text></View>
          </View>
        ))}
      </View>
      <Text style={s.sum}>{forecastSummary(f)}{dew.length > 0 ? ` · dew point within ${DEW_SPREAD} °C ${dew.length === 24 ? "all day" : hourSpans(dew)}: lenses mist up` : ""}</Text>
      {/* The hour stays in view while the rest is scrolled sideways: rows of one height in both parts. */}
      <View style={s.table}>
        <View style={{ width: COLS[0][2] }}>
          <View style={[s.tr, s.th]}><View style={[s.cell, { width: COLS[0][2] }]}><Text style={s.thText}>Hour</Text></View></View>
          {f.hours.map((h) => (
            <View key={h.hour} style={[s.tr, s.row, isNight(h, sun) && { backgroundColor: c.surfaceSunken }, at === h.hour && s.now, at === h.hour && s.nowEdge]}>
              <View style={[s.cell, { width: COLS[0][2] }]}><Text style={[s.td, s.strong]}>{String(h.hour).padStart(2, "0")}:00</Text>{at === h.hour && <Text style={s.tdSmall}>now</Text>}</View>
            </View>
          ))}
        </View>
        <ScrollView horizontal style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>
          <View style={{ width: TABLE_W - COLS[0][2], flexGrow: 1 }}>
            <View style={[s.tr, s.th]}>
              {COLS.slice(1).map(([name, unit, wd]) => (
                <View key={name} style={[s.cell, { width: wd }, unit !== "" && s.right]}>
                  <Text style={s.thText} numberOfLines={1}>{name}</Text>
                  {unit ? <Text style={s.thUnit} numberOfLines={1}>{unit}</Text> : null}
                </View>
              ))}
            </View>
            {f.hours.map((h) => <Hour key={h.hour} h={h} sun={sun} at={at} />)}
          </View>
        </ScrollView>
      </View>
      <Text style={s.small}>
        Marked: rain from {WET_POP} % or {WET_MM} mm, gusts from {GUSTY_KMH} km/h, dew point within {DEW_SPREAD} °C of the temperature. Light by the band's borders at the hour's middle. From: where the wind blows from. Forecast by Open-Meteo.
      </Text>
    </>
  );
}

/** Whether an hour is in the night: by the band's borders, else by Open-Meteo's is_day. */
const isNight = (h: ForecastHour, sun: DayMinutes | null) => (sun ? phaseAt(sun, h.hour * 60 + 30) === "Night" : h.isDay === false);

function Hour({ h, sun, at }: { h: ForecastHour; sun: DayMinutes | null; at: number | null }) {
  const s = useStyles();
  const { c } = useTheme();
  const fl = hourFlags(h), w = weatherOf(h.code);
  const phase = sun ? phaseAt(sun, h.hour * 60 + 30) : null;
  const within = (m: number | null) => m != null && m >= h.hour * 60 && m < h.hour * 60 + 60;
  const mark = sun && within(sun.sunrise) ? `Sunrise ${fmtMin(sun.sunrise!)}` : sun && within(sun.sunset) ? `Sunset ${fmtMin(sun.sunset!)}` : null;
  const night = isNight(h, sun);
  const key = { Night: FIXED.black, "Blue hour": c.accent, "Golden hour": c.warn, Day: FIXED.white } as const;
  const isNow = at === h.hour, past = at != null && h.hour < at;
  const cell = (i: number, text: string, hot = false, bold = false) => (
    <View style={[s.cell, { width: COLS[i][2] }, s.right, hot && s.hot]}>
      <Text style={[s.td, bold && s.strong, hot && s.strong, past && !hot && { color: c.textDim }]}>{text}</Text>
    </View>
  );
  return (
    <View style={[s.tr, s.row, night && { backgroundColor: c.surfaceSunken }, isNow && s.now]}>
      <View style={[s.cell, { width: COLS[1][2] }]}>
        {phase && <View style={s.tileRow}><View style={[s.key, { backgroundColor: key[phase] }]} /><Text style={s.td} numberOfLines={1}>{phase}</Text></View>}
        {mark && <Text style={s.tdSmall}>{mark}</Text>}
      </View>
      <View style={[s.cell, { width: COLS[2][2] }]}><View style={s.tileRow}><Icon name={weatherIcon(h.code, night)} size={18} /><Text style={s.td} numberOfLines={1}>{w?.label ?? "–"}</Text></View></View>
      {cell(3, n0(h.temp), false, true)}
      {cell(4, n0(h.feels))}
      {cell(5, n0(h.pop), fl.wet)}
      <View style={[s.cell, { width: COLS[6][2] }, s.right, fl.wet && s.hot]}>
        <Text style={[s.td, fl.wet && s.strong]}>{mm(h.precip)}</Text>
        {(h.snow ?? 0) > 0 && <Text style={s.tdSmall}>{h.snow!.toFixed(1)} cm snow</Text>}
      </View>
      {cell(7, n0(h.dew), fl.dew)}
      {cell(8, n0(h.humidity))}
      {cell(9, n0(h.gusts), fl.gusty)}
      {cell(10, n0(h.wind))}
      <View style={[s.cell, { width: COLS[11][2] }]}>
        {h.dir == null ? <Text style={s.td}>–</Text> : (
          <View style={s.tileRow}>
            <View style={{ transform: [{ rotate: `${h.dir + 180}deg` }] }}><Icon name="arrow-up" size={14} /></View>
            <Text style={s.td}>{compass(h.dir)}</Text>
          </View>
        )}
      </View>
      {cell(12, n0(h.cloud))}
      {cell(13, km(h.visibility))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  line: { flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 14, paddingRight: 8, paddingVertical: 8, borderRadius: RADIUS.sm, borderWidth: 1, borderColor: c.borderSubtle, backgroundColor: c.surface },
  lineText: { ...type("small"), color: c.textDim },
  strong: { fontFamily: type("body", "bold").fontFamily, color: c.text },
  small: { ...type("caption"), color: c.textDim },
  scrim: { flex: 1, padding: 16, backgroundColor: c.scrim },
  panel: { flex: 1, overflow: "hidden", borderRadius: RADIUS.lg, borderWidth: 2, borderColor: c.border, backgroundColor: c.surface },
  head: { flexDirection: "row", alignItems: "center", gap: 14, paddingLeft: 20, paddingRight: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  title: { ...type("title", "bold"), color: c.text },
  body: { gap: 16 },
  place: { flexDirection: "row", gap: 20 },
  map: { height: 190, borderRadius: RADIUS.sm, borderWidth: 1, borderColor: c.borderSubtle, backgroundColor: c.surfaceSunken, overflow: "hidden" },
  noMap: { flex: 1, alignItems: "center", justifyContent: "center", gap: 6, padding: 12 },
  where: { flex: 1, minWidth: 0, gap: 8, justifyContent: "center" },
  placeName: { ...type("title", "bold"), color: c.text },
  fact: { flexDirection: "row", alignItems: "center", gap: 8 },
  factText: { ...type("small"), color: c.textDim, flexShrink: 1 },
  ring: { width: 16, height: 16, borderRadius: 8, borderWidth: 3, borderColor: c.text },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: { flexGrow: 1, flexBasis: 0, gap: 2, paddingHorizontal: 12, paddingVertical: 8, borderRadius: RADIUS.sm, borderWidth: 1, borderColor: c.borderSubtle, backgroundColor: c.surfaceSunken },
  tileRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  tileValue: { ...type("title", "bold"), ...num, color: c.text, flexShrink: 1 },
  sum: { ...type("body", "bold"), color: c.text },
  table: { flexDirection: "row", borderRadius: RADIUS.sm, borderWidth: 1, borderColor: c.borderSubtle },
  tr: { flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  th: { height: 56, backgroundColor: c.surfaceRaised },
  row: { height: 50 },
  now: { backgroundColor: c.accentTint },
  nowEdge: { borderLeftWidth: 4, borderLeftColor: c.accent },
  cell: { alignSelf: "stretch", justifyContent: "center", paddingHorizontal: 6, paddingVertical: 6 },
  right: { alignItems: "flex-end" },
  thText: { ...type("caption", "bold"), color: c.textDim },
  thUnit: { ...type("caption"), color: c.textDim, fontSize: 11, lineHeight: 14 },
  td: { ...type("small"), ...num, color: c.text },
  tdSmall: { ...type("caption"), color: c.textDim, fontSize: 12, lineHeight: 15 },
  hot: { backgroundColor: c.warnTint },
  key: { width: 14, height: 14, borderRadius: RADIUS.xs, borderWidth: 1, borderColor: c.border },
}));
