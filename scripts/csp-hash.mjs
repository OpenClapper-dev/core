#!/usr/bin/env node
// The CSP of the Studio and the admin board (public/_headers, issue #224) allows the one inline script
// of each index.html (theme before first paint) by its SHA-256. Editing that script changes the hash:
//
//   node scripts/csp-hash.mjs            prints the hash of each app's inline scripts
//   node scripts/csp-hash.mjs --check    after `vite build`: fails when a built index.html has an inline
//                                        script whose hash is not in the built _headers (pnpm build runs it),
//                                        or when the app's code loads from an origin the policy does not name
//
// The second check (#559): every "https://host" in an app's source (and the design system it uses) must be in its
// _headers, so a new outside source (map tiles, an API) cannot ship blocked. Links (href="https://…") and XML
// namespaces navigate or name, they load nothing, and are left out.
//
// The hash covers the script's text exactly as it stands between <script> and </script>.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");
const apps = [
  { name: "studio", html: "apps/studio/index.html", dist: "apps/studio/dist", src: ["apps/studio/src", "packages/design/src", "packages/draw/src"] },
  { name: "admin", html: "apps/admin/ui/index.html", dist: "apps/admin/dist", src: ["apps/admin/ui/src", "packages/design/src"] },
];

const inlineScripts = (html) =>
  [...html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/g)].filter((m) => !/\ssrc=/.test(m[1] ?? "")).map((m) => m[2]);
/** The origins a source tree loads from: "https://host" in its code, not in a link or an XML namespace. */
export function originsIn(text) {
  return [...text.matchAll(/(href=|xmlns(?::\w+)?=)?["'`]https:\/\/([a-zA-Z0-9.-]+)/g)].filter((m) => !m[1]).map((m) => `https://${m[2]}`);
}
const filesIn = (dir) => (!existsSync(dir) ? [] : readdirSync(dir).flatMap((f) => { const x = join(dir, f); return statSync(x).isDirectory() ? filesIn(x) : /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) ? [x] : []; }));
const hash = (text) => `'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`;

// Run as a script only; the tests import originsIn.
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();

function main() {
let failed = false;
for (const app of apps) {
  const htmlPath = join(root, check ? join(app.dist, "index.html") : app.html);
  if (!existsSync(htmlPath)) { console.error(`csp-hash: ${htmlPath} missing (run vite build first)`); failed = true; continue; }
  const hashes = inlineScripts(readFileSync(htmlPath, "utf8")).map(hash);
  if (!check) { console.log(`${app.name}: ${hashes.join(" ") || "(no inline script)"}`); continue; }
  const headers = readFileSync(join(root, app.dist, "_headers"), "utf8");
  for (const h of hashes) {
    if (!headers.includes(h)) {
      console.error(`csp-hash: ${app.name}: inline script ${h} is not allowed by _headers; update script-src (node scripts/csp-hash.mjs)`);
      failed = true;
    }
  }
  const csp = headers.match(/Content-Security-Policy:(.*)/)?.[1] ?? "";
  for (const file of app.src.flatMap((d) => filesIn(join(root, d)))) {
    for (const origin of new Set(originsIn(readFileSync(file, "utf8")))) {
      if (!csp.split(/[\s;]+/).includes(origin)) {
        console.error(`csp-hash: ${app.name}: ${file.slice(root.length + 1)} loads from ${origin}, which its _headers Content-Security-Policy does not allow; add it to the directive that loads it (img-src, connect-src, …)`);
        failed = true;
      }
    }
  }
}
if (failed) process.exit(1);
}
