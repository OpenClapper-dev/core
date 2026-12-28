// A flow's stages in the Studio (docs/features/flows.md, "The stage"; #426 feedback round 8): above the lanes, the stage
// shown (one of the flow's perspectives, picked in its bar), a drawing on dark paper made with the drawing module
// (packages/draw, as the sketch), and a widget per placed light track showing what the track plays at the playhead.
// Everything a widget shows and how it is shaped comes from @openclapper/ext-flows, so the phone's Stage view shows
// the same.
import { useEffect, useState } from "preact/hooks";
import { Button, cx, Dialog, Icon, NumberInput, Popover, Segmented, Slider } from "@openclapper/design";
import { angleTo, DrawObjects, DrawOptions, DrawOverlay, inSteps, norm, PhotoGrid, SnapButton, StencilPicker, toPx, TOOLS, ZoomButtons, type Draw, type DrawHint, type DrawTool, type DrawView, type P, type Unit } from "@openclapper/draw";
import type { ComponentChildren, JSX } from "preact";
import { modelOf } from "@openclapper/ext-hardware";
import {
  BEAM_MAX, BEAM_MIN, beamAngleOf, beamOpacity, beamPath, ceilingShape, STAGE_COLS, STAGE_SIDE_MAX, STAGE_SIDE_MIN, stageScale, stageSize, effectOpacity, fmtClock, glowRadius, isCeiling, poolRadius, setMount, silences, STAGE_INK, type Silence, STAGE_TRACK_COLOURS, STAGE_W, tagAt, tagDevice, tagLayout, tagWidth, widgetShape, widgetState,
  type Flow, type FlowStage, type FlowTrack, type PlacedLight, type StageLight, type StageMount, type WidgetPart,
} from "@openclapper/ext-flows";
import "./stage.css";
import { keyFor, tip, type ListedOf } from "../../shortcuts";

/** The key of each tool in this app. */
const TOOL_KEYS: Record<DrawTool, ListedOf<"flows">> = { select: "selectMode", scale: "stageScale", pen: "stagePen", line: "stageLine", arrow: "stageArrow", rect: "stageRect", ellipse: "stageEllipse", text: "stageText", stencil: "stageStencil", eraser: "stageEraser" };
/** What this app calls the keys the drawing names in its menu and hints. */
export const STAGE_HINTS: Record<DrawHint, ListedOf<"flows">> = { noSnap: "noSnap", turnSteps: "turnSteps", front: "stageFront", forward: "stageForward", backward: "stageBackward", back: "stageBack", duplicate: "stageDuplicate", group: "stageGroup", ungroup: "stageUngroup", remove: "remove" };
/** What is selected on the stage: lights of the flow's own by their tracks, and drawn objects and compositions, together with Shift. */
export interface StageSel { lights: readonly string[]; ids: readonly string[] }
export const NO_SEL: StageSel = { lights: [], ids: [] };
export interface StagePhoto { id: string; name: string; thumb: string; src: string }

const isLight = (t: FlowTrack) => modelOf(t.model)?.type === "light";
/** A light that is placed by itself: not one of a composition, which stands with it. */
const isOwnLight = (t: FlowTrack) => isLight(t) && !t.from;
const trackInk = (t: FlowTrack | undefined) => (t?.color !== undefined ? STAGE_TRACK_COLOURS[t.color] : STAGE_INK.rim);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** The paper in the stage's units (packages/ext-flows, STAGE_W), what the drawing module measures in: a square is as large on every paper. */
export const stagePaper = (s: FlowStage) => { const w = STAGE_W * stageScale(s); return { w, h: w / s.aspect }; };
/** A square of the paper in those units. */
export const STAGE_CELL = STAGE_W / STAGE_COLS;
/** Places and sizes on it are in squares, as the paper's own size is (`PaperDialog`). */
export const STAGE_UNIT: Unit = { name: "squares", px: STAGE_CELL };

/** The frame clock while something on the stage moves by itself (an effect): a re-render each frame, nothing otherwise. */
function useFrames(on: boolean): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!on) return;
    let h = requestAnimationFrame(function f(t) { setNow(t); h = requestAnimationFrame(f); });
    return () => cancelAnimationFrame(h);
  }, [on]);
  return now;
}

