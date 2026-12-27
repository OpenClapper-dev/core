// What the module draws on a surface: the objects with the stroke under way, and over everything else on it the
// selection with its handles, the snapping lines, the selection box and the eraser.
import type { ComponentChildren, JSX } from "preact";
import { cx, Icon, Tooltip } from "@openclapper/design";
import { cornersOf, isEdge, turn, type Box, type Handle, type P } from "./geom.ts";
import { badgeCorner, lockBox } from "./locks.ts";
import type { Draft } from "./make.ts";
import { DraftView, ObjectView } from "./ObjectView";
import { isLine } from "./size.ts";
import { touches } from "./plane.ts";
import { around, boxOf, type Obj, type Paper } from "./units.ts";
import type { Draw } from "./useDraw";
import { HOLD_MS } from "./useLocks.ts";

/** The rotate cursor: an arrow around, black with a white edge, so it reads on any picture. */
const ROTATE = `url("data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12a7 7 0 1 1 3 5.7" stroke="white" stroke-width="5"/><path d="M5 12a7 7 0 1 1 3 5.7"/><path d="M4 16l4 2l1 -4.5" stroke="white" stroke-width="5"/><path d="M4 16l4 2l1 -4.5"/></svg>')}") 12 12, crosshair`;
/** The handles by where they are; the edges first, so a corner lies over them. */
const EDGES: readonly (readonly [string, Handle])[] = [["n", [0, -1]], ["e", [1, 0]], ["s", [0, 1]], ["w", [-1, 0]]];
const CORNERS: readonly (readonly [string, Handle])[] = [["nw", [-1, -1]], ["ne", [1, -1]], ["sw", [-1, 1]], ["se", [1, 1]]];
const CURSORS = ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"];
/** The cursor over a handle of a box that is turned by `deg` on screen. */
const cursorOf = (h: Handle, deg: number) => CURSORS[((Math.round(((Math.atan2(h[1], h[0]) * 180) / Math.PI + deg) / 45) % 4) + 4) % 4];
/** On screen: an edge shorter than this has no handle of its own (the corners are enough), and a box flatter than that is not pulled across. */
const SHORT = 28, FLAT = 6;
const pct = (v: number) => `${v * 100}%`;
const place = (b: { x: number; y: number; w: number; h: number; rot?: number }) => ({ left: pct(b.x), top: pct(b.y), width: pct(b.w), height: pct(b.h), transform: b.rot ? `rotate(${b.rot}deg)` : undefined });
const inShares = (b: Box, paper: Paper): Box => ({ x: b.x / paper.w, y: b.y / paper.h, w: b.w / paper.w, h: b.h / paper.h, rot: b.rot });
const spanned = ([a, b]: readonly [readonly number[], readonly number[]]) => place({ x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) });

/**
 * The surface's element with the objects in it: it takes the presses. `children` lie under the objects (a photo, a
 * grid), `over` above them (lights). `remote`: a viewer sees the editor's stroke as it grows. On a surface without edges
 * what lies far outside the view is not drawn.
 */
export function DrawObjects({ draw, className, style, children, over, remote }: { draw: Draw; className?: string; style?: JSX.CSSProperties; children?: ComponentChildren; over?: ComponentChildren; remote?: Draft | null }) {
  const vh = (1000 * draw.paper.h) / draw.paper.w, { pointing, endless, paper, files } = draw;
  const seen = (o: Obj) => !endless || draw.ids.includes(o.id) || (!!o.group && draw.ids.includes(o.group)) || o.id === draw.typing || touches(boxOf(around([o], paper), paper), endless.near, 0.5);
  return (
    <div ref={draw.el} className={cx("dr-surface", endless && "is-endless", !pointing && "is-drawing", draw.tool === "eraser" && "is-erasing", className)} style={style} {...draw.surface}>
      {children}
      {draw.objs.filter((o) => o.kind !== "group" && draw.shown(o) && seen(o)).map((o) => (
        <ObjectView key={o.id} o={o} vh={vh} scale={draw.scale} file={o.kind === "file" ? files?.view(o) : undefined} onOpen={o.kind === "file" ? () => files?.open(o) : undefined} onGrab={draw.frozen(o) ? undefined : (e) => draw.grab(e, o)}
          editing={draw.typing === o.id} onType={draw.typeOn} onDone={draw.endTyping} onEdit={() => draw.startTyping(o)} />
      ))}
      {draw.ghost && <ObjectView o={draw.ghost} vh={vh} scale={draw.scale} />}
      {draw.draft && <DraftView d={draw.draft} vh={vh} scale={draw.scale} />}
      {remote && remote.pts.length > 0 && <DraftView d={remote} vh={vh} scale={draw.scale} />}
      {over}
    </div>
  );
}

