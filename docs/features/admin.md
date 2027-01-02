# Admin plane

Issue [#116](https://github.com/OpenClapper-dev/core/issues/116), epic [#107](https://github.com/OpenClapper-dev/core/issues/107). User management for an installation, on its own hostname. Its operators are **not** app users: they sign in through a separate Cloudflare Access application, which brings whatever its policy asks (email PIN, SSO, 2FA). Nothing in the app can reach it.

## Pieces

- `apps/admin/src/index.ts`: the admin Worker (`openclapper-admin`).
  - It verifies the Access JWT of its own application on every request (`verifyAccessJwt` with its own `ACCESS_AUD`) and then reads across all workspaces. A refusal answers only `{ "error": "unauthorized" }`; the reason (expired, audience, signature, …) goes to the Worker log. A JWT with an unknown key id refetches Access's keys at most once a minute.
  - Same D1 and R2 bindings as the app. It never runs migrations; those belong to `apps/worker`.
- `apps/admin/ui/`: the board (`App.tsx` shell with three tabs, `Accounts.tsx`, `Registration.tsx`, `SignIn.tsx`, `Audit.tsx`, `Workspaces.tsx`, `Monitoring.tsx`, hand-written SVG `charts.tsx`), a Preact page on the rebuilt app's design system (`@openclapper/design`, like the Studio, #426): stat tiles and section frames of its own (`shared.tsx`, `admin.css` on the tokens), tables, dialogs, toasts (`hosts.tsx`) and the environment mark from the design system; a theme button in the header (as the system, light, dark; `theme.ts`, the Studio's key). Built into `apps/admin/dist` and served by the admin Worker.
  - **Installable (PWA)**, like the Studio: `ui/public/icons/<set>/manifest.webmanifest` ("OpenClapper admin", standalone, start `/`; the `prod` set in builds, the green `dev` set on the dev server), the shield icons next to it, linked from `ui/index.html` with `crossorigin="use-credentials"` so the manifest request carries the admin Access cookie. No service worker. Chrome or Edge: the install button in the address bar; the installed app opens in its own window with its own taskbar icon, separate from the Studio's.
- `packages/service-kit`: what both Workers share.
  - The router, request checks and JSON errors.
  - Access verification.
  - Password hashing, so the admin plane makes passwords the app accepts.
  - The bootstrap user's id.

## The board

The header shows the operator and the board's version with its commit. On an installation that is not production (`INSTANCE_LABEL`, e.g. `staging`) a badge after the brand names it, and the tab title starts with it ([self-hosting](../self-hosting.md#a-second-installation-staging)). Locally (the dev bypass, on the Vite server or the admin Worker on :8788) it is `development`, with the development icon.

- **Totals**:
  - accounts (active in 30 days, blocked, waiting, without a second factor);
  - workspaces and projects;
  - files and photos;
  - storage: the stored images of all photos, images shared by copies counted once.
