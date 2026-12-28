/** Navigation controls from the design system: the segmented switch. */
import { Pressable, Text, View } from "react-native";
import { Icon , type IconName } from "./core";
import { SIZE, useTheme } from "./theme";
import { useStyles } from "./styles";

export interface SegOption<T extends string> { id: T; label?: string; icon?: IconName }

/** Segmented switch: one of a few, in a pill. `lg` = 50 dp; `block` stretches the options to the full width, each by its label; a label of several words wraps when they do not all fit. Disabled: dashed, the chosen one outlined. */
export function Seg<T extends string>({ options, value, onChange, accessibilityLabel, size, block, disabled, icons }: { options: readonly SegOption<T>[]; value: T | null; onChange: (v: T) => void; accessibilityLabel?: string; size?: "lg"; block?: boolean; disabled?: boolean; /** Only the icons, where there is no room for the words; they are still read out. */ icons?: boolean }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <View style={[s.seg, block && s.segBlock, disabled && s.segDisabled]} accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable key={o.id} onPress={() => onChange(o.id)} disabled={disabled} accessibilityRole="radio" accessibilityState={{ checked: on, disabled }} accessibilityLabel={o.label ?? o.icon}
            hitSlop={size === "lg" ? 3 : 0}
            style={({ pressed }) => [s.segOpt, size === "lg" && s.segOptLg, block && s.segOptBlock, block && !!o.label?.includes(" ") && { flexShrink: 1 }, pressed && !on && { backgroundColor: c.surfaceSunken }, on && (disabled ? s.segOptOff : { backgroundColor: c.accent })]}>
            {o.icon && <Icon name={o.icon} size={SIZE.iconSm} color={disabled ? c.textDisabled : on ? c.onAccent : c.text} />}
            {o.label && !(icons && o.icon) && <Text style={[s.segText, on && s.segTextOn, block && s.segTextBlock, disabled && { color: c.textDisabled }]} numberOfLines={block ? 2 : 1}>{o.label}</Text>}
          </Pressable>
        );
      })}
    </View>
  );
}
