// The shot list's weather on the phone and the tablet (docs/features/shot-list.md, "The weather"): the day's
// forecast at the list's location, all 24 hours, with what matters for the gear, and which place it is for; offline
// the kept forecast with its age. The reading of Open-Meteo's answer is @openclapper/model's, shared with the Studio.
import { useMemo, type ReactNode } from "react";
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
                {f ? <Day f={f} sun={sun} at={date === today ? now.getHours() : null} slim={narrow} tile={narrow && portrait ? "46%" : portrait ? "30%" : "18%"} />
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

type Col = "light" | "sky" | "weather" | "temp" | "feels" | "pop" | "precip" | "dew" | "humidity" | "gusts" | "wind" | "dir" | "cloud" | "visibility";
/** The table's columns: name and unit. */
const COLS: Record<Col, [string, string]> = {
  light: ["Light", ""], sky: ["", ""], weather: ["Weather", ""], temp: ["Temp", "°C"], feels: ["Feels", "°C"], pop: ["Chance", "% rain"], precip: ["Precip.", "mm"],
  dew: ["Dew pt", "°C"], humidity: ["Humid.", "%"], gusts: ["Gusts", "km/h"], wind: ["Wind", "km/h"], dir: ["From", ""], cloud: ["Cloud", "%"], visibility: ["Visib.", "km"],
};
/** Which columns, in which order and how wide; the hour stands before them. What matters most for the gear first, the rest is scrolled to. */
interface Layout { hour: number; cols: [Col, number][]; /** The light is its colour alone, named above the table; sunrise and sunset stand by the hour. */ slim: boolean }
const WIDE: Layout = { hour: 74, slim: false, cols: [["light", 136], ["weather", 164], ["temp", 62], ["feels", 62], ["pop", 76], ["precip", 74], ["dew", 78], ["humidity", 72], ["gusts", 66], ["wind", 62], ["dir", 76], ["cloud", 62], ["visibility", 62]] };
/** A phone's: up to the gusts it fits a screen of 360 dp. */
const SLIM: Layout = { hour: 58, slim: true, cols: [["light", 26], ["sky", 30], ["temp", 50], ["pop", 58], ["precip", 56], ["gusts", 52], ["weather", 146], ["feels", 54], ["dew", 62], ["humidity", 60], ["wind", 54], ["dir", 70], ["cloud", 54], ["visibility", 54]] };
const PHASES = ["Night", "Blue hour", "Golden hour", "Day"] as const;
type Phase = (typeof PHASES)[number];
/** The band's colours, fixed over both themes for night and day. */
const phaseColor = (c: ReturnType<typeof useTheme>["c"], p: Phase) => ({ Night: FIXED.black, "Blue hour": c.accent, "Golden hour": c.warn, Day: FIXED.white })[p];
/** Sunrise or sunset, when it is in this hour. */
function sunIn(h: ForecastHour, sun: DayMinutes | null): { word: string; icon: IconName; at: string } | null {
  const within = (m: number | null) => m != null && m >= h.hour * 60 && m < h.hour * 60 + 60;
  return sun && within(sun.sunrise) ? { word: "Sunrise", icon: "sunrise", at: fmtMin(sun.sunrise!) } : sun && within(sun.sunset) ? { word: "Sunset", icon: "sunset", at: fmtMin(sun.sunset!) } : null;
}

function Day({ f, sun, at, slim, tile }: { /** A phone. */ slim: boolean; f: Forecast; sun: DayMinutes | null; at: number | null; /** How wide a fact is at least. */ tile: `${number}%` }) {
  const s = useStyles();
  const { c } = useTheme();
  const lay = slim ? SLIM : WIDE;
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
      {slim && sun && <View style={s.legend}>{PHASES.map((p) => <View key={p} style={s.tileRow}><View style={[s.key, { backgroundColor: phaseColor(c, p) }]} /><Text style={s.small}>{p}</Text></View>)}</View>}
      {/* The hour stays in view while the rest is scrolled sideways: rows of one height in both parts. */}
      <View style={s.table}>
        <View style={{ width: lay.hour }}>
          <View style={[s.tr, s.th]}><View style={[s.cell, { width: lay.hour }]}><Text style={s.thText}>Hour</Text></View></View>
          {f.hours.map((h) => { const mark = slim ? sunIn(h, sun) : null; return (
            <View key={h.hour} style={[s.tr, s.row, isNight(h, sun) && { backgroundColor: c.surfaceSunken }, at === h.hour && s.now, at === h.hour && s.nowEdge]}>
              <View style={[s.cell, { width: lay.hour }]}>
                <Text style={[s.td, s.strong]}>{String(h.hour).padStart(2, "0")}:00</Text>
                {mark ? <View style={s.sunAt} accessible accessibilityLabel={`${mark.word} ${mark.at}`}><Icon name={mark.icon} size={12} /><Text style={s.tdSmall} numberOfLines={1}>{mark.at}</Text></View> : at === h.hour && <Text style={s.tdSmall}>now</Text>}
              </View>
            </View>
          ); })}
        </View>
        <ScrollView horizontal style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>
          <View style={{ width: lay.cols.reduce((a, x) => a + x[1], 0), flexGrow: 1 }}>
            <View style={[s.tr, s.th]}>
              {lay.cols.map(([id, wd]) => { const [name, unit] = COLS[id]; return (
                <View key={id} style={[s.cell, { width: wd }, unit !== "" && s.right]}>
                  {/* No room for the word over a colour: the line above the table says what it is. */}
                  {!(slim && id === "light") && <Text style={s.thText} numberOfLines={1}>{name}</Text>}
                  {unit ? <Text style={s.thUnit} numberOfLines={1}>{unit}</Text> : null}
                </View>
              ); })}
            </View>
            {f.hours.map((h) => <Hour key={h.hour} h={h} sun={sun} at={at} lay={lay} />)}
          </View>
        </ScrollView>
      </View>
      <Text style={s.small}>
        {slim && f.hours.some((h) => (h.snow ?? 0) > 0) ? "cm under the precipitation: snow. " : ""}Marked: rain from {WET_POP} % or {WET_MM} mm, gusts from {GUSTY_KMH} km/h, dew point within {DEW_SPREAD} °C of the temperature. Light by the band's borders at the hour's middle. From: where the wind blows from. Forecast by Open-Meteo.
      </Text>
    </>
  );
}

