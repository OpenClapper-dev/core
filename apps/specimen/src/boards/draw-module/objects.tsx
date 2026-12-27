// The objects of the draw-module board and how one is drawn. The canvas's own `ObjectView` (apps/studio/src/canvas/
// objects.tsx) cannot be mounted here: it reaches the Studio's store through geometry.ts → optics.ts → media.ts. So
// this is that view again, on the model's own drawing helpers (`PENS`, `smooth`, `taper`), with what the round
// decided: a text box with lines, a stencil that carries its drawing, no shadows (#571, #591, #553).
// Unlike a stored canvas object, everything here is in px of the paper, the line width too (geom.ts says why).
import type { JSX } from "preact";
import { colorCss, cx } from "@openclapper/design";
import { GLYPHS } from "@openclapper/design/glyphs";
import { PENS, smooth, taper, type Colour, type PenType } from "@openclapper/model";
import { centreOf, withHeight, withWidth, type P } from "./geom";
import { layoutText, PAD, type Measure } from "./text";

export type Kind = "rect" | "ellipse" | "picture" | "stencil" | "line" | "arrow" | "pen" | "text" | "group";

export interface DObj {
  id: string; kind: Kind;
  /** Not used for a text: Layers shows its first line (#588). */
  name: string;
  x: number; y: number; w: number; h: number; rot?: number;
  /** Line, arrow and pen: points inside the box, 0…1. */
  pts?: P[]; pen?: PenType;
  stroke: Colour; fill?: Colour | null;
  /** Line width in px of the paper. */
  width: number; opacity: number;
  text?: string;
  /** A text's size in px of the paper (#571). */
  size?: number;
  /** A text that was never given a wrap width: its box is as wide as its longest line. */
  auto?: boolean;
  /** A stencil: its name in the set, and its drawing, kept in the file (#553). */
  icon?: string; art?: string;
  /** A picture: what it shows. */
  src?: string;
  /** The chain in the properties: width and height stay in proportion (#575). */
  keepRatio?: boolean;
  visible: boolean; locked: boolean; group?: string | null;
}

export const KIND_LABEL: Record<Kind, string> = { rect: "Rectangle", ellipse: "Ellipse", picture: "Photo", stencil: "Stencil", line: "Line", arrow: "Arrow", pen: "Pen", text: "Text", group: "Group" };
export const isLine = (o: DObj) => o.kind === "line" || o.kind === "arrow";

/** A glyph of the design system as a stencil's drawing. */
export const glyphArt = (name: keyof typeof GLYPHS): string => GLYPHS[name][1];

// ---------- Measuring text ----------

let ctx: CanvasRenderingContext2D | null = null, family = "";
const widths = new Map<string, number>();
/** How wide a text is in the text objects' font (bold, the sans of the design system), by the browser's own measure. */
export const measure: Measure = (text, size) => {
  if (!ctx) { ctx = document.createElement("canvas").getContext("2d")!; family = getComputedStyle(document.documentElement).getPropertyValue("--font-sans") || "sans-serif"; }
  let w = widths.get(text);
  if (w == null) { ctx.font = `700 100px ${family}`; w = ctx.measureText(text).width; widths.set(text, w); }
  return (w * size) / 100;
};
/** The font arrived after the first measure: forget what was measured with the stand-in. */
export const forgetWidths = () => widths.clear();

/** Every text's box as its text needs it: the height follows the lines (the top stays), and a text without a wrap width is as wide as its longest line (the left edge stays). */
export function fitTexts(objs: DObj[]): DObj[] {
  let same = true;
  const out = objs.map((o) => {
    if (o.kind !== "text") return o;
    const l = layoutText(o.text ?? "", o.size ?? 32, o.auto ? null : o.w, measure);
    let n = o;
    if (Math.abs(l.w - n.w) > 0.01) n = withWidth(n, l.w);
    if (Math.abs(l.h - n.h) > 0.01) n = withHeight(n, l.h);
    if (n !== o) same = false;
    return n;
  });
  return same ? objs : out;
}

// ---------- Drawing ----------

export interface ObjViewProps {
  o: DObj;
  paper: { w: number; h: number };
  /** Pressed on the object (absent: it takes no pointer, as a locked object or a ghost). */
  onGrab?: (e: PointerEvent) => void;
  onMenu?: (e: MouseEvent) => void;
  /** A text being typed in place. */
  editing?: boolean; onType?: (text: string) => void; onDone?: (keep: boolean) => void; onEdit?: () => void;
}

const typed = (el: HTMLElement) => el.innerText.replace(/\u00a0/g, " ").replace(/\n$/, "");

