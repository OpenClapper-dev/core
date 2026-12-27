// Writes tabler-outline.json, the stencil picker's set for the draw-module board (#553): every icon of Tabler's
// outline set but the brand logos, with its category, its tags and its drawing. Not a dependency: run it once against an unpacked
// @tabler/icons package of the version the design system's glyphs come from (TABLER_VERSION in
// packages/design/src/core/glyphs.ts; MIT, the licence is in packages/design/assets/icons/LICENSE-tabler.txt):
//   curl -sSfLO https://registry.npmjs.org/@tabler/icons/-/icons-3.51.0.tgz && tar xzf icons-3.51.0.tgz
//   node apps/specimen/src/boards/draw-module/tabler-build.mjs <path to>/package
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const pkg = process.argv[2];
if (!pkg) { console.error("usage: node tabler-build.mjs <unpacked @tabler/icons package>"); process.exit(1); }
const read = (f) => JSON.parse(readFileSync(join(pkg, f), "utf8"));
const meta = read("icons.json"), nodes = read("tabler-nodes-outline.json"), { version } = read("package.json");
const esc = (v) => String(v).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
// Tabler's brand logos are left out (decided on the board): they are no stencils for a location.
const icons = Object.keys(nodes).sort().filter((name) => meta[name]?.category !== "Brand").map((name) => [
  name,
  meta[name]?.category ?? "",
  (meta[name]?.tags ?? []).map(String).filter((t) => t !== name).join(" "),
  nodes[name].map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${esc(v)}"`).join(" ")}/>`).join(""),
]);
const out = join(fileURLToPath(new URL(".", import.meta.url)), "tabler-outline.json");
writeFileSync(out, JSON.stringify({ version, icons }));
console.log(`${icons.length} icons of Tabler ${version} → ${out}`);
