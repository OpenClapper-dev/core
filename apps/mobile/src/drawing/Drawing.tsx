import { View } from "react-native";
import Svg, { Ellipse, G, Path, Rect, Text as SvgText } from "react-native-svg";
import { GLYPHS, glyphPaths } from "@openclapper/design/glyphs";
import { TOKENS } from "@openclapper/design/tokens";
import { arrowHead, PENS, smooth, STENCIL_GRID, STENCIL_STROKE, STROKE_UNIT, taper, textDrawing, type Colour, type DrawObject, type DrawPoint } from "@openclapper/model";
import { type, type IconName } from "../ui";
import type { Box } from "./box";

/**
 * The objects of a drawing, natively (packages/model, drawing.ts, has the geometry): the one place that draws them on the
 * device, for a flow's stage and for what is drawn on a progression's tracks. A sketch or a board comes as a picture.
 */

/** The letters of a drawing, as the Studio's (a family per weight). */
const LETTERS = type("body", "bold").fontFamily;

/** What a colour of a drawing is seen as: its own, or one of the design system's by number, 0 the quiet one. */
export type Ink = (c: Colour | null | undefined) => string;
/** The colours as one theme has them. A drawing lies on a ground of its own, so the app's theme does not count. */
export const inkOn = (theme: "light" | "dark"): Ink => {
  const t = TOKENS[theme], numbered = [t.textSecondary, t.cat1, t.cat2, t.cat3, t.cat4, t.cat5, t.cat6, t.cat7, t.cat8];
  return (c) => (typeof c === "string" ? c : numbered[c ?? 0] ?? t.textSecondary);
};

/** Objects that are no stencils, in one picture of `w` × `h` dp of a paper `W` units wide and `H` high (1000 and up; stroke widths are in them). `part`: only that part of the paper. */
export function Shapes({ shapes, w, h, W, H, ink, part }: { shapes: readonly DrawObject[]; w: number; h: number; W: number; H: number; ink: Ink; part?: Box }) {
  const b = part ?? { x: 0, y: 0, w: W, h: H };
  return <Svg width={w} height={h} viewBox={`${b.x} ${b.y} ${b.w} ${b.h}`} style={{ position: "absolute", left: 0, top: 0 }}>{shapes.map((o) => <Shape key={o.id} o={o} W={W} vh={H} ink={ink} />)}</Svg>;
}

/** A stencil in its box, fitted and centred, on a paper of `w` × `h` dp. */
export function Stencil({ o, w, h, ink }: { o: DrawObject; w: number; h: number; ink: Ink }) {
  const side = Math.min(o.w * w, o.h * h), c = ink(o.stroke);
  // One from before #553 has only a glyph's name until its flow's stage is changed in the Studio.
  const { path, solid } = o.path ? { path: o.path, solid: o.solid } : glyphPaths((GLYPHS[o.icon as IconName] ?? GLYPHS.stencil)[1]);
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: o.x * w, top: o.y * h, width: o.w * w, height: o.h * h, opacity: o.opacity, alignItems: "center", justifyContent: "center", transform: o.rot ? [{ rotate: `${o.rot}deg` }] : undefined }}>
      <Svg width={side} height={side} viewBox={`0 0 ${STENCIL_GRID} ${STENCIL_GRID}`}>
        {solid && <Path d={solid} fill={c} />}
        <Path d={path} fill="none" stroke={c} strokeWidth={STENCIL_STROKE} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

/** One object, in the paper's units, as the Studio's sketch draws it. */
function Shape({ o, W, vh, ink }: { o: DrawObject; W: number; vh: number; ink: Ink }) {
  const c = ink(o.stroke), cx = (o.x + o.w / 2) * W, cy = (o.y + o.h / 2) * vh;
  const turn = o.rot ? `rotate(${o.rot} ${cx} ${cy})` : undefined;
  if (o.kind === "pen" || o.kind === "line" || o.kind === "arrow") {
    const flat = o.pts ?? [], q: DrawPoint[] = [];
    for (let i = 0; i + 1 < flat.length; i += 2) q.push([Number(((o.x + flat[i] * o.w) * W).toFixed(1)), Number(((o.y + flat[i + 1] * o.h) * vh).toFixed(1))]);
    if (q.length < 2) return null;
    const pen = PENS[o.pen ?? "pen"], sw = o.width * STROKE_UNIT * (o.kind === "pen" ? pen.scale : 1);
    return (
      <G transform={turn} opacity={o.opacity * (o.kind === "pen" ? pen.opacity : 1)}>
        {o.kind === "pen" && pen.taper ? <Path d={taper(q, sw)} fill={c} />
          : <Path d={o.kind === "pen" ? smooth(q) : `M${q.map((x) => x.join(" ")).join(" L")}`} fill="none" stroke={c} strokeWidth={sw} strokeLinecap={o.kind === "pen" ? pen.cap : "round"} strokeLinejoin="round" strokeDasharray={o.kind === "pen" && pen.dash ? pen.dash : undefined} />}
        {o.kind === "arrow" && <Path d={arrowHead(q[q.length - 2], q[q.length - 1], sw)} fill={c} />}
      </G>
    );
  }
  if (o.kind === "rect" || o.kind === "ellipse") {
    const bw = o.width * STROKE_UNIT, x = o.x * W, y = o.y * vh, ww = o.w * W, hh = o.h * vh;
    const fill = o.fill != null ? ink(o.fill) : "none";
    return o.kind === "rect"
      ? <Rect x={x + bw / 2} y={y + bw / 2} width={Math.max(0, ww - bw)} height={Math.max(0, hh - bw)} fill={fill} stroke={c} strokeWidth={bw} opacity={o.opacity} transform={turn} />
      : <Ellipse cx={cx} cy={cy} rx={Math.max(0, ww / 2 - bw / 2)} ry={Math.max(0, hh / 2 - bw / 2)} fill={fill} stroke={c} strokeWidth={bw} opacity={o.opacity} transform={turn} />;
  }
  if (o.kind === "text") {
    // The lines as the Studio wrapped them (#571): nothing is measured here. A size is in the paper's units, as a stroke's width is.
    const t = textDrawing(o, W, vh);
    return (
      <G transform={o.rot ? `rotate(${o.rot} ${t.x + t.w / 2} ${t.y + t.h / 2})` : undefined} opacity={o.opacity}>
        {o.fill != null && <Rect x={t.x} y={t.y} width={t.w} height={t.h} fill={ink(o.fill)} />}
        {t.lines.map((l, i) => <SvgText key={i} x={l.x} y={l.y} fontSize={t.size} fontFamily={LETTERS} fill={c}>{l.text}</SvgText>)}
      </G>
    );
  }
  // A composition that is missing in the one that is drawn: its place, dashed.
  if (o.kind === "file") return <Rect x={o.x * W} y={o.y * vh} width={o.w * W} height={o.h * vh} fill="none" stroke={ink(0)} strokeWidth={2} strokeDasharray={[8, 6]} opacity={o.opacity} transform={turn} />;
  return null;
}