/**
 * Over everything on the surface: an element of its size that takes no pointer itself, not cut off at its edges.
 * `--inv` (1 / the view's zoom) around it keeps handles at their size on screen; `zoom` is that zoom, to leave out the
 * handles there is no room for.
 */
export function DrawOverlay({ draw, zoom = 1, className, style, children }: { draw: Draw; zoom?: number; className?: string; style?: JSX.CSSProperties; children?: ComponentChildren }) {
  const { single, held, band, eraserAt, eraser, box, paper, note, endless } = draw, pointing = draw.pointing && !draw.readonly;
  // A line has its two ends with Move, a box with Scale.
  const ends = single && isLine(single) && !draw.scaling ? draw.endsOf(single) : null;
  const working = pointing && !draw.typing;
  return (
    <div className={cx("dr-over", className)} style={style} {...draw.overlay}>
      {eraserAt && <span className="dr-eraser" style={{ left: pct(eraserAt[0]), top: pct(eraserAt[1]), width: `calc(${eraser.size}px * var(--inv, 1))`, height: `calc(${eraser.size}px * var(--inv, 1))` }} />}
      {children}
      {band && <span className="dr-band" style={spanned(band)} />}
      {/* A locked object is selected in Layers only: an outline to find it by, nothing to drag (#585). */}
      {pointing && draw.marks.filter((m) => !box || draw.frozen(m)).map((m) => <span key={m.id} className="dr-sel is-locked" style={place(m.kind === "group" ? draw.boundsOf(m) : m)} />)}
      {/* What is in the box of several, each by a thin line. */}
      {pointing && !single && !draw.turning && draw.following.filter(draw.shown).map((o) => <span key={o.id} className="dr-mark" style={place(o)} />)}
      {working && ends && ends.map((q, k) => <i key={k} className="dr-node" style={{ left: pct(q[0]), top: pct(q[1]) }} onPointerDown={(e) => draw.moveEnd(e, k as 0 | 1)} />)}
      {working && box && !ends && <Handles draw={draw} box={box} zoom={zoom} />}
      {held.map((g, i) => {
        if ("line" in g) return <span key={i} className={`dr-guide dr-guide--${g.line}`} style={g.line === "v" ? { left: pct(g.at / paper.w), ...(endless ? { top: pct(endless.near.y / paper.h), bottom: "auto", height: pct(endless.near.h / paper.h) } : {}) } : { top: pct(g.at / paper.h), ...(endless ? { left: pct(endless.near.x / paper.w), right: "auto", width: pct(endless.near.w / paper.w) } : {}) }} />;
        // "Same width as": a bracket along the side that agrees, on both.
        const other = draw.byId.get(g.id);
        return [other && <span key={`${i}o`} className={`dr-dim dr-dim--${g.same}`} style={place(other)} />, box && <span key={`${i}b`} className={`dr-dim dr-dim--${g.same}`} style={place(inShares(box, paper))} />];
      })}
      {draw.locks.id && <LockBadge draw={draw} id={draw.locks.id} zoom={zoom} />}
      {note && box && <Note text={note} box={box} paper={paper} turned={draw.turned} />}
    </div>
  );
}

