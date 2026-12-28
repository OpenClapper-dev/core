// What the frames of the compositions board share (#616): a composition as a picture (its drawing with the
// compositions placed in it drawn out, its lights as symbols with name tags and no live state), a light's symbol, and
// stand-ins for a board's placed photo and a missing file.
import "@studio/ext/hardware/hardware.css";
import "@studio/ext/flows/flows.css";
import "@studio/ext/flows/stage.css";
import "@studio/board/board.css";
import "@studio/sketch/sketch.css";
import "../flow-objects/studio.css";
import "./comp.css";
import { AppIcon, Icon, cx } from "@openclapper/design";
import { ObjectView, toEdit } from "@openclapper/draw";
import { MiniWidget } from "@studio/ext/flows/stage";
import { flat, LIGHT_R, SLATE, type Comps, type Light } from "./data";

/** A light as a symbol: the Studio's small widget of its model, unlit, with its name; turned as the light is, the name upright. */
export function LightMark({ l, tag = true, size, turn = 0 }: { l: Pick<Light, "name" | "model" | "color" | "ceiling">; tag?: boolean; size?: string; /** How far its box is turned: the name is turned back. */ turn?: number }) {
  return (
    <span className="cmp-light" style={size ? { width: size, height: size } : undefined}>
      <MiniWidget tr={{ id: "symbol", name: l.name, model: l.model, device: null, color: l.color, keyframes: [{ id: "start", at: 0, power: false, intensity: 0 }] }} mount={l.ceiling ? "ceiling" : undefined} />
      {tag && <b className="cmp-light__tag" style={turn ? { transform: `translateX(-50%) rotate(${-turn}deg)` } : undefined}>{l.name}</b>}
    </span>
  );
}

/**
 * A composition's drawing in a box of its own shape, as large as the box it is given. `lights`: its lights as symbols
 * (only with the Flows extension, and not where the placed one has them switched off); `tags`: their names.
 */
export function CompArt({ id, all, lights = true, tags = true }: { id: string | null | undefined; all: Comps; lights?: boolean; tags?: boolean }) {
  const f = flat(id, all);
  if (!f || !f.box.w) return null;
  const r = `${((2 * LIGHT_R) / f.box.w) * 100}cqw`;
  return (
    <div className="cmp-art" style={{ aspectRatio: String(f.box.w / f.box.h), "--u": `${0.1 / f.box.w}cqw` }}>
      {f.objects.map((x) => <ObjectView key={x.id} o={toEdit(x)} vh={(1000 * f.box.h) / f.box.w} scale={f.box.w} />)}
      {lights && f.lights.map((l) => <span key={l.id} className="cmp-art__light" style={{ left: `${l.x * 100}%`, top: `${l.y * 100}%`, width: r, height: r }}><span style={{ transform: l.rot ? `rotate(${l.rot}deg)` : undefined }}><LightMark l={l} tag={false} size="100%" /></span>{tags && <b className="cmp-light__tag">{l.name}</b>}</span>)}
    </div>
  );
}

/** A composition as a card's or a row's picture: fitted into the room, on the ground a drawing has in this theme. */
export function CompPicture({ id, all, lights = true }: { id: string; all: Comps; lights?: boolean }) {
  const f = flat(id, all);
  return <div className="cmp-pic" style={{ "--shape": f?.box.w ? f.box.w / f.box.h : 1 }}>{f?.box.w ? <CompArt id={id} all={all} lights={lights} tags={false} /> : <Icon name={SLATE[all[id]?.type ?? "composition"].glyph} size={28} />}</div>;
}

/** A composition's icon and name on one line. */
export function CompName({ id, all, size = 16 }: { id: string; all: Comps; size?: number }) {
  const c = all[id];
  return <span className="fob-of"><AppIcon {...SLATE[c?.type ?? "composition"]} size={size} />{c?.name ?? "Missing file"}</span>;
}

/** A stand-in for a photo placed on a board: the board's own frame and bar (`bd-file`), a painted picture instead of the file's. */
export function PhotoCard({ name, look }: { name: string; look: number }) {
  return (
    <span className="bd-file" style={{ "--c": "var(--app-4)", padding: "3px" }}>
      <span className="bd-file__bar" style={{ height: "21px", fontSize: "12px", padding: "0 6px", gap: "5px" }}><Icon name="image" size={15} /><span>{name}</span></span>
      <span className={cx("bd-file__pic cmp-photo", `cmp-photo--${look}`)} />
    </span>
  );
}

/** In the place of a composition that is gone: its box, and that it is missing. */
export function MissingArt({ name }: { name: string }) {
  return <span className="cmp-gone"><Icon name="puzzle" size={18} /><b>Missing file</b><small>{name}</small></span>;
}
