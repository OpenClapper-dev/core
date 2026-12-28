// A board (docs/development.md, "The specimen app"): a surface to pan and zoom, holding frames that run real code.
// Each frame is an iframe on its own route (FramePage), scaled with the whole world layer by one CSS transform;
// it gets the pointer only once clicked, so the board keeps pan and zoom. Frames off screen are not mounted.
import "./board.css";
import type { JSX } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { Button, Icon, Link, Segmented, Toolbar, ToolbarSpacer } from "@openclapper/design";
import { AndroidDevice } from "./AndroidFrame";
import type { Board } from "./boards";
import { outerSize, sizeOf, type FrameDef } from "./define";
import { hashOf, setQuery, useParam, useRoute, type FrameMessage } from "./route";

type Theme = "light" | "dark";
interface View { x: number; y: number; z: number }

const MIN_Z = 0.05, MAX_Z = 4, PAD = 48;
const clampZ = (z: number) => Math.min(MAX_Z, Math.max(MIN_Z, z));
/** A press that moves less than this is a click (activates a frame), more is a pan. */
const CLICK_SLOP = 4;
/** How much a wheel step zooms: a pinch sends small steps, a mouse wheel large ones, held to a fifth or so per notch. */
const zoomFactor = (dy: number) => Math.exp(-Math.max(-25, Math.min(25, dy)) * 0.01);

/** The query the frames get: the board's, with the frame's own theme. */
const paramsFor = (query: URLSearchParams, theme: Theme): Record<string, string> => ({ ...Object.fromEntries(query), theme });

