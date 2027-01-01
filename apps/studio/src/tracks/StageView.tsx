// The stage at one time, to look at (docs/features/timeline.md): what is on it from the back to the front, each clip where
// its keyframes have it. The player, a shot inside a timeline and the small pictures of the master timeline are this; the
// editor lays the drawing module over the same pictures (`ClipPicture`).
import type { ComponentChildren } from "preact";
import { useEffect, useMemo } from "preact/hooks";
import { Button, colorCss, cx, EmptyState, Icon } from "@openclapper/design";
import { ObjectView, toEdit } from "@openclapper/draw";
import { hasClips, lengthOf, markingOf, pictureIn, shapeAt, stageAt, stageTheme, type Clip, type Placement, type TracksBody } from "@openclapper/model";
import { load } from "../drawn";
import { useClock, useNow, usePlaying, type Clock } from "./clock";
import { DrawingArt } from "../composition/Art";
import { imagesOf, playedAt, shownBy, spotOf, type Shown, type World } from "./shown";
import { clock as time } from "./time";
import "./tracks.css";

const pct = (v: number) => `${v * 100}%`;

const NONE = { placeholder: ["hourglass", "Something is still missing here"], missing: ["warning", "The clip keeps its place"], empty: ["film-frame", "This shot has no picture yet"] } as const;
/** What a clip shows, filling its box. `local`: how far into the clip it is. */
export function ClipPicture({ c, s, local, world, small, at: spot }: { c: Clip; s: Shown; local: number; world: World; small?: boolean; /** Where its keyframes have it now. */ at?: Pick<Placement, "size" | "rot"> }) {
  if (s.none) { const [icon, says] = NONE[s.none]; return <span className={cx("tk-none", s.none === "missing" && "is-missing")}>{!small && <span><Icon name={icon} size={20} /><strong>{s.label}</strong><small>{says}</small></span>}</span>; }
  if (s.plays) return <StageView body={s.plays.body} t={playedAt(c, s.plays, local)} world={world} fill />;
  if (s.drawing) return <DrawingArt d={s.drawing} label={s.label} how={markingOf({ ...c, ...(spot && { size: spot.size, rot: spot.rot }) })} />;
  if (!s.src) return <span className="tk-none"><Icon name="image" size={20} /></span>;
  const at = s.crop ? pictureIn(s.crop) : { x: 0, y: 0, w: 1, h: 1 };
  return <span className="tk-cut"><img src={s.src} alt="" draggable={false} decoding="sync" style={{ left: pct(at.x), top: pct(at.y), width: pct(at.w), height: pct(at.h) }} /></span>;
}

/** The stage in the nearest sized box (.sh-box), as large as fits; `fill`: as large as its box, which has its shape. */
export function StageView({ body, t, world, fill, small, children }: { body: TracksBody; t: number; world: World; fill?: boolean; small?: boolean; children?: ComponentChildren }) {
  const { aspect, color } = body.stage;
  return (
    <span className={cx("tk-stage", fill && "is-filling")} data-theme={stageTheme(color)} style={{ "--a": aspect, background: colorCss(color) }}>
      {stageAt(body, t).map(({ clip: c, local, at }) => {
        if (c.kind === "drawn") return <ObjectView key={c.id} o={toEdit(shapeAt(c, at))} vh={1000 / aspect} />;
        const s = shownBy(c, world, aspect), b = spotOf(c, s, at, aspect);
        return <span key={c.id} className="tk-clippic" style={{ left: pct(b.x), top: pct(b.y), width: pct(b.w), height: pct(b.h), opacity: at.opacity, transform: b.rot ? `rotate(${b.rot}deg)` : undefined }}><ClipPicture c={c} s={s} at={at} local={local} world={world} small={small} /></span>;
      })}
      {children}
    </span>
  );
}

/** The pictures of what is about to be played are fetched before they are needed. */
export function useImages(body: TracksBody, world: World) { useEffect(() => { for (const src of imagesOf(body, world)) void load(src); }, [body, world]); }
/** The stage as the clock runs. */
export function PlayedStage({ body, world, clock }: { body: TracksBody; world: World; clock: Clock }) { return <StageView body={body} t={useNow(clock)} world={world} />; }

/** A progression or a timeline to look at: its stage, and under it play and the time. */
export function Player({ body, world, name }: { body: TracksBody; world: World; name: string }) {
  const length = useMemo(() => lengthOf(body), [body]), clock = useClock(length), on = usePlaying(clock);
  useImages(body, world);
  if (!hasClips(body)) return <EmptyState icon="slideshow" title={`${name} is empty`} />;
  return (
    <span className="tk-player">
      <span className="sh-box" onClick={() => clock.toggle()}><PlayedStage body={body} world={world} clock={clock} /></span>
      <span className="tk-player__bar"><Button size="sm" variant="primary" icon={on ? "pause" : "play"} label={on ? "Pause" : `Play ${name}`} onClick={() => clock.toggle()} /><PlayedTime clock={clock} /></span>
    </span>
  );
}
export function PlayedTime({ clock }: { clock: Clock }) { return <span className="tk-time oc-num"><strong>{time(Math.min(useNow(clock), clock.length))}</strong> / {time(clock.length)}</span>; }