/** The parts of a widget's body (aimed: facing +x; ceiling: seen from below); the face takes the light's colour (or an unlit grey). */
function Body({ shape, face, muted }: { shape: { parts: WidgetPart[] }; face: string; muted?: boolean }) {
  return <g opacity={muted ? 0.45 : 1} stroke-dasharray={muted ? "3 2" : undefined}>{shape.parts.map((p, i) => p.kind === "rect"
    ? <rect key={i} x={p.x} y={p.y} width={p.w} height={p.h} rx={p.r} fill={p.face ? face : STAGE_INK.body} stroke={p.face ? "none" : STAGE_INK.rim} stroke-width={1.5} />
    : <path key={i} d={p.d} fill={p.face ? face : STAGE_INK.body} stroke={STAGE_INK.rim} stroke-width={1.5} />)}</g>;
}

/** A small picture of a track's widget (the palette, the chosen panel). */
export function MiniWidget({ tr, mount }: { tr: FlowTrack; mount?: StageMount }) {
  return <svg className="fl-mini" viewBox="-34 -30 68 60" aria-hidden="true">{mount === "ceiling"
    ? <Body shape={ceilingShape(tr.model)} face={trackInk(tr)} />
    : <g transform="translate(-10 0)"><Body shape={widgetShape(tr.model)} face={trackInk(tr)} /></g>}</svg>;
}

/** A light on the stage: the flow's own, or one of a placed composition (`object`, and how large it is there). */
type Shown = StageLight & { object?: string; k?: number };
interface WidgetsProps { /** The lights' name tags shown (the View's switch), and whether those of a composition only while it is selected. */ tags: boolean; tagsSelected: boolean; /** The lights of the compositions on it. */ placed: readonly PlacedLight[]; /** A device's name by its id, undefined when it is gone (the tags' device line, #627). */ deviceName: (id: string) => string | undefined; flow: Flow; stage: FlowStage; t: number; sel: StageSel; marked: string | null; flash: string | null; editing: boolean; onGrab: (e: PointerEvent, l: Shown, how: "move" | "turn") => void }

/**
 * The widgets: beams (an aimed light's wedge, a ceiling light's pool) under bodies under tags, each sampled at the
 * playhead; the chosen one with a ring and, when aimed, a handle to turn it.
 */
