/** Overlays from the design system: the bottom sheet every picker and confirmation is built on. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { TextInputProps, ViewStyle } from "react-native";
import { useKeyboardOver } from "./core";
import { Input } from "./forms";
import { Modal, PanResponder, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { persisted } from "../store";
import { useStyles } from "./styles";

/** The height each named sheet was last dragged to, as a share of the screen (#426): it opens at that height again. */
const keptHeights = persisted<Record<string, number>>("sheetHeights.v1", {}, (v) => typeof v === "object" && v !== null && !Array.isArray(v));

interface SheetProps {
  visible: boolean;
  title: string;
  sub?: string;
  onClose: () => void;
  children: ReactNode;
  /** Right-hand head action; null hides it (confirm sheets). */
  doneLabel?: string | null;
  onDone?: () => void;
  /** Left-hand head action, e.g. "Cancel" when Done saves. */
  leadLabel?: string;
  onLead?: () => void;
  /** Its height as a share of the screen (0.7, 0.86 …), to start with: dragged by its handle it grows (#426); omitted = fits the content. */
  height?: number;
  /** A name for this sheet (with `height`): the height it is dragged to is kept on the device under it and used when it opens again. */
  keep?: string;
  /** Pinned under the content (Save, Done (n)). */
  footer?: ReactNode;
  /** false when the child scrolls itself (a FlatList). */
  scroll?: boolean;
}

/**
 * Bottom sheet for a single choice that returns you where you were: raised surface, strong top
 * edge, grab handle, the head pinned. Scrim tap and Android back close it. Max 560 dp wide. It keeps clear of the
 * system bars (#426: it ran under the navigation bar) and stands on the keyboard while that is up, and one with a height is dragged taller by its handle.
 */
export function Sheet({ visible, title, sub, onClose, children, doneLabel = "Done", onDone, leadLabel, onLead, height, keep, footer, scroll = true }: SheetProps) {
  const s = useStyles();
  const { width, height: screen } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Dragged by its handle: taller than its own height, up to the top. A named sheet opens at the height it was left
  // at; one without a name at its own height each time.
  const [tall, setTall] = useState<number | null>(null);
  const live = useRef({ height: height ?? 0, tall, screen, from: 0, keep });
  live.current = { ...live.current, height: height ?? 0, tall, screen, keep };
  useEffect(() => { setTall(visible && keep ? keptHeights.get()[keep] ?? null : null); }, [visible, keep]);
  const top = 1 - (insets.top + 12) / Math.max(1, screen);
  const drag = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { live.current.from = live.current.tall ?? live.current.height; },
    onPanResponderMove: (_e, g) => { const x = live.current; const t = Math.max(x.height, x.from - g.dy / Math.max(1, x.screen)); x.tall = t; setTall(t); },
    onPanResponderRelease: () => {
      const x = live.current;
      if (!x.keep || x.tall === null) return;
      // Back at its own height: nothing kept.
      const t = Math.round(x.tall * 100) / 100, key = x.keep;
      keptHeights.set((all) => { const n = { ...all }; if (t <= x.height + 0.005) delete n[key]; else n[key] = t; return n; });
    },
  }).panHandlers, []);
  const share = height ? Math.min(top, tall ?? height) : 0;
  const wrap = useRef<View>(null);
  const over = useKeyboardOver(wrap);
  // The room left above the keyboard.
  const left = top * screen - over;
  const size: ViewStyle = height ? { height: over ? Math.min(share * screen, left) : `${Math.round(share * 1000) / 10}%` } : { maxHeight: over ? left : `${Math.round(Math.min(0.92, top) * 100)}%` };
  const body = scroll
    ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.sheetBody}>{children}</ScrollView>
    : <View style={{ flex: 1 }}>{children}</View>;
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View ref={wrap} collapsable={false} style={[s.sheetWrap, { paddingLeft: insets.left, paddingRight: insets.right, paddingBottom: over }]}>
        <Pressable style={s.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <View style={[s.sheet, { width: Math.min(width - insets.left - insets.right, 560), paddingBottom: over ? 0 : insets.bottom }, size]}>
          {height
            ? <View {...drag} style={s.grabArea} accessibilityLabel="Drag to make it taller"><View style={s.grab} /></View>
            : <View style={s.grab} />}
          <View style={s.sheetHeader}>
            {leadLabel && (
              <Pressable onPress={onLead ?? onClose} style={({ pressed }) => [s.headBtn, pressed && s.headBtnPressed]} accessibilityRole="button">
                <Text style={s.headBtnText}>{leadLabel}</Text>
              </Pressable>
            )}
            <View style={{ flex: 1, paddingLeft: leadLabel ? 4 : 12 }}>
              <Text style={s.sheetTitle} numberOfLines={2}>{title}</Text>
              {!!sub && <Text style={s.sheetSub} numberOfLines={1}>{sub}</Text>}
            </View>
            {doneLabel !== null && (
              <Pressable onPress={onDone ?? onClose} style={({ pressed }) => [s.headBtn, pressed && s.headBtnPressed]} accessibilityRole="button">
                <Text style={s.headBtnText}>{doneLabel}</Text>
              </Pressable>
            )}
          </View>
          {height ? <View style={{ flex: 1 }}>{body}</View> : body}
          {footer && <View style={s.sheetFooter}>{footer}</View>}
        </View>
      </View>
    </Modal>
  );
}

/** Rows that run edge to edge inside a Sheet (cancels the sheet body's padding; `flushTop` also its top gap). */
export function SheetList({ flushTop = true, children }: { flushTop?: boolean; children: ReactNode }) {
  return <View style={flushTop ? { marginHorizontal: -20, marginTop: -12 } : { marginHorizontal: -20 }}>{children}</View>;
}

/** The search field pinned above a list, in a sheet or on a screen. */
export function SearchStrip(props: TextInputProps) {
  const s = useStyles();
  return <View style={s.sheetSearch}><Input {...props} /></View>;
}
