/**
 * The one way to put a list in another order (docs/design.md, "Drag and drop"): a grip at each item, dragged with React
 * Native's own PanResponder and Animated (the app has no gesture library). The dragged item follows the finger, the
 * others make room; on release `onMove(from, to)` gets its old and new place. A screen reader moves an item with the
 * grip's up and down actions.
 *
 * Never inside a list that is pulled down to refresh: Android's refresh layout does not heed a view that holds the
 * touch, and where the page is too short to scroll it takes every drag downwards for itself.
 */
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, PanResponder, View } from "react-native";
import { Icon } from "./core";
import { makeStyles, SIZE, useTheme } from "./theme";

interface Drag { from: number; to: number }

export function ReorderList<T>({ items, keyOf, gap = 0, enabled, onMove, onDragging, render }: {
  items: readonly T[]; keyOf: (item: T) => string; gap?: number; enabled: boolean;
  onMove: (from: number, to: number) => void;
  /** While a drag runs the scroll view around it is held still. */
  onDragging: (on: boolean) => void;
  /** One item; `grip` is its handle (null when reordering is off). */
  render: (item: T, index: number, grip: ReactNode, lifted: boolean) => ReactNode;
}) {
  const boxes = useRef<{ y: number; h: number }[]>([]);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dy = useRef(new Animated.Value(0)).current;
  const live = useRef<Drag | null>(null);
  const cb = useRef({ onMove, onDragging, count: items.length });
  cb.current = { onMove, onDragging, count: items.length };
  const ctl = useMemo(() => ({
    start(i: number) { live.current = { from: i, to: i }; dy.setValue(0); setDrag(live.current); cb.current.onDragging(true); },
    move(d: number) {
      const x = live.current;
      if (!x) return;
      dy.setValue(d);
      const b = boxes.current, me = b[x.from];
      if (!me) return;
      const centre = me.y + me.h / 2 + d;
      const to = b.slice(0, cb.current.count).filter((q, k) => k !== x.from && q && q.y + q.h / 2 < centre).length;
      if (to !== x.to) { live.current = { ...x, to }; setDrag(live.current); }
    },
    /** One place up or down, without a drag. */
    step(i: number, by: -1 | 1) { const to = i + by; if (to >= 0 && to < cb.current.count) cb.current.onMove(i, to); },
    end() {
      const x = live.current;
      live.current = null; setDrag(null); dy.setValue(0); cb.current.onDragging(false);
      if (x && x.to !== x.from) cb.current.onMove(x.from, x.to);
    },
  }), []);
  const size = drag ? (boxes.current[drag.from]?.h ?? 0) + gap : 0;
  const shift = (i: number) => (!drag || i === drag.from ? 0 : drag.from < drag.to && i > drag.from && i <= drag.to ? -size : drag.to < drag.from && i >= drag.to && i < drag.from ? size : 0);
  return (
    <View style={{ gap }}>
      {items.map((it, i) => {
        const lifted = drag?.from === i;
        return (
          <Animated.View key={keyOf(it)} onLayout={(e) => { boxes.current[i] = { y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height }; }}
            style={[lifted ? { zIndex: 2, elevation: 6, transform: [{ translateY: dy }] } : { transform: [{ translateY: shift(i) }] }]}>
            {render(it, i, enabled ? <Grip index={i} ctl={ctl} /> : null, lifted)}
          </Animated.View>
        );
      })}
    </View>
  );
}

/** The handle: held and dragged, it moves its item. */
function Grip({ index, ctl }: { index: number; ctl: { start: (i: number) => void; move: (d: number) => void; step: (i: number, by: -1 | 1) => void; end: () => void } }) {
  const s = useStyles();
  const { c } = useTheme();
  const at = useRef(index);
  at.current = index;
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => ctl.start(at.current),
    onPanResponderMove: (_e, g) => ctl.move(g.dy),
    onPanResponderRelease: () => ctl.end(),
    onPanResponderTerminate: () => ctl.end(),
  }), [ctl]);
  return <View {...pan.panHandlers} style={s.grip} accessible accessibilityRole="adjustable" accessibilityLabel="Drag to reorder"
    accessibilityActions={[{ name: "decrement", label: "Move up" }, { name: "increment", label: "Move down" }]} onAccessibilityAction={(e) => ctl.step(index, e.nativeEvent.actionName === "decrement" ? -1 : 1)}><Icon name="grip" color={c.textDim} /></View>;
}

const useStyles = makeStyles(() => ({
  grip: { width: SIZE.touchMin, alignSelf: "stretch", alignItems: "center", justifyContent: "center" },
}));
