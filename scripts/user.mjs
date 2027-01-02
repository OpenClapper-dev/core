#!/usr/bin/env node
// Sets a user's password from the command line, creating the user (with a personal workspace) when
// the email is new. The password is hashed here, in the same format as apps/worker/src/authn/password.ts,
// so it never reaches the database or a shell history in clear.
//
//   node scripts/user.mjs --email you@example.com [--name "You"] [--features flows-hardware] [--remote] [--iterations 100000]
//
// --features   what the account is given (packages/model, features.ts; comma-separated, "" takes all away); without it
//              they stay as they are. Deployed, they are given in the admin plane, which notes it in its audit trail.
// --second-factor   on or off: its switch for the code by e-mail (#544), the same one as in Settings › Security; for the local
//              database. Without it a new account starts with the code, as every account does, and another keeps what it has.
// --status     pending or unconfirmed: an account as somebody's registration leaves it (#749), without a workspace, and
//              an unconfirmed one without a password; for the local database, and for a new account only.
// --remote     the deployed database (default: the local one of `wrangler dev`); needs the deployment's
//              settings exported, the same variables as scripts/deploy-config.mjs, whose config it uses.
//              Usually not needed: accounts are made in the admin plane.
// The password is read from OPENCLAPPER_PASSWORD, or asked for.
import { spawnSync } from "node:child_process";
import { webcrypto as crypto } from "node:crypto";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const { values: opts } = parseArgs({
  options: {
    email: { type: "string" },
    name: { type: "string" },
    features: { type: "string" },
    "second-factor": { type: "string" },
    status: { type: "string", default: "active" },
    remote: { type: "boolean", default: false },
    iterations: { type: "string", default: "100000" },
  },
});
if (!opts.email || !opts.email.includes("@")) {
  console.error("usage: node scripts/user.mjs --email you@example.com [--name \"You\"] [--remote] [--iterations 100000]");
  process.exit(2);
}
const features = opts.features?.split(",").map((f) => f.trim()).filter(Boolean);
if (features?.some((f) => !/^[a-z-]+$/.test(f)) || (features && opts.remote)) {
  console.error(opts.remote ? "--features is for the local database; deployed, use the admin plane" : "--features is a comma-separated list of features");
  process.exit(2);
}
if (!["active", "pending", "unconfirmed"].includes(opts.status) || (opts.status !== "active" && opts.remote)) {
  console.error("--status is pending or unconfirmed, for the local database");
  process.exit(2);
}
const factor = opts["second-factor"];
if (factor !== undefined && (!["on", "off"].includes(factor) || opts.remote)) {
  console.error("--second-factor is on or off, for the local database; deployed, each account has its own switch");
  process.exit(2);
}
const iterations = Number(opts.iterations);
if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 100_000) {
  console.error("--iterations must be between 10000 and 100000 (the Workers maximum)");
  process.exit(2);
}

function ask(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  rl._writeToOutput = (s) => { if (s.startsWith(question)) process.stdout.write(s); };
  return new Promise((resolve) => rl.question(question, (a) => { rl.close(); process.stdout.write("\n"); resolve(a); }));
}

const password = process.env.OPENCLAPPER_PASSWORD ?? (await ask("Password (at least 10 characters): "));
if (password.length < 10 || password.length > 200) {
  console.error("the password must be 10 to 200 characters");
  process.exit(2);
}

const salt = crypto.getRandomValues(new Uint8Array(16));
const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256));
const b64 = (b) => Buffer.from(b).toString("base64");
const hash = `pbkdf2-sha256$${iterations}$${b64(salt)}$${b64(bits)}`;

const q = (s) => (s == null ? "NULL" : `'${String(s).replace(/'/g, "''")}'`);
const now = q(new Date().toISOString());
const email = q(opts.email.trim());
const uid = q(crypto.randomUUID());
const wid = q(crypto.randomUUID());
// Known email: new password, unlocked. New email: the user, its personal workspace and membership
// (the last two only if the user row was created by this run).
const sql = `UPDATE users SET password_hash = ${q(hash)}, failed_logins = 0, locked_until = NULL, updated_at = ${now}
      WHERE email = ${email} COLLATE NOCASE AND status != 'unconfirmed';
    INSERT INTO users (id, email, name, password_hash, status, confirmed_at) SELECT ${uid}, ${email}, ${q(opts.name)}, ${q(opts.status === "unconfirmed" ? "!" : hash)}, ${q(opts.status)}, ${opts.status === "pending" ? now : "NULL"}
      WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = ${email} COLLATE NOCASE);
    INSERT INTO workspaces (id, name, owner_user_id, kind) SELECT ${wid}, 'Personal', ${uid}, 'personal' WHERE EXISTS (SELECT 1 FROM users WHERE id = ${uid} AND status = 'active');
    INSERT INTO workspace_members (workspace_id, user_id, role) SELECT ${wid}, ${uid}, 'owner' WHERE EXISTS (SELECT 1 FROM users WHERE id = ${uid} AND status = 'active');
    ${factor ? `UPDATE users SET mail_code = ${factor === "on" ? 1 : 0} WHERE email = ${email} COLLATE NOCASE;` : ""}
    ${features ? `UPDATE users SET features = ${q(JSON.stringify(features))} WHERE email = ${email} COLLATE NOCASE;` : ""}`;

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const worker = join(root, "apps", "worker");
if (opts.remote) {
  const cfg = spawnSync("node", [join(root, "scripts", "deploy-config.mjs")], { stdio: "inherit" });
  if (cfg.status !== 0) process.exit(cfg.status ?? 1);
}
const where = opts.remote ? ["--remote", "--config", "wrangler.deploy.jsonc"] : ["--local"];
const res = spawnSync("npx", ["wrangler", "d1", "execute", "DB", ...where, "--command", sql], { cwd: worker, stdio: "inherit" });
if (res.status !== 0) process.exit(res.status ?? 1);
console.log(`User ${opts.email}: password set (${opts.remote ? "remote" : "local"} database).`);
