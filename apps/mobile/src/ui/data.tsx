/** Data display from the design system: photo tag, list row. */
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { Highlight, Icon, type IconName } from "./core";
import { FIXED, SIZE, useTheme } from "./theme";
import { useStyles } from "./styles";

/** Solid black label over a photo ("Photo 2 / 5", "3 / 9"). */
export function PhotoTag({ children, big, icon }: { children: ReactNode; big?: boolean; icon?: IconName }) {
  const s = useStyles();
  return (
    <View style={[s.photoTag, icon && { flexDirection: "row", gap: 4 }, big && { height: 36, paddingHorizontal: 12 }]}>
      {icon && <Icon name={icon} size={16} color={FIXED.white} />}
      <Text style={[s.photoTagText, big && { fontSize: 17 }]}>{children}</Text>
    </View>
  );
}

/** 64 dp list row: icon, title, meta, trailing (chevron by default). Hub rows, pickers, rig list. `query`: what is typed in the list's search, marked in the title. `art`: a picture in the icon's place. `tag`: what stands before the title (a shot's ID).
 * `selected` (true or false) makes it a choice: a tick takes the icon's place, whose room is kept while there is none, and stands behind the text beside a picture, so the rows of one list begin at one edge. */
export function ListRow({ icon, art, tag, iconColor, title, query, meta, onPress, onLongPress, trailing, selected, disabled, titleColor }: { icon?: IconName; art?: ReactNode; tag?: ReactNode; iconColor?: string; title: string; query?: string; meta?: ReactNode; onPress?: () => void; onLongPress?: () => void; trailing?: ReactNode | null; selected?: boolean; disabled?: boolean; titleColor?: string }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} disabled={disabled || !onPress} accessibilityRole="button" accessibilityState={{ selected: !!selected, disabled }}
      style={({ pressed }) => [s.listRow, selected && s.listRowOn, pressed && { backgroundColor: c.surfaceSunken }]}>
      {art ?? (selected ? <Icon name="check" color={c.accent} /> : icon ? <Icon name={icon} color={iconColor ?? (disabled ? c.textDisabled : c.text)} /> : selected === false ? <View style={{ width: SIZE.icon }} /> : null)}
      <View style={{ flex: 1, gap: 2 }}>
        {/* The title takes the row's whole width: shrunk to its letters, Android rounds it a hair too narrow for some and drops the last word. */}
        <View style={s.listHead}>{tag}<Text style={[s.listTitle, { flex: 1 }, selected && s.listTitleOn, disabled && { color: c.textDisabled }, titleColor ? { color: titleColor } : null]} numberOfLines={2}><Highlight text={title} query={query} /></Text></View>
        {!!meta && <Text style={s.listMeta} numberOfLines={2}>{meta}</Text>}
      </View>
      {!!art && selected && <Icon name="check" color={c.accent} />}
      {trailing === undefined ? (onPress ? <Icon name="chevron-right" /> : null) : trailing}
    </Pressable>
  );
}