export function BoardView({ board, focus }: { board: Board; focus?: string }) {
  const { query } = useRoute();
  const [boardTheme, setBoardTheme] = useParam("theme", "light");
  const theme: Theme = boardTheme === "dark" ? "dark" : "light";
  const [own, setOwn] = useState<Record<string, Theme>>({});
  const [view, setView] = useState<View>({ x: 0, y: 0, z: 1 });
  const [active, setActive] = useState<string | null>(null);
  const [panning, setPanning] = useState(false);
  const [space, setSpace] = useState(false);
  const port = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const frames = useRef(new Map<string, HTMLIFrameElement>());
  const viewRef = useRef(view);
  viewRef.current = view;
  const themeOf = (id: string): Theme => own[id] ?? theme;

  const zoomAt = (px: number, py: number, z: number) => setView((v) => {
    const nz = clampZ(z), wx = (px - v.x) / v.z, wy = (py - v.y) / v.z;
    return { x: px - wx * nz, y: py - wy * nz, z: nz };
  });
  const zoomCentre = (z: number) => { const r = port.current?.getBoundingClientRect(); if (r) zoomAt(r.width / 2, r.height / 2, z); };
  /** Fits a box of the world (in world px) into the viewport, at most at `max`. */
  const fitBox = (bx: number, by: number, bw: number, bh: number, max: number) => {
    const r = port.current?.getBoundingClientRect();
    if (!r || !bw || !bh) return;
    const z = clampZ(Math.min((r.width - PAD * 2) / bw, (r.height - PAD * 2) / bh, max));
    setView({ x: (r.width - bw * z) / 2 - bx * z, y: (r.height - bh * z) / 2 - by * z, z });
  };
  const fit = () => { const w = world.current; if (w) fitBox(0, 0, w.offsetWidth, w.offsetHeight, 1); };
  /** Zooms to a frame: whole, at most at 100 %. */
  const zoomTo = (id: string) => {
    const el = world.current?.querySelector<HTMLElement>(`[data-frame-box="${CSS.escape(id)}"]`), w = world.current;
    if (!el || !w) return;
    const z = viewRef.current.z, a = el.getBoundingClientRect(), o = w.getBoundingClientRect();
    fitBox((a.left - o.left) / z, (a.top - o.top) / z, a.width / z, a.height / z, 1);
  };
  // A new link (another board, another frame): fitted to the window or zoomed to the frame.
  useLayoutEffect(() => { setActive(null); if (focus) zoomTo(focus); else fit(); }, [board.id, focus]);

  // Wheel: ctrl/⌘ or a pinch zooms around the pointer, a plain wheel pans (shift: sideways), as in design tools.
  useEffect(() => {
    const el = port.current;
    if (!el) return undefined;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoomAt(e.clientX - r.left, e.clientY - r.top, viewRef.current.z * zoomFactor(e.deltaY));
      else {
        const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX, dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY;
        setView((v) => ({ ...v, x: v.x - dx, y: v.y - dy }));
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // Space held: drag anywhere pans. Escape leaves the active frame.
  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    const down = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActive(null);
      if (e.code === "Space" && !typing(e.target)) { e.preventDefault(); setSpace(true); }
    };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") setSpace(false); };
    const blur = () => setSpace(false);
    addEventListener("keydown", down); addEventListener("keyup", up); addEventListener("blur", blur);
    return () => { removeEventListener("keydown", down); removeEventListener("keyup", up); removeEventListener("blur", blur); };
  }, []);

  // What the frames say: a param set inside one, Escape, a pinch.
  useEffect(() => {
    const onMessage = (e: MessageEvent<FrameMessage>) => {
      if (e.origin !== location.origin) return;
      const from = [...frames.current.entries()].find(([, f]) => f.contentWindow === e.source);
      if (!from) return;
      const m = e.data;
      if (m?.oc === "param") setQuery({ [m.name]: m.value });
      else if (m?.oc === "escape") setActive(null);
      else if (m?.oc === "wheel") {
        const r = port.current?.getBoundingClientRect(), f = from[1].getBoundingClientRect();
        if (r) zoomAt(f.left - r.left + m.x * viewRef.current.z, f.top - r.top + m.y * viewRef.current.z, viewRef.current.z * zoomFactor(m.dy));
      }
    };
    addEventListener("message", onMessage);
    return () => removeEventListener("message", onMessage);
  }, []);

  // The board's query (and each frame's theme) goes to every mounted frame whenever it changes.
  const qs = query.toString();
  const send = (id: string) => {
    const f = frames.current.get(id);
    f?.contentWindow?.postMessage({ oc: "params", params: paramsFor(query, themeOf(id)) } satisfies FrameMessage, location.origin);
  };
  useEffect(() => { for (const id of frames.current.keys()) send(id); }, [qs, own]);

  // A frame that becomes active gets the keyboard.
  useEffect(() => { if (active) frames.current.get(active)?.focus(); }, [active]);

  const onPointerDown = (e: JSX.TargetedPointerEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    if (e.button !== 1 && !space && t.closest("button, a, input, select, .bd-chrome")) return;
    const cover = t.closest<HTMLElement>("[data-cover]")?.dataset.cover;
    const inActive = active && t.closest(`[data-frame="${CSS.escape(active)}"]`);
    if (!(e.button === 0 || e.button === 1)) return;
    if (e.button === 0 && !space && inActive) return;
    e.preventDefault();
    const start = { x: e.clientX, y: e.clientY, vx: viewRef.current.x, vy: viewRef.current.y };
    let moved = false;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => {
      const dx = m.clientX - start.x, dy = m.clientY - start.y;
      if (!moved && Math.hypot(dx, dy) < CLICK_SLOP) return;
      if (!moved) { moved = true; setPanning(true); }
      setView((v) => ({ ...v, x: start.vx + dx, y: start.vy + dy }));
    };
    const end = () => {
      el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", end); el.removeEventListener("pointercancel", end);
      setPanning(false);
      // A click: on a frame activates it, on the ground leaves the active one.
      if (!moved && e.button === 0 && !space) setActive(cover ?? null);
    };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
  };

  const setAllThemes = (t: string) => { setOwn({}); setBoardTheme(t === "light" ? null : t); };
  const frameHash = (f: FrameDef) => hashOf(["frame", board.id, f.id], paramsFor(query, themeOf(f.id)));
  const boardHash = (f?: FrameDef) => hashOf(f ? ["board", board.id, f.id] : ["board", board.id], query);

  return (
    <div className="bd" data-theme={theme}>
      <Toolbar className="bd-bar">
        <strong className="bd-name">{board.name}</strong>
        {board.issue && <Link href={`https://github.com/OpenClapper-dev/core/issues/${board.issue}`} external>#{board.issue}</Link>}
        <ToolbarSpacer />
        <Segmented label="Theme of every frame" value={theme} onChange={setAllThemes} options={[{ value: "light", icon: "sun", title: "Light" }, { value: "dark", icon: "moon", title: "Dark" }]} />
        <Button size="sm" variant="quiet" icon="zoom-out" label="Zoom out" onClick={() => zoomCentre(view.z / 1.25)} />
        <span className="bd-zoom" aria-live="polite">{Math.round(view.z * 100)} %</span>
        <Button size="sm" variant="quiet" icon="zoom-in" label="Zoom in" onClick={() => zoomCentre(view.z * 1.25)} />
        <Button size="sm" onClick={fit}>Fit</Button>
        <Button size="sm" onClick={() => zoomCentre(1)}>100 %</Button>
      </Toolbar>
      <div ref={port} className={`bd-port${space ? " is-space" : ""}${panning ? " is-panning" : ""}`} onPointerDown={onPointerDown}
        onAuxClick={(e) => { if (e.button === 1) e.preventDefault(); }}>
        <div ref={world} className="bd-world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`, "--bd-zoom": view.z } as JSX.CSSProperties}>
          {board.rows.map((row, i) => (
            <section key={i} className="bd-row">
              {(row.heading || row.note) && <div className="bd-text">{row.heading && <h2>{row.heading}</h2>}{row.note && <div className="bd-note">{row.note}</div>}</div>}
              {!!row.frames?.length && <div className="bd-frames">
                {row.frames.map((f) => (
                  <FrameOnBoard key={f.id} frame={f} port={port} theme={themeOf(f.id)} active={active === f.id} src={frameHash(f)}
                    onTheme={(t) => setOwn((o) => ({ ...o, [f.id]: t }))} link={boardHash(f)}
                    onFrame={(el) => { if (el) frames.current.set(f.id, el); else frames.current.delete(f.id); }} onLoad={() => send(f.id)} />
                ))}
              </div>}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

interface FrameProps {
  frame: FrameDef; port: { current: HTMLDivElement | null }; theme: Theme; active: boolean;
  /** The frame route the iframe opens (read once, when it mounts: later changes go by message). */
  src: string;
  /** The board link that zooms to this frame. */
  link: string;
  onTheme: (t: Theme) => void;
  onFrame: (el: HTMLIFrameElement | null) => void;
  onLoad: () => void;
}

/**
 * How many frames load at once. A board fitted to the window has all its frames in sight, and each is a page of its
 * own: forty of them asking for their files together are more than the browser lets one page ask for, and most stay
 * blank. The others wait for their turn as placeholders.
 */
const LOADING_AT_ONCE = 8;
/** A frame that has not said it is loaded after this long gives its turn on. */
const TURN_MS = 8000;
const waiting: (() => void)[] = [];
let loading = 0;

/** A frame's turn to load: `turn` once it may mount; `loaded` hands the turn to the next one waiting. */
function useTurn(wanted: boolean): [turn: boolean, loaded: () => void] {
  const [turn, setTurn] = useState(false);
  const held = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loaded = () => {
    if (held.current == null) return;
    clearTimeout(held.current); held.current = null;
    loading--; waiting.shift()?.();
  };
  useEffect(() => {
    if (!wanted) { setTurn(false); return undefined; }
    const go = () => { loading++; held.current = setTimeout(loaded, TURN_MS); setTurn(true); };
    if (loading < LOADING_AT_ONCE) go(); else waiting.push(go);
    return () => { const i = waiting.indexOf(go); if (i >= 0) waiting.splice(i, 1); loaded(); };
  }, [wanted]);
  return [turn, loaded];
}

/** One frame: its title bar, and the iframe once it is near the viewport and has its turn to load (a placeholder of the same size before). */
function FrameOnBoard({ frame, port, theme, active, src, link, onTheme, onFrame, onLoad }: FrameProps) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [copied, setCopied] = useState(false);
  // The route the iframe opens with, read when it mounts; later changes go to it by message (no reload).
  const opened = useRef<string | null>(null);
  const outer = outerSize(frame), screen = sizeOf(frame.size);
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { root: port.current, rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => { if (!copied) return undefined; const t = setTimeout(() => setCopied(false), 1500); return () => clearTimeout(t); }, [copied]);
  const copy = () => { void navigator.clipboard.writeText(`${location.origin}${location.pathname}${link}`).then(() => setCopied(true)); };
  const [turn, loaded] = useTurn(near || active);
  const mounted = (near || active) && turn;
  opened.current = mounted ? opened.current ?? src : null;
  const page = mounted
    ? <iframe ref={onFrame} src={`${location.pathname}${opened.current}`} title={frame.title} className="bd-iframe" style={{ width: screen.w, height: screen.h }} onLoad={() => { loaded(); onLoad(); }} />
    : <div className="bd-ph" style={{ width: screen.w, height: screen.h }}>{frame.title}</div>;
  return (
    <div className="bd-frame" data-frame={frame.id} style={{ width: outer.w }}>
      <div className="bd-title bd-chrome" style={{ width: `calc(${outer.w}px * max(0.3333, var(--bd-zoom)))` }}>
        <span className="bd-title__name" title={frame.title}>{frame.title}</span>
        <span className="bd-title__size">{screen.w} × {screen.h}</span>
        {active && <span className="bd-title__hint">Esc to leave</span>}
        <Button size="sm" variant="quiet" icon={theme === "dark" ? "moon" : "sun"} label={`Theme: ${theme === "dark" ? "Dark" : "Light"} (switch)`} onClick={() => onTheme(theme === "dark" ? "light" : "dark")} />
        <Button size="sm" variant="quiet" icon={copied ? "check" : "link"} label={copied ? "Link copied" : "Copy link to this frame"} onClick={copy} />
        <a className="oc-btn oc-btn--sm oc-btn--quiet oc-btn--icon" href={`${location.pathname}${src}`} target="_blank" rel="noreferrer" title="Open alone" aria-label="Open alone"><Icon name="external" /></a>
      </div>
      <div ref={box} data-frame-box={frame.id} className={`bd-box${active ? " is-active" : ""}`} style={{ width: outer.w, height: outer.h }}>
        {frame.device ? <AndroidDevice width={outer.w} height={outer.h} dark={theme === "dark"}>{page}</AndroidDevice> : page}
        {!active && <div className="bd-cover" data-cover={frame.id} title="Click to use this frame" />}
      </div>
    </div>
  );
}

