import { useMemo, useRef, useState, type ReactNode } from "react";
import { Modal, PanResponder, StatusBar, Text, View, type GestureResponderEvent, type ImageSourcePropType, type StyleProp, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { FIXED, num, type } from "../ui";

type Source = { uri: string; headers?: Record<string, string> };

/** How far a finger goes sideways before a swipe steps to the next photo. */
const SWIPE = 60;
const MAX_ZOOM = 6;
/** Zoomed in this far, the original replaces the preview. */
const ORIGINAL_AT = 1.2;

/**
 * A photo that swipes to its neighbours (#557) and, with `zoom`, is pinched or double-tapped larger; a single tap is
 * `onTap`. Plain responder events (no gesture library): the app has none, and these few gestures do not need one.
 * Zoomed past ORIGINAL_AT, `original` is loaded over the preview. `children` are shown in the picture's place (the photo
 * through a frame) and follow the same gestures.
 */
export function SwipePhoto({ preview, original, zoom, onPrev, onNext, onTap, style, children }: { preview: Source; original?: Source | null; zoom?: boolean; onPrev?: () => void; onNext?: () => void; onTap?: () => void; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const [view, setView] = useState({ s: 1, x: 0, y: 0 });
  const [full, setFull] = useState(false);
  const cur = useRef(view);
  cur.current = view;
  const props = useRef({ zoom, onPrev, onNext, onTap });
  props.current = { zoom, onPrev, onNext, onTap };
  const g = useRef({ start: view, d0: 0, mid0: [0, 0], at: 0, moved: false, two: false, lastTap: 0, tapTimer: null as ReturnType<typeof setTimeout> | null });

  const responder = useMemo(() => {
    const dist = (e: GestureResponderEvent) => { const t = e.nativeEvent.touches; return t.length < 2 ? 0 : Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY); };
    const set = (v: { s: number; x: number; y: number }) => { cur.current = v; setView(v); };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // Inline (no zoom) a page that scrolls may take a vertical drag over; full screen keeps every touch.
      onPanResponderTerminationRequest: () => !props.current.zoom,
      onPanResponderGrant: (e) => { Object.assign(g.current, { start: cur.current, d0: dist(e), at: Date.now(), moved: false, two: e.nativeEvent.touches.length > 1 }); },
      onPanResponderMove: (e, s) => {
        const st = g.current, p = props.current;
        if (Math.abs(s.dx) + Math.abs(s.dy) > 8) st.moved = true;
        if (e.nativeEvent.touches.length > 1 && p.zoom) {
          // A second finger came down: pinch from here.
          if (!st.two || !st.d0) { st.two = true; st.d0 = dist(e); st.start = cur.current; return; }
          const k = Math.min(MAX_ZOOM, Math.max(1, (st.start.s * dist(e)) / st.d0));
          set({ s: k, x: st.start.x, y: st.start.y });
          if (k > ORIGINAL_AT) setFull(true);
          return;
        }
        if (st.two) return;
        // Zoomed: one finger moves the picture. Not zoomed: it follows a swipe a little.
        if (st.start.s > 1) set({ s: st.start.s, x: st.start.x + s.dx, y: st.start.y + s.dy });
        else set({ s: 1, x: s.dx * 0.4, y: 0 });
      },
      onPanResponderRelease: (_e, s) => {
        const st = g.current, p = props.current;
        if (!st.moved && !st.two && Date.now() - st.at < 300) {
          // A tap: two quickly zoom in or out (when zooming is on), one is onTap.
          const now = Date.now();
          if (p.zoom && now - st.lastTap < 300) {
            if (st.tapTimer) clearTimeout(st.tapTimer);
            st.lastTap = 0;
            const zoomed = cur.current.s > 1;
            set(zoomed ? { s: 1, x: 0, y: 0 } : { s: 2.5, x: 0, y: 0 });
            if (!zoomed) setFull(true);
            return;
          }
          st.lastTap = now;
          st.tapTimer = setTimeout(() => p.onTap?.(), p.zoom ? 300 : 0);
          return;
        }
        if (cur.current.s <= 1.02) {
          set({ s: 1, x: 0, y: 0 });
          if (!st.two && Math.abs(s.dx) > SWIPE && Math.abs(s.dx) > Math.abs(s.dy)) (s.dx < 0 ? p.onNext : p.onPrev)?.();
        }
      },
      onPanResponderTerminate: () => { if (cur.current.s <= 1.02) set({ s: 1, x: 0, y: 0 }); },
    });
  }, []);

  const src = full && original ? original : preview;
  const place = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, transform: [{ translateX: view.x }, { translateY: view.y }, { scale: view.s }] } as const;
  return (
    <View style={[{ overflow: "hidden" }, style]} {...responder.panHandlers}>
      {children ? <View pointerEvents="none" style={place}>{children}</View> : <Image source={src as ImageSourcePropType} placeholder={src === preview ? undefined : (preview as ImageSourcePropType)} placeholderContentFit="contain" contentFit="contain" cachePolicy="disk"
        style={place} />}
    </View>
  );
}

/** The photo alone on a black screen (#557): swipe to step, pinch or double-tap to zoom, tap or back to leave. */
export function FullPhoto({ visible, preview, original, label, onClose, onPrev, onNext }: { visible: boolean; preview: Source; original?: Source | null; label?: string; onClose: () => void; onPrev?: () => void; onNext?: () => void }) {
  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <StatusBar hidden={visible} />
      <View style={{ flex: 1, backgroundColor: FIXED.black }}>
        {/* A new photo starts unzoomed: the key gives each its own view. */}
        <SwipePhoto key={preview.uri} preview={preview} original={original} zoom onPrev={onPrev} onNext={onNext} onTap={onClose} style={{ flex: 1 }} />
        {label && <Text pointerEvents="none" style={{ position: "absolute", top: 16, right: 16, ...type("caption", "bold"), ...num, color: FIXED.white }}>{label}</Text>}
      </View>
    </Modal>
  );
}
