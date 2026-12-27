// The photo on its stage: looked at, and in the framing mode with its frames over it (docs/features/media.md). A frame
// is taken by its edge or its label, the selected one anywhere inside; everywhere else a drag moves the view.
import { useRef, useState } from "preact/hooks";
import { colorCss, cx, startDrag } from "@openclapper/design";
import { boxAt, clampFactors, resizeFactors, snapMove, snapResize, targetsOf, type Guide, type Handle, type P } from "@openclapper/draw";
import { beyondPhoto, keepOnPhoto, MIN_FRAME, photoAspect, pictureIn, TAKEN, throughFrame, type FrameRect, type PhotoFrame, type PhotoThrough, type PresetBody } from "@openclapper/model";
import type { FramesDraft } from "./draft";
import { boxOf, centreAll, frameAt, HANDLES, holdInside, inside, putBox, resizable, type Box, type Photo } from "./edit";
import type { PhotoViewState } from "./usePhotoView";
import "./framing.css";

export type ViewMode = "outline" | "mask" | "crop" | "full";
/** How near an edge is taken and a line holds, on screen; an edge shorter than SHORT has no handle. */
const NEAR = 7, SHORT = 28;
const pct = (v: number) => `${v * 100}%`;
const at = (r: FrameRect) => ({ left: pct(r.x), top: pct(r.y), width: pct(r.w), height: pct(r.h) });
const CURSOR: Record<string, string> = { n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize", nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize" };

/** What the stage shows: the frames drawn, the one Mask and Crop go by, the shape of the stage and where the photo lies on it. */
export function stageOf(photo: Photo, frames: readonly PhotoFrame[], sel: string | null, mode: ViewMode, presets: ReadonlyMap<string, PresetBody>) {
  const all = frames.filter((f) => f.visible).map((f) => throughFrame(photo, f, presets)).filter((t): t is PhotoThrough => !!t);
  const chosen = all.find((t) => t.frame.id === sel) ?? all[0] ?? null;
  const drawn = mode === "outline" ? all : mode === "mask" && chosen ? [chosen] : [];
  if (mode === "crop" && chosen) return { all, chosen, drawn, crop: true, beyond: beyondPhoto(chosen.crop), aspect: chosen.aspect, pic: pictureIn(chosen.crop) };
  // A frame that sees more than the photo needs room around it.
  const k = 1 / Math.max(1, ...drawn.flatMap((t) => [t.outer.w, t.outer.h]));
  return { all, chosen, drawn, crop: false, beyond: k < 1, aspect: photoAspect(photo), pic: { x: (1 - k) / 2, y: (1 - k) / 2, w: k, h: k } };
}
export type StageLook = ReturnType<typeof stageOf>;

export interface Framing {
  photo: Photo; draft: FramesDraft; presets: ReadonlyMap<string, PresetBody>;
  look: StageLook; mode: ViewMode;
  sel: string | null; pick: (id: string | null) => void;
  /** A rectangle is about to be drawn; `drawn` gets where. */
  drawing: boolean; drawn: (r: FrameRect) => void;
  linked: boolean;
  rename: (id: string) => void;
  /** The frame's menu, as in the list. */
  menu: (e: MouseEvent, f: PhotoFrame) => void;
}

