// Search highlight (#592): four looks for the matched text, each in the places a match shows (a list row, a selected
// row, a card's name, a hit in a property value), Sun beside Set. The marking uses the proposed shared rule: every
// word of the query, accents folded, as the search itself matches. Removed once a look is picked.
import "./match.css";
import type { ComponentChildren } from "preact";
import { AppIcon, type IconName } from "@openclapper/design";
import { defineBoard, useParam } from "../board";

/** As `fold` in packages/model, but one character out per character in, so a range found in the folded text fits the original. */
const foldChar = (c: string) => { const f = c.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); return f === "ß" ? "s" : f[0] ?? c; };
/** Where each word of the query occurs in the text (the proposed `matchRanges`), merged and in order. */
function ranges(text: string, query: string): [number, number][] {
  const t = [...text].map(foldChar).join(""), out: [number, number][] = [];
  for (const w of query.trim().split(/\s+/).filter(Boolean).map((x) => [...x].map(foldChar).join(""))) for (let i = t.indexOf(w); i >= 0; i = t.indexOf(w, i + 1)) out.push([i, i + w.length]);
  out.sort((a, b) => a[0] - b[0]);
  return out.reduce<[number, number][]>((m, r) => { const l = m[m.length - 1]; if (l && r[0] <= l[1]) l[1] = Math.max(l[1], r[1]); else m.push([...r]); return m; }, []);
}
function Mark({ text, q, look }: { text: string; q: string; look: string }) {
  const out: ComponentChildren[] = []; let at = 0;
  for (const [a, b] of ranges(text, q)) { if (a > at) out.push(text.slice(at, a)); out.push(<mark key={a} className={`mt-mark mt-mark--${look}`}>{text.slice(a, b)}</mark>); at = b; }
  out.push(text.slice(at));
  return <>{out}</>;
}

const FILES: [string, IconName, number, string, string | null][] = [
  ["Side entrance, wide", "slate", 1, "Shot", null],
  ["Über der Straße", "slate", 1, "Shot", null],
  ["Stairs, up", "slate", 1, "Shot", "Set: Side wing"],
  ["Hall, night", "slate", 1, "Shot", "Notes: seen from the far side of the yard"],
  ["Side wing", "home", 2, "Set", null],
  ["Riverside mill", "location", 3, "Location", null],
];
const LOOKS: [string, string, string][] = [
  ["amber", "A · Amber ground (today)", "The command palette's look: an amber ground behind the match, dark text."],
  ["under", "B · Accent underline", "The text keeps its colour; a 2 px accent line under the match."],
  ["bold", "C · Bold", "Only the weight changes. The quietest; no colour to clash with a selection."],
  ["tint", "D · Accent tint and bold", "A light accent ground with bold text: one colour family with selection and focus."],
];

function Demo({ look }: { look: string }) {
  const [q, setQ] = useParam("q", "side");
  const half = (theme: "light" | "dark") => (
    <div className="mt-half" data-theme={theme}>
      <div className="mt-list">{FILES.map(([name, glyph, color, type, hit], i) => (
        <div key={name} className={`mt-row${i === 1 || i === 3 ? " is-selected" : ""}`}>
          <AppIcon kind="file" glyph={glyph} color={color} size={20} /><span className="mt-name"><Mark text={name} q={q} look={look} />{hit && ranges(hit, q).length > 0 && <span className="mt-hit"> · <Mark text={hit} q={q} look={look} /></span>}</span><span className="mt-type">{type}</span>
        </div>))}</div>
      <div className="mt-cards">{FILES.slice(0, 3).map(([name, glyph, color]) => <div key={name} className="mt-card"><AppIcon kind="file" glyph={glyph} color={color} size={40} /><span><Mark text={name} q={q} look={look} /></span></div>)}</div>
    </div>
  );
  return (
    <div className="mt-pad">
      <label className="mt-q">Search <input value={q} onInput={(e) => setQ(e.currentTarget.value || null)} /> <small>try "side", "uber str", "st up", "night yard"</small></label>
      <div className="mt-pair">{half("light")}{half("dark")}</div>
    </div>
  );
}

export default defineBoard({
  name: "Search highlight",
  issue: 592,
  rows: [
    {
      heading: "How the matched text is marked",
      note: <>
        <p>One look for every list that is filtered by typing. Each frame is one look in a list (rows two and four are <strong>selected</strong>), with a hit inside a property value after the name ("· Set: Side wing"), and on cards; Sun on the left, Set on the right. The search field is live and shared by all four frames.</p>
        <p>The marking follows the search's own rule: every word of the query is marked wherever it occurs, accents folded. Type <code>uber str</code> to see "Über der Straße" marked in two places; today's highlight would mark nothing there.</p>
      </>,
      frames: LOOKS.map(([id, title]) => ({ id, title, size: { w: 860, h: 420 }, Component: () => <Demo look={id} /> })),
    },
    {
      heading: "To settle",
      note: <ol>
        {LOOKS.map(([id, title, why]) => <li key={id}><strong>{title}:</strong> {why}</li>)}
        <li>Check the pick in a <strong>selected row in Set</strong>: that is where a ground colour most easily turns unreadable.</li>
      </ol>,
    },
  ],
});
