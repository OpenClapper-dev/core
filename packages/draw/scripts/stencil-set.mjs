// Writes src/stencil-set.json, the set the stencil picker offers (#553): Tabler's outline icons without its brand logos,
// and the film glyphs drawn in-house, each with its tags and its drawing as path data. Not a dependency: run it against
// an unpacked @tabler/icons package of the version the design system's glyphs come from (docs/development.md, "The stencils").
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { GLYPHS, glyphPaths, TABLER_VERSION } from "@openclapper/design/glyphs";

const pkg = process.argv[2];
if (!pkg) { console.error("usage: node packages/draw/scripts/stencil-set.mjs <unpacked @tabler/icons package>"); process.exit(1); }
const read = (f) => JSON.parse(readFileSync(join(pkg, f), "utf8"));
const meta = read("icons.json"), nodes = read("tabler-nodes-outline.json"), { version } = read("package.json");
if (version !== TABLER_VERSION) { console.error(`the design system's glyphs are from Tabler ${TABLER_VERSION}, this package is ${version}`); process.exit(1); }

const row = (name, tags, markup) => { const { path, solid } = glyphPaths(markup); return solid ? [name, tags, path, solid] : [name, tags, path]; };
const markup = (node, name) => node.map(([tag, attrs]) => {
  if (tag !== "path" || !attrs.d.startsWith("M")) throw new Error(`${name}: a drawing is paths that start with M`);
  return `<path ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(" ")}/>`;
}).join("");
const theirs = Object.keys(nodes).filter((name) => meta[name]?.category !== "Brand")
  .map((name) => row(name, (meta[name]?.tags ?? []).map(String).filter((t) => t !== name).join(" "), markup(nodes[name], name)));
// The in-house glyphs that are stencils too; the others are tools of the interface.
const ours = ["slate", "light-fixture", "camera-layout", "framing", "sensor-size", "focal-reducer", "zebra", "anamorphic"].map((name) => row(name, "film", GLYPHS[name][1]));
const taken = new Set(theirs.map((r) => r[0]));
for (const [name] of ours) if (taken.has(name)) throw new Error(`Tabler has a "${name}" of its own now`);

const stencils = [...theirs, ...ours].sort((a, b) => (a[0] < b[0] ? -1 : 1));
const out = fileURLToPath(new URL("../src/stencil-set.json", import.meta.url));
writeFileSync(out, `${JSON.stringify({ tabler: version, stencils })}\n`);
console.log(`${stencils.length} stencils (Tabler ${version}) → ${out}`);
