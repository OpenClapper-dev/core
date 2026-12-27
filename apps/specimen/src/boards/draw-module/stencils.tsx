// The stencil picker (#553): a search over Tabler's outline set (without its brand logos), fetched only when the picker opens, with the
// ones used last and a row of common film and location stencils on top. The set is tabler-outline.json, a data file
// of this board (tabler-build.mjs writes it); the design system's own film glyphs are put in front of it.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Button, Highlight, SearchInput, Spinner } from "@openclapper/design";
import { GLYPHS } from "@openclapper/design/glyphs";
import { matchesSearch, matchingValue } from "@openclapper/model";
import { StencilArt } from "./objects";
import setUrl from "./tabler-outline.json?url";

export interface Stencil { name: string; art: string }
/** One stencil of the set: its name, Tabler's category, its tags and its drawing. */
type Row = [name: string, category: string, tags: string, art: string];
interface StencilSet { version: string; icons: Row[]; ms: number }

/** The row on top: what a scene on location is planned with. Which ones is the owner's to say. */
const COMMON = ["slate", "camera", "light-fixture", "video", "microphone", "user", "users", "walk", "car", "truck", "bike", "tree", "home", "building", "door", "window", "armchair", "lamp", "traffic-lights", "tent"];
/** The film glyphs drawn in-house that are stencils too (the others are tools of the interface). */
const OWN = ["slate", "light-fixture", "camera-layout", "framing", "sensor-size", "focal-reducer", "zebra", "anamorphic"] as const;
const COLS = 5, CELL_H = 62;

/** How well a stencil's name answers the words typed: the name itself, then its parts, then anywhere in it, then only its tags. */
function rank(name: string, words: string[]): number {
  if (name === words.join("-")) return 0;
  const parts = name.split("-");
  if (words.every((w) => parts.includes(w))) return 1;
  return words.every((w) => name.includes(w)) ? 2 : 3;
}

let loaded: Promise<StencilSet> | null = null;
/** The set, fetched once. The film glyphs drawn in-house come first: Tabler has no slate. */
const loadSet = (): Promise<StencilSet> => (loaded ??= (async () => {
  const t0 = performance.now(), set = (await (await fetch(setUrl)).json()) as { version: string; icons: Row[] };
  const theirs = new Set(set.icons.map((r) => r[0]));
  const own = OWN.filter((name) => !theirs.has(name)).map((name): Row => [name, "OpenClapper", "film", GLYPHS[name][1]]);
  return { version: set.version, icons: [...set.icons, ...own].sort((a, b) => (a[0] < b[0] ? -1 : 1)), ms: performance.now() - t0 };
})());

function Cell({ row, query, onPick }: { row: Row; query: string; onPick: (s: Stencil) => void }) {
  const tag = query ? matchingValue(query, row[0], row[2].split(" ").map((text) => ({ text }))) : null;
  return (
    <button type="button" className="dm-cell" data-stencil={row[0]} title={row[0]} onClick={() => onPick({ name: row[0], art: row[3] })}>
      <StencilArt art={row[3]} stroke={1.75} />
      <span className="dm-cell__name"><Highlight text={row[0]} query={query} /></span>
      {tag && <span className="dm-cell__tag"><Highlight text={tag.text} query={query} /></span>}
    </button>
  );
}

export function StencilPicker({ recent, onPick, onClose }: { recent: Stencil[]; onPick: (s: Stencil) => void; onClose: () => void }) {
  const [set, setSet] = useState<StencilSet | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [top, setTop] = useState(0);
  const scroller = useRef<HTMLDivElement>(null), grid = useRef<HTMLDivElement>(null);
  useEffect(() => { let on = true; loadSet().then((s) => { if (on) setSet(s); }, () => { loaded = null; if (on) setFailed(true); }); return () => { on = false; }; }, []);
  useEffect(() => { scroller.current?.closest(".dm-picker")?.querySelector("input")?.focus(); }, []);
  const found = useMemo(() => {
    if (!set) return { rows: [] as Row[], ms: 0 };
    const t0 = performance.now(), words = query.trim().toLowerCase().split(/\s+/);
    // What the shared search rule finds, the best names first; the set is in the order of the alphabet, and stays so within a rank.
    const rows = query.trim() ? set.icons.filter((r) => matchesSearch(query, [r[0], r[2]])).map((r) => [rank(r[0], words), r] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]) : set.icons;
    return { rows, ms: performance.now() - t0 };
  }, [set, query]);
  useEffect(() => { scroller.current?.scrollTo(0, 0); setTop(0); }, [query]);
  const byName = useMemo(() => new Map(set?.icons.map((r) => [r[0], r])), [set]);
  const common = COMMON.map((n) => byName.get(n)).filter((r): r is Row => !!r);
  // Only the rows in sight are drawn: the set has thousands.
  const lines = Math.ceil(found.rows.length / COLS), h = scroller.current?.clientHeight ?? 600, off = grid.current?.offsetTop ?? 0;
  const first = Math.max(0, Math.floor((top - off) / CELL_H) - 3), last = Math.min(lines, Math.ceil((top - off + h) / CELL_H) + 3);
  return (
    <div className="dm-picker" role="dialog" aria-label="Stencils" onPointerDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}>
      <div className="dm-picker__head">
        <SearchInput size="sm" value={query} onChange={setQuery} placeholder="Search stencils" aria-label="Search stencils" />
        <Button size="sm" variant="quiet" icon="close" label="Close" onClick={onClose} />
      </div>
      <div ref={scroller} className="dm-picker__body" onScroll={(e) => setTop(e.currentTarget.scrollTop)}>
        {failed && <p className="dm-empty">The stencils could not be loaded. Close the picker and open it again.</p>}
        {!set && !failed && <p className="dm-empty"><Spinner label="Loading the stencils" /></p>}
        {set && !query.trim() && recent.length > 0 && <>
          <div className="dm-picker__title">Used last</div>
          <div className="dm-cells" data-part="recent">{recent.map((s) => { const r = byName.get(s.name); return r && <Cell key={r[0]} row={r} query="" onPick={onPick} />; })}</div>
        </>}
        {set && !query.trim() && <>
          <div className="dm-picker__title">Film and location</div>
          <div className="dm-cells" data-part="common">{common.map((r) => <Cell key={r[0]} row={r} query="" onPick={onPick} />)}</div>
        </>}
        {set && <>
          <div className="dm-picker__title">{query.trim() ? `${found.rows.length.toLocaleString("en")} found` : "All stencils"}</div>
          {query.trim() && !found.rows.length && <p className="dm-empty">No stencil is called that. Try another word, in English.</p>}
          <div ref={grid} className="dm-cells" data-part="all" style={{ height: lines * CELL_H, paddingTop: first * CELL_H, boxSizing: "border-box" }}>
            {found.rows.slice(first * COLS, last * COLS).map((r) => <Cell key={r[0]} row={r} query={query.trim()} onPick={onPick} />)}
          </div>
        </>}
      </div>
      {/* Measured here for the decision, not part of the picker. */}
      {set && <div className="dm-picker__meter">{set.icons.length.toLocaleString("en")} stencils · Tabler {set.version} · loaded in {Math.round(set.ms)} ms · searched in {found.ms.toFixed(1)} ms</div>}
    </div>
  );
}
