// What both seeds (scripts/seed.mjs, scripts/seed-stock.mjs) need of the local Worker: stable ids, the sign-in, requests.
// Production holds real data: a seed only ever talks to a Worker on this machine.
import { createHash } from "node:crypto";

export class SeedError extends Error {}

/** The Worker's address, refused unless it is this machine's. */
export function localApi(url = process.env.API_URL ?? "http://localhost:8787") {
  if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url)) throw new SeedError(`Refusing ${url}: local worker only.`);
  return url;
}

/** A stable UUID (version 5 layout) for a name: the same on every run, so a second run adds nothing twice. */
export function uuid(name) {
  const h = createHash("sha1").update(`openclapper-seed:${name}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${((parseInt(h[16], 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Signs in as the local dev user (`make init`), or as SEED_EMAIL and SEED_PASSWORD. Answers with `fetch` for paths of the Worker. */
export async function signIn(api) {
  const email = process.env.SEED_EMAIL ?? "dev@localhost", password = process.env.SEED_PASSWORD ?? "openclapper-local-dev";
  let res;
  try { res = await fetch(`${api}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password, client: "mobile" }) }); }
  catch { throw new SeedError(`No Worker at ${api}. Start it with make all or pnpm dev:worker.`); }
  if (!res.ok) throw new SeedError(`Sign-in as ${email} failed (${res.status}). Run make init, or set SEED_EMAIL and SEED_PASSWORD.`);
  const { token } = await res.json();
  if (!token) throw new SeedError(`${email} has a second factor, and a seed cannot answer it. Take dev@localhost (make init), or turn the factor off: node scripts/user.mjs --email ${email} --second-factor off`);
  return (path, { headers, ...init } = {}) => fetch(api + path, { ...init, headers: { ...headers, authorization: `Bearer ${token}` } });
}
