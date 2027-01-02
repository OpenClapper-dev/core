#!/usr/bin/env node
// Gives the app Worker its secret SECOND_FACTOR_KEY, which the keys of people's authenticator apps are encrypted with
// (apps/worker/src/authn/secrets.ts, #544). Run by the Deploy server workflow after the Worker is deployed:
//
//   node scripts/second-factor-key.mjs
//
// With SECOND_FACTOR_KEY in the environment (at least 32 characters) it puts that one. Without, and when the Worker has none
// yet, it makes a random one, which then is in no other place. One that is there is never replaced by a random one: with
// another key the authenticator apps that were set up give no codes any more, and their people need a recovery code or the
// administrator's reset. So anything unclear (the list cannot be read) stops the run.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const NAME = "SECOND_FACTOR_KEY", SHORTEST = 32;
/** What to put: the deployment's own key, a new one (`made`), or nothing. `listed`: what `wrangler secret list` printed. */
export function keyToPut(given, listed, random = () => randomBytes(32).toString("base64url")) {
  if (given) {
    if (given.length < SHORTEST) throw new Error(`${NAME} is shorter than ${SHORTEST} characters; make one with: openssl rand -base64 32`);
    return { key: given, made: false };
  }
  const names = JSON.parse(listed);
  if (!Array.isArray(names) || names.some((s) => typeof s?.name !== "string")) throw new Error("the Worker's secrets could not be read");
  return names.some((s) => s.name === NAME) ? null : { key: random(), made: true };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const cwd = join(dirname(fileURLToPath(import.meta.url)), "..", "apps", "worker");
  const wrangler = (args, input) => execFileSync("npx", ["wrangler", "secret", ...args, "--config", "wrangler.deploy.jsonc"], { cwd, encoding: "utf8", input, stdio: [input === undefined ? "ignore" : "pipe", "pipe", "inherit"] });
  try {
    const given = process.env[NAME], put = keyToPut(given, given ? "" : wrangler(["list", "--format", "json"]));
    if (!put) console.log("second-factor-key: the Worker has one, it stays");
    else {
      wrangler(["put", NAME], put.key);
      console.log(put.made ? "second-factor-key: made one; it is in the Worker alone (docs/self-hosting.md, \"The second factor\")" : "second-factor-key: set to the deployment's own");
    }
  } catch (e) { console.error(`second-factor-key: ${e.message}`); process.exit(1); }
}
