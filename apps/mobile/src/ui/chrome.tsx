/** Screen chrome: the header, a screen with header and footer, the offline banner, badges, field rows, the action bar. */
import { Children, useEffect, useRef, type ReactNode, type RefObject } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import { isOfflineMode, useOnline } from "../net";
import { BORDER, FIXED, makeStyles, num, SIZE, type, useTheme } from "./theme";
import { IconButton } from "./actions";
import { usePullRefresh } from "./feedback";
import { Icon, useKeyboardOver, type IconName } from "./core";
import type { DragScroll } from "./reorder";

export interface HeadAction { icon: IconName; label: string; onPress: () => void }

/**
 * The header of a screen, 64 dp, taller for a title of two lines: back when there is somewhere to go back to, title and subtitle,
 * actions at the right. `place`: where one is, under the title of a tab; the title and it lead to the other places. The offline banner pins under it whenever the server cannot be reached.
 */
export function Header({ title, sub, place, onBack, actions = [], offline = true }: { title: string; sub?: string; place?: { icon: IconName; label: string; onPress: () => void }; onBack?: () => void; actions?: (HeadAction | null | false)[]; offline?: boolean }) {
  const s = useStyles();
  const online = useOnline();
  return (
    <View>
      <View style={s.header}>
        {onBack && <IconButton plain icon="arrow-left" label="Back" onPress={onBack} />}
        {place ? (
          <Pressable onPress={place.onPress} accessibilityRole="button" accessibilityLabel={`${title}, in ${place.label}. Go to another place`} style={({ pressed }) => [s.place, { paddingLeft: onBack ? 0 : 4 }, pressed && { opacity: 0.6 }]}>
            <Text style={s.title} numberOfLines={2}>{title}</Text>
            <View style={s.placeRow}><Icon name={place.icon} size={14} /><Text style={[s.sub, { flexShrink: 1 }]} numberOfLines={1}>{place.label}</Text><Icon name="chevron-down" size={14} /></View>
          </Pressable>
        ) : (
          <View style={{ flex: 1, minWidth: 0, paddingLeft: onBack ? 0 : 4 }}>
            <Text style={s.title} numberOfLines={2}>{title}</Text>
            {!!sub && <Text style={s.sub} numberOfLines={1}>{sub}</Text>}
          </View>
        )}
        {actions.filter((a): a is HeadAction => !!a).map((a) => <IconButton key={a.label} plain icon={a.icon} label={a.label} onPress={a.onPress} />)}
      </View>
      {offline && !online && (isOfflineMode()
        ? <OfflineBanner title="Offline mode" meta="Nothing is sent: photos and changes wait on this device. Switch it off in Settings › Offline." />
        : <OfflineBanner />)}
    </View>
  );
}

/** A screen: its header, a scrolling body (or a fixed one), and an optional footer pinned at the thumb. It ends above the keyboard while that is up; with `typeAt` (where a search field stands in the body) the body then scrolls there, so what is found has the room. With `onRefresh`, pulling the scrolling body down loads again (#525). */
export function Screen({ header, children, footer, scroll = true, drag, onRefresh, typeAt }: { header: ReactNode; children: ReactNode; footer?: ReactNode; scroll?: boolean; /** Its rows are put in another order (`ReorderList`). */ drag?: DragScroll; onRefresh?: () => Promise<unknown>; typeAt?: RefObject<number> }) {
  const s = useStyles();
  const refresh = usePullRefresh(onRefresh ?? (() => Promise.resolve()));
  const box = useRef<View>(null), own = useRef<ScrollView>(null), body = drag?.props.ref ?? own;
  const over = useKeyboardOver(box);
  useEffect(() => { if (over && typeAt) body.current?.scrollTo({ y: typeAt.current, animated: true }); }, [over > 0]);
  return (
    <View ref={box} collapsable={false} style={[s.screen, over > 0 && { paddingBottom: over }]}>
      {header}
      {scroll
        ? <ScrollView ref={body} {...drag?.props} style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 24 }} keyboardShouldPersistTaps="handled" refreshControl={onRefresh ? refresh : undefined}>{children}</ScrollView>
        : <View style={{ flex: 1 }}>{children}</View>}
      {footer && <ActionBar>{footer}</ActionBar>}
    </View>
  );
}

/**
 * Screens one over the other: a list and, over it, what was opened from it. What lies below stays as it is, so going
 * back finds the list where it was scrolled; it takes no touch and a screen reader passes it over.
 */
export function Layers({ children }: { children: ReactNode }) {
  const all = Children.toArray(children);
  return (
    <View style={{ flex: 1 }}>
      {all.map((child, i) => <View key={(child as { key?: string }).key ?? i} style={StyleSheet.absoluteFill} importantForAccessibility={i < all.length - 1 ? "no-hide-descendants" : "auto"}>{child}</View>)}
    </View>
  );
}

