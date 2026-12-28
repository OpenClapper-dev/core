// A rule for :hover stands inside @media (hover: hover): on a touch screen the browser keeps :hover on what was tapped
// last, so a button would keep its look (docs/design.md, "States"). Checked in every stylesheet that can show there.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOTS = ["packages/design/src", "packages/draw/src", "apps/studio/src", "apps/specimen/src"];
/** The selectors with :hover that stand outside such a block. */
export function bareHovers(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/"[^"]*"|'[^']*'/g, '""'), open = [], out = [];
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "{") {
      const head = text.slice(from, i).trim();
      if (!head.startsWith("@") && head.includes(":hover") && !open.includes(true)) out.push(head);
      open.push(/^@media\b.*\(\s*hover:\s*hover\s*\)/.test(head));
    } else if (text[i] === "}") open.pop();
    else if (text[i] !== ";") continue;
    from = i + 1;
  }
  return out;
}

test("the check tells a bare rule from a wrapped one", () => {
  assert.deepEqual(bareHovers(".a:hover{color:red}@media (hover: hover) { .b:hover { color: red; } } .c{} .d > .e:hover, .f{}"), [".a:hover", ".d > .e:hover, .f"]);
  assert.deepEqual(bareHovers("/* .a:hover {} */ @media (hover:hover){.b:hover{color:red}}"), []);
});
test("hover styles apply only where there is a pointer that hovers", () => {
  const bare = ROOTS.flatMap((root) => {
    const at = fileURLToPath(new URL(`../${root}/`, import.meta.url));
    return readdirSync(at, { recursive: true }).filter((f) => f.endsWith(".css")).flatMap((f) => bareHovers(readFileSync(at + f, "utf8")).map((s) => `${root}/${f}: ${s}`));
  });
  assert.deepEqual(bare, [], "wrap them in @media (hover: hover)");
});