/** One object: lines in a layer the size of the paper (so an arrowhead keeps its shape), the rest in its box. */
export function ObjView({ o, paper, onGrab, onMenu, editing, onType, onDone, onEdit }: ObjViewProps) {
  const c = colorCss(o.stroke), common = { "data-obj": o.id, onPointerDown: onGrab, onContextMenu: onMenu };
  if (o.kind === "pen" || o.kind === "line" || o.kind === "arrow") {
    const q = (o.pts ?? []).map((x): P => [Number((o.x + x[0] * o.w).toFixed(1)), Number((o.y + x[1] * o.h).toFixed(1))]);
    const pen = PENS[o.pen ?? "pen"], w = o.width * (o.kind === "pen" ? pen.scale : 1), d = o.kind === "pen" ? smooth(q) : `M${q.map((x) => x.join(" ")).join(" L")}`, mid = centreOf(o);
    return (
      <svg className="dm-vec" viewBox={`0 0 ${paper.w} ${paper.h}`} style={{ opacity: o.opacity * (o.kind === "pen" ? pen.opacity : 1) }}>
        {o.kind === "arrow" && <defs><marker id={`dm-m${o.id}`} viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill={c} /></marker></defs>}
        <g transform={o.rot ? `rotate(${o.rot} ${mid[0]} ${mid[1]})` : undefined}>
          {o.kind === "pen" && pen.taper ? <path d={taper(q, w)} fill={c} /> : <path d={d} fill="none" stroke={c} stroke-width={w} stroke-linecap={o.kind === "pen" ? pen.cap : "round"} stroke-linejoin="round" stroke-dasharray={o.kind === "pen" && pen.dash ? pen.dash.join(" ") : undefined} marker-end={o.kind === "arrow" ? `url(#dm-m${o.id})` : undefined} />}
          {onGrab && <path {...common} className="dm-vec__hit" d={d} fill="none" stroke="transparent" stroke-width={Math.max(18, w)} />}
        </g>
      </svg>
    );
  }
  const st: JSX.CSSProperties = { left: o.x, top: o.y, width: o.w, height: o.h, opacity: o.opacity, color: c, transform: o.rot ? `rotate(${o.rot}deg)` : undefined, pointerEvents: onGrab ? undefined : "none" };
  if (o.kind === "rect" || o.kind === "ellipse") return <div {...common} className={cx("dm-obj", `dm-obj--${o.kind}`)} style={{ ...st, border: `${o.width}px solid ${c}`, background: o.fill != null ? colorCss(o.fill) : undefined }} />;
  if (o.kind === "text") {
    const size = o.size ?? 32, box: JSX.CSSProperties = { ...st, fontSize: size, padding: PAD * size, background: o.fill != null ? colorCss(o.fill) : undefined };
    if (editing) return (
      <div key="edit" data-obj={o.id} className={cx("dm-obj dm-obj--text is-editing", o.auto && "is-auto")} style={{ ...box, height: undefined, minHeight: o.h, width: o.auto ? undefined : o.w, minWidth: o.auto ? o.w : undefined }} contentEditable spellcheck={false}
        ref={(el) => { if (el && el.ownerDocument.activeElement !== el) { el.textContent = o.text ?? ""; el.focus(); const r = el.ownerDocument.createRange(); r.selectNodeContents(el); const g = el.ownerDocument.getSelection(); g?.removeAllRanges(); g?.addRange(r); } }}
        onPointerDown={(e) => e.stopPropagation()} onInput={(e) => onType?.(typed(e.currentTarget))}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.blur(); } else if (e.key === "Escape") { e.currentTarget.dataset.undo = "1"; e.currentTarget.blur(); } }}
        onBlur={(e) => onDone?.(!e.currentTarget.dataset.undo)} />
    );
    const lines = layoutText(o.text ?? "", size, o.auto ? null : o.w, measure).lines;
    return <div key="view" {...common} className="dm-obj dm-obj--text" style={box} onDblClick={onEdit}>{lines.map((l, i) => <div key={i}>{l || "\u200b"}</div>)}</div>;
  }
  if (o.kind === "stencil") return <div {...common} className="dm-obj dm-obj--stencil" style={st}><StencilArt art={o.art ?? ""} /></div>;
  if (o.kind === "picture") return <div {...common} className="dm-obj dm-obj--picture" style={st}>{o.src && <img src={o.src} alt="" draggable={false} />}</div>;
  return null;
}

/** A stencil's drawing: Tabler's 24 × 24 outline markup, the line as heavy as the canvas draws stencils today. */
export function StencilArt({ art, stroke = 1.6 }: { art: string; stroke?: number }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={stroke} stroke-linecap="round" stroke-linejoin="round" aria-hidden dangerouslySetInnerHTML={{ __html: art }} />;
}