export function Stage({ src, name, view, framing, running }: { src: string; name: string; view: PhotoViewState; framing: Framing | null; /** Takes back the drag under way: a second finger zooms instead. */ running: { current: (() => void) | null } }) {
  const pic = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<Guide[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [band, setBand] = useState<FrameRect | null>(null);
  const { view: v } = view, look = framing?.look;
  const place = look?.pic ?? { x: 0, y: 0, w: 1, h: 1 };
  const inv = 1 / v.z;

  /** A point of the screen in px of the photo. */
  const where = (e: { clientX: number; clientY: number }, p: Photo): P => { const r = pic.current!.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * p.width, ((e.clientY - r.top) / r.height) * p.height]; };
  const reach = (p: Photo) => (NEAR * p.width) / pic.current!.getBoundingClientRect().width;
  const others = (f: Framing, id: string) => targetsOf(f.look.drawn.filter((t) => t.frame.id !== id).map((t) => { const b = boxOf(f.photo, t.frame, f.presets)!; return { id: t.frame.id, name: t.frame.name, box: b, bounds: b }; }), { w: f.photo.width, h: f.photo.height });
  /** A drag that changes the frames: one step of the history; Esc and a second finger take it back. */
  const drag = (e: PointerEvent, f: Framing, d: { slop?: number; cursor: "grabbing" | "default"; tap?: () => void; apply: (p: P, m: { alt: boolean; ctrl: boolean }) => void }) => {
    let on = false;
    const stop = startDrag(e, {
      slop: d.slop, cursor: d.cursor, tap: d.tap,
      start: () => { on = true; f.draft.steps.begin(); },
      move: (m) => d.apply(where(m, f.photo), { alt: m.altKey, ctrl: m.ctrlKey || m.metaKey }),
      drop: () => f.draft.steps.end(), cancel: () => f.draft.steps.cancel(),
      end: () => { on = false; running.current = null; setHeld([]); setNote(null); },
    });
    running.current = () => { if (on) f.draft.steps.cancel(); stop(); running.current = null; };
  };
  const put = (f: Framing, to: PhotoFrame) => f.draft.change((d) => ({ ...d, frames: f.linked ? centreAll(f.photo, d.frames.map((x) => (x.id === to.id ? to : x)), to.cx, to.cy, f.presets) : d.frames.map((x) => (x.id === to.id ? to : x)) }));

  /** A frame that can go somewhere: not the one the photo was taken with, nor one that sees all of the photo. */
  const moves = (t: PhotoThrough) => t.frame.id !== TAKEN && (t.outer.w < 0.9999 || t.outer.h < 0.9999);
  const grab = (e: PointerEvent, f: Framing, t: PhotoThrough) => {
    const { frame } = t, from = where(e, f.photo), box = boxOf(f.photo, frame, f.presets)!, to = others(f, frame.id);
    f.pick(frame.id);
    if (!moves(t)) { view.pan(e, () => {}); return; }
    drag(e, f, {
      cursor: "grabbing",
      apply: (p, m) => {
        let d: P = [p[0] - from[0], p[1] - from[1]];
        const s = m.ctrl ? null : snapMove(box, d, to, reach(f.photo));
        if (s) d = s.d;
        setHeld(s?.guides ?? []);
        put(f, keepOnPhoto(f.photo, { ...frame, cx: frame.cx + d[0] / f.photo.width, cy: frame.cy + d[1] / f.photo.height }, f.presets));
      },
    });
  };
  const resize = (e: PointerEvent, f: Framing, t: PhotoThrough, h: Handle) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const { frame } = t, b = boxOf(f.photo, frame, f.presets)!, to = others(f, frame.id), ratio = frame.kind === "aspect", size = { w: f.photo.width, h: f.photo.height };
    drag(e, f, {
      slop: 0, cursor: "default",
      apply: (p, m) => {
        const mode = { ratio, centre: m.alt || f.linked };
        let k = clampFactors(b, resizeFactors(b, h, p, mode), Math.max(MIN_FRAME * Math.max(size.w, size.h), reach(f.photo) * 2), ratio);
        const s = m.ctrl ? null : snapResize(b, h, k, mode, to, reach(f.photo));
        if (s) k = s.f;
        k = holdInside(k, boxAt(b, h, [0, 0], mode.centre), boxAt(b, h, [1, 1], mode.centre), f.photo, ratio);
        const box: Box = boxAt(b, h, k, mode.centre);
        setHeld(s?.guides.filter((g) => "line" in g) ?? []);
        setNote(`${Math.round(box.w)} × ${Math.round(box.h)} px`);
        put(f, putBox(f.photo, frame, box));
      },
    });
  };
  /** A rectangle drawn on the photo; a click makes one of half its size there. */
  const sketch = (e: PointerEvent, f: Framing) => {
    const inPhoto = (p: P): P => [Math.min(1, Math.max(0, p[0] / f.photo.width)), Math.min(1, Math.max(0, p[1] / f.photo.height))];
    const a = inPhoto(where(e, f.photo));
    const span = (b: P): FrameRect => ({ x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) });
    const stop = startDrag(e, {
      cursor: "default",
      move: (m) => { const r = span(inPhoto(where(m, f.photo))); setBand(r); setNote(`${Math.round(r.w * f.photo.width)} × ${Math.round(r.h * f.photo.height)} px`); },
      drop: (m) => f.drawn(span(inPhoto(where(m, f.photo)))),
      end: () => { setBand(null); setNote(null); running.current = null; },
      tap: () => f.drawn({ x: Math.min(0.5, Math.max(0, a[0] - 0.25)), y: Math.min(0.5, Math.max(0, a[1] - 0.25)), w: 0.5, h: 0.5 }),
    });
    running.current = () => { stop(); running.current = null; };
  };

  /** The frame under a point: by its edge, or anywhere inside when it is the selected one. */
  const under = (f: Framing, e: MouseEvent): PhotoThrough | null => {
    const p = where(e, f.photo), edge = frameAt(f.photo, f.look.drawn.map((t) => t.frame), p, reach(f.photo), f.presets);
    if (edge) return f.look.drawn.find((t) => t.frame.id === edge.id)!;
    const cur = f.look.drawn.find((t) => t.frame.id === f.sel);
    return cur && moves(cur) && inside(boxOf(f.photo, cur.frame, f.presets)!, p) ? cur : null;
  };
  const press = (e: PointerEvent) => {
    if (e.button !== 0) return;
    if (!framing) { view.pan(e, () => {}); return; }
    if (framing.drawing && !look!.crop) { sketch(e, framing); return; }
    const hit = under(framing, e);
    if (hit) grab(e, framing, hit); else view.pan(e, () => framing.pick(null));
  };
  const hover = (e: PointerEvent) => {
    if (!framing || framing.drawing || e.pointerType === "touch" || e.buttons) return;
    const hit = under(framing, e);
    (e.currentTarget as HTMLElement).style.cursor = hit ? (moves(hit) ? "move" : "pointer") : "";
  };
  const menu = (e: MouseEvent) => {
    e.preventDefault();
    const hit = framing && !framing.drawing && !own(e) ? under(framing, e) : null;
    if (hit) framing!.menu(e, hit.frame);
  };
  const own = (e: Event) => !!(e.target as Element).closest(".fr-frame__label, .dr-handle, .dr-edge");

  const cur = framing && look!.drawn.find((t) => t.frame.id === framing.sel), wide = view.w * v.z * place.w, high = view.h * v.z * place.h;
  return (
    // The ground is dark in both themes, so the frames' colours are those for dark.
    <div ref={view.fit} data-theme="dark" className={cx("fr-fit dr-view", !view.fitted && "is-zoomed", framing?.drawing && "is-drawing")} {...view.props} onPointerDown={press} onPointerMove={hover} onContextMenu={menu}
      onDblClick={(e) => { if (!own(e) && !framing?.drawing) view.toggle(e.clientX, e.clientY); }}>
      <div className={cx("fr-stage", look?.beyond && "is-beyond", look?.crop && "is-crop")} style={{ width: view.w, height: view.h, visibility: view.w > 1 ? undefined : "hidden", transform: `translate(${v.x}px, ${v.y}px) scale(${v.z})`, "--inv": inv }}>
        <div ref={pic} className="fr-photo" style={at(place)}>
          <img src={src} alt={name} draggable={false} />
          {framing && framing.mode === "mask" && look!.chosen && <span className="fr-clip"><span className="fr-mask" style={at(look!.chosen.crop)} /></span>}
          {framing && look!.drawn.map((t) => (
            <div key={t.frame.id} className={cx("fr-frame", framing.sel === t.frame.id && "is-current", !moves(t) && "is-fixed")} style={{ ...at(t.outer), "--c": colorCss(t.frame.color) }}>
              {t.crop.w !== t.outer.w || t.crop.h !== t.outer.h ? <span className="fr-frame__crop" style={at({ x: (t.crop.x - t.outer.x) / t.outer.w, y: (t.crop.y - t.outer.y) / t.outer.h, w: t.crop.w / t.outer.w, h: t.crop.h / t.outer.h })} /> : null}
              <span className="fr-frame__label" onPointerDown={(e) => { if (e.button !== 0 || framing.drawing) return; e.stopPropagation(); grab(e, framing, t); }} onDblClick={() => framing.rename(t.frame.id)} onContextMenu={(e) => { if (!framing.drawing) framing.menu(e, t.frame); }}>{t.frame.name}</span>
            </div>
          ))}
          {framing && (
            <div className="dr-over">
              {band && <span className="dr-band" style={at(band)} />}
              {cur && resizable(cur.frame) && cur.frame.id !== TAKEN && !framing.drawing && (
                <span className="dr-sel" style={at(cur.outer)}>
                  {cur.frame.kind === "rect" && HANDLES.edges.filter(([, h]) => (h[0] ? cur.outer.h * high : cur.outer.w * wide) >= SHORT).map(([n, h]) => <i key={n} className={`dr-edge dr-edge--${n}`} data-handle={n} style={{ cursor: CURSOR[n] }} onPointerDown={(e) => resize(e, framing, cur, h)} />)}
                  {HANDLES.corners.map(([n, h]) => <span key={n} className={`dr-corner dr-corner--${n}`}><i className={`dr-handle dr-handle--${n}`} data-handle={n} style={{ cursor: CURSOR[n] }} onPointerDown={(e) => resize(e, framing, cur, h)} /></span>)}
                </span>
              )}
              {held.map((g, i) => ("line" in g ? <span key={i} className={`dr-guide dr-guide--${g.line}`} style={g.line === "v" ? { left: pct(g.at / framing.photo.width) } : { top: pct(g.at / framing.photo.height) }} /> : null))}
              {note && (band ?? cur) && (() => { const r = band ?? cur!.outer; return <span className="dr-tip" style={{ left: pct(r.x + r.w / 2), top: pct(r.y + r.h) }}>{note}</span>; })()}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** A photo cropped to one of its frames, as large as the box around it allows (`fr-pane__fit`). */
export function CropView({ src, through }: { src: string; through: PhotoThrough }) {
  return <div className={cx("fr-crop", beyondPhoto(through.crop) && "is-beyond")} style={{ "--aspect": through.aspect }}><img src={src} alt="" draggable={false} style={at(pictureIn(through.crop))} /></div>;
}
