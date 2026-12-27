// One object as every surface shows it, and a stroke or box being drawn. The surface around them is an element with
// `container-type: size`: widths and text sizes are fractions of it, as in a sketch's render. Store-free: what an
// object needs from outside (a placed file's picture) comes in as a prop.
import type { ComponentChildren, JSX } from "preact";
import { colorCss, cx, Icon } from "@openclapper/design";
import { PENS, smooth, STENCIL_GRID, STENCIL_STROKE, STROKE_UNIT, taper, TEXT_LINE, TEXT_PAD, TEXT_SIZE, textLines } from "@openclapper/model";
import type { P } from "./geom.ts";
import type { Draft } from "./make.ts";
import { ICONS } from "./tools.ts";
import type { Obj } from "./units.ts";

const abs = (o: Pick<Obj, "x" | "y" | "w" | "h">, q: P): P => [o.x + q[0] * o.w, o.y + q[1] * o.h];

export interface ObjectViewProps {
  o: Obj;
  /** The surface's height in the units where its width is 1000 (1000 / aspect). */
  vh: number;
  /** What the surface shows in an object of its own (`isOwn`), and a double click on it. */
  own?: ComponentChildren; onOpen?: () => void;
  /** Pressed on the object (absent: it takes no pointer, as a ghost). */
  onGrab?: (e: PointerEvent) => void;
  /** A text being typed in place: `onType` with every change, `onDone` when typing ends (Enter, leaving it; Escape: `keep` false). */
  editing?: boolean; onType?: (text: string) => void; onDone?: (keep: boolean) => void;
  /** A double click on a text: start typing. */
  onEdit?: () => void;
  /** The surface is this many times as large as the one widths are measured on (a flow stage's larger paper): strokes are drawn that much thinner. */
  scale?: number;
}

/** One object: lines in a layer the size of the surface (so arrowheads and strokes keep their shape), the rest in its box. */
export function ObjectView({ o, vh: vh1, own, onOpen, onGrab, editing, onType, onDone, onEdit, scale = 1 }: ObjectViewProps) {
  const c = colorCss(o.stroke), common = { "data-obj": o.id, onPointerDown: onGrab }, W = 1000 * scale, vh = vh1 * scale;
  if (o.kind === "pen" || o.kind === "line" || o.kind === "arrow") {
    const q = (o.pts ?? []).map((x): P => { const a = abs(o, x); return [Number((a[0] * W).toFixed(1)), Number((a[1] * vh).toFixed(1))]; });
    const pen = PENS[o.pen ?? "pen"], w = o.width * STROKE_UNIT * (o.kind === "pen" ? pen.scale : 1), d = o.kind === "pen" ? smooth(q) : `M${q.map((x) => x.join(" ")).join(" L")}`;
    return (
      <svg {...common} className="dr-vec" viewBox={`0 0 ${W} ${vh}`} preserveAspectRatio="none" style={{ opacity: o.opacity * (o.kind === "pen" ? pen.opacity : 1), mixBlendMode: o.kind === "pen" && pen.blend ? (pen.blend as "screen") : undefined }}>
        {o.kind === "arrow" && <defs><marker id={`m${o.id}`} viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill={c} /></marker></defs>}
        <g transform={o.rot ? `rotate(${o.rot} ${(o.x + o.w / 2) * W} ${(o.y + o.h / 2) * vh})` : undefined}>
          {o.kind === "pen" && pen.taper ? <path d={taper(q, w)} fill={c} /> : <path d={d} fill="none" stroke={c} stroke-width={w} stroke-linecap={o.kind === "pen" ? pen.cap : "round"} stroke-linejoin="round" stroke-dasharray={o.kind === "pen" && pen.dash ? pen.dash.join(" ") : undefined} marker-end={o.kind === "arrow" ? `url(#m${o.id})` : undefined} />}
          {onGrab && <path className="dr-vec__hit" d={d} fill="none" stroke="transparent" stroke-width={Math.max(18, w)} />}
        </g>
      </svg>
    );
  }
  const st: JSX.CSSProperties = { left: `${o.x * 100}%`, top: `${o.y * 100}%`, width: `${o.w * 100}%`, height: `${o.h * 100}%`, opacity: o.opacity, color: c, transform: o.rot ? `rotate(${o.rot}deg)` : undefined, pointerEvents: onGrab ? undefined : "none" };
  // Widths are thousandths of the surface's width, as in the render.
  if (o.kind === "rect" || o.kind === "ellipse") return <div {...common} className={cx("dr-obj", `dr-obj--${o.kind}`)} style={{ ...st, border: `calc(${(o.width * STROKE_UNIT * 0.1) / scale}cqw) solid ${c}`, background: o.fill != null ? colorCss(o.fill) : undefined }} />;
  if (o.kind === "text") {
    // The padding in the size itself, not in em: only the letters are drawn larger by a phone's text size (measure.ts, `textZoom`).
    const size = ((o.size ?? TEXT_SIZE) * 0.1) / scale;
    const box: JSX.CSSProperties = { ...st, fontSize: `calc(${size}cqw / var(--dr-text-zoom, 1))`, lineHeight: TEXT_LINE, padding: `${size * TEXT_PAD}cqw`, background: o.fill != null ? colorCss(o.fill) : undefined };
    if (!editing) return <div key="view" {...common} className="dr-obj dr-obj--text" style={box} onDblClick={onEdit}>{textLines(o).map((l, i) => <div key={i}>{l || "\u200b"}</div>)}</div>;
    return <div key="edit" data-obj={o.id} className={cx("dr-obj dr-obj--text is-editing", o.lines && "is-wrapped")} style={{ ...box, height: undefined, minHeight: box.height }} contentEditable="plaintext-only" spellcheck={false} ref={(el) => { if (el) startTyping(el, o.text ?? ""); }}
      onPointerDown={(e) => e.stopPropagation()} onInput={(e) => onType?.(typedIn(e.currentTarget))}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.isComposing) return;
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); onDone?.(true); }
        else if (e.key === "Escape") { e.preventDefault(); onDone?.(false); }
      }}
      onBlur={() => onDone?.(true)} />;
  }
  if (o.kind === "stencil") return <div {...common} className="dr-obj dr-obj--stencil" style={st}><StencilArt path={o.path} solid={o.solid} /></div>;
  // An area is taken by its title only (`dr-grab`, the surface marks it): what is pressed in it is what lies there, or the surface.
  if (o.kind === "area") return <div {...common} className={cx("dr-obj dr-obj--area", onGrab && "is-free")} style={{ ...st, pointerEvents: "none" }} onDblClick={onOpen}>{own}</div>;
  return <div {...common} className="dr-obj dr-obj--file" style={st} onDblClick={onOpen}>{own}</div>;
}

