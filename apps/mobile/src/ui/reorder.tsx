/**
 * The one way to put a list in another order (docs/design.md, "Drag and drop"): a grip at each item, dragged with React
 * Native's own PanResponder and Animated (the app has no gesture library). The dragged item follows the finger, the
 * others make room; near the top or the bottom of the scroll view around it (`useDragScroll`) the list scrolls, so an item
 * goes to a place that was out of sight; on release `onMove(from, to)` gets its old and new place. A screen reader moves an item with the
 * grip's up and down actions.
 *
 * Never inside a list that is pulled down to refresh: Android's refresh layout does not heed a view that holds the
 * touch, and where the page is too short to scroll it takes every drag downwards for itself.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Animated, PanResponder, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollView } from "react-native";
import { Icon } from "./core";
import { makeStyles, SIZE, useTheme } from "./theme";

interface Drag { from: number; to: number }
/** How near the edge of the scroll view a drag scrolls it, and how fast at the edge itself (dp, dp per second). */
const EDGE = 96, SPEED = 900;

export interface DragScroll {
  /** For the scroll view the list stands in. */
  props: { ref: RefObject<ScrollView | null>; scrollEnabled: boolean; scrollEventThrottle: number; onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void; onContentSizeChange: (w: number, h: number) => void };
  /** Where it is scrolled to, and how tall its content is. */
  at: RefObject<{ y: number; content: number; held: boolean }>;
  hold: (on: boolean) => void;
}

/** The scroll view around a `ReorderList`: held while an item is dragged (the finger moves the item), scrolled by the drag near its edges. */
export function useDragScroll(): DragScroll {
  const ref = useRef<ScrollView | null>(null), at = useRef({ y: 0, content: 0, held: false });
  const [held, setHeld] = useState(false);
  return {
    at, hold: (on) => { at.current.held = on; setHeld(on); },
    props: {
      ref, scrollEnabled: !held, scrollEventThrottle: 16,
      // While the drag scrolls, what it asked for counts: the events come a few frames later.
      onScroll: (e) => { if (!at.current.held) at.current.y = e.nativeEvent.contentOffset.y; },
      onContentSizeChange: (_w, h) => { at.current.content = h; },
    },
  };
}

export function ReorderList<T>({ items, keyOf, gap = 0, enabled, onMove, scroll, render }: {
  items: readonly T[]; keyOf: (item: T) => string; gap?: number; enabled: boolean;
  onMove: (from: number, to: number) => void;
  scroll: DragScroll;
  /** One item; `grip` is its handle (null when reordering is off). */
  render: (item: T, index: number, grip: ReactNode, lifted: boolean) => ReactNode;
}) {
  const boxes = useRef<{ y: number; h: number }[]>([]);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dy = useRef(new Animated.Value(0)).current;
  const live = useRef<Drag | null>(null);
  const cb = useRef({ onMove, scroll, count: items.length });
  cb.current = { onMove, scroll, count: items.length };
  /** The finger: how far it went and where it is on the screen; the scroll view's place there, and where it was scrolled to when the drag began. */
  const finger = useRef({ d: 0, y: 0, top: 0, h: 0, from: 0, frame: 0, last: 0 });
  useEffect(() => () => cancelAnimationFrame(finger.current.frame), []);
  const ctl = useMemo(() => ({
    start(i: number, y: number) {
      const { at, props, hold } = cb.current.scroll, f = finger.current;
      live.current = { from: i, to: i }; dy.setValue(0); setDrag(live.current); hold(true);
      Object.assign(f, { d: 0, y, h: 0, from: at.current.y, last: 0 });
      (props.ref.current as unknown as View | null)?.measure((_x, _y, _w, h, _px, top) => { f.top = top; f.h = h; });
      cancelAnimationFrame(f.frame);
      f.frame = requestAnimationFrame(ctl.tick);
    },
    /** Every frame of a drag: near an edge the list scrolls on, also under a finger that rests there. */
    tick(now: number) {
      const f = finger.current, { at, props } = cb.current.scroll;
      if (!live.current) return;
      f.frame = requestAnimationFrame(ctl.tick);
      const dt = f.last ? Math.min(50, now - f.last) / 1000 : 0;
      f.last = now;
      if (!f.h) return;
      const up = f.top + EDGE - f.y, down = f.y - (f.top + f.h - EDGE);
      const by = (up > 0 ? -Math.min(1, up / EDGE) : down > 0 ? Math.min(1, down / EDGE) : 0) * SPEED * dt;
      const y = Math.max(0, Math.min(Math.max(0, at.current.content - f.h), at.current.y + by));
      if (by && y !== at.current.y) { at.current.y = y; props.ref.current?.scrollTo({ y, animated: false }); ctl.place(); }
    },
    move(d: number, y: number) { finger.current.d = d; finger.current.y = y; ctl.place(); },
    place() {
      const x = live.current;
      if (!x) return;
      const d = finger.current.d + cb.current.scroll.at.current.y - finger.current.from;
      dy.setValue(d);
      const b = boxes.current, me = b[x.from];
      if (!me) return;
      const centre = me.y + me.h / 2 + d;
      const to = b.slice(0, cb.current.count).filter((q, k) => k !== x.from && q && q.y + q.h / 2 < centre).length;
      if (to !== x.to) { live.current = { ...x, to }; setDrag(live.current); }
    },
    /** One place up or down, without a drag. */
    step(i: number, by: -1 | 1) { const to = i + by; if (to >= 0 && to < cb.current.count) cb.current.onMove(i, to); },
    /** Let go; `drop` false: the drag was taken away (the scroll view, a call), so nothing moves. */
    end(drop: boolean) {
      const x = live.current;
      cancelAnimationFrame(finger.current.frame);
      live.current = null; setDrag(null); dy.setValue(0); cb.current.scroll.hold(false);
      if (drop && x && x.to !== x.from) cb.current.onMove(x.from, x.to);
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
function Grip({ index, ctl }: { index: number; ctl: { start: (i: number, y: number) => void; move: (d: number, y: number) => void; step: (i: number, by: -1 | 1) => void; end: (drop: boolean) => void } }) {
  const s = useStyles();
  const { c } = useTheme();
  const at = useRef(index);
  at.current = index;
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => ctl.start(at.current, e.nativeEvent.pageY),
    onPanResponderMove: (_e, g) => ctl.move(g.dy, g.moveY),
    onPanResponderRelease: () => ctl.end(true),
    onPanResponderTerminate: () => ctl.end(false),
  }), [ctl]);
  return <View {...pan.panHandlers} style={s.grip} accessible accessibilityRole="adjustable" accessibilityLabel="Drag to reorder"
    accessibilityActions={[{ name: "decrement", label: "Move up" }, { name: "increment", label: "Move down" }]} onAccessibilityAction={(e) => ctl.step(index, e.nativeEvent.actionName === "decrement" ? -1 : 1)}><Icon name="grip" color={c.textDim} /></View>;
}

const useStyles = makeStyles(() => ({
  grip: { width: SIZE.touchMin, alignSelf: "stretch", alignItems: "center", justifyContent: "center" },
}));
