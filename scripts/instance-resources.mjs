// What a deployment's settings name in its Cloudflare account: the D1 database and the R2 bucket. Shared
// by scripts/deploy-config.mjs, which only finds them, and scripts/bootstrap-instance.mjs, which creates
// what is missing. A deploy never creates: with a wrong name it would bind the Workers to a new, empty
// database or bucket and the run would be green.
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** The id of the instance's database among the account's (`wrangler d1 list --json`); throws with what to do when it is not there. */
export function resolveDatabase(databases, { id, name }) {
  if (id) {
    const pinned = databases.find((d) => d.uuid === id);
    if (!pinned) throw new Error(`D1_DATABASE_ID ${id} is no database of this account`);
    if (pinned.name !== name) throw new Error(`D1_DATABASE_ID ${id} is the database ${pinned.name}, but D1_DATABASE_NAME is ${name}`);
    return id;
  }
  const found = databases.find((d) => d.name === name);
  if (!found) throw new Error(`there is no D1 database ${name} in this account: run Bootstrap instance once (docs/self-hosting.md), or correct D1_DATABASE_NAME`);
  return found.uuid;
}

/** Whether the account has the bucket, from the text of `wrangler r2 bucket list`. */
export function hasBucket(listing, bucket) {
  return listing.split("\n").some((l) => /^\s*name:\s+(\S+)\s*$/.exec(l)?.[1] === bucket);
}

/** wrangler in apps/worker, with the account of the settings; returns what it printed. */
export function wranglerFor(accountId) {
  return (...args) => execFileSync("npx", ["wrangler", ...args], { cwd: join(root, "apps/worker"), env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: accountId }, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
}
export const listDatabases = (wrangler) => JSON.parse(wrangler("d1", "list", "--json"));
export const listBuckets = (wrangler) => wrangler("r2", "bucket", "list");