/** A stencil's drawing (#553), in the text's colour, `size` px or as large as its box. The sketch's render and the phone's stage draw it alike. */
export function StencilArt({ path, solid, size }: Pick<Obj, "path" | "solid"> & { size?: number }) {
  return (
    <svg className="oc-icon" width={size} height={size} viewBox={`0 0 ${STENCIL_GRID} ${STENCIL_GRID}`} fill="none" stroke="currentColor" stroke-width={STENCIL_STROKE} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      {solid && <path d={solid} fill="currentColor" stroke="none" />}
      <path d={path} />
    </svg>
  );
}
/** An object's icon in a list: a stencil shows itself. */
export const ObjectIcon = ({ o }: { o: Obj }) => (o.kind === "stencil" ? <StencilArt path={o.path} solid={o.solid} size={16} /> : <Icon name={ICONS[o.kind]} />);

/** What stands in the field; the browser closes a text that ends in a line break with one more. */
const typedIn = (el: HTMLElement) => el.innerText.replace(/\u00a0/g, " ").replace(/\r/g, "").replace(/\n$/, "").slice(0, 5000);

/** The text put into the field with all of it marked, once: later draws leave what is typed alone. */
function startTyping(el: HTMLElement, text: string) {
  const doc = el.ownerDocument;
  if (doc.activeElement === el) return;
  el.textContent = text;
  el.focus();
  const all = doc.createRange(), marked = doc.getSelection();
  all.selectNodeContents(el);
  marked?.removeAllRanges(); marked?.addRange(all);
}

/** A stroke or box as it is drawn (a surface's own tool, a comment's region: dashed). */
export function DraftView({ d, vh, scale = 1 }: { d: Draft; vh: number; scale?: number }) {
  if (d.tool === "pen" || d.tool === "line" || d.tool === "arrow") return <ObjectView o={{ id: "draft", kind: d.tool, name: "", x: 0, y: 0, w: 1, h: 1, pts: d.pts, pen: d.pen, stroke: d.stroke, width: d.width, opacity: 1, visible: true, locked: false }} vh={vh} scale={scale} />;
  const [a, b] = d.pts, shape = d.tool === "rect" || d.tool === "ellipse";
  if (!a || !b) return null;
  return <div className={shape ? `dr-obj dr-obj--${d.tool}` : "dr-region"} style={{ left: `${Math.min(a[0], b[0]) * 100}%`, top: `${Math.min(a[1], b[1]) * 100}%`, width: `${Math.abs(b[0] - a[0]) * 100}%`, height: `${Math.abs(b[1] - a[1]) * 100}%`, border: shape ? `calc(${(d.width * STROKE_UNIT * 0.1) / scale}cqw) solid ${colorCss(d.stroke)}` : undefined, pointerEvents: "none" }} />;
}