/** Padded block inside a screen (16 dp sides). */
export function Block({ children, style, onLayout }: { children: ReactNode; style?: StyleProp<ViewStyle>; onLayout?: (e: LayoutChangeEvent) => void }) {
  return <View onLayout={onLayout} style={[{ paddingHorizontal: 16, paddingVertical: 12, gap: 10 }, style]}>{children}</View>;
}

export function OfflineBanner({ meta, title = "Offline" }: { meta?: string; title?: string }) {
  const s = useStyles();
  return (
    <View style={s.offline} accessibilityRole="alert">
      <Icon name="cloud-off" size={22} />
      <View style={{ flex: 1 }}>
        <Text style={s.offlineTitle}>{title}</Text>
        <Text style={s.offlineMeta}>{meta ?? "The server can't be reached. Photos and changes wait on this device."}</Text>
      </View>
    </View>
  );
}

/** Count badge on a control; warning fill, red when something is stuck, accent while it moves. */
export function Badge({ n, stuck, accent }: { n: number; stuck?: boolean; accent?: boolean }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <Text style={[s.badge, stuck ? { backgroundColor: FIXED.record, color: FIXED.white } : accent ? { backgroundColor: c.accent, color: c.onAccent } : null]}>{n}</Text>
  );
}

/** A setting as a 64 dp row: label (dim) over the value (bold; a placeholder when empty), an error line, a chevron. */
export function FieldRow({ icon, label, value, placeholder = "Not set", lines = 2, error, warning, onPress, trailing }: { icon?: IconName; label: string; value: string | null | undefined; placeholder?: string; /** How many lines of the value show. */ lines?: number; error?: string | null; warning?: string | null; onPress?: () => void; trailing?: ReactNode }) {
  const s = useStyles();
  const { c } = useTheme();
  const empty = !value;
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={`${label}: ${empty ? placeholder : value}${warning ? `. ${warning}` : ""}`}
      style={({ pressed }) => [s.field, pressed && { backgroundColor: c.surfaceSunken }]}>
      {icon && <View style={{ width: 24, alignItems: "center" }}><Icon name={icon} color={error ? c.danger : c.text} /></View>}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={s.fieldLabel}>{label}</Text>
        <Text style={[s.fieldValue, empty && s.fieldEmpty]} numberOfLines={lines}>{empty ? placeholder : value}</Text>
        {!!error && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Icon name="error" size={16} color={c.danger} />
            <Text style={s.fieldError}>{error}</Text>
          </View>
        )}
        {!!warning && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Icon name="warning" size={16} color={c.warnInk} />
            <Text style={s.fieldWarning}>{warning}</Text>
          </View>
        )}
      </View>
      {trailing ?? (onPress ? <Icon name="chevron-right" /> : null)}
    </Pressable>
  );
}

/** Decisions pinned in the thumb zone: a bar at the foot of a screen, 2 dp top border. */
export function ActionBar({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const s = useStyles();
  return <View style={[s.actionBar, style]}>{children}</View>;
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  header: { minHeight: SIZE.header, paddingVertical: 4, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  title: { ...type("title", "bold"), color: c.text },
  place: { flex: 1, minWidth: 0, minHeight: 48, justifyContent: "center" },
  placeRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  sub: { ...type("small"), color: c.textDim, ...num },
  badge: { position: "absolute", top: -6, right: -6, minWidth: 22, height: 22, paddingHorizontal: 5, borderRadius: 11, overflow: "hidden", backgroundColor: c.warn, color: c.onWarn, textAlign: "center", ...type("caption", "heavy"), fontSize: 12, lineHeight: 22 },
  offline: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, paddingHorizontal: 16, paddingVertical: 6, backgroundColor: c.archive, borderBottomWidth: BORDER.control, borderBottomColor: c.border },
  offlineTitle: { ...type("small", "bold"), color: c.text },
  offlineMeta: { ...type("caption"), color: c.text },
  field: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 8, paddingHorizontal: 16, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  fieldLabel: { ...type("small", "semibold"), fontSize: 14, color: c.textDim },
  fieldValue: { ...type("body", "bold"), color: c.text },
  fieldEmpty: { fontFamily: type("body").fontFamily, color: c.textDim },
  fieldError: { ...type("small", "semibold"), fontSize: 14, color: c.danger, flexShrink: 1 },
  fieldWarning: { ...type("small", "semibold"), fontSize: 14, color: c.text, flexShrink: 1 },
  actionBar: { flexDirection: "row", gap: 8, paddingTop: 12, paddingHorizontal: 16, paddingBottom: 12, backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.borderSubtle },
}));