/** Whether an hour is in the night: by the band's borders, else by Open-Meteo's is_day. */
const isNight = (h: ForecastHour, sun: DayMinutes | null) => (sun ? phaseAt(sun, h.hour * 60 + 30) === "Night" : h.isDay === false);

function Hour({ h, sun, at, lay }: { h: ForecastHour; sun: DayMinutes | null; at: number | null; lay: Layout }) {
  const s = useStyles();
  const { c } = useTheme();
  const fl = hourFlags(h), w = weatherOf(h.code);
  const phase = sun ? phaseAt(sun, h.hour * 60 + 30) : null;
  const mark = sunIn(h, sun), night = isNight(h, sun), sky = weatherIcon(h.code, night);
  const isNow = at === h.hour, past = at != null && h.hour < at;
  const num1 = (text: string, hot = false, bold = false) => <Text style={[s.td, bold && s.strong, hot && s.strong, past && !hot && { color: c.textDim }]}>{text}</Text>;
  const cells: Record<Col, ReactNode> = {
    light: lay.slim ? phase && <View accessible accessibilityLabel={`Light: ${phase}`} style={[s.key, { backgroundColor: phaseColor(c, phase) }]} /> : <>
      {phase && <View style={s.tileRow}><View style={[s.key, { backgroundColor: phaseColor(c, phase) }]} /><Text style={s.td} numberOfLines={1}>{phase}</Text></View>}
      {mark && <Text style={s.tdSmall}>{mark.word} {mark.at}</Text>}
    </>,
    sky: <Icon name={sky} size={18} />,
    weather: <View style={s.tileRow}>{!lay.slim && <Icon name={sky} size={18} />}<Text style={s.td} numberOfLines={1}>{w?.label ?? "–"}</Text></View>,
    temp: num1(n0(h.temp), false, true),
    feels: num1(n0(h.feels)),
    pop: num1(n0(h.pop), fl.wet),
    precip: <>
      <Text style={[s.td, fl.wet && s.strong]}>{mm(h.precip)}</Text>
      {(h.snow ?? 0) > 0 && <Text style={s.tdSmall}>{h.snow!.toFixed(1)} cm{lay.slim ? "" : " snow"}</Text>}
    </>,
    dew: num1(n0(h.dew), fl.dew),
    humidity: num1(n0(h.humidity)),
    gusts: num1(n0(h.gusts), fl.gusty),
    wind: num1(n0(h.wind)),
    dir: h.dir == null ? <Text style={s.td}>–</Text> : (
      <View style={s.tileRow}>
        <View style={{ transform: [{ rotate: `${h.dir + 180}deg` }] }}><Icon name="arrow-up" size={14} /></View>
        <Text style={s.td}>{compass(h.dir)}</Text>
      </View>
    ),
    cloud: num1(n0(h.cloud)),
    visibility: num1(km(h.visibility)),
  };
  const hot: Partial<Record<Col, boolean>> = { pop: fl.wet, precip: fl.wet, dew: fl.dew, gusts: fl.gusty };
  return (
    <View style={[s.tr, s.row, night && { backgroundColor: c.surfaceSunken }, isNow && s.now]}>
      {lay.cols.map(([id, width]) => <View key={id} style={[s.cell, { width }, COLS[id][1] !== "" && s.right, hot[id] && s.hot]}>{cells[id]}</View>)}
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
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4 },
  sunAt: { flexDirection: "row", alignItems: "center", gap: 2 },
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