function Widgets({ tags, tagsSelected, placed: others, deviceName, flow, stage, t, sel, marked, flash, editing, onGrab }: WidgetsProps) {
  // On a larger paper the units run further, so the widgets keep their size in squares.
  const k = stageScale(stage), W = STAGE_W * k, H = W / stage.aspect;
  const placed = [...others, ...stage.lights].map((l: Shown) => ({ l, tr: flow.tracks.find((x) => x.id === l.track), key: `${l.object ?? ""}${l.track}` })).filter((x): x is { l: Shown; tr: FlowTrack; key: string } => !!x.tr);
  const size = (l: Shown) => (l.k && l.k !== 1 ? ` scale(${l.k})` : "");
  const quiet = silences(flow.tracks), states = placed.map(({ tr }) => widgetState(tr, t, quiet.get(tr.id) ?? null));
  const now = useFrames(states.some((s) => s.effect));
  const at = (l: StageLight) => [l.x * W, l.y * H] as const;
  const ringed = (id: string) => sel.lights.includes(id) || (id === marked && !sel.lights.length), alone = sel.lights.length === 1 && !sel.ids.length;
  return (
    <svg className="fl-widgets" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      <g>{placed.map(({ l, tr, key }, i) => {
        const s = states[i], [x, y] = at(l), c = s.colour ?? "#ffffff", id = `w${key}`;
        if (!s.on) return null;
        const fx = s.effect ? effectOpacity(s.effect.family, now) : 1;
        if (isCeiling(l)) return (
          <g key={key} transform={`translate(${x} ${y})${size(l)}`} opacity={beamOpacity(s.level) * fx} style={{ pointerEvents: "none" }}>
            <defs><radialGradient id={`${id}p`}><stop offset="0" stop-color={c} stop-opacity=".8" /><stop offset=".4" stop-color={c} stop-opacity=".4" /><stop offset="1" stop-color={c} stop-opacity="0" /></radialGradient></defs>
            <circle r={poolRadius(ceilingShape(tr.model), s.level)} fill={`url(#${id}p)`} />
          </g>
        );
        const g = widgetShape(tr.model);
        return (
          <g key={key} transform={`translate(${x} ${y})${size(l)} rotate(${l.rot})`} opacity={beamOpacity(s.level) * fx} style={{ pointerEvents: "none" }}>
            <defs>
              <radialGradient id={`${id}g`}><stop offset="0" stop-color={c} stop-opacity=".95" /><stop offset=".45" stop-color={c} stop-opacity=".45" /><stop offset="1" stop-color={c} stop-opacity="0" /></radialGradient>
              <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color={c} stop-opacity=".7" /><stop offset="1" stop-color={c} stop-opacity="0" /></linearGradient>
            </defs>
            <path d={beamPath(g, s.level, l.angle)} fill={`url(#${id}b)`} />
            <circle cx={g.front} r={glowRadius(g, s.level)} fill={`url(#${id}g)`} />
          </g>
        );
      })}</g>
      <g>{placed.map(({ l, tr, key }, i) => {
        const s = states[i], [x, y] = at(l);
        return (
          <g key={key} className={cx("fl-w", editing && "is-movable")} data-light={tr.id} transform={`translate(${x} ${y})${size(l)}`} onPointerDown={(e) => onGrab(e, l, "move")}>
            {isCeiling(l)
              ? <Body shape={ceilingShape(tr.model)} face={s.on ? s.colour ?? "#ffffff" : STAGE_INK.unlit} muted={s.muted} />
              : <g transform={`rotate(${l.rot})`}><Body shape={widgetShape(tr.model)} face={s.on ? s.colour ?? "#ffffff" : STAGE_INK.unlit} muted={s.muted} /></g>}
            <circle r={36} fill="transparent" />
          </g>
        );
      })}</g>
      <g>{tags && placed.map(({ l, tr, key }, i) => {
        if (l.object && tagsSelected && !sel.ids.includes(l.object)) return null;
        // The device's name under the track's (#627); the lines and the tag's size from the shared rules.
        const s = states[i], dev = tagDevice(tr.device, deviceName), lay = tagLayout(dev !== null), w = tagWidth(tr.name, s.line, dev), [tx, ty] = tagAt(l, stage.aspect, w, k, lay.h), ink = trackInk(tr);
        return (
          <g key={key} className={cx("fl-w", editing && "is-movable")} transform={`translate(${tx.toFixed(1)} ${ty.toFixed(1)})`} onPointerDown={(e) => onGrab(e, l, "move")}>
            <rect x={-w / 2} y={-lay.h / 2} width={w} height={lay.h} rx={6} fill={STAGE_INK.tag} stroke={ink} stroke-width={1.5} />
            <rect x={-w / 2 + 4} y={-lay.h / 2 + 5} width={5} height={lay.h - 10} rx={2} fill={ink} />
            <text x={-w / 2 + 16} y={lay.name} className="fl-w__name" fill={STAGE_INK.name}>{tr.name}</text>
            {dev !== null && lay.device !== null && <text x={-w / 2 + 16} y={lay.device} className="fl-w__device" fill={STAGE_INK.device}>{dev}</text>}
            <text x={-w / 2 + 16} y={lay.line} className="fl-w__line" fill={STAGE_INK.line}>{s.line}</text>
          </g>
        );
      })}</g>
      {placed.filter(({ tr }) => ringed(tr.id) || tr.id === flash).map(({ l, tr, key }) => {
        const [x, y] = at(l), a = (l.rot * Math.PI) / 180, hx = x + Math.cos(a) * 80, hy = y + Math.sin(a) * 80;
        return (
          <g key={`r${key}`}>
            {tr.id === flash && <circle className="fl-w__flash" cx={x} cy={y} r={20} />}
            {ringed(tr.id) && <circle cx={x} cy={y} r={42 * (l.k ?? 1)} fill="none" stroke={STAGE_INK.select} stroke-width={1.5} stroke-dasharray="5 4" style={{ pointerEvents: "none" }} />}
            {alone && sel.lights[0] === tr.id && editing && !isCeiling(l) && <>
              <line x1={x + Math.cos(a) * 42} y1={y + Math.sin(a) * 42} x2={hx} y2={hy} stroke={STAGE_INK.select} stroke-width={1.5} stroke-dasharray="5 4" style={{ pointerEvents: "none" }} />
              <circle className="fl-w__turn" cx={hx} cy={hy} r={9} fill={STAGE_INK.paper} stroke={STAGE_INK.select} stroke-width={2} onPointerDown={(e) => onGrab(e, l, "turn")}><title>{`Turn (${keyFor("flows", "turnFree")}: free)`}</title></circle>
            </>}
          </g>
        );
      })}
    </svg>
  );
}

