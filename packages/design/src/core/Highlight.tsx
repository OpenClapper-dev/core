import { matchRanges } from "@openclapper/model";
import type { ComponentChildren } from "preact";

/**
 * A text with what a search found in it marked, by the rule the search matches with (`matchesSearch`): every word of
 * the query, accents folded. Every list filtered by typing draws its names with it (docs/design.md, "Search").
 * The look is `.oc-match`; `data-match="amber"` on an ancestor (the page's root) switches it to the amber ground.
 */
export function Highlight({ text, query }: { text: string; query: string }) {
  const found = matchRanges(text, query);
  if (!found.length) return <>{text}</>;
  const out: ComponentChildren[] = [];
  let at = 0;
  for (const [a, b] of found) {
    if (a > at) out.push(text.slice(at, a));
    out.push(<mark key={a} className="oc-match">{text.slice(a, b)}</mark>);
    at = b;
  }
  if (at < text.length) out.push(text.slice(at));
  // One element around the pieces: in a flex or grid parent they would otherwise become items of their own.
  return <span>{out}</span>;
}
