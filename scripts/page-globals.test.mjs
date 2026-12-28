// No page globals (docs/design.md, "Several OS windows"): a Studio window may stand in another OS window (#567), so UI
// code uses the document and window its element is in (`el.ownerDocument`, `viewOf(el)`, `useView()`), and what belongs to
// the Studio's own page names it (`main`, apps/studio/src/pages.ts). An exception is recorded in page-globals.json, by count.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const ROOT = join(import.meta.dirname, "..");
const DIRS = ["packages/design/src", "packages/draw/src", "apps/studio/src"];
const allowed = JSON.parse(readFileSync(join(import.meta.dirname, "page-globals.json"), "utf8"));

/**
 * What of a source belongs to one OS window only, comments left out: bare `document.`, `window.`, `addEventListener(`,
 * the window's size, styles and media queries, an observer of the global page (it hears nothing of another window), the
 * clipboard, and `instanceof` with a class of the page (an element or event of another window is of another class). A
 * property of that name (`x.document.`) is not one. `requestAnimationFrame` is not counted: pages.ts sees to it.
 */
export function countGlobals(source) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const own = /(?<![\w$."'])(?:(?:document|window)\s*\??\.(?=\w)|(?:addEventListener|getComputedStyle|matchMedia)\s*\(|(?:innerWidth|innerHeight|devicePixelRatio)\b(?!\s*:)|new (?:Resize|Intersection)Observer\b|navigator\s*\??\.\s*clipboard)|\binstanceof (?:HTML\w*|SVG\w*|Element|Node|\w*Event|Document|Window)\b/g;
  return (code.match(own) ?? []).length;
}

const now = {};
for (const dir of DIRS) for (const f of readdirSync(join(ROOT, dir), { recursive: true })) {
  if (!/\.tsx?$/.test(f) || f.endsWith(".test.ts")) continue;
  const n = countGlobals(readFileSync(join(ROOT, dir, f), "utf8"));
  if (n) now[`${dir}/${f.replaceAll("\\", "/")}`] = n;
}

test("the count finds globals, not properties or comments", () => {
  assert.equal(countGlobals('document.body; window.innerWidth; addEventListener("x", f);'), 3);
  assert.equal(countGlobals('new ResizeObserver(f); x instanceof HTMLElement; getComputedStyle(el); innerHeight - 4; navigator.clipboard.writeText(t)'), 5);
  assert.equal(countGlobals('new view.ResizeObserver(f); view.getComputedStyle(el); view.innerHeight; x instanceof Error; requestAnimationFrame(f); "Close the window. Then"'), 0);
  assert.equal(countGlobals('el.ownerDocument.body; doc.defaultView.addEventListener("x"); a.window.b; // document.body\n/* window.x */'), 0);
});

test("no file reaches for the global document or window more than it did", () => {
  const more = Object.entries(now).filter(([f, n]) => n > (allowed[f] ?? 0)).map(([f, n]) => `${f}: ${n}, allowed ${allowed[f] ?? 0}`);
  assert.deepEqual(more, [], "use the window the element is in (viewOf, useView in @openclapper/design) or name the Studio's own page (main, pages.ts)");
});

test("the record has no room to grow back into", () => {
  const less = Object.entries(allowed).filter(([f, n]) => (now[f] ?? 0) < n).map(([f, n]) => `${f}: now ${now[f] ?? 0}, page-globals.json still allows ${n}`);
  assert.deepEqual(less, [], "lower the number in page-globals.json");
});
