// What the module draws on a surface: the objects with the stroke under way, and over everything else on it the
// selection with its handles, the snapping lines, the selection box and the eraser.
import type { ComponentChildren, JSX } from "preact";
import { cx } from "@openclapper/design";
import type { Handle } from "./geom.ts";
import type { Draft } from "./make.ts";
import { DraftView, ObjectView } from "./ObjectView";
import type { Obj } from "./units.ts";
import type { Draw } from "./useDraw";

/** The rotate cursor: an arrow around, black with a white edge, so it reads on any picture. */
const ROTATE = `url("data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12a7 7 0 1 1 3 5.7" stroke="white" stroke-width="5"/><path d="M5 12a7 7 0 1 1 3 5.7"/><path d="M4 16l4 2l1 -4.5" stroke="white" stroke-width="5"/><path d="M4 16l4 2l1 -4.5"/></svg>')}") 12 12, crosshair`;
const CORNERS: readonly Handle[] = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
const pct = (v: number) => `${v * 100}%`;
const place = (b: { x: number; y: number; w: number; h: number; rot?: number }) => ({ left: pct(b.x), top: pct(b.y), width: pct(b.w), height: pct(b.h), transform: b.rot ? `rotate(${b.rot}deg)` : undefined });
const spanned = ([a, b]: readonly [readonly number[], readonly number[]]) => place({ x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) });

/**
 * The surface's element with the objects in it: it takes the presses. `children` lie under the objects (a photo, a
 * grid), `over` above them (lights). `remote`: a viewer sees the editor's stroke as it grows.
 */
export function DrawObjects({ draw, className, style, children, over, remote }: { draw: Draw; className?: string; style?: JSX.CSSProperties; children?: ComponentChildren; over?: ComponentChildren; remote?: Draft | null }) {
  const vh = (1000 * draw.paper.h) / draw.paper.w, pointing = draw.tool === "select";
  return (
    <div ref={draw.el} className={cx("dr-surface", !pointing && "is-drawing", draw.tool === "eraser" && "is-erasing", className)} style={style} {...draw.surface}>
      {children}
      {draw.objs.filter((o) => o.kind !== "group" && draw.shown(o)).map((o) => (
        <ObjectView key={o.id} o={o} vh={vh} scale={draw.scale} photoSrc={draw.photoSrc} onGrab={(e) => draw.grab(e, o)}
          editing={draw.typing === o.id} onText={(t) => draw.endTyping(o, t)} onEdit={() => draw.startTyping(o)} />
      ))}
      {draw.draft && <DraftView d={draw.draft} vh={vh} scale={draw.scale} />}
      {remote && remote.pts.length > 0 && <DraftView d={remote} vh={vh} scale={draw.scale} />}
      {over}
    </div>
  );
}

/** The objects alone, as a picture of the drawing: they take no pointer. */
export function DrawPicture({ draw, id }: { draw: Draw; id: string }) {
  return <>{draw.objs.filter((o) => o.kind !== "group" && draw.shown(o)).map((o) => <ObjectView key={o.id} o={{ ...o, id: `${id}${o.id}` }} vh={(1000 * draw.paper.h) / draw.paper.w} scale={draw.scale} photoSrc={draw.photoSrc} />)}</>;
}

/**
 * Over everything on the surface: an element of its size that takes no pointer itself, not cut off at its edges.
 * `--inv` (1 / the view's zoom) around it keeps handles at their size on screen.
 */
export function DrawOverlay({ draw, className, style, children }: { draw: Draw; className?: string; style?: JSX.CSSProperties; children?: ComponentChildren }) {
  const { single, held, band, eraserAt, eraser } = draw, pointing = draw.tool === "select" && !draw.readonly;
  const ends = single && (single.kind === "line" || single.kind === "arrow") ? draw.endsOf(single) : null;
  const working = single && !draw.typing;
  return (
    <div className={cx("dr-over", className)} style={style}>
      {eraserAt && <span className="dr-eraser" style={{ left: pct(eraserAt[0]), top: pct(eraserAt[1]), width: `calc(${eraser.size}px * var(--inv, 1))`, height: `calc(${eraser.size}px * var(--inv, 1))` }} />}
      {children}
      {band && <span className="dr-band" style={spanned(band)} />}
      {held.map((g, i) => ("line" in g ? <span key={i} className={`dr-guide dr-guide--${g.line}`} style={g.line === "v" ? { left: pct(g.at / draw.paper.w) } : { top: pct(g.at / draw.paper.h) }} /> : null))}
      {pointing && draw.marks.filter((m) => m !== single).map((m) => <Outline key={m.id} o={m} draw={draw} />)}
      {pointing && working && ends && ends.map((q, k) => <i key={k} className="dr-node" style={{ left: pct(q[0]), top: pct(q[1]) }} onPointerDown={(e) => draw.moveEnd(e, k as 0 | 1)} />)}
      {pointing && working && !ends && (
        <span className="dr-sel" style={place(single)}>
          {CORNERS.map((h, k) => (
            <span key={k} className={`dr-corner dr-corner--${k}`}>
              <i className={`dr-rot dr-rot--${k}`} style={{ cursor: ROTATE }} title={`Rotate (${draw.hint("turnSteps")}: steps of 15°)`} onPointerDown={draw.rotate} />
              <i className={`dr-handle dr-handle--${k}`} onPointerDown={(e) => draw.resize(e, h)} />
            </span>
          ))}
        </span>
      )}
    </div>
  );
}
/** A selected object without handles: one of several, a group, a locked one. */
const Outline = ({ o, draw }: { o: Obj; draw: Draw }) => <span className="dr-sel" style={place(o.kind === "group" ? draw.boundsOf(o) : o)} />;
