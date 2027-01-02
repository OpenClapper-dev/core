# Infrastructure

Everything runs on one Cloudflare account per installation; nothing else is needed. The tracked `wrangler.jsonc` files are for local development and name no account, database or Access application: each deployment's settings are GitHub variables and secrets (per installation, a GitHub environment), the Deploy server workflow exports them, and `scripts/deploy-config.mjs` writes the deploy configs from the environment alone, never from a file ([self-hosting](self-hosting.md)). The reference installations' identifiers live in the deployment repository's environments and notes, not here.

| Resource | Details |
| --- | --- |
| Worker `APP_WORKER_NAME` (default `openclapper-api`) | API and Studio on one hostname; `assets.run_worker_first` routes `/api/*`, `/auth/*`, `/health` to the Worker, everything else is the SPA, served with the CSP and security headers of `apps/studio/public/_headers`. `preview_urls: false` (both Workers): a preview URL would run an unreviewed version with the production bindings. An hourly cron tells the operator who registered and, at 03:17 UTC, empties the recycle bin, old sessions and registrations and snapshots storage ([monitoring](features/monitoring.md)). Optional: the secrets `RESEND_API_KEY` (mail; also on the admin Worker) and `TURNSTILE_SECRET` ([self-hosting](self-hosting.md#mail)). Observability enabled. |
| Worker `ADMIN_WORKER_NAME` (default `openclapper-admin`) | The admin plane (`apps/admin`), its own hostname, the same D1 and R2, behind its own Cloudflare Access application ([admin](features/admin.md)). Without `ACCESS_TEAM_DOMAIN` and `ADMIN_ACCESS_AUD` it refuses every request. A daily cron keeps Cloudflare analytics for the board when `CF_ANALYTICS_TOKEN` is set ([monitoring](features/monitoring.md)). |
| D1 `D1_DATABASE_NAME` (default `openclapper-db`) | Binding `DB`, migrations in `apps/worker/migrations/` (only the app Worker's config applies them) |
| R2 `R2_BUCKET` (default `openclapper-media`) | Binding `SHOTS_BUCKET`, objects `photos/<photoId>.<ext>` and `renders/…` |
| Durable Object `PreviewRoom` (SQLite-backed) | Binding `PREVIEW`, migration tag `v1` (applied by `wrangler deploy`). One room per user for the live layout preview; holds websockets, no data. |
| Cloudflare Access | The admin plane's sign-in. |
| Android signing key | Per deployment, made once with `scripts/keystore.sh` (into a folder outside the checkout); in the deployment's GitHub secrets and a backup, never in git or a checkout. The staging app (`org.openclapper.staging`) uses the same key. Builds need no other service; the only build-time setting is `EXPO_PUBLIC_API_URL` ([self-hosting](self-hosting.md#the-phone)) |
| OpenStreetMap tiles | Maps in the Studio (Leaflet, `places/map.tsx`; allowed in the Studio's CSP `img-src`, the only outside origin it loads from, #559) and the phone (Leaflet in a WebView, loaded from unpkg). Straight from `tile.openstreetmap.org` under its [usage policy](https://operations.osmfoundation.org/policies/tiles/): attribution and a valid Referer. The Studio's page policy is `same-origin`, so the tile layers send the origin themselves; the phone's map page takes the installation's origin as its base URL (issue #281) |

## Auth

- **App users** sign in with email and password ([accounts](features/accounts.md)): the Studio keeps an HttpOnly session cookie, the phone a bearer token in its keystore. Accounts are made in the admin plane (or with `scripts/user.mjs`); people sign up themselves only where registration is switched on. A second factor and passkeys: [accounts](features/accounts.md#the-second-factor).
- **Operators** of the admin plane sign in through its Cloudflare Access application, never with an app account.
- **Local development**: the app signs in as in production, as `dev@localhost` / `openclapper-local-dev` (a local user made by `make init`). Only the admin plane has a bypass, `ADMIN_DEV_BYPASS="true"` in its gitignored `.dev.vars`, since no Access application sits in front of it on a laptop; it works only for requests to `localhost` / `127.0.0.1` and must never be set in a deployed config.

## Secrets and rotation

- To cut a user off: block the account in the admin plane (every session ends at once) or reset its password.
- The deploy API token (`CLOUDFLARE_API_TOKEN`, [self-hosting](self-hosting.md#1-a-cloudflare-api-token)) the optional read-only analytics token for the admin board (`CF_ANALYTICS_TOKEN`, a Worker secret on the admin plane, [monitoring](features/monitoring.md)) and, for Play uploads, the service account's JSON key (`PLAY_SERVICE_ACCOUNT_JSON`; rotate by adding a new key to the service account in Google Cloud, replacing the secret, then deleting the old key) are the secrets; Access AUDs, team domains and resource ids are not secret (they show in login redirects and URLs).
- Wrangler's OAuth login lacks `account:read`; an exported `CLOUDFLARE_ACCOUNT_ID` (read by `scripts/deploy-config.mjs`) fills it in.
