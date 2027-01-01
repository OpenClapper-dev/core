// The frames of the folder icon (#746): the sheet of candidates at every size, and the whole set in one design.
import { AppIcon, Badge, Segmented, cx } from "@openclapper/design";
import { useParam } from "../../board";
import { BREAKDOWN, DEFAULTS, DESKTOP, FLOWS, SETTINGS, TOP, type Def } from "./data";
import { ABOUT, DESIGNS, FolderIcon, type Design } from "./FolderIcon";

/** What the board recommends. */
export const PICK: Design = "b";
/** The design every later frame draws, kept in the link (`?icon=b`). */
export function useDesign(): [Design, (d: Design) => void] {
  const [v, set] = useParam("icon", PICK);
  return [(DESIGNS as string[]).includes(v) ? (v as Design) : PICK, set];
}
/** A default folder's icon in the board's design. */
export function DefIcon({ def, size, design, shortcut }: { def: Pick<Def, "glyph" | "color">; size?: number; design?: Design; shortcut?: boolean }) {
  const [d] = useDesign();
  return <FolderIcon design={design ?? d} glyph={def.glyph} color={def.color} size={size} shortcut={shortcut} />;
}
/** How a folder of one’s own is drawn: as today (a file’s slate with the folder glyph) or as the plain folder of the design. Kept in the link (`?own=slate`). */
export function useOwn(): ["shape" | "slate", (v: string) => void] { const [v, set] = useParam("own", "shape"); return [v === "slate" ? "slate" : "shape", set]; }
/** A folder the person made. */
export function OwnIcon({ size }: { size?: number }) {
  const [d] = useDesign(), [own] = useOwn();
  return own === "slate" || d === "c" ? <AppIcon kind="file" glyph="folder" color={5} size={size} /> : <FolderIcon design={d} color={5} size={size} />;
}
/** The two choices every frame of the board follows. */
export function Switches() {
  const [d, setD] = useDesign(), [own, setOwn] = useOwn();
  return (
    <div className="ft-switches">
      <label>Design <Segmented label="Design" value={d} onChange={(v) => setD(v as Design)} options={DESIGNS.map((x) => ({ value: x, label: x.toUpperCase() }))} /></label>
      <label>A folder of one’s own <Segmented label="A folder of one’s own" value={own} onChange={setOwn} options={[{ value: "shape", label: "The plain folder" }, { value: "slate", label: "As today" }]} /></label>
    </div>
  );
}
export const both = (Inner: () => preact.JSX.Element) => function Both() {
  return <div className="ft-halves"><div className="ft-half" data-theme="light"><Inner /></div><div className="ft-half" data-theme="dark"><Inner /></div></div>;
};

/** Tree 16 · table row 20 · row with pictures 24 · desktop icon 36 · card 48 · large card and phone card 64. */
const SIZES = [16, 20, 24, 36, 48, 64];
const byType = (t: string) => DEFAULTS.find((x) => x.type === t)!;
const SHOWN: Def[] = [byType("shot"), byType("photo"), byType("script"), byType("breakdown"), byType("character"), FLOWS];

function Cand({ design }: { design: Design }) {
  const a = ABOUT[design], shot = byType("shot");
  const apart = (size: number) => <span><FolderIcon design={design} glyph={shot.glyph} color={shot.color} size={size} /><AppIcon kind="file" glyph="folder" color={5} size={size} /><AppIcon kind="file" glyph={shot.glyph} color={shot.color} size={size} /><AppIcon kind="app" glyph={shot.glyph} color={shot.color} size={size} /></span>;
  return (
    <div className={cx("ft-cand", design === PICK && "is-pick")}>
      <strong>{a.name}{design === PICK && <Badge tone="accent" icon="star">Recommended</Badge>}</strong>
      <small>{a.why}</small>
      <div className="ft-sizes">
        <span />{SIZES.map((s) => <code key={s}>{s}</code>)}
        {SHOWN.map((x) => <>{[<span key="n">{x.name}</span>, ...SIZES.map((s) => <FolderIcon key={s} design={design} glyph={x.glyph} color={x.color} size={s} />)]}</>)}
      </div>
      <div className="ft-apart">
        <span><code>Shots · a folder · a shot · the app Shot</code><span className="ft-apart__sizes">{apart(16)}{apart(24)}{apart(48)}</span></span>
      </div>
    </div>
  );
}
function SheetIn() {
  return <div className="ft-page"><div className="ft-cands">{DESIGNS.map((d) => <Cand key={d} design={d} />)}</div></div>;
}
/** The four candidates at every size the app uses, in Sun and in Set. */
export const Sheet = both(SheetIn);

const label = (x: Def, size: number, design: Design) => <span key={x.id} className="ft-set__one"><FolderIcon design={design} glyph={x.glyph} color={x.color} size={size} /><small>{x.name}</small></span>;
function SetIn() {
  const [design] = useDesign();
  const all = [...TOP, FLOWS, ...BREAKDOWN, DESKTOP, SETTINGS];
  const strip = (list: Def[], size: number) => <div className="ft-set">{list.map((x) => label(x, size, design))}</div>;
  return (
    <div className="ft-page">
      <Switches />
      <h4>At the top of a project · 48</h4>{strip([...TOP, FLOWS], 48)}
      <h4>Breakdown › · 48</h4>{strip(BREAKDOWN, 48)}
      <h4>The fixed folders there are today, in the same shape · a folder of one’s own</h4>
      <div className="ft-set">{[DESKTOP, SETTINGS].map((x) => label(x, 48, design))}<span className="ft-set__one"><OwnIcon size={48} /><small>A folder of one’s own</small></span></div>
      <h4>All of them at 24 and 16</h4>
      <div className="ft-set ft-set--tight">{all.map((x) => <FolderIcon key={x.id} design={design} glyph={x.glyph} color={x.color} size={24} />)}<OwnIcon size={24} /></div>
      <div className="ft-set ft-set--tight">{all.map((x) => <FolderIcon key={x.id} design={design} glyph={x.glyph} color={x.color} size={16} />)}<OwnIcon size={16} /></div>
    </div>
  );
}
/** Every default folder in the design the board is set to. */
export const WholeSet = both(SetIn);
