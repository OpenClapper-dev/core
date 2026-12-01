/**
 * The start-up clapper (#523), the phone's build of the design system's BootClapper (packages/design
 * feedback/BootClapper.tsx, same drawing and timings from `@openclapper/design/boot`): while the app starts the arm
 * rocks a little, the stripes roll slowly along both sticks and the slate names the step and counts takes; done, the
 * slate says Action and the clapper claps once, then `onDone`. Under reduced motion it stands still and only the
 * words change.
 */
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Text, View } from "react-native";
import Svg, { Line, Polygon } from "react-native-svg";
import { BOOT_CLAP_MS, BOOT_ROCK_MS, BOOT_SNAP_MS, BOOT_STRIPE_MS, BOOT_TAKE_MS } from "@openclapper/design/boot";
import { FONT, useTheme } from "./theme";

// The drawing's units (the web's viewBox 0 0 132 112); `k` turns them into dp.
const VW = 132, VH = 112;
/** Where each stripe starts, in a stick's own units (its left edge at 0), from 72 before it so they can roll. */
const STRIPES = Array.from({ length: 11 }, (_, i) => -72 + i * 24);
/** The sparks of the clap, as on the web. */
const SPARK_MS = 450;

/** Whether the person asked for less motion; follows the setting while shown. */
function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let on = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => { if (on) setReduced(v); });
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => { on = false; sub.remove(); };
  }, []);
  return reduced;
}

function Stick({ x, y, w, h, r, k, ground, ink, roll }: { x: number; y: number; w: number; h: number; r: number; k: number; ground: string; ink: string; roll: Animated.AnimatedInterpolation<number> | number }) {
  return (
    <View style={{ position: "absolute", left: x * k, top: y * k, width: w * k, height: h * k, borderRadius: r * k, backgroundColor: ink, overflow: "hidden" }}>
      <Animated.View style={{ position: "absolute", left: -72 * k, top: 0, width: 192 * k, height: h * k, transform: [{ translateX: roll }] }}>
        <Svg width={192 * k} height={h * k} viewBox={`-72 0 192 ${h}`}>
          {STRIPES.map((sx) => <Polygon key={sx} points={`${sx},${h} ${sx + 8},0 ${sx + 20},0 ${sx + 12},${h}`} fill={ground} />)}
        </Svg>
      </Animated.View>
    </View>
  );
}