- **Waiting for approval** (#749): who registered and confirmed their email, oldest first, with both dates; there while registration is on or somebody waits ([below](#registration)). With several waiting, rows are selected with their checkbox ("Select all" in the head) and rejected together.
- **Accounts**: every other account, with a filter by status: email, name, status (active, unconfirmed, rejected, blocked, no password), second factor ([below](#sign-in)), [features](accounts.md#features), live sessions, last seen, workspaces, created.
  - **New account** (email, name): the account and its personal workspace. A temporary password is shown once, in 4 groups of 4 easy-to-read characters, for the operator to pass on.
  - **Edit** (#148): email, name and the features the account has (#748: a switch "Flows and hardware"). The email is what the account signs in with from now on; its sessions stay. A taken email is refused (409) inside the dialog.
  - **Password**: a new temporary password, shown once. The old one stops working and every session ends.
  - **Block / Unblock**: blocking ends every session at once and refuses sign-in (the data stays).
  - **Delete**: only when the account's workspaces hold no projects; its devices, layouts and empty workspaces go with it. The bootstrap user is never deleted.
  - An account that is **unconfirmed** can only be deleted, a **rejected** one also approved after all. Nothing else makes a registration an account that signs in.
- **Workspaces**: name, personal or shared, owner, members, projects, shots, photos, storage.
- **Monitoring** (the second tab, `#monitoring`): storage over time, every workspace's share, the operator's marks; a banner on both tabs once the bucket is past a mark ([monitoring](monitoring.md)).

- **Audit** (the third tab, `#audit`): every change made here, newest first, 50 at a time (Older entries): when, the operator, the action, the account, what changed. Read-only.

## Registration

Issue #749; what the person sees is in [accounts](accounts.md#registering).

- **Approve** asks, then: the account is active, its personal workspace is made, a mail tells the person.
- **Reject** asks, with the switch "Tell them by mail" (on; a short mail without a reason). The account cannot sign in and is deleted after 30 days with its address; until then it can be approved after all. Several selected ones are asked about once, with one switch, and rejected one after the other: one row in the audit trail each, and the board says how many went and which did not.
- **The settings**, a section under Workspaces, each saved as it is set (`admin_settings`, `registration`):
  - Registration: Off (the default) or With approval. Greyed with the reason while the installation cannot send mail.
  - When someone waits: a mail to an address, at most one an hour, naming everyone who waits. Off until an address is set: operators have no account to write to.
  - Waiting at most: 50; with as many, the sign-up form is closed for the moment.
  - Shown only, since the environment sets them: the sender of mails, with a test mail to the operator, and whether the forms have Turnstile ([self-hosting](../self-hosting.md#mail)).
- A mail that could not be sent undoes nothing: the board says so, and the audit trail.

## Sign-in

Issue #544; what the person sees is in [accounts](accounts.md#the-second-factor).

- **The column "Second factor"** says what each account has: the code by e-mail, an authenticator app or none, and its passkeys. **Reset** stands where there is something to reset. It asks, then removes the authenticator app, the passkeys and the recovery codes, ends every session and sign-in under way, switches the code by e-mail on, and ends a wait after wrong codes: what accounts start with. A mail tells the person; the audit trail has what was removed.
- **The settings**, a section under Registration (`admin_settings`, `sign_in`): **Require a second factor**: Off (the default), Any second factor, or Authenticator app or passkey (a code by e-mail does not count). A stricter value asks first, then signs out every account that has nothing that counts (with mail and "Any", who turned the code off); they set one up at the next sign-in. The board and the audit trail say how many. A looser one signs out nobody.
- Shown only, since the environment sets them: whether mail is sent, the address passkeys are made for, and whether the phone app has passkeys ([self-hosting](../self-hosting.md#the-second-factor)).

## Audit trail (#224)

Every change an operator makes (account created, changed, blocked or unblocked, password reset, deleted; its second factor reset; a registration approved or rejected; the storage marks or a setting of registration or sign-in saved) writes a row to `admin_audit` (migration 0025, [data model](../data-model.md)) **in the same D1 batch** as the change itself, so neither exists without the other. A refused request writes nothing. The row holds the operator's email from the Access JWT, the account's id and its email at the time, and what changed as JSON (never a password). The same is still logged as `{ "audit": <action>, "by": <operator>, … }` (Workers observability), which keeps only days.

## API (`apps/admin/src/index.ts`)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/whoami` | `{ email, version, commit, instance }`: the operator, what runs, and on which installation (`instance` is the deployment's `INSTANCE_LABEL`, `development` under the local bypass, `""` for production) |
| GET | `/api/overview` | `{ users, blocked, waiting, active_30d, workspaces, projects, shots, photos, bytes, unsized }` |
| GET | `/api/users` | Every account with status, sessions, last seen, workspaces, `second_factor: { mail, app, passkeys, recovery }` (never a hash, a key or a code) |
| POST | `/api/users` | `{ email, name? }` → `{ user, password }` (201); `409` for a taken email |
| PATCH | `/api/users/:id` | `{ email?, name?, status?, features? }`; `400` for an email without `@`, `409` for a taken one and for an account that is not active or blocked (also for `/password`). `features`: all the account is to have, a list of ids (today `flows-hardware`, [accounts](accounts.md#features)), the only place they are given |
| POST | `/api/users/:id/password` | → `{ password }` |
| POST | `/api/users/:id/approve` | `{}` → `{ mail: sent \| failed \| none }`; `409` unless it is pending or rejected |
| POST | `/api/users/:id/reject` | `{ mail? }` (default true) → the same; `409` unless it is pending |
| POST | `/api/users/:id/second-factor` | `{}` → `{ mail }`: resets it; `409` for a registration that is not approved |
| POST | `/api/mail/test` | `{}` → `{ sent: <operator> }`; `409` without mail, `502` with what the mail service said |
| DELETE | `/api/users/:id` | `409` while its workspaces hold projects, `400` for the bootstrap user |
| GET | `/api/workspaces` | Every workspace with owner, counts and storage |
| GET | `/api/storage?days=` | Storage over time with the operator's marks ([monitoring](monitoring.md)) |
| GET | `/api/cloudflare?days=` | The account-wide numbers from Cloudflare analytics, or `{ configured: false }` ([monitoring](monitoring.md)) |
| GET | `/api/audit?limit=&before=&before_id=` | The audit trail, newest first: `{ entries: [{ id, at, operator_email, action, target_user_id, target_email, detail }], next: { before, before_id } \| null }`. `limit` 1..200 (default 50); pass `next` back for the following page |
| GET | `/api/settings` | `{ storage_marks, registration: { mode, notify, notify_to, cap }, sign_in: { require: off \| any \| strong }, passkeys: { host, packages, certificates }, mail: { from, missing }, turnstile }` |
| PUT | `/api/settings` | `{ storage_marks: [{ bytes, label }] }`, at most 10, or `{ registration }` with what changes, or `{ sign_in: { require } }` → `{ sign_in, signed_out }`, how many accounts a stricter value signed out; strict. `409` for switching registration on without mail |

Without a valid Access JWT of the admin application every request is `401`. Until its AUD is set (`ADMIN_ACCESS_AUD`, [self-hosting](../self-hosting.md#4-the-admin-planes-sign-in)) that includes every request.

## Local

`make all` (its own pane) or `make admin` (`pnpm -C apps/admin dev`) runs the admin Worker on :8788 (on the app's local D1, `--persist-to ../worker/.wrangler/state`) and the board on :5174. `ADMIN_DEV_BYPASS="true"` in `apps/admin/.dev.vars` (written by `make init`) stands for Access: every request is `admin@localhost`. It is honoured only for requests to `localhost` or `127.0.0.1` (#224): set by mistake on a deployment, it opens nothing and every request still needs the Access JWT.
