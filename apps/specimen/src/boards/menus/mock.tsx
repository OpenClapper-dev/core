// Stand-ins for the middle of each window: enough to see what a menu entry changes. The real editors need the Studio's store.
import { AppIcon, cx, FileCard, FileGrid, Highlight, List, ListRow, type IconName } from "@openclapper/design";
import { matchesSearch } from "@openclapper/model";
import { typeLabel, typeLook } from "../fixtures/looks";

const ROWS: [string, string][] = [["Pier at night", "collection"], ["Shot 001 · arrival", "shot"], ["Night pier", "set"], ["Old harbour, pier 4", "location"], ["Ferry ramp", "sketch"], ["First cut", "timeline"]];
const slate = (type: string, size: number) => <AppIcon kind="file" glyph={typeLook(type).studio} color={typeLook(type).color} size={size} />;

export function FilesMock({ view, q }: { view: string; q: string }) {
  const rows = ROWS.filter(([name]) => matchesSearch(q, [name]));
  if (view === "cards") return <FileGrid className="mn-pad">{rows.map(([name, type], i) => <FileCard key={name} name={name} query={q} meta={typeLabel(type)} art={slate(type, 48)} selected={i === 1} />)}</FileGrid>;
  if (view === "lanes" || view === "map") return <div className="mn-fill">{view === "lanes" ? "Lanes: the files by a property" : "The map"}</div>;
  return <List className="mn-list">{rows.map(([name, type], i) => <ListRow key={name} size="lg" leading={slate(type, 24)} meta={typeLabel(type)} selected={i === 1}><Highlight text={name} query={q} /></ListRow>)}</List>;
}

/** A night pier, painted: what stands for the photo. */
const Picture = () => (
  <svg className="mn-photo__pic" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="400" height="300" fill="#0b1626" /><rect y="170" width="400" height="130" fill="#08101c" />
    <circle cx="300" cy="70" r="22" fill="#f1e7c4" /><path d="M0 170h400" stroke="#2a3d5c" stroke-width="2" />
    <path d="M40 300l120 -130h60l-40 130z" fill="#1c2b44" /><path d="M150 170v-70M205 170v-70" stroke="#33486b" stroke-width="5" /><circle cx="150" cy="96" r="7" fill="#ffd27a" /><circle cx="205" cy="96" r="7" fill="#ffd27a" />
  </svg>
);
export function PhotoMock({ framing, shown }: { framing: boolean; shown: string }) {
  return (
    <div className="mn-photo">
      <div className="mn-photo__box"><Picture />
        {framing && <><i className={cx("mn-frame", `mn-frame--${shown}`)} style={{ inset: "14% 8% 20% 10%" }}><b>Alexa 35 · 32 mm</b></i><i className="mn-frame mn-frame--outline mn-frame--b" style={{ inset: "30% 26% 30% 30%" }}><b>FX3 · 35 mm</b></i></>}
      </div>
    </div>
  );
}

const CLIPS: [track: number, left: number, width: number, label: string, tone: number][] = [[0, 2, 22, "Title", 7], [1, 2, 18, "Pier, wide", 4], [1, 21, 16, "Pier, lamp", 4], [1, 38, 24, "Shot 001", 1], [2, 21, 30, "Ferry ramp", 7], [1, 63, 14, "", 0]];
export function TimelineMock({ part, stage }: { part: "stage" | "tracks"; stage?: string }) {
  if (part === "tracks") return (
    <div className="mn-tracks">
      {[0, 1, 2].map((t) => <div key={t} className="mn-track">{CLIPS.filter((c) => c[0] === t).map(([, l, w, label, tone]) => <i key={l} className={cx("mn-clip", !label && "mn-clip--hole")} style={{ left: `${l}%`, width: `${w}%`, "--c": `var(--app-${tone})` }}>{label || "Placeholder"}</i>)}</div>)}
      <b className="mn-playhead" style={{ left: "30%" }} />
    </div>
  );
  return (
    <div className="mn-stages">
      {stage !== "master" && <figure><div className="mn-viewer"><Picture /></div><figcaption>Source · Pier, lamp</figcaption></figure>}
      {stage !== "source" && <figure><div className="mn-viewer"><Picture /><span className="mn-viewer__title">NIGHT FERRY</span></div><figcaption>Master · 0:12.4</figcaption></figure>}
    </div>
  );
}

const PAGE: [kind: string, text: string][] = [
  ["scene", "2   INT. FERRY – NIGHT"], ["action", "The car deck is empty but for a grey van. MARA walks along the rail, counting the lamps."],
  ["character", "MARA"], ["dialogue", "Four. There were five when we left the harbour."], ["action", "A lamp above her flickers and goes out."],
  ["character", "JONAS (O.S.)"], ["dialogue", "Then stop counting."], ["transition", "CUT TO:"],
];
export function ScriptMock({ paper, q }: { paper: string; q: string }) {
  return (
    <div className="mn-desk">
      {/* White always: the paper keeps the light theme whatever the Studio wears. */}
      <div className="mn-paper" data-theme={paper === "white" ? "light" : undefined}>{PAGE.map(([kind, text], i) => <p key={i} className={`mn-el mn-el--${kind}`}><Highlight text={text} query={q} /></p>)}</div>
    </div>
  );
}

const LANES: [name: string, glyph: IconName, tone: number, keys: number[]][] = [["Key light", "light-fixture", 2, [4, 22, 40, 78]], ["Head lights", "light-fixture", 1, [10, 30, 34, 60]], ["Tail light", "light-fixture", 8, [10, 52, 70]], ["Camera A", "camera", 5, [18, 64]]];
export function FlowMock({ stage, graph, fill }: { stage: boolean; graph: boolean; fill: boolean }) {
  return (
    <div className="mn-flow">
      {stage && <div className="mn-flow__stage"><span style={{ left: "22%", top: "40%", "--c": "var(--app-2)" }} /><span style={{ left: "52%", top: "58%", "--c": "var(--app-1)" }} /><span style={{ left: "70%", top: "34%", "--c": "var(--app-8)" }} /></div>}
      <div className="mn-lanes">
        {LANES.map(([name, glyph, tone, keys]) => (
          <div key={name} className="mn-lane" style={{ "--c": `var(--app-${tone})` }}>
            <span className="mn-lane__name"><AppIcon kind="file" glyph={glyph} color={tone} size={16} />{name}</span>
            <div className={cx("mn-lane__run", fill && "is-filled")}>
              {graph && <svg viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true"><polyline points={keys.map((k, i) => `${k},${i % 2 ? 4 : 16}`).join(" ")} fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke" /></svg>}
              {keys.map((k) => <i key={k} style={{ left: `${k}%` }} />)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
