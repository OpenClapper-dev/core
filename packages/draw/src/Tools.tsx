// The module's controls outside the surface: a colour's button, what the tool in hand draws with, the snap switch, zoom.
import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { Button, ColorChooser, colorCss, cx, NumberSlider, Popover, Segmented, Slider } from "@openclapper/design";
import { PENS, type Colour, type PenType } from "@openclapper/model";
import type { EraseMode } from "./erase.ts";
import { hasStroke, isOwn } from "./make.ts";
import type { Draw } from "./useDraw";
import type { DrawView } from "./useDrawView";

/** A colour dot that opens the chooser (the eight colours, the drawing's own ones, or a new one). */
export function ColourButton({ value, onChange, label, draw }: { value: Colour; onChange: (c: Colour) => void; label: string; draw?: Pick<Draw, "kept" | "theme"> }) {
  const last = useRef({ value, draw }), open = useRef(false);
  last.current = { value, draw };
  const opened = (on: boolean) => { if (open.current && !on) last.current.draw?.kept?.keep(last.current.value); open.current = on; };
  // Taken away while it is open (a press on the surface deselects): the colour is kept all the same.
  useEffect(() => () => opened(false), []);
  return (
    <Popover onOpenChange={opened} trigger={<button type="button" className="dr-swatch" aria-label={`${label}: choose a colour`}><i data-theme={draw?.theme} style={{ background: colorCss(value) }} /></button>}>
      {/* The drawing follows live: it is changed here and saved a moment later, not with every move. */}
      <ColorChooser value={value} onChange={onChange} onInput={onChange} label={label} kept={draw?.kept?.colours} onForget={draw?.kept?.forget} />
    </Popover>
  );
}

/**
 * For the surface's bar: with a tool in hand what it draws with, with Move or Scale the selection's colour and line width (and
 * what the next object gets). `own`: the settings of a tool of the surface's own.
 */
export function DrawOptions({ draw, own }: { draw: Draw; own?: ComponentChildren }) {
  const { tool, marks } = draw, first = marks[0];
  if (draw.readonly) return null;
  const wide = (label: string, value: number, set: (v: number) => void) => <span className="dr-toolnum"><NumberSlider label={label} min={1} max={40} digits={1} value={value} onChange={set} /></span>;
  if (draw.pointing) return marks.some((m) => m.kind !== "group" && !isOwn(m.kind)) ? (
    <span className="dr-toolopts"><span className="oc-meta">Selection</span>
      <ColourButton value={first.stroke} label="Colour of the selection" draw={draw} onChange={(c) => { draw.patch(draw.ids, { stroke: c }); draw.setStroke(c); }} />
      {marks.some((m) => hasStroke(m.kind)) && wide("Stroke width", first.width, (v) => { draw.patch(draw.ids, { width: v }); draw.setWidth(v); })}
    </span>
  ) : null;
  const known = tool === "pen" || tool === "line" || tool === "arrow" || tool === "rect" || tool === "ellipse";
  return (
    <span className="dr-toolopts"><span className="oc-meta">{draw.tools.find((t) => t.id === tool)?.label}</span>
      {tool === "eraser" && <><Segmented label="Eraser" value={draw.eraser.mode} onChange={(v) => draw.setEraser({ ...draw.eraser, mode: v as EraseMode })} options={[{ value: "partial", label: "Cuts strokes" }, { value: "whole", label: "Whole objects" }]} />
        <span className="dr-range"><Slider aria-label="Eraser size" min={6} max={80} step={2} value={draw.eraser.size} onChange={(size) => draw.setEraser({ ...draw.eraser, size })} /><b className="oc-num">{draw.eraser.size}</b></span></>}
      {tool === "pen" && <Segmented label="Pen" value={draw.pen} onChange={(v) => draw.setPen(v as PenType)} options={Object.entries(PENS).map(([k, v]) => ({ value: k, label: v.label }))} />}
      {(known || tool === "text" || tool === "stencil") && <ColourButton value={draw.stroke} label="Colour" draw={draw} onChange={draw.setStroke} />}
      {known && wide("Stroke width", draw.width, draw.setWidth)}
      {tool === "stencil" && <Button size="sm" icon="stencil" selected={!!draw.picking} onClick={() => (draw.picking ? draw.closeStencils() : draw.openStencils("place"))}>{draw.hand?.name ?? "Stencils"}</Button>}
      {(tool === "text" || draw.hand) && <span className="oc-meta">click to place it</span>}
      {own}
    </span>
  );
}

export function SnapButton({ draw }: { draw: Draw }) {
  return <Button size="sm" variant="quiet" icon="crosshair" disabled={draw.readonly} selected={draw.snap} title={draw.snap ? `Snapping is on (${draw.hint("noSnap")} held: off)` : "Snapping is off"} onClick={() => draw.setSnap(!draw.snap)}>Snap</Button>;
}

/** Zoom out, the zoom (pressed: fitted), zoom in. The labels carry the app's keys. `fingers`: two fingers zoom there, so only the way back to all of it is a button. */
export function ZoomButtons({ view, labels, fingers }: { view: DrawView; labels: { out: string; fit: string; in: string }; fingers?: boolean }) {
  if (fingers) return <Button size="sm" variant="quiet" icon="zoom-out" aria-label={labels.fit} title={labels.fit} onClick={view.reset}><span className="oc-num">{Math.round(view.view.z * 100)} %</span></Button>;
  return <span className="dr-zoomer"><Button size="sm" variant="quiet" icon="minus" label={labels.out} onClick={view.zoomOut} /><button type="button" className="dr-zoomer__now" title={labels.fit} onClick={view.reset}>{Math.round(view.view.z * 100)} %</button><Button size="sm" variant="quiet" icon="plus" label={labels.in} onClick={view.zoomIn} /></span>;
}

/** The zoom as it is now; pressed, all of it shows. */
export const ZoomNow = ({ view, title }: { view: DrawView; title: string }) => <button type="button" className="dr-zoomer__now" title={title} onClick={view.reset}>{Math.round(view.view.z * 100)} %</button>;

export interface PickPhoto { id: string; label: string; title?: string; thumb: string }
/** Photos to pick one from: what is placed, or lies under the drawing. */
export function PhotoGrid({ photos, value, onPick }: { photos: readonly PickPhoto[]; value?: string | null; onPick: (id: string) => void }) {
  return photos.length
    ? <div className="dr-photos">{photos.map((p) => <button type="button" key={p.id} title={p.title ?? p.label} className={cx(value === p.id && "is-on")} onClick={() => onPick(p.id)}><img src={p.thumb} alt="" /><span>{p.label}</span></button>)}</div>
    : <p className="dr-note">No photos in this project yet.</p>;
}
