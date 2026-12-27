// A ratchet on the page's globals (docs/design.md, "Several OS windows"): a Studio window may one day stand in an OS
// window of its own (#567), so shared UI code must use the document and window its element is in (`el.ownerDocument`,
// `viewOf(el)`), not the global ones. What is there today is recorded in page-globals.json; a file may use fewer, never more.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const ROOT = join(import.meta.dirname, "..");
const DIRS = ["packages/design/src", "packages/draw/src", "apps/studio/src/wm"];
const allowed = JSON.parse(readFileSync(join(import.meta.dirname, "page-globals.json"), "utf8"));

/** Bare `document.`, `window.` and `addEventListener(` in a source, comments left out; a property of that name (`x.document.`) is not one. */
export function countGlobals(source) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  return (code.match(/(?<![\w$.])(?:(?:document|window)\s*\??\.|addEventListener\s*\()/g) ?? []).length;
}

const now = {};
for (const dir of DIRS) for (const f of readdirSync(join(ROOT, dir), { recursive: true })) {
  if (!/\.tsx?$/.test(f) || f.endsWith(".test.ts")) continue;
  const n = countGlobals(readFileSync(join(ROOT, dir, f), "utf8"));
  if (n) now[`${dir}/${f.replaceAll("\\", "/")}`] = n;
}

test("the count finds globals, not properties or comments", () => {
  assert.equal(countGlobals('document.body; window.innerWidth; addEventListener("x", f);'), 3);
  assert.equal(countGlobals('el.ownerDocument.body; doc.defaultView.addEventListener("x"); a.window.b; // document.body\n/* window.x */'), 0);
});

test("no file reaches for the global document or window more than it did", () => {
  const more = Object.entries(now).filter(([f, n]) => n > (allowed[f] ?? 0)).map(([f, n]) => `${f}: ${n}, allowed ${allowed[f] ?? 0}`);
  assert.deepEqual(more, [], "use the element's ownerDocument and its defaultView (viewOf in @openclapper/design)");
});

test("the record has no room to grow back into", (t) => {
  // Not a failure: a change may lower a count. Lower the number in page-globals.json with it.
  for (const [f, n] of Object.entries(allowed)) if ((now[f] ?? 0) < n) t.diagnostic(`${f}: now ${now[f] ?? 0}, page-globals.json still allows ${n}`);
});
