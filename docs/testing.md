# Testing

What runs where, and how to add a test. All of it runs in `make check` (`pnpm test`) and in the `test` job of CI ([development](development.md#checks-run-before-every-commit)).

## What runs where

| Suite | Runner | Where | What it covers |
| --- | --- | --- | --- |
| `packages/model` | `node --test` | Node | The shared model of the rewrite: file types, body and reference checks, placement rules; the sun times, the forecast parser (against a stored Open-Meteo answer, `src/fixtures/`), the entry values and the shot list (states, plan, filter, sorting); a file's fields changed on two sides (`fields.test.ts`) |
| `packages/vocab`, `packages/fov-math` | `node --test` | Node | Pure functions of the first app, until its clients are rebuilt: fields, filters, daylight; FOV, overlay, reframe math |
| `packages/design` | `node --test` | Node | The tokens; placing an overlay; drags and order; a field that saves (`useCommit.test.ts`, #593: when it commits, restores and lets go of its text) |
| `packages/draw` | `node --test` | Node | The drawing module's pure rules: box maths (resize, scale, turn), snapping, the stack (order, copies, groups), text layout, stored fractions and px, the history, the eraser, what a stroke becomes, the stencils (the search's order, every drawing of the set against the model's rule) |
| `apps/worker` project `unit` (`test/unit/`) | Vitest | Node | Password hashing, session tokens, workspace roles |
| `apps/worker` project `routes` (`test/routes/`) | Vitest + `@cloudflare/vitest-plugin` | workerd (Miniflare), local D1 + R2 | Requests through the Worker's own `fetch` and `scheduled`: tenancy on every route, the file routes (making, moving, the recycle bin, copies, internal files, roles), project names, sessions, response headers and the CSRF guard, the storage snapshot, the preview room, what a root's live room says a write changed (`live-root.test.ts`, #599: a write that names files changed nothing else in the root), the shot list's references and entry values (`shotlist.test.ts`, #617) |
| `apps/admin` (`test/`) | Vitest + `@cloudflare/vitest-plugin` | workerd, the app's schema | The admin plane: the Access JWT check, the local bypass and its hostname guard, account actions, the audit trail |
| `apps/studio` | `node --test` | Node | The shortcut registry; the window manager, the desktop grid and the keyboard maps; clips as objects on the stage (`tracks/onStage.test.ts`, #611); saves going out in order (`saving.test.ts`, #593); the file store's reads (`files.test.ts`, #599: what is read after a change heard or made, with `fetch`, `WebSocket` and the debounce timer stood in) |
| `apps/mobile` | `node --test` | Node | The outbox (order, what waits for what, a change made while another is on its way, how changes lie over files, their words); whether an answer is the server's; what a project needs offline and whether a picture is whole; calibration, EXIF, framing, lens, zoom, layouts; lights: the command queue, the connection manager (fake link and timers), scan suggestions, byte helpers, the NEEWER light and battery frames and drivers, the Bluetooth Mesh stack and provisioning against the Mesh Profile 1.0.1 §8 sample data, the proxy session, configuration and the Aputure driver against a simulated light (`mesh/fakeNode.testlib.ts`), the Aputure commands against the reference's vectors (`src/**/*.test.ts`) |
| End-to-end | | | Not yet (#222) |

`pnpm -C apps/worker test` runs both Worker projects; `npx vitest run --project routes` (in `apps/worker`) only the route tests, `npx vitest run test/routes/files.test.ts` one file, `npx vitest` watches.

The plugin and `wrangler` go together: the plugin pins one `wrangler` version, and the root `package.json` pins exactly that one, so there is a single copy (`pnpm why wrangler`). Upgrade both in one change.

## Route tests

`apps/worker/vitest.config.ts` runs the Worker from its `wrangler.jsonc` (bindings, Durable Object, the `@openclapper/auth-provider` alias mapped again for Vite). Every test file gets its own D1 and R2; `test/routes/setup.ts` applies the migrations to it. Tests within one file share that storage, so give every test its own rows (fresh ids, a fresh world) instead of relying on order. Only `/api/*` is tested: assets are not served through the test fetch.

The helpers in `test/routes/helpers.ts`:

- `newUser()`: a user with a personal workspace, created straight in D1 (hashed with the real password helper at the lowest iteration count), signed in through `POST /api/auth/login` as the phone, so `token` is a bearer token.
- `api(token, method, path, body?, headers?)`: one request through the Worker's fetch; a `FormData` body goes as multipart, anything else as JSON. `ok(res, status)` asserts the status (showing the body when it is wrong) and returns the JSON.
- `buildWorld(user)`: everything a user can own, created through the API in a shared workspace of its own: a project, a folder with a shortcut in it, a shortcut pointing at the folder with an internal file, a binned folder, a folder in the account home, a second member. Every name carries the world's `mark`.
- `folderBody(root, name, extra?)`, `shortcutBody(project, name, extra?)`: the body of a PUT for a new file.
- `snapshot()`: every row of every domain table and every R2 object, as one string; compare before and after a request that must change nothing.
- `runCron()`: the daily `scheduled` handler, to completion. Time-based behaviour is tested by moving stored timestamps (`deleted_at`, `expires_at`) into the past, never by waiting.

A test that shows a real bug stays: mark it `test.fails` (or `test.skip`) with a comment naming the bug or its issue, so it turns red once the bug is fixed.

A file type that a later build step brings can be stood in for in a test: `files.test.ts` registers `t-note` with `registerFileType` (the test and the Worker share one module graph), which exercises versioned bodies, references and the copy's remapping before a real type needs them.

## The tenancy map

`test/routes/tenancy.test.ts` reads the registered routes from `src/routes.ts` (`Router.list()`), and fails when a route has no entry in its `ROUTES` map (or an entry has no route). **A new route needs an entry in the same change.** The kinds:

- `id`: the route reaches a resource by id (in the path, the query or the body). User B sends the request for user A's resource; it must answer 403/404 (or `refused`), show nothing of A's, and leave every row and R2 object unchanged. Then A sends it, which must pass (`ownerStatus`, default 200/201), proving the refusal came from the workspace check. `body(a, actor)` gets both worlds, so B's attempt can name B's own project next to A's id: the realistic attack on an upsert.
- `list`: B's response never contains any of A's ids or marks.
- `exempt`: not workspace-scoped; say why (the preview socket picks the room by the caller's own id).

**Access per project** (#748) runs the same map: each way of having no access to a project of a workspace one knows (kept out, added to others only, let into another project, removed) is refused on every route that reaches a project, and each way of only looking gets reads and no changes. The rule itself is a table of every combination in `test/unit/tenancy.test.ts`; who may change it, and open sockets, in `test/routes/members.test.ts`.

**Features** (#748): `test/routes/gate.test.ts` holds a project with Flows on against a member without the feature, and runs every route that takes a file with a flow's id. Test users have every feature unless `newUser({ features: [] })` says otherwise. A new type, device kind or app of an extension is covered by its registration; a new list or query over `files` has to leave out what `hidden` (gate.ts) names.

Account homes have a test of their own in the same file: another user's home file answers 404 on every route, and nothing crosses between a home and a project.

References to another workspace's rows inside a body (a new file in A's project, B's file into A's folder, A's file in a bulk request next to B's, …) are a separate table in the same file: refused with 400/403/404 and nothing changed. New routes that take such references add a line there. The one reference that is accepted on purpose is a file's `refs`: it is kept as sent, shows as missing, and never counts as a use of the other workspace's file.

New public routes (before sign-in) are listed in `PUBLIC`; the session tests cover the existing ones.

## Admin plane

`apps/admin/test/admin.test.ts` calls the admin Worker's `fetch` directly with a modified env, so each test sets `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` and `ADMIN_DEV_BYPASS` itself. The Access JWKS endpoint is answered by a stubbed `fetch` with a key generated in the test, so valid and invalid JWTs (audience, issuer, expiry, signature, service token) are checked end to end.

## Offline, before a shoot

A checklist for the device that goes on set, tablet and phone each, the day before (#634). What each point relies on is in [offline](features/offline.md).

**With a connection**

1. The app is the version the server runs (Settings, the foot of the page).
2. Settings › Offline: **Make available offline** on the project. Wait for "Available offline". If something is missing, open "What is missing" and fetch it again; note what stays.
3. The shooting day's shot list has its location, and the location a position; the list shows a forecast.
4. Hardware: every light, battery and camera is in the list, the lights are paired, a flow runs on them. Pairing cannot be done offline.
5. Settings › Changes says "All sent", Settings › Uploads too.
6. Restart the app (Settings › Restart).

**Without one** (flight mode, then Bluetooth on again; not the app's offline mode, which tests less)

7. The banner says "Offline" within half a minute.
8. Shot list: opens on its day, with pictures, sun times and the forecast's age. Mark a shot done and one skipped, move one, set a duration, add a block. Each carries a crossed-out cloud, and "… changes not sent yet" stands under the header.
9. A shot's sheet: the pictures, a progression plays through with every picture and composition.
10. Shots, Sets, Locations: open three shots with a progression, a sketch and a photo. Rename one, add a photo to one. No tile says "Not kept on this device".
11. Media: scroll through; open a photo full screen (zoomed in it stays at its preview).
12. Camera: take two photos into a new folder. They wait under Uploads.
13. Flows: open a flow, change it, Play with the lights; the stage shows its photo and compositions.
14. Hardware: switch the proxy on, control each light; rename one, change what it runs on, Keep on.
15. Close the app completely and open it again, still offline: everything from 8 to 14 is there.

**Back with a connection**

16. The banner goes within half a minute, Settings › Changes and Uploads empty themselves.
17. The Studio shows every change; the photos lie in the new folder. If a sheet "Changed elsewhere too" comes up, it lists what was replaced.
