#!/usr/bin/env node
// Writes the deploy configs of both Workers (apps/worker and apps/admin wrangler.deploy.jsonc,
// gitignored) from the tracked local-dev configs plus one deployment's settings. The tracked configs
// name no Cloudflare account, database or Access app, so the same repository deploys anywhere.
//
//   node scripts/deploy-config.mjs
//
// It finds the instance's D1 database and R2 bucket in the account and stops when one is missing: it
// never creates them. A deploy that created what it cannot find would turn a wrong name into a new,
// empty instance. Creating is scripts/bootstrap-instance.mjs, once per instance.
//
// Settings come from the environment only, never from a file: a deployment sets them as GitHub
// variables and secrets (the Deploy server workflow exports them), or exports the same names itself
// (docs/self-hosting.md). An empty variable counts as unset.
//   CLOUDFLARE_ACCOUNT_ID   required
//   D1_DATABASE_NAME        default openclapper-db; the database is found by this name
//   D1_DATABASE_ID          optional: pins the database; it must then be the one of that name
//   R2_BUCKET               default openclapper-media
//   APP_WORKER_NAME         default openclapper-api
//   ADMIN_WORKER_NAME       default openclapper-admin
//   APP_DOMAIN              optional: a custom domain for the app Worker (a zone in the same account)
//   ADMIN_DOMAIN            optional: a custom domain for the admin plane
//   ACCESS_TEAM_DOMAIN      your Zero Trust team domain (the admin plane needs it)
//   ADMIN_ACCESS_AUD        the admin Access application's AUD; without it the admin plane refuses every request
//   PBKDF2_ITERATIONS       optional, see docs/known-issues.md
//   AUTH_PROVIDER           optional: a module to use instead of the first-party sign-in (the auth seam)
//   INSTANCE_LABEL          optional: a name such as "staging", shown by the Studio and the admin board so a
//                           second instance is never mistaken for production; empty for production
//   APP_URL                 the app's address, for the links of mails (the phone builds use it too); default https://<APP_DOMAIN>
//   MAIL_FROM               optional: the sender of mails, "Name <address>", of a domain verified at Resend
//   RESEND_API_KEY          optional secret: without both the installation sends no mail, so no registration and no
//                           "Forgot password?" (docs/self-hosting.md, "Mail")
//   TURNSTILE_SITE_KEY      optional, with the secret TURNSTILE_SECRET: Cloudflare Turnstile on the public forms
//   SECOND_FACTOR_KEY       optional secret: what the keys of authenticator apps are encrypted with; the workflow makes one when the
//                           Worker has none (scripts/second-factor-key.mjs)
//   ANDROID_PACKAGE         optional, with ANDROID_CERT_SHA256: the phone app's package and the SHA-256 fingerprints of the
//                           certificates that sign it, several separated by commas, for passkeys in the phone app
//   PRIVACY_URL             optional: where the sign-up form's link "Privacy" leads
//                           These secrets are only looked at here (set or not); the workflow puts them, like the next one.
//   CF_ANALYTICS_TOKEN      optional secret, set with `wrangler secret put` after the deploy (the workflow does); the
//                           admin config only gets CLOUDFLARE_ACCOUNT_ID, APP_WORKER_NAME and R2_BUCKET as vars for it
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { hasBucket, listBuckets, listDatabases, resolveDatabase, wranglerFor } from "./instance-resources.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// GitHub passes an unset variable as "", so empty means unset.
const env = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ""));
const setting = (k, fallback) => env[k] ?? fallback;
const fail = (msg) => { console.error(`deploy-config: ${msg}`); process.exit(1); };

/** JSON with // and /* comments (wrangler.jsonc); strings are kept as they are. */
function parseJsonc(text) {
  let out = "", i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '"') { let j = i + 1; while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1; out += text.slice(i, j + 1); i = j + 1; }
    else if (text.startsWith("//", i)) i = text.indexOf("\n", i) === -1 ? text.length : text.indexOf("\n", i);
    else if (text.startsWith("/*", i)) i = text.indexOf("*/", i) + 2;
    else { out += c; i++; }
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
}

const accountId = setting("CLOUDFLARE_ACCOUNT_ID") ?? fail("CLOUDFLARE_ACCOUNT_ID is not set");
const dbName = setting("D1_DATABASE_NAME", "openclapper-db");
const bucket = setting("R2_BUCKET", "openclapper-media");
const wrangler = wranglerFor(accountId);

let dbId;
try { dbId = resolveDatabase(listDatabases(wrangler), { id: setting("D1_DATABASE_ID"), name: dbName }); } catch (e) { fail(e.message); }
if (!hasBucket(listBuckets(wrangler), bucket)) fail(`there is no R2 bucket ${bucket} in this account: run Bootstrap instance once (docs/self-hosting.md), or correct R2_BUCKET`);
console.log(`deploy-config: D1 database ${dbName} (${dbId}), R2 bucket ${bucket}`);

let commit = "unknown";
try { commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, encoding: "utf8" }).trim(); } catch { /* not a git checkout */ }

