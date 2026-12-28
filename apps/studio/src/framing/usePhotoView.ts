import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { useView } from "@openclapper/design";
import { useDrawView } from "@openclapper/draw";

/**
 * How a photo is looked at (#614): fitted into the window, zoomed at the pointer with the wheel or two fingers, panned
 * by dragging. On the drawing module's view, so keys, a held Space and touch are as on every surface.
 * `aspect`: of what is shown (the photo, or a crop of it); `share`: how much of that width the whole photo takes up
 * (1; less when a frame sees more than the photo; more in a crop); `pad`: room around it.
 */
export function usePhotoView({ id, width, aspect, share, pad, active, abort }: { id: string; width: number; aspect: number; share: number; pad: number; active: boolean; abort: () => void }) {
  const [box, setBox] = useState({ w: 0, h: 0, dpr: 1 });
  const w = Math.max(1, Math.min(box.w - 2 * pad, (box.h - 2 * pad) * aspect)), h = w / aspect;
  /** The zoom at which one pixel of the photo is one of the screen. */
  const actual = box.w && width ? width / box.dpr / (w * share) : 1;
  const over = (len: number, room: number) => (len > room - 2 * pad ? Math.max(0, (len - room) / 2 + pad) : 0);
  const view = useDrawView({
    abort, space: true, active, wheelZooms: true, min: Math.min(1, actual), max: Math.max(8, actual * 4),
    bound: (v) => { const x = over(w * v.z, box.w), y = over(h * v.z, box.h); return { ...v, x: Math.min(x, Math.max(-x, v.x)), y: Math.min(y, Math.max(-y, v.y)) }; },
  });
  // The box comes and goes (Compare takes its place): it is watched while it is there.
  const win = useView(), seen = useRef<Element | null>(null), seenIn = useRef(win), stop = useRef(() => {});
  useLayoutEffect(() => {
    const el = view.fit.current;
    if (el === seen.current && win === seenIn.current) return;
    stop.current(); seen.current = el; seenIn.current = win;
    if (!el) return;
    const read = () => setBox({ w: el.clientWidth, h: el.clientHeight, dpr: win.devicePixelRatio || 1 });
    const watch = new win.ResizeObserver(read);
    watch.observe(el); read();
    stop.current = () => { watch.disconnect(); stop.current = () => {}; };
  });
  useEffect(() => () => stop.current(), []);
  // Another photo starts fitted.
  useEffect(() => { view.reset(); }, [id]);
  const fitted = Math.abs(view.view.z - 1) < 0.001;
  return {
    ...view, w, h, fitted,
    /** Shown size against the photo's own pixels: 1 is 100 %. */
    scale: view.view.z / actual,
    /** One pixel of the photo on one of the screen, around a point of it or the middle. */
    full: (x?: number, y?: number) => view.zoomTo(actual, x, y),
    /** Between fitted and 100 %, as a double click does. */
    toggle: (x?: number, y?: number) => (fitted ? view.zoomTo(actual, x, y) : view.reset()),
  };
}
export type PhotoViewState = ReturnType<typeof usePhotoView>;
