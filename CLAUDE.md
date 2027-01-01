# OpenClapper — agent guide

Single-user tool for film location scouting and shoot planning:
- an Android phone app (Expo, a development build "OpenClapper Dev" or an APK; not Expo Go since vision-camera) is a viewfinder that shows a cinema rig's frame and captures reference photos
- a Cloudflare Worker (D1 + R2) stores them
- a Preact web client, the Studio, reviews, organises and plans shooting days

The owner talks to you in English.

**Mid-rewrite (epic #371).** The app is being rebuilt on `main` step by step from the decided specification in `docs/rewrite/` (`10-conclusion.md` has the target model and the build order B0–B11). The Worker serves the new model and the Studio is being rebuilt on it (the first app's Studio code is at tag v0.16.0, read it there for a step's inventory); the phone app is being rebuilt in step B3 (#375). When building a step: the UX workshops' prototypes (removed in #526, readable at tag `v0.20.2` under `apps/specimen/src/ux/`) show the design, not the feature list. Carry over everything today's app can do unless a workshop page drops it.

## Read first

- `docs/README.md`: index of all docs. `docs/architecture.md` gives the big picture in five minutes.
- Before changing a feature, read its page in `docs/features/`. **Update that page (and `docs/api.md` / `docs/data-model.md`) in the same commit when behaviour changes.**
- `apps/mobile/AGENTS.md`: Expo changed a lot; check the SDK 57 docs before using an Expo API.

## Map

| Path | What |
| --- | --- |
| `apps/worker/src` | API routes (`files.ts`: one set for every file type; `projects.ts`, `workspaces.ts`; registered in `routes.ts`), `authn/` (sign-in, sessions, the provider seam), `tenancy.ts` (who may do what in a workspace or a project, one rule) |
| `apps/admin` | Admin plane: its own Worker (`src/index.ts`) and board (`ui/`, on `@openclapper/design`) behind its own Cloudflare Access app; user management across the installation |
| `apps/worker/migrations` | D1 schema, numbered, additive; `0001_rewrite_baseline.sql` is the rebuild's baseline |
| `packages/model` | The rebuild's shared model (`@openclapper/model`): file types, the rules for their bodies and references, placement; used by the Worker and the rebuilt clients |
| `apps/studio/src` | The rebuilt Studio on `@openclapper/design`: `wm/` (desktop shell: `Shell.tsx`, window manager `wm.ts`, taskbar, task view, route bridge; the extra OS windows of a desk: `osWindows.ts`, `places.ts` where a window's elements are, `panelWindows.tsx` detached dock panels, `screens.ts` remembered monitors), `pages.ts` (the browser windows the Studio draws in) + `surface.ts` (the page of an extra OS window), `apps/` (one file per app + `registry.ts`), `files.ts` (the file store) + `fileOps.tsx` (what one does with files) + `fileKinds.ts`, `media.ts` (import and the upload queue) + `importDialog.tsx` (the look before an import, its progress) + `browser.tsx` (the file browser's data) + `collections.tsx` + `photoParts.tsx`, `tasks/` (the task manager's rows), `script/` (the Script app's writing surface, scenes, tags, checkpoints, the review of a breakdown, import), `hosts.tsx` (toast, confirm, prompt, context menu, dialog), `prefs.ts` (preferences, kept with the account), `board/` (the board's surface, placed files and picture), `composition/` (the Compositions app's editor, placing a composition elsewhere, its pictures), `drawn.ts` (a drawing on a 2D canvas, for the pictures of sketches and boards), `panels.ts` (where a window's panels sit, one of them), `theme.ts`, `shortcuts.ts` (every shortcut) + `keys.ts` (`bind`), `shell.css` |
| `apps/mobile` | `App.tsx` (the shell: gates, the tab bar that turns, tabs per device), `src/shell/` (gates, sign-in state, back handling), `src/apps/` (one file per app + `registry.ts`), `src/browse/` (how files are listed: rows, cards, search, what Files shows), `src/outbox/` (the one way a file is changed on the phone, also offline), `src/ui/` (component library on the design tokens and glyphs: `theme.tsx`, primitives by design-system group, `chrome.tsx` header/screen/rows/bars, `dialogs.tsx` confirm + toast), `api.ts`, `net.ts` + `reach.ts` (whether the server can be reached), `outbox/` (the one outbox every edit of a file goes through offline), `media/available.ts` ("Make available offline"), `sync.ts`, `projects.ts`, `prefs.ts` (the account preferences), `device.ts` + `lenses.ts` (registration, real lenses), `settings.ts` (this phone), `store.ts` + `kv.ts` (persisted state); `src/ble`, `src/fixtures` (hardware drivers, kept for the Hardware extension, not mounted) |
| `packages/vocab` | The first app's shared vocabularies, still used by its clients until they are rebuilt; nothing new goes here |
| `packages/fov-math` | Camera/lens/FOV/overlay/reframe math |
| `packages/ui` | The first app's web design system (`@openclapper/ui`); nothing uses it any more, deleted at the cutover |
| `packages/design` + `apps/specimen` | The design system (`@openclapper/design`, `docs/rewrite/`) of the rebuilt clients and its specimen app (`make specimen`: `src/cards/` the overview of the UI library, `src/boards/` one file per prototype board, `src/board/` the board itself; `docs/development.md`, "The specimen app"); never on the same page as `@openclapper/ui`. Fixes to how something looks or behaves go here, not into an app |
| `packages/draw` | The one drawing module (`@openclapper/draw`) of the sketch and the Flows stage: `useDraw.ts` (tools, selection, pointer, commands), `useDrawView.ts` (zoom, pan), `Surface.tsx`, `Panels.tsx`, `Tools.tsx`, `StencilPicker.tsx`, and the pure rules (`geom`, `snap`, `stack`, `text`, `units`, `history`, `erase`, `make`, `stencils`); `stencil-set.json` is written by `scripts/stencil-set.mjs`; store-free (`docs/design.md`, "Drawing surfaces") |
| `packages/service-kit` | What both Workers share: `http.ts` router + `assert*` helpers, Access verification, password hashing |

## Core model in one paragraph

A **shot** holds the metadata (name, location, INT/EXT, light phases + artificial flag, weather, review state, extra fields) and owns 1..n **photos**; a sequence is one shot with many photos. Rig, lens, framing and GPS are per photo, and the first photo is the cover. Every shot belongs to a **project**; locations, rigs, views and field definitions are shared. Ids are client-generated UUIDs; PUTs are upserts.

## Rules of the house

- **Never lose a capture on the phone.**
  - Uploads are idempotent.
  - The server accepts stale references (it nulls them) rather than rejecting.
  - Rejected uploads stay queued as `stuck`.
  - Drafts and sequences are persisted.
  Keep it that way.
- **A prototype is a board in the specimen app.** When the owner says yes to the prototype question ("How a build is run") or asks to prototype, mock up or sketch something, to see variants or the steps of a flow, or for an audit to look through (every hover state, every empty state): add a board (`apps/specimen/src/boards/<id>.tsx`; how: `docs/development.md`, "The specimen app"), one frame per step, variant or state, built from real code (`@openclapper/design`, Studio parts through `@studio/…` where they run without the store). Hand it over as a link to the board or frame (`http://localhost:5175/#/board/<id>`), not as an artifact, a separate page or a change to the app itself. A board is removed, or becomes a design-system component, once decided.
- **Shared rules go in `packages/model`** and are reused by the Worker. Interactive edits are validated strictly, uploads leniently.
- **Migrations**: a new numbered file for every change; never edit an applied one. Alpha, no backwards compatibility (round epic #636): a migration may drop or rewrite what is in the way, and no code is kept for an old shape; the PR names what stops working.
- **Match the surrounding code**: terse doc comments on exported functions explaining *why*; plain CSS on the design tokens, never hard-coded colours (`docs/design.md`; both themes, Sun and Set, must stay high contrast; hover, focus and pressed as in its "States"); a slate icon says whether it is an app (striped) or a file (plain), and hardware gets a `DeviceBadge` (`docs/design.md`, "Icons"); a Studio window is built on `Frame` (`apps/studio/src/Frame.tsx`, over `AppFrame`) and keeps its panels with `usePanels` (`docs/design.md`, "Windows"); every place that lists files uses the file browser, `FileBrowser` with `useBrowser` (`docs/design.md`, "The file browser"); every drag uses the design system's utilities (`useSort`, `dragThing` with `useDropTargets`, `useMarquee`, `useGrip`) and no shared UI code uses the global `document` or `window` (`docs/design.md`, "Drag and drop"); a web field that saves to the server uses `onCommit`, never a request per key or pointer move (`docs/design.md`, "Fields that save"); a date or a time is entered with `DateInput`, `TimeInput` or the phone's pickers, never a native input or plain text (`docs/design.md`, "Dates and times"); mobile UI from `src/ui` (primitives, `makeStyles`/`useTheme`); a list filtered by typing matches with `matchesSearch` and marks what it found with `Highlight` (`docs/design.md`, "Search"); a file is called by the label helper (`labelOf`, on the phone `useNames`), never by `f.name` (`docs/design.md`, "A file's label"); every text on screen has one of five jobs and uses the glossary's words, and a key in it comes from the shortcut table (`docs/design.md`, "Text"). No new dependencies without a reason (the sun math and combobox are hand-written on purpose).
- **The Android signing key** lives in the deployment repository's GitHub secrets and the owner's offline backup, never in git or a checkout; a new key cannot update installed apps. Builds use no Expo account (`expo prebuild` + Gradle). Locally only keyless builds: the dev client (`make dev-build`) and OpenClapper Local (`make apk-local`, debug-signed).
- **One product version** (root `package.json`, SemVer 0.x; workspace packages stay `0.0.0`). Releases: `scripts/release.sh X.Y.Z`, only when the owner asks ([releasing](docs/releasing.md)).
- **Branches in this checkout, no worktrees**: `make all` serves this checkout, and the owner reviews a change by having its branch checked out here, before any merge. So build on a plain feature branch in this checkout (`git checkout -b feat/<n>-<slug>`), not in a `git worktree`, and leave the checkout on the branch to review when you report. Commit or stash before switching.
- **CI is a gate**: never pass `--admin` to `gh pr merge`; a red check is fixed, not bypassed.
- **Deploys to production are done by the owner**, from the deployment repository `OpenClapper-dev/deploy` (its "Production · …" and "Staging · …" workflows: Release (production), Update (staging: server and app from one commit), Bootstrap (creates an installation's database and bucket, once), Deploy server (never creates them), Build phone app, Recreate from production (staging); its GitHub environments `production` and `staging` hold each installation's settings, see `docs/self-hosting.md`). This repository is for development and is a black box to that one: scripts and reusable workflows read every setting from the environment, never from a settings file or a path outside the checkout, and the Makefile's targets are local-only (no deploy targets, nothing a deployment calls). The tracked `wrangler.jsonc` files are local-dev only: never put an account, database or Access id back into them. You prepare, check and commit. You may apply additive remote migrations when asked. Commit only when asked or when working through an agreed plan; work on a branch.

## How a build is run

For everything the owner asks you to build, from an issue or from the chat.

- **Clarify first.** Challenge the idea and ask your questions before writing code (step 2 below says how); a brief in the chat gets the same round as an issue.
- **The last question is always the prototype.** When nothing else is open, close the round by asking whether the owner wants a prototype (a board in the specimen app, see the rules of the house) before the build. Ask it every time: also when the work looks small or not like design, and on its own when there was nothing else to ask. The owner decides, not you. On a yes, build the board, hand over its link and settle it with the owner before implementing.
- **Plan on Fable, build on Opus 5.5.** The owner drives sessions with Opus 5.5. Design, planning, organisation and the hard reasoning (reading and challenging the request, the questions, the approach, the prototype, the split into steps and PRs) are delegated to a Fable agent (Agent tool, `model: "fable"`); the session passes that agent's questions on to the owner and the answers back. Once the requirements and the prototype are settled with the owner, the implementation is handed to an Opus 5.5 agent (`model: "opus"`), briefed with what was decided. A session that runs on Fable itself plans directly and delegates only the implementation.

## Working from a GitHub issue

When the owner hands you an issue (a number or a link), that means: read it, challenge it, then build it on a branch with a PR. "How a build is run" above applies.

1. **Read it** with `gh` (installed and logged in): `gh issue view <n> --json title,body,comments,labels`. The plain `gh issue view` fails on this repo (classic Projects deprecation).
2. **Challenge it before writing code.** Issues are written brainstorm-style: treat them as ideas to check, not as a spec. Read the affected code and the feature page in `docs/features/`, then stop and reply with:
   - questions on anything unclear, ambiguous or contradictory;
   - where the idea is weak, inconsistent with the rest of the app, or has a better alternative: say so plainly, including UX improvements;
   - your proposed approach (UX and data/API) in a few lines.

   Wait for the owner's answers before implementing. If the issue is unambiguous and you have no objections, say so; the prototype question is still asked.
3. **Branch** from an up-to-date `main`: `feat/<n>-<slug>` or `fix/<n>-<slug>`.
4. **Implement**, update the docs in the same commits, run the checks below, commit per meaningful step.
5. **Push and open a PR** that links the issue (`Closes #<n>` in the body). The body covers what changed, the decisions you made, what was checked, and what was not clicked through.
6. **Report back** with the PR link, open points and what the owner should test. Risks you couldn't rule out go into `docs/known-issues.md`. Merge only when asked (`gh pr merge <n> --merge`; that also closes the issue).

## Verify before you say "done"

```sh
make check   # lint, typecheck, unit and route tests (docs/testing.md), build dry runs: the same lane CI runs on every PR
```

What it runs, and how lint findings are handled: `docs/development.md` ("Checks").

For the API, run the local worker (`pnpm dev:worker`) and exercise it with `curl`, signed in as `dev@localhost` / `openclapper-local-dev` (the snippet is in `docs/development.md`). For the Studio, the Playwright MCP (headless Chrome, configured per machine) can click through `localhost:5173` with `pnpm dev` running. Say what was and was not clicked through, and ask the owner to test on the phone. For phone bugs, ask for the debug log (Settings › Debug log › Share). More in `docs/development.md`.