function write(app, edit) {
  const dir = join(root, "apps", app);
  const cfg = parseJsonc(readFileSync(join(dir, "wrangler.jsonc"), "utf8"));
  cfg.account_id = accountId;
  cfg.d1_databases = cfg.d1_databases.map((d) => ({ ...d, database_name: dbName, database_id: dbId }));
  cfg.r2_buckets = cfg.r2_buckets.map((b) => ({ ...b, bucket_name: bucket }));
  cfg.vars = { ...cfg.vars, INSTANCE_LABEL: setting("INSTANCE_LABEL", ""), ...(env.PBKDF2_ITERATIONS ? { PBKDF2_ITERATIONS: env.PBKDF2_ITERATIONS } : {}) };
  // Always written, also empty: the tracked config names this machine, where mails are logged instead of sent.
  cfg.vars.APP_URL = setting("APP_URL", env.APP_DOMAIN ? `https://${env.APP_DOMAIN}` : "");
  // Only with its secret, so that what is missing is off and the admin board says so.
  cfg.vars.MAIL_FROM = env.RESEND_API_KEY ? setting("MAIL_FROM", "") : "";
  cfg.vars.TURNSTILE_SITE_KEY = env.TURNSTILE_SECRET ? setting("TURNSTILE_SITE_KEY", "") : "";
  // The app Worker serves the association file from them, the admin board shows whether they are set.
  cfg.vars.ANDROID_PACKAGE = setting("ANDROID_PACKAGE", "");
  cfg.vars.ANDROID_CERT_SHA256 = setting("ANDROID_CERT_SHA256", "");
  // The commit this deploy runs (BUILD in packages/service-kit), so a running Worker can say which one.
  cfg.define = { ...cfg.define, __OPENCLAPPER_COMMIT__: JSON.stringify(commit) };
  edit(cfg, dir);
  const out = join(dir, "wrangler.deploy.jsonc");
  writeFileSync(out, `// Generated by scripts/deploy-config.mjs from wrangler.jsonc; do not edit, do not commit.\n${JSON.stringify(cfg, null, 2)}\n`);
  console.log(`deploy-config: wrote ${relative(root, out)} (${cfg.name})`);
}

// A custom domain's zone must be in the same Cloudflare account; wrangler attaches it on deploy,
// and the workers.dev URL keeps working beside it.
const domain = (cfg, name) => { if (env[name]) cfg.routes = [{ pattern: env[name], custom_domain: true }]; };

write("worker", (cfg, dir) => {
  cfg.name = setting("APP_WORKER_NAME", "openclapper-api");
  domain(cfg, "APP_DOMAIN");
  cfg.vars.PRIVACY_URL = setting("PRIVACY_URL", "");
  if (!cfg.vars.MAIL_FROM || !cfg.vars.APP_URL) console.log("deploy-config: RESEND_API_KEY, MAIL_FROM or APP_URL missing: no mail, so no registration and no new password by mail (docs/self-hosting.md)");
  if (!env.ANDROID_PACKAGE || !env.ANDROID_CERT_SHA256) console.log("deploy-config: ANDROID_PACKAGE or ANDROID_CERT_SHA256 missing: no passkeys in the phone app (docs/self-hosting.md)");
  if (!env.TURNSTILE_SITE_KEY !== !env.TURNSTILE_SECRET) console.log("deploy-config: TURNSTILE_SITE_KEY and TURNSTILE_SECRET go together: Turnstile stays off");
  if (env.AUTH_PROVIDER) {
    const abs = isAbsolute(env.AUTH_PROVIDER) ? env.AUTH_PROVIDER : join(root, env.AUTH_PROVIDER);
    if (!existsSync(abs)) fail(`AUTH_PROVIDER ${env.AUTH_PROVIDER} does not exist`);
    cfg.alias = { ...cfg.alias, "@openclapper/auth-provider": `./${relative(dir, abs)}` };
  }
});
write("admin", (cfg) => {
  cfg.name = setting("ADMIN_WORKER_NAME", "openclapper-admin");
  domain(cfg, "ADMIN_DOMAIN");
  cfg.vars.ACCESS_TEAM_DOMAIN = setting("ACCESS_TEAM_DOMAIN", "");
  cfg.vars.ACCESS_AUD = setting("ADMIN_ACCESS_AUD", "");
  // For the Cloudflare overlay (apps/admin/src/cloudflare.ts): which account, script and bucket are this instance's.
  cfg.vars.CLOUDFLARE_ACCOUNT_ID = accountId;
  cfg.vars.APP_WORKER_NAME = setting("APP_WORKER_NAME", "openclapper-api");
  cfg.vars.R2_BUCKET = bucket;
  if (!cfg.vars.ACCESS_AUD || !cfg.vars.ACCESS_TEAM_DOMAIN) console.log("deploy-config: ACCESS_TEAM_DOMAIN or ADMIN_ACCESS_AUD missing: the admin plane will refuse every request (docs/self-hosting.md)");
});
if (process.env.GITHUB_OUTPUT) writeFileSync(process.env.GITHUB_OUTPUT, `d1_database_id=${dbId}\n`, { flag: "a" });