/** `ground`: what shows between the stripes, the colour it stands on. */
export function BootClapper({ step = "Loading", done = false, onDone, size = 176, ground }: { step?: string; done?: boolean; onDone?: () => void; size?: number; ground?: string }) {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const k = size / VW;
  const bg = ground ?? c.bg;
  const [take, setTake] = useState(1);
  const rock = useRef(new Animated.Value(0)).current;
  const roll = useRef(new Animated.Value(0)).current;
  const clap = useRef(new Animated.Value(0)).current;
  const fresh = useRef(new Animated.Value(1)).current;
  const sparkV = useRef(new Animated.Value(0)).current;

  // While loading: the rock and the roll run, a take every BOOT_TAKE_MS.
  useEffect(() => {
    if (done || reduced) return;
    const a = Animated.loop(Animated.sequence([
      Animated.timing(rock, { toValue: 1, duration: BOOT_ROCK_MS, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(rock, { toValue: 0, duration: BOOT_ROCK_MS, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    const b = Animated.loop(Animated.timing(roll, { toValue: 1, duration: BOOT_STRIPE_MS, easing: Easing.linear, useNativeDriver: true }));
    a.start(); b.start();
    return () => { a.stop(); b.stop(); };
  }, [done, reduced]);
  useEffect(() => {
    if (done) return;
    const t = setInterval(() => setTake((n) => n + 1), BOOT_TAKE_MS);
    return () => clearInterval(t);
  }, [done]);
  useEffect(() => {
    if (reduced || done) return;
    fresh.setValue(0);
    Animated.timing(fresh, { toValue: 1, duration: 200, easing: Easing.out(Easing.ease), useNativeDriver: true }).start();
  }, [take]);
  // Done: the clap (the stripes stand), then onDone once it has landed.
  useEffect(() => {
    if (!done) return;
    if (!reduced) Animated.parallel([
      Animated.timing(clap, { toValue: 1, duration: BOOT_SNAP_MS, easing: Easing.bezier(0.7, 0, 1, 1), useNativeDriver: true }),
      Animated.timing(sparkV, { toValue: 1, duration: SPARK_MS, easing: Easing.linear, useNativeDriver: true }),
    ]).start();
    const t = onDone ? setTimeout(onDone, BOOT_CLAP_MS) : undefined;
    return () => clearTimeout(t);
  }, [done]);

  const arm = reduced ? (done ? "0deg" : "-18deg")
    : done ? clap.interpolate({ inputRange: [0, 0.45, 0.7, 1], outputRange: ["-18deg", "0deg", "-4deg", "0deg"] })
      : rock.interpolate({ inputRange: [0, 1], outputRange: ["-20deg", "-15deg"] });
  const shift = reduced ? 0 : roll.interpolate({ inputRange: [0, 1], outputRange: [0, 24 * k] });
  const kick = reduced ? 0 : clap.interpolate({ inputRange: [0, 0.4, 0.55, 1], outputRange: [0, 0, 3 * k, 0] });
  const label = { position: "absolute" as const, fontFamily: FONT.bold, fontSize: 8 * k, lineHeight: 9 * k, letterSpacing: 0.5 * k, color: c.text };
  const value = { position: "absolute" as const, fontFamily: FONT.bold, fontSize: 11 * k, lineHeight: 13 * k, color: c.accent };

  return (
    <View accessible accessibilityRole="progressbar" accessibilityLiveRegion="polite" accessibilityLabel={done ? "Ready" : `Loading: ${step}`} style={{ width: size, height: VH * k }}>
      <Animated.View style={{ position: "absolute", left: 0, top: 0, width: size, height: VH * k, transform: [{ translateY: kick }] }}>
        <Stick x={12} y={46} w={96} h={12} r={2} k={k} ground={bg} ink={c.text} roll={shift} />
        <View style={{ position: "absolute", left: 14 * k, top: 60 * k, width: 92 * k, height: 44 * k, borderRadius: 5 * k, borderWidth: 4 * k, borderColor: c.text }} />
        <Text allowFontScaling={false} style={[label, { left: 22 * k, top: 68 * k }]}>SCENE</Text>
        <Text allowFontScaling={false} numberOfLines={1} style={[value, { left: 22 * k, top: 81 * k, maxWidth: 54 * k }]}>{done ? "Action" : step}</Text>
        <Text allowFontScaling={false} style={[label, { left: 78 * k, top: 68 * k }]}>TAKE</Text>
        <Animated.Text allowFontScaling={false} style={[value, { left: 78 * k, top: 81 * k, opacity: done || reduced ? 1 : fresh, transform: [{ translateY: done || reduced ? 0 : fresh.interpolate({ inputRange: [0, 1], outputRange: [-6 * k, 0] }) }] }]}>{take}</Animated.Text>
        {/* The arm turns about its hinge at the left end of the stick. */}
        <Animated.View style={{ position: "absolute", left: 0, top: 0, width: size, height: VH * k, transformOrigin: [14 * k, 45 * k, 0], transform: [{ rotate: arm }] }}>
          <Stick x={12} y={30} w={96} h={14} r={3} k={k} ground={bg} ink={c.text} roll={shift} />
        </Animated.View>
        {!reduced && (
          <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: size, height: VH * k, opacity: sparkV.interpolate({ inputRange: [0, 0.4, 0.5, 1], outputRange: [0, 0, 1, 0] }), transform: [{ translateX: sparkV.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 0, 6 * k] }) }] }}>
            <Svg width={size} height={VH * k} viewBox={`0 0 ${VW} ${VH}`}>
              <Line x1={112} y1={38} x2={120} y2={32} stroke={c.accent} strokeWidth={3} strokeLinecap="round" />
              <Line x1={113} y1={45} x2={123} y2={45} stroke={c.accent} strokeWidth={3} strokeLinecap="round" />
              <Line x1={112} y1={52} x2={120} y2={58} stroke={c.accent} strokeWidth={3} strokeLinecap="round" />
            </Svg>
          </Animated.View>
        )}
      </Animated.View>
    </View>
  );
}
