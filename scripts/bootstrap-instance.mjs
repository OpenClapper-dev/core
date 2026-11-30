#!/usr/bin/env node
// Creates what an instance needs in its Cloudflare account before its first deploy: the D1 database and
// the R2 bucket named by its settings. Run once per instance (the Bootstrap instance workflow), and
// again after a database or bucket was deleted on purpose. What is there already is left alone, so a
// second run changes nothing; nothing is ever deleted or emptied here.
//
//   node scripts/bootstrap-instance.mjs
//
// Settings from the environment only, the names of scripts/deploy-config.mjs:
//   CLOUDFLARE_ACCOUNT_ID   required (and CLOUDFLARE_API_TOKEN for wrangler)
//   D1_DATABASE_NAME        default openclapper-db
//   D1_LOCATION             optional location hint for a database it creates (weur, enam…)
//   R2_BUCKET               default openclapper-media
import { writeFileSync } from "node:fs";
import { hasBucket, listBuckets, listDatabases, wranglerFor } from "./instance-resources.mjs";

// GitHub passes an unset variable as "", so empty means unset (as in deploy-config.mjs).
const env = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ""));
const fail = (msg) => { console.error(`bootstrap-instance: ${msg}`); process.exit(1); };
const accountId = env.CLOUDFLARE_ACCOUNT_ID ?? fail("CLOUDFLARE_ACCOUNT_ID is not set");
const dbName = env.D1_DATABASE_NAME ?? "openclapper-db";
const bucket = env.R2_BUCKET ?? "openclapper-media";
const wrangler = wranglerFor(accountId);
const done = [];

let db = listDatabases(wrangler).find((d) => d.name === dbName);
if (db) done.push(`D1 database \`${dbName}\`: found (${db.uuid}), left as it is`);
else {
  wrangler("d1", "create", dbName, ...(env.D1_LOCATION ? ["--location", env.D1_LOCATION] : []));
  db = listDatabases(wrangler).find((d) => d.name === dbName) ?? fail(`created ${dbName} but the account does not list it`);
  done.push(`D1 database \`${dbName}\`: created (${db.uuid})${env.D1_LOCATION ? ` in ${env.D1_LOCATION}` : ""}, empty until the first deploy applies the migrations`);
}

if (hasBucket(listBuckets(wrangler), bucket)) done.push(`R2 bucket \`${bucket}\`: found, left as it is`);
else {
  wrangler("r2", "bucket", "create", bucket);
  done.push(`R2 bucket \`${bucket}\`: created`);
}

const report = [
  ...done.map((l) => `- ${l}`),
  "",
  "By hand, as far as not done yet (docs/self-hosting.md):",
  "- Run Deploy server: it applies the migrations and deploys both Workers.",
  "- The admin plane's Access application; then set ACCESS_TEAM_DOMAIN and ADMIN_ACCESS_AUD and deploy again.",
  "- The first account, in the admin plane.",
  "- For a production instance: pin the database's id above as the D1_DATABASE_ID variable.",
  "- For copies of another instance (Clone instance): the R2 tokens and SOURCE_ settings.",
].join("\n");
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`, { flag: "a" });