export interface StagePaneProps {
  /** The stage shown: one of the flow's, or the empty first one before anything is on it. */
  flow: Flow; stage: FlowStage; t: number; editing: boolean;
  /** The stage picker and its menu, at the start of the bar. */
  picker: ComponentChildren;
  /** The drawing on it, and how it is seen. */
  draw: Draw; view: DrawView;
  sel: StageSel; onSel: (s: StageSel) => void;
  /** The lights of the compositions on it, by their tracks. */
  placed: readonly PlacedLight[];
  /** Compositions are dropped on it. */
  drop: JSX.HTMLAttributes<HTMLDivElement>; dropping: boolean;
  /** The track chosen in the lanes (its keyframe, its label): its widget shows a ring. */
  marked: string | null;
  /** A widget to point at for a moment (Show on the stage, just placed). */
  flash: string | null;
  height: number;
  photos: readonly StagePhoto[];
  /** The lights' name tags shown (the View's "Light labels on the stage"). */
  tags: boolean; tagsSelected: boolean;
  /** A device's name by its id, undefined when it is gone: the tags' second line (#627). */
  deviceName: (id: string) => string | undefined;
  onChange: (fn: (s: FlowStage) => FlowStage) => void;
}

/** What is selected moved together from where it is now, however far (in fractions). A light stays on the paper. */
export function moveTogether(from: FlowStage, sel: StageSel): (s: FlowStage, d: P) => FlowStage {
  const lights = new Map(from.lights.filter((l) => sel.lights.includes(l.track)).map((l) => [l.track, l])), objects = new Map(from.objects.filter((o) => (sel.ids.includes(o.id) || (!!o.group && sel.ids.includes(o.group))) && !o.locked && o.kind !== "group").map((o) => [o.id, o]));
  const on = (v: number) => Number(clamp01(v).toFixed(4));
  return (s, d) => ({ ...s, lights: s.lights.map((l) => { const x = lights.get(l.track); return x ? { ...l, x: on(x.x + d[0]), y: on(x.y + d[1]) } : l; }), objects: s.objects.map((o) => { const x = objects.get(o.id); return x ? { ...o, x: x.x + d[0], y: x.y + d[1] } : o; }) });
}