/** Below this on screen an object's badge stands outside its corner, so it can still be pressed through. */
const ROOM = { w: 64, h: 48 };
/** The badge of the locked object under the pointer (#585): held, its ring fills and the object is unlocked. */
function LockBadge({ draw, id, zoom }: { draw: Draw; id: string; zoom: number }) {
  const { locks, paper } = draw, o = draw.byId.get(id)!, b = lockBox(draw.objs, o, paper), q = badgeCorner(draw.objs, o, paper, draw.endless?.near);
  const k = ((draw.el.current?.offsetWidth ?? paper.w) * zoom) / paper.w;
  return (
    <span className={cx("dr-lock", (b.w * k < ROOM.w || b.h * k < ROOM.h) && "is-outside")} style={{ left: pct(q[0]), top: pct(q[1]), "--rot": `${b.rot ?? 0}deg`, "--turned": `${draw.turned}deg` }}>
      <Tooltip label={locks.hint ? "Press and hold to unlock" : "Unlock"} open={locks.hint || undefined} side="bottom">
        <button type="button" tabIndex={-1} aria-label="Unlock" className={cx("dr-lock__btn", locks.holding && "is-holding")} style={{ "--hold": `${HOLD_MS}ms` }} {...locks.badge}>
          <svg className="dr-lock__ring" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14" pathLength={100} /></svg>
          <Icon name="lock" size={16} />
        </button>
      </Tooltip>
    </span>
  );
}

/** The selection's box: its handles, and the turning zones outside its corners. */
function Handles({ draw, box, zoom }: { draw: Draw; box: Box; zoom: number }) {
  const k = ((draw.el.current?.offsetWidth ?? draw.paper.w) * zoom) / draw.paper.w, w = box.w * k, h = box.h * k, deg = (box.rot ?? 0) + draw.turned;
  // A text's sides are where it wraps (#571); only the scale tool grows it from the corners, the top and the bottom.
  const sides = draw.single?.kind === "text" && !draw.scaling;
  const fits = ([x]: Handle) => sides ? x !== 0 : (x ? h >= SHORT && w >= FLAT && !draw.flat[0] : w >= SHORT && h >= FLAT && !draw.flat[1]);
  const handle = ([name, at]: readonly [string, Handle]) => <i key={name} className={isEdge(at) ? `dr-edge dr-edge--${name}` : `dr-handle dr-handle--${name}`} data-handle={name} style={{ cursor: cursorOf(at, deg) }} onPointerDown={(e) => draw.resize(e, at)} />;
  return (
    <span className={cx("dr-sel", draw.scaling && "is-scaling")} style={place(inShares(box, draw.paper))}>
      {EDGES.filter(([, at]) => fits(at)).map(handle)}
      {CORNERS.map((c) => (
        <span key={c[0]} className={`dr-corner dr-corner--${c[0]}`}>
          <i className={`dr-rot dr-rot--${c[0]}`} data-rot={c[0]} style={{ cursor: ROTATE }} title={`Rotate (${draw.hint("turnSteps")}: steps of 15°)`} onPointerDown={draw.rotate} />
          {!sides && handle(c)}
        </span>
      ))}
    </span>
  );
}

/** The size or the angle while it changes, below the box and level on screen, however the box and the surface are turned. */
function Note({ text, box, paper, turned }: { text: string; box: Box; paper: Paper; turned: number }) {
  const down: P = turn([0, 1], -turned), c: P = [box.x + box.w / 2, box.y + box.h / 2];
  const far = Math.max(...cornersOf(box).map((q) => (q[0] - c[0]) * down[0] + (q[1] - c[1]) * down[1]));
  return <span className="dr-tip" style={{ left: pct((c[0] + down[0] * far) / paper.w), top: pct((c[1] + down[1] * far) / paper.h), "--turned": `${-turned}deg` }}>{text}</span>;
}
