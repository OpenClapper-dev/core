// The stencil picker (#553): over the left of the surface, a search over the whole set, the common stencils and the
// ones used last. It opens with the Stencil tool, to place one with the next click, or for a placed stencil, to give it
// another drawing; a choice closes it. The surface puts it into the box around it (`dr-view`).
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Button, Highlight, SearchInput, Spinner, useStepBack, viewOf } from "@openclapper/design";
import { textZoom } from "./measure.ts";
import { StencilArt } from "./ObjectView";
import { COMMON_STENCILS, matchedTag, searchStencils, type Stencil } from "./stencils.ts";
import { loadStencils } from "./stencilSet.ts";
import type { Draw } from "./useDraw";

/** The list's cells: how many in a row, and how high one is (`--cell-h`): the drawing with a name and a tag under it, whose two lines follow a phone's text size. */
const COLS = 5, cellHeight = (doc: Document) => Math.ceil(64 + 26 * (textZoom(doc) - 1));
/** Rows drawn above and below what is in sight. */
const SPARE = 3;

export function StencilPicker({ draw }: { draw: Draw }) {
  return draw.picking ? <Picker draw={draw} /> : null;
}

function Cell({ s, query = "", onPick }: { s: Stencil; query?: string; onPick: (s: Stencil) => void }) {
  const tag = query ? matchedTag(s, query) : null;
  return (
    <button type="button" className="dr-cell" data-stencil={s.name} title={s.name} onClick={() => onPick(s)}>
      <StencilArt path={s.path} solid={s.solid} size={24} />
      <span className="dr-cell__name"><Highlight text={s.name} query={query} /></span>
      {tag && <span className="dr-cell__tag"><Highlight text={tag} query={query} /></span>}
    </button>
  );
}

function Picker({ draw }: { draw: Draw }) {
  const [set, setSet] = useState<Stencil[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [top, setTop] = useState(0);
  const [cellH, setCellH] = useState(64);
  const el = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null), all = useRef<HTMLDivElement>(null);
  const load = () => { setFailed(false); loadStencils().then(setSet, () => setFailed(true)); };
  useStepBack(draw.closeStencils);
  useEffect(load, []);
  useEffect(() => setCellH(cellHeight(el.current!.ownerDocument)), []);
  // Ready to be typed in; not by finger, where the keyboard on the screen would cover what can be tapped.
  useEffect(() => { const it = el.current!; (viewOf(it).matchMedia("(pointer: coarse)").matches ? it : it.querySelector("input"))?.focus(); }, []);
  const words = query.trim();
  const found = useMemo(() => (set ? searchStencils(set, words) : []), [set, words]);
  useEffect(() => { body.current?.scrollTo(0, 0); setTop(0); }, [words]);
  const byName = useMemo(() => new Map(set?.map((s) => [s.name, s])), [set]);
  /** Named ones, those the set does not have any more left out. */
  const named = (names: readonly string[]) => names.map((n) => byName.get(n)).filter((s): s is Stencil => !!s);
  const last = named(draw.usedStencils);
  // Only the rows in sight are drawn: the set has thousands.
  const lines = Math.ceil(found.length / COLS), from = top - (all.current?.offsetTop ?? 0), height = body.current?.clientHeight ?? 600;
  const first = Math.max(0, Math.floor(from / cellH) - SPARE), end = Math.min(lines, Math.ceil((from + height) / cellH) + SPARE);
  const cells = (list: readonly Stencil[], part: string) => <div className="dr-cells" data-part={part}>{list.map((s) => <Cell key={s.name} s={s} onPick={draw.pickStencil} />)}</div>;
  return (
    <div ref={el} className="dr-picker" role="dialog" aria-label="Stencils" tabIndex={-1} style={{ "--cell-h": `${cellH}px` }} onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); draw.closeStencils(); } }}>
      <div className="dr-picker__head">
        <SearchInput size="sm" value={query} onChange={setQuery} placeholder="Search stencils" aria-label="Search stencils" />
        <Button size="sm" variant="quiet" icon="close" label="Close" onClick={draw.closeStencils} />
      </div>
      <div ref={body} className="dr-picker__body" onScroll={(e) => setTop(e.currentTarget.scrollTop)}>
        {failed ? <p className="dr-note">The stencils could not be loaded. <Button size="sm" onClick={load}>Try again</Button></p> : !set && <p className="dr-note"><Spinner label="Loading the stencils" /></p>}
        {set && !words && <>
          <div className="dr-picker__title">Film and location</div>
          {cells(named(COMMON_STENCILS), "common")}
          {last.length > 0 && <><div className="dr-picker__title">Used last</div>{cells(last, "last")}</>}
        </>}
        {set && <>
          {found.length > 0 && <div className="dr-picker__title">{words ? `${found.length.toLocaleString("en")} found` : "All stencils"}</div>}
          {!found.length && <p className="dr-note">No stencil matches. Try another English word.</p>}
          <div ref={all} className="dr-cells" data-part="all" style={{ height: `${lines * cellH}px`, paddingTop: `${first * cellH}px` }}>
            {found.slice(first * COLS, end * COLS).map((s) => <Cell key={s.name} s={s} query={words} onPick={draw.pickStencil} />)}
          </div>
        </>}
      </div>
    </div>
  );
}
