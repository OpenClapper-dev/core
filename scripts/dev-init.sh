#!/usr/bin/env bash
# Bootstraps the gitignored files a fresh checkout needs before `pnpm dev`.
# Safe to re-run: existing files are left untouched.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

write_if_missing() {
  local path="$1" content="$2"
  if [ -f "$root/$path" ]; then
    echo "  = $path (exists, left alone)"
  else
    printf '%s\n' "$content" > "$root/$path"
    echo "  + $path"
  fi
}

echo "Local dev files:"
# The admin plane without Cloudflare Access in front: every request is admin@localhost. Dev only.
write_if_missing "apps/admin/.dev.vars" 'ADMIN_DEV_BYPASS="true"'
# No apps/mobile/.env.local: in development Expo lets .env files override the environment, so one would
# hide the tunnel URL that make mobile sets (scripts/mobile.sh refuses to start with one).

# Both Workers type-check against wrangler's generated runtime types (gitignored).
pnpm -C "$root/apps/worker" types >/dev/null
pnpm -C "$root/apps/admin" types >/dev/null
mkdir -p "$root/apps/admin/dist"

# wrangler dev refuses to boot unless assets.directory exists. In the local loop
# Vite serves the Studio on :5173 and proxies /api here, so an empty directory
# is enough; `pnpm -C apps/studio build` fills it if you want :8787 to serve the UI.
if [ -d "$root/apps/studio/dist" ]; then
  echo "  = apps/studio/dist (exists, left alone)"
else
  mkdir -p "$root/apps/studio/dist"
  echo "  + apps/studio/dist (empty; wrangler dev requires it)"
fi

echo "Applying D1 migrations to the local database:"
pnpm -C "$root/apps/worker" migrate:local

# The phone always signs in (epic #107); locally a user of its own gets a
# known login. Local database only.
echo "Local sign-in: dev@localhost / openclapper-local-dev, without a second factor (and lena@localhost, without Flows and hardware, with a code: the Worker's log shows it)"
OPENCLAPPER_PASSWORD="openclapper-local-dev" node "$root/scripts/user.mjs" --email dev@localhost --name Dev --features flows-hardware --second-factor off --iterations 10000 >/dev/null
# Its second factor is off, so that curl and every fresh browser sign in with the password alone: the switch every account
# has (#544), no rule of its own in the code. Lena below keeps the code by e-mail, so the step can be tried.
# Somebody else, as most people are (#748): no feature, and nothing but the project the seed lets them into.
OPENCLAPPER_PASSWORD="openclapper-local-dev" node "$root/scripts/user.mjs" --email lena@localhost --name Lena --features "" --second-factor on --iterations 10000 >/dev/null
# Registration (#749): on, as no installation is by itself, with somebody who waits for the approval and somebody who has
# not confirmed the address (and so has no password). Mail is not sent here: the Worker's log shows it with its link.
echo "Registration is on here: mira@example.com waits for approval (make admin), jonas@example.net is unconfirmed (register him again for a link)"
OPENCLAPPER_PASSWORD="openclapper-local-dev" node "$root/scripts/user.mjs" --email mira@example.com --name "Mira Okafor" --status pending --iterations 10000 >/dev/null
OPENCLAPPER_PASSWORD="openclapper-local-dev" node "$root/scripts/user.mjs" --email jonas@example.net --name "Jonas Brandt" --status unconfirmed --iterations 10000 >/dev/null
(cd "$root/apps/worker" && npx wrangler d1 execute DB --local --command "INSERT OR IGNORE INTO admin_settings (key, value) VALUES ('registration', '{\"mode\":\"approval\"}')" >/dev/null)