/** The stage pane: its bar (the stage picker, the drawing tools, the underlay) and the paper. */
export function StagePane(p: StagePaneProps) {
  const { stage, draw, view } = p, { tool, pointing } = draw, paper = draw.paper;
  const turn = stage.turn ?? 0;
  // Zoom and pan are for this session; the turn is the stage's own and is saved.
  useEffect(() => view.reset(), [stage.id]);
  const setTurn = (deg: number) => p.onChange((st) => { const t = norm(Math.round(deg)), n = { ...st }; if (t) n.turn = t; else delete n.turn; return n; });
  const lights = p.flow.tracks.filter(isOwnLight);
  const underlay = stage.underlay ? p.photos.find((x) => x.id === stage.underlay!.photo) : undefined;
  const setLight = (track: string, fn: (l: StageLight) => StageLight) => p.onChange((s) => ({ ...s, lights: s.lights.map((l) => (l.track === track ? fn(l) : l)) }));

  const grabLight = (e: PointerEvent, l: Shown, how: "move" | "turn") => {
    // A composition is one piece: its lights are pressed as it is.
    if (l.object) { const o = draw.byId.get(l.object); if (o && !draw.frozen(o)) draw.grab(e, o); return; }
    // With a tool in hand the light is no more in its way than anything else on the paper.
    if (e.button !== 0 || (p.editing && !pointing)) return;
    e.stopPropagation();
    const { lights: on, ids } = p.sel, had = on.includes(l.track);
    const next: StageSel = e.shiftKey ? { ids, lights: had ? on.filter((x) => x !== l.track) : [...on, l.track] } : had && how === "move" ? p.sel : { lights: [l.track], ids: [] };
    p.onSel(next);
    if (!p.editing || !next.lights.includes(l.track)) return;
    if (how === "turn") {
      draw.drag(e, { slop: 0, cursor: "grabbing", apply: (q, m) => setLight(l.track, (x) => ({ ...x, rot: norm(inSteps(angleTo(toPx([l.x, l.y], paper), toPx(q, paper)), m.shift ? 1 : 15)) })) });
      return;
    }
    const from = draw.at(e), others = stage.lights.filter((x) => !next.lights.includes(x.track)), to = draw.targets(new Set(next.ids), { xs: others.map((x) => x.x), ys: others.map((x) => x.y) }), move = moveTogether(stage, next);
    draw.drag(e, { cursor: "grabbing", apply: (q, m) => { const d = draw.snapped({ x: l.x, y: l.y, w: 0, h: 0 }, [q[0] - from[0], q[1] - from[1]], to, m); p.onChange((s) => move(s, d)); },
      // A click on one of several leaves that one selected.
      tap: () => { if (!e.shiftKey && next.lights.length + next.ids.length > 1) p.onSel({ lights: [l.track], ids: [] }); } });
  };
  return (
    <div className="fl-st" style={{ height: `${p.height}px` }}>
      <div className="fl-st__bar">
        {p.picker}
        {TOOLS.map((x) => <Button key={x.id} size="sm" variant={tool === x.id ? "secondary" : "quiet"} selected={tool === x.id} icon={x.icon} label={tip(x.label, "flows", TOOL_KEYS[x.id])} disabled={!p.editing && x.id !== "select"} onClick={() => draw.setTool(x.id)} />)}
        <span className="fl-st__sep" />
        <SnapButton draw={draw} />
        <Popover maxWidth={420} trigger={<Button size="sm" variant="quiet" icon="image" iconAfter="chevron-down" disabled={!p.editing}>Underlay</Button>}>
          <div className="fl-st__under">
            <PhotoGrid photos={p.photos.map((x) => ({ id: x.id, label: x.name, thumb: x.thumb }))} value={stage.underlay?.photo} onPick={(id) => p.onChange((s) => ({ ...s, underlay: { photo: id, opacity: s.underlay?.opacity ?? 0.6 } }))} />
            {stage.underlay && <>
              <label className="hw-ctl hw-ctl--range"><small>Opacity<b>{Math.round(stage.underlay.opacity * 100)} %</b></small><Slider value={stage.underlay.opacity} min={0.1} max={1} step={0.05} onChange={(v: number) => p.onChange((s) => (s.underlay ? { ...s, underlay: { ...s.underlay, opacity: v } } : s))} aria-label="Underlay opacity" /></label>
              <Button size="sm" variant="quiet" icon="close" onClick={() => p.onChange((s) => { const n = { ...s }; delete n.underlay; return n; })}>No underlay</Button>
            </>}
            <p className="fl-note">A photo of the project under the drawing, fitted inside the paper.</p>
          </div>
        </Popover>
        <span className="fl-st__spacer" />
        <span className="fl-st__count">{stage.lights.length} of {lights.length} lights placed</span>
      </div>
      {/* A row of its own that is always there while editing: the paper must not change its size when a tool is taken or something is selected. */}
      {p.editing && <div className="fl-st__opts"><DrawOptions draw={draw} /></div>}
      <div className={cx("fl-st__fit dr-view", p.dropping && "is-drop")} ref={view.fit} {...view.props} {...p.drop}>
        {/* The paper is dark in both themes, so the drawing's eight colours and the handles take Set's. */}
        <div className={cx("fl-paper", stage.grid === false && "is-plain")} data-theme="dark"
          style={{ "--aspect": stage.aspect, "--cols": stage.cols ?? STAGE_COLS, "--fl-grid": STAGE_INK.grid, "--c": Math.abs(Math.cos((turn * Math.PI) / 180)), "--s": Math.abs(Math.sin((turn * Math.PI) / 180)), "--inv": 1 / view.view.z, background: STAGE_INK.paper, transform: `translate(${view.view.x}px, ${view.view.y}px) scale(${view.view.z}) rotate(${turn}deg)` }}>
          <DrawObjects draw={draw} className="fl-paper__in" over={<Widgets tags={p.tags} tagsSelected={p.tagsSelected} placed={p.placed} deviceName={p.deviceName} flow={p.flow} stage={stage} t={p.t} sel={p.sel} marked={p.marked} flash={p.flash} editing={p.editing && pointing} onGrab={grabLight} />}>
            {stage.underlay && underlay && <img className="fl-paper__under" src={underlay.src} alt="" draggable={false} style={{ opacity: stage.underlay.opacity }} />}
          </DrawObjects>
          {!stage.lights.length && !stage.objects.length && <span className="fl-paper__hint">{p.editing ? "Draw a plan with the tools above; drag lights here from “Place a light”, or a composition from Files." : "Nothing on the stage yet."}</span>}
          <DrawOverlay draw={draw} zoom={view.view.z} />
        </div>
        <StencilPicker draw={draw} />
        {/* The view (#426): turning the whole paper is the stage's own (saved, undoable); zoom is this window's. */}
        <div className="fl-st__view" onPointerDown={(e) => e.stopPropagation()}>
          <Button size="sm" variant="quiet" icon="rotate" label={`Turn the stage 15° left (${keyFor("flows", "turnQuarter")}: 90°)`} disabled={!p.editing} onClick={(e: MouseEvent) => setTurn(turn - (e.shiftKey ? 90 : 15))} />
          <button type="button" className="fl-st__now" title={turn ? "Turn the stage back to 0°" : "How far the stage is turned"} disabled={!p.editing || !turn} onClick={() => setTurn(0)}>{turn}°</button>
          <Button size="sm" variant="quiet" icon="rotate-cw" label={`Turn the stage 15° right (${keyFor("flows", "turnQuarter")}: 90°)`} disabled={!p.editing} onClick={(e: MouseEvent) => setTurn(turn + (e.shiftKey ? 90 : 15))} />
          <span className="fl-st__sep" />
          <ZoomButtons view={view} labels={{ out: tip("Zoom out", "flows", "stageZoomOut"), fit: tip("Fit the stage into the view", "flows", "stageFit"), in: tip("Zoom in", "flows", "stageZoomIn") }} />
        </div>
      </div>
    </div>
  );
}

/** The panel "Place a light": the flow's light tracks, dragged onto the paper or placed in its middle. */
export function PlacePalette({ flow, stage, editing, at, onPlace, onLocate }: { flow: Flow; stage: FlowStage; editing: boolean; /** The point of the paper under the pointer. */ at: (e: PointerEvent) => P; onPlace: (track: string, at?: P) => void; onLocate: (track: string) => void }) {
  const lights = flow.tracks.filter(isOwnLight), cams = flow.tracks.filter((t) => !isLight(t));
  const drag = (e: PointerEvent, tr: FlowTrack) => {
    if (e.button > 0 || !editing || (e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    const ghost = document.createElement("div");
    ghost.className = "fl-ghost"; ghost.textContent = tr.name; document.body.appendChild(ghost);
    const mv = (ev: PointerEvent) => { ghost.style.left = `${ev.clientX}px`; ghost.style.top = `${ev.clientY}px`; };
    const end = (ev: PointerEvent) => {
      document.removeEventListener("pointermove", mv); document.removeEventListener("pointerup", end); ghost.remove();
      if (!document.elementFromPoint(ev.clientX, ev.clientY)?.closest(".fl-paper")) return;
      const q = at(ev);
      onPlace(tr.id, [clamp01(q[0]), clamp01(q[1])]);
    };
    mv(e); document.addEventListener("pointermove", mv); document.addEventListener("pointerup", end);
  };
  return (
    <ul className="fl-pal">
      {lights.map((tr) => {
        const pl = stage.lights.find((l) => l.track === tr.id), on = !!pl, m = modelOf(tr.model);
        return (
          <li key={tr.id} className={cx(on ? "is-placed" : editing && "can-drag")} onPointerDown={on ? undefined : (e) => drag(e, tr)} title={on || !editing ? undefined : "Drag onto the stage"}
            style={tr.color !== undefined ? { "--track-c": `var(--cat-${tr.color + 1})` } : undefined}>
            <span className="fl-pal__dot" /><MiniWidget tr={tr} mount={pl?.mount} />
            <span className="fl-pal__txt"><b>{tr.name}</b><small>{on ? `On ${stage.name}` : `${m ? `${m.brand} ${m.model}` : tr.model}${editing ? " · drag onto the stage" : ""}`}</small></span>
            {on ? <Button size="sm" variant="quiet" icon="crosshair" label="Show it on the stage" onClick={() => onLocate(tr.id)} /> : <Button size="sm" disabled={!editing} onClick={() => onPlace(tr.id)}>Place</Button>}
          </li>
        );
      })}
      {cams.map((tr) => <li key={tr.id} className="is-cam"><span className="fl-pal__dot" /><Icon name="video" size={18} /><span className="fl-pal__txt"><b>{tr.name}</b><small>Camera tracks don’t go on the stage</small></span></li>)}
      {!lights.length && !cams.length && <li className="fl-note">Add a light track: each light track can go on the stage once, with or without a device.</li>}
    </ul>
  );
}

/** Why a light on the stage is dark, in Properties. */
const SILENT: Record<Silence, string> = { muted: "Muted", clash: "Not driven: another track has its device", solo: "Dark: other tracks are soloed" };
export const MOUNTS: { value: StageMount; label: string; title: string }[] = [
  { value: "aimed", label: "Aimed", title: "On a stand or a wall, pointing across the floor" },
  { value: "ceiling", label: "Top-down", title: "Pointing straight down (from a ceiling, a boom or a stand): a pool of light" },
];

/** The chosen widget: its track, how it hangs and where it points, what it shows at the playhead. */
export function LightInspect({ flow, stage, track, t, editing, onLight, onShowTrack, onRemove }: { flow: Flow; stage: FlowStage; track: string; t: number; editing: boolean; onLight: (fn: (l: StageLight) => StageLight) => void; onShowTrack: () => void; onRemove: () => void }) {
  const tr = flow.tracks.find((x) => x.id === track), l = stage.lights.find((x) => x.track === track);
  if (!tr || !l) return null;
  const s = widgetState(tr, t, silences(flow.tracks).get(tr.id) ?? null), m = modelOf(tr.model), ceiling = isCeiling(l);
  const turn = (rot: number) => onLight((x) => ({ ...x, rot }));
  return (
    <div className="fl-inspect" style={tr.color !== undefined ? { "--track-c": `var(--cat-${tr.color + 1})` } : undefined}>
      <h3 className="fl-chosen__title"><i />{tr.name}</h3>
      <dl className="fl-kv">
        <dt>Stage</dt><dd>{stage.name}</dd>
        <dt>Model</dt><dd>{m ? `${m.brand} ${m.model}` : tr.model}</dd>
        <dt>Device</dt><dd>{tr.device ? "Assigned" : "None: the stage plays it anyway"}</dd>
        <dt>Mounted</dt><dd><Segmented label="Mounted" value={ceiling ? "ceiling" : "aimed"} disabled={!editing} options={MOUNTS} onChange={(v) => onLight((x) => setMount(x, v as StageMount))} /></dd>
        {!ceiling && <><dt>Beam</dt><dd><span className="hw-row fl-beam">
          <Slider aria-label="Beam angle" value={l.angle ?? beamAngleOf(widgetShape(tr.model))} min={BEAM_MIN} max={BEAM_MAX} step={5} disabled={!editing} onChange={(v: number) => onLight((x) => ({ ...x, angle: Math.round(v) }))} />
          <b className="fl-num">{l.angle ?? beamAngleOf(widgetShape(tr.model))}°</b>
          {editing && l.angle !== undefined && <Button size="sm" variant="quiet" title="The beam as this model draws it" onClick={() => onLight(({ angle: _a, ...x }) => x)}>As the light</Button>}
        </span></dd></>}
        {!ceiling && <><dt>Turned</dt><dd>{editing ? <span className="hw-row"><Button size="sm" variant="quiet" icon="rotate" label="Turn left 15°" onClick={() => turn((l.rot + 345) % 360)} /><b className="fl-num">{l.rot}°</b><Button size="sm" variant="quiet" icon="rotate-cw" label="Turn right 15°" onClick={() => turn((l.rot + 15) % 360)} /></span> : `${l.rot}°`}</dd></>}
      </dl>
      <small className="fl-note">At the playhead, {fmtClock(t)}</small>
      <dl className="fl-kv">
        <dt>Power</dt><dd>{s.silent ? SILENT[s.silent] : s.line === "off" ? "Off" : "On"}</dd>
        <dt>Intensity</dt><dd>{Math.round(s.level * 100)} %</dd>
        <dt>Light</dt><dd><span className="fl-kv__sw" style={{ background: s.colour ?? "transparent" }} />{s.tint ?? "Not set"}</dd>
        <dt>Effect</dt><dd>{s.effect ? `${s.effect.name} (on the stage: ${s.effect.family})` : "None"}</dd>
      </dl>
      <div className="hw-row">
        <Button size="sm" variant="quiet" icon="timeline" onClick={onShowTrack}>Show track</Button>
        {editing && <Button size="sm" variant="quiet" icon="close" onClick={onRemove}>Remove from this stage</Button>}
      </div>
    </div>
  );
}

/**
 * The paper's size in squares (#426): more paper is more room around the same drawing, which keeps its size and its
 * place among the rest; where the old paper sits in the new one says on which sides the room is added or taken.
 */
export function PaperDialog({ stage, close, onApply }: { stage: FlowStage; close: () => void; onApply: (cols: number, rows: number, anchor: [number, number]) => void }) {
  const [w0, h0] = stageSize(stage);
  const [w, setW] = useState(w0), [h, setH] = useState(Math.round(h0));
  const [anchor, setAnchor] = useState<[number, number]>([0.5, 0.5]);
  const wrong = !Number.isInteger(w) || !Number.isInteger(h) || w < STAGE_SIDE_MIN || h < STAGE_SIDE_MIN || w > STAGE_SIDE_MAX || h > STAGE_SIDE_MAX ? `Each side is ${STAGE_SIDE_MIN} to ${STAGE_SIDE_MAX} squares`
    : w / h > 4 || h / w > 4 ? "At most four times as long as wide" : null;
  const smaller = w < w0 || h < Math.round(h0);
  return (
    <Dialog fixed title="Paper size" onClose={close} footer={<><Button variant="quiet" onClick={close}>Cancel</Button><Button variant="primary" disabled={!!wrong} onClick={() => { onApply(w, h, anchor); close(); }}>Apply</Button></>}>
      <div className="fl-paperdlg">
        <div className="fl-paperdlg__sides">
          <label className="hw-ctl"><small>Width (squares)</small><NumberInput size="sm" value={w} min={STAGE_SIDE_MIN} max={STAGE_SIDE_MAX} step={1} onChange={(v: number) => setW(Math.round(v))} /></label>
          <label className="hw-ctl"><small>Height (squares)</small><NumberInput size="sm" value={h} min={STAGE_SIDE_MIN} max={STAGE_SIDE_MAX} step={1} onChange={(v: number) => setH(Math.round(v))} /></label>
        </div>
        <div className="hw-ctl"><small>The drawing sits</small>
          <span className="fl-paperdlg__anchor" role="radiogroup" aria-label="Where the drawing sits on the new paper">
            {[0, 0.5, 1].flatMap((ay) => [0, 0.5, 1].map((ax) => <button key={`${ax}${ay}`} type="button" role="radio" aria-checked={anchor[0] === ax && anchor[1] === ay} aria-label={`${ay === 0 ? "top" : ay === 1 ? "bottom" : "middle"} ${ax === 0 ? "left" : ax === 1 ? "right" : "centre"}`} className={cx(anchor[0] === ax && anchor[1] === ay && "is-on")} onClick={() => setAnchor([ax, ay])} />))}
          </span>
        </div>
        <p className="fl-note">{wrong ?? `Now ${w0} × ${Math.round(h0)} squares. Everything keeps its size and place; the room is added (or taken) around it.${smaller ? " What a smaller paper no longer holds is cut off; lights move to its edge." : ""}`}</p>
      </div>
    </Dialog>
  );
}

/** A light placed on the paper: where it was dropped (or the middle), facing into the stage. */
export function placeLight(s: FlowStage, track: string, at?: P): FlowStage {
  if (s.lights.some((l) => l.track === track)) return s;
  const [x, y] = at ?? [0.5, 0.5];
  return { ...s, lights: [...s.lights, { track, x: Number(x.toFixed(4)), y: Number(y.toFixed(4)), rot: x > 0.6 ? 180 : 0 }] };
}
