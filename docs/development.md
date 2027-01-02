# Development

Node and pnpm versions have one source each:
- **Node**: the root `.nvmrc` (`nvm install`, `nvm use`). The CI, Deploy server and Build phone app workflows read it (`node-version-file`), and `scripts/apk-local.sh` passes it to the Android image. `engines.node` in the root `package.json` gives the accepted range; bump both together.
- **pnpm**: `packageManager` in the root `package.json`. `pnpm/action-setup` reads it in the workflows, and the Android image runs it through corepack.

pnpm 11 reads its settings only from `pnpm-workspace.yaml` (an `.npmrc` keeps just auth and registry settings, so the repository has none): the isolated linker (pnpm's default, stated explicitly), `engineStrict` (an install on a Node outside `engines.node` fails), the 7-day dependency cooldown (`minimumReleaseAge`) and the packages allowed to run install scripts. `.gitattributes` keeps text files LF in the repository, and `Makefile`, `*.sh`, `*.yml`, `*.yaml` and `*.mjs` LF in the checkout too.

The root `Makefile` wraps the root `package.json` scripts, which stay the source of truth: `make` lists the targets. Everything runs directly in WSL; Docker is used only for the APK toolchain. A Docker-compose dev loop (planned in #14) is not built and stays on the list; until then `make all` (one tmux session) is the loop.

`references/` (design-system and icon exports from Claude Design, cited in `docs/design.md` and some feature pages) is gitignored and exists only on the owner's machine. A fresh checkout works without it: what the code needs from it is copied into the repository.

## Checks (run before every commit)

```sh
make check          # = pnpm check: lint, typecheck, test, build, in that order
```

Each step is a root script that runs these:

```sh
pnpm lint           # oxlint, config in .oxlintrc.json
pnpm typecheck      # scripts/typecheck.sh: tsc -p . in
                    #   packages/vocab packages/fov-math packages/service-kit packages/ui
                    #   apps/worker apps/worker/test/routes apps/admin apps/admin/test apps/admin/ui apps/studio apps/mobile
pnpm test           # unit and route tests (docs/testing.md):
                    #   pnpm -C packages/vocab test        fields, filters, daylight
                    #   pnpm -C packages/fov-math test     FOV, overlay, reframe
                    #   pnpm -C apps/worker test           unit: passwords, sessions, roles; routes (workerd, D1, R2):
                    #                                      tenancy on every route, uploads, recycle bin, images, sign-in
                    #   pnpm -C apps/admin test            admin plane: Access JWT, local bypass, account actions
                    #   pnpm -C apps/studio test           shortcut registry: collisions, docs/shortcuts.md
                    #   pnpm -C apps/mobile test           calibration, EXIF, framing, lens, zoom, layouts, lights
pnpm build          # scripts/build-check.sh, dry runs only, nothing is deployed:
                    #   vite build in apps/studio and apps/admin
                    #   scripts/csp-hash.mjs --check: each _headers CSP still allows its index.html inline script
                    #     and every https:// origin its code loads from (#559)
                    #   wrangler deploy --dry-run in apps/worker and apps/admin (tracked local wrangler.jsonc,
                    #     after the Vite builds: both serve them as assets)
                    #   expo export --platform android in apps/mobile: proves Metro can bundle
```

The Workers' typechecks need `worker-configuration.d.ts` (gitignored): `pnpm -C apps/worker types` and `pnpm -C apps/admin types` generate them (`make init` does both; `pnpm typecheck` does it when they are missing). Regenerate them after changing a `wrangler.jsonc`.

What each test suite covers, the route-test helpers and the rule for new routes: [testing](testing.md).

**CI** runs the same lane on every pull request and every push to `main`: `.github/workflows/ci.yml`, one job per step (`lint`, `typecheck`, `test`, `build`), plus `expo-doctor` as a step in `build`. It is still advisory: it fails while an Expo package trails the SDK's expected version, and with the 7-day cooldown the newest patches arrive a week late. Align with `npx expo install --check` in `apps/mobile`, setting the versions by hand where the expected one is younger than 7 days, then rebuild the dev build (`make dev-build`) and test on the phone. Once `npx -y expo-doctor@1.21.4` passes, the step's `continue-on-error` goes and it blocks (#223). The four jobs are required checks on `main`: a red check is fixed, never bypassed (no `gh pr merge --admin`). A fifth job, `audit`, runs `pnpm audit --prod --audit-level high` as an advisory step: it is not a required check, stays green and shows findings as a warning; fix them with a dependency bump inside the cooldown.

Third-party actions in `.github/workflows/` are pinned to a full commit SHA with the version as a trailing comment (`uses: actions/checkout@<sha> # v7.0.1`). To bump one, resolve the new tag's commit (`gh api repos/<owner>/<repo>/git/ref/tags/<tag>`, and for an annotated tag once more through `git/tags/<sha>`) and change the SHA and the comment together, in every workflow that uses it.

**Lint findings** are fixed in the code when the fix is obvious and keeps the behaviour. A rule that only produces false positives or fights a deliberate pattern is switched off in `.oxlintrc.json` with a one-line comment saying why; no inline disables. A finding that looks like a real bug is a bug: fix it on its own, not as a lint cleanup.

The admin plane locally: part of `make all`, or alone with `make admin` (`pnpm -C apps/admin dev`: Worker on :8788 on the app's local D1, board on :5174, no Access: see [admin](features/admin.md#local)).

## Local API + Studio

```sh
pnpm dev:init       # once per checkout: gitignored dev files + local D1 migrations
pnpm dev            # worker on :8787 + Studio on :5173 (proxies /api and /health to 8787)
pnpm dev:worker     # or separately
pnpm dev:studio
```

`dev:init` never overwrites existing files. It creates:
- an empty `apps/studio/dist`: `wrangler dev` refuses to start without it (and after `pnpm build` replaced the folder it can answer `/` with 401 until it notices: `touch apps/studio/dist/index.html`)

The Vite dev servers watch their shared packages' folders as a whole (the Studio every `packages/*/src` there is when it starts: a new package counts after a restart, the admin board `packages/ui/src`): files outside an app's root are otherwise watched one by one, and a git branch switch replaces them, so later edits to a shared package went unseen until a restart.

`preact/compat` is in the Studio's bundle (portals: `Floating`, `Dock`, `useSort`), and once loaded it turns `onChange` on text inputs into `onInput` for the whole app. So `onChange` on a text field runs with every key, not when it is left: a field that saves uses `onCommit` ([design](design.md#fields-that-save)).

Local D1 and R2 state lives in `apps/worker/.wrangler/state` (delete it to start fresh, then `make init`). Local data is separate from production: say which one you mean. A checkout from before the rewrite's schema baseline (step B0, #372) holds the first app's database, on which the new baseline fails: delete that folder once and run `make init`.

Demo data: `pnpm dev:seed` (Worker running) builds the project "Ruinenlust", the root seed, which has something for every part of the app ([below](#the-seed-ruinenlust)).

A second, throwaway project for checks that need more or other files (72 folders, so the trees scroll; pictures at 4000 px, also upright; a breakdown with a second one waiting for its review; its pictures come from the network) is "Stock demo" (`scripts/seed-stock.mjs`; also compositions with lights and two flows, "Quay night" with a set on its stage and "Rooftop, dusk"; the lights name the account's own Aputure MCs, if it has any; two scripts: "The quay", broken down once and rewritten since, with the review of a second breakdown to open, and one read from Fountain): `pnpm dev:seed:stock [count]` (Worker running) adds 30 photos by default, with stock pictures from picsum.photos in three sizes, stated EXIF (so each has an angle of view), three collections, a folder "Scouting archive" with 72 folders in it (so the folder trees scroll), an optics preset, and on the photos "taken" with the camera the frame it was taken with. Ids come from the seed, so a re-run adds nothing twice. It signs in as `dev@localhost` (or `SEED_EMAIL` / `SEED_PASSWORD`) and refuses any API other than localhost. Then two sketches (one on paper, one on a photo), a shot with an internal sketch and a progression, and a timeline; and a set, a location, a board with files placed on it and one with areas (a set's holding two shots', and one for the status Approved; the properties Set and Status are made for them). And compositions: a floor plan, two light bars, the template "Car" (its two headlights are a light group) with three instances, the set "Pier 4 at night" that holds the plan and two cars; "Car 1" also stands on "Quay board", in the sketch "Arrival, blocking" and in the progression "Car across the stage" of the shot "Playback check". A sketch and a board get their picture when they are first saved in the editor; compositions, and what shows some, when the project is opened in the Studio. And three shot lists, dated from the day it runs: "Harbour day 1" today (shots left, done and skipped, a block with a time and two without), one of three days ago, one of next week, with the properties Light, INT / EXT, Lens, Shot no., ID and Position they show; a re-run puts them back to that.

API smoke tests with `curl` against `localhost:8787` sign in first, as everywhere (`dev@localhost` / `openclapper-local-dev`, from `make init`):

```sh
T=$(curl -s localhost:8787/api/auth/login -H 'content-type: application/json' -d '{"email":"dev@localhost","password":"openclapper-local-dev","client":"mobile"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).token')
curl -H "Authorization: Bearer $T" localhost:8787/api/projects
```

**The second factor** (#544) is off for `dev@localhost` (`--second-factor off` of `scripts/user.mjs`, the switch every account has), so curl and a fresh browser sign in with the password alone. `lena@localhost` has the code by e-mail: the Worker's log shows it, its first line. An answer with `step` instead of `token` is that step (`POST /api/auth/step { step, code }`, [api](api.md#the-second-factor-544)). Passkeys work in the local Studio, made for `localhost` and its one port; in headless Chrome through the DevTools protocol (`WebAuthn.addVirtualAuthenticator`, Playwright's `newCDPSession`). Through the tunnel of `make mobile` there is no mail, no passkey and no key for authenticator apps, so the phone signs in to an account without an app with the password alone; to try the app's code there, put a `SECOND_FACTOR_KEY` of 32 characters into `apps/worker/.dev.vars` before setting the app up.

**Registration** (#749) is on locally after `make init`: `mira@example.com` waits for approval (admin board) and `jonas@example.net` has not confirmed the address; Mira has the password above, Jonas none yet: register his address again and set one behind the link. No mail is sent: the Worker's log shows each one with its link (`mail (local, not sent)`). That, and registration with it, is there only for requests to `localhost`: through the tunnel of `make mobile` the phone sees an installation without mail. Turnstile shows with Cloudflare's [testing keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/) in `apps/worker/.dev.vars`: `TURNSTILE_SITE_KEY="1x00000000000000000000AA"`, `TURNSTILE_SECRET="1x0000000000000000000000000000000AA"`.

More accounts: `node scripts/user.mjs --email you@example.com` (password from `OPENCLAPPER_PASSWORD` or asked). `--features flows-hardware` gives the account Flows and hardware ([accounts](features/accounts.md#features)); `make init` gives it to `dev@localhost`. A database from before has accounts without: run `make init` again, or use the local admin plane.

**The second local account**, `lena@localhost` with the same password (`make init`, #748), is what most people are: without the feature, and, once the seed ran, an editor of Ruinenlust and of nothing else. Look at a change with both: nothing of Flows, lights, remotes or other projects may show with Lena's. In one browser a second profile or a private window keeps both signed in.

Worker tests (unit and route tests, see [testing](testing.md)): `pnpm -C apps/worker test`.

Agents can click through the Studio with the Playwright MCP: headless Chrome against `localhost:5173` (`pnpm dev` running). It is set up per machine, not in the repo: `claude mcp add playwright -- npx -y @playwright/mcp@latest --headless --isolated`, then `npx playwright install --with-deps chrome`. Snapshots land in `.playwright-mcp/` (gitignored). The phone app cannot be driven this way.

## The seed Ruinenlust

```sh
pnpm dev:seed                                    # into the Worker on :8787 (make all or pnpm dev:worker, after make init)
API_URL=http://localhost:9000 pnpm dev:seed      # into another Worker of this machine; anything but localhost is refused
```

The project comes from a real one (#709), rebuilt in today's model: its photos, sets, shots, collections, flows, sketches, shot list and preset. The script with its breakdown, the cars as compositions, the fourth flow, the boards "Pictures by set" and "Prop brainstorm" and what the props hold are invented, and so is the location's position: it is not where the pictures were taken. Files of people and devices are not in it, no light names a device.

**Running it again** adds nothing twice, since every id follows from a key in the data. It puts the seed's files back to the data, shot lists to today, and leaves alone what somebody added, what is in the recycle bin or open in an editor (both are named at the end), the images of a photo that is there already, and a script that was broken down. After a larger change start with an empty local database (delete `apps/worker/.wrangler/state`, `make init`).

**The pictures** (45, `seeds/ruinenlust/photos`) are kept in Git LFS. Install [git-lfs](https://git-lfs.com), then once per checkout:

```sh
git lfs install --local && git lfs pull
```

Without them the seed says so and writes nothing. Nothing else reads them: lint, tests and builds do without, and CI does not fetch them (`actions/checkout` skips LFS unless told otherwise). Only one JPEG per photo is stored, 1280 px; the seed makes the preview and the thumbnail with `sharp`, and the pictures of the sketches (`scripts/seed/draw.mjs`). Those of compositions, boards, progressions and the timeline are made by the Studio, when the project or the file is opened.

### Changing it

| In `seeds/ruinenlust` | What |
| --- | --- |
| `project.json` | The project, its picture and master timeline; the script's file and the words tagged in it, by category; under `content` what the breakdown's files hold (keys, and folders as `{ key: "content-folder:<slug>", name, content }`) |
| `photos.json` | The photos: name, place, time of day, values, frames. `photo:<name>` is `photos/<name>.jpg` |
| `script.fountain` | The script. Its first breakdown makes the scenes, characters, props … |
| `files/*.json` | Everything else, a list per file; which file an entry is in means nothing |

An entry is a file of the project: `key` (`<type>:<slug>`, it gives the id, so a new key is a new file), `name`, and where needed `in` (the folder or collection, or a fixed folder by its key: `desktop`, `settings`, `photo`, `shot`; left out, a file lies in its type's [default folder](features/files.md#default-folders)), `inside` (the file it is internal to), `content` (keys, in order) and `values` by property. `"@<key>"` anywhere stands for that file; what the breakdown makes has keys too (`@scene:5`, by its number; `@character:inka`, `@prop:car-key`). What the breakdown made gets values in `project.json` (`script.values`, by key), and `starters` there names the file types whose [starter properties](features/team.md#the-starter-properties) the project has (`property:team-<starter>`); the people are `files/team.json`, all invented, with addresses in `.example` only. A day in periods may be `@today+7`, as in a shot list. Then what its type holds:

| Type | Fields |
| --- | --- |
| `sketch` | `paper` (`aspect`, `color`; or `photo`, `look`), `objects` |
| `composition`, `template` | `objects`, `lights` and their light `groups`, a template's `exposed`; an instance `of` and `set` instead. One comes after those placed in it |
| `board` | `surface`, `objects`; places in thousands of px |
| `progression`, `timeline` | `stage`, `tracks` from the back to the front, their `clips` |
| `shotlist` | `date` (`@today`, `@today+7`), `call`, `location`, `rows`: `[shot, minutes, state]` or `{ block, minutes, state }` |
| `shortcut` | `to` or `app` |
| others, `flow` too | `body`, as the app stores it |

What can be worked out is left out (`scripts/seed/data.mjs`): references, ids, line styles, the size of a text, a stencil's drawing (`icon` names it), where a clip starts (after the one before it) and how long it lasts (2 s), the height of a file on a board, the box of a placed composition (`at` is its middle). An object that something else names (a template's `exposed`, a light's composition) gets an `id`.

`node --test scripts/seed-data.test.mjs` checks all of it with the model's rules and names the entry that is wrong; no server is needed.

**A new photo.** The repository is public and a push cannot be taken back, so look at the picture first: no people (also no finger at the edge), number plates, house numbers, signs, documents, screens. Then:

```sh
node scripts/seed/pictures.mjs add ~/picture.jpg wall-corner   # 1280 px, encoded anew without any metadata
node scripts/seed/pictures.mjs check                           # nothing but the picture is left in any of them
git lfs ls-files                                               # after git add: the new one is listed, so it is a pointer in git
```

and an entry `photo:wall-corner` in `photos.json`. No real position, name or device goes into the data.

## Export of a project

`scripts/export-project.mjs` reads one project of an installation into a local folder: the source the maintained seed (#709) is made from. It only reads: apart from the sign-in (it asks for the code of a second factor) it sends GET requests, and refuses anything else before it leaves (tested, `export-project.test.mjs`).

```sh
read -rs EXPORT_PASSWORD && export EXPORT_PASSWORD      # typed, not shown, not in the shell's history
EXPORT_URL=https://staging.example.org EXPORT_EMAIL=you@example.org node scripts/export-project.mjs "Name of the project" [folder]
```

It signs in with an account that can see the project (viewer is enough), as the phone does. Address, e-mail and password come from the environment and are neither written nor printed. The folder is `seed-export/` when none is named (gitignored). **What it holds is private** (people, places, the photos' EXIF with their position) and this repository is public: nothing of it is committed as it is.

| In the folder | What |
| --- | --- |
| `project.json` | The project (description, extensions, master timeline, picture), the server's release, how many files of each type, and `missing`: images that could not be fetched |
| `files.json` | Every live file, internal ones and the Settings folder with the property definitions included: `type`, `body`, `refs`, `values` by property id, `container`, `internal_of`, and `path`, the names on the way to it; a photo's facts in `photo`; `images`, where its pictures are |
| `photos/<id>/` | `thumbnail`, `preview`, `original`, as far as the server has them |
| `renders/<id>/` | A drawing's stored picture and thumbnail |

A second run fetches only what is not here yet, except the drawings' pictures. The recycle bin, checkpoints of scripts, devices and the account's home are left out. The session the sign-in makes is not ended (that would be a write); it runs out by itself.

It is written for release v0.24.0, whose model is older (canvases, progressions, timelines and shot lists in their old shapes): the bodies are exported as they are, nothing is converted. It was tried on that release's Worker and on today's.

## The specimen app

`make specimen` (`apps/specimen`, <http://localhost:5175>, no Worker needed) is two things:

- **Cards**: the overview of the UI library (`@openclapper/design`): colours, type, spacing, icons, brand and every component group, most in Light and Dark side by side. A new component gets its demo in its group's card (`src/cards/`, listed in `src/registry.ts`).
- **Boards**: the place for prototypes, design workshops and audits (every hover state of the app side by side, a new page, a small change to a feature). Prototypes are built here and handed over as a link to a board or a frame, not as artifacts or separate pages. Not a Storybook: no stories, play functions or prop tables.

### A board

A board is a surface to pan and zoom, holding **frames** that run real code. One file per board, `apps/specimen/src/boards/<id>.tsx` (the file name is the id; an optional `<id>.css` beside it, its classes with a prefix of the board's own, since every board's CSS loads on every page). It is found by itself and listed under "Boards" in the navigation; there is no list to keep.

```tsx
import { defineBoard, useParam } from "../board";

function Toolbar() {
  const [variant, setVariant] = useParam("variant", "a"); // kept in the link: ?variant=b
  return …;
}

export default defineBoard({
  name: "Taskbar hover states",
  issue: 537,                              // optional: links the issue in the board's bar
  rows: [                                  // laid out row after row; no positions are stored
    { heading: "Today", note: <p>What to compare.</p>, frames: [
      { id: "bar", title: "Taskbar", size: { w: 900, h: 60 }, Component: Toolbar },
      { id: "phone", title: "On the phone", size: "phone", device: true, Component: … },
    ] },
  ],
});
```

- **Sizes**: free `{ w, h }` in CSS px, or a preset: `"phone"` (412 × 852), `"tablet"` (800 × 1216), `"desktop"` (a Studio window, 1280 × 800). With `device: true` the board draws the Android device (`src/board/AndroidFrame.tsx`) around the frame; the size is then the screen inside it.
- **Rows** carry an optional `heading` and `note` (text or JSX) above their frames; a row may be a note alone. Steps of a prototype go one after the other, variants side by side.
- **A frame is an embedded page**: an iframe on the frame's own route, rendering only its component at 100 %, so overlays (menus, popovers, dialogs), viewport units and shortcuts behave as in the app at the frame's size. The board scales the iframes; frames outside the viewport are not mounted (a placeholder of the same size), so a frame scrolled far away starts afresh. Eight frames load at a time, the others wait as placeholders: a board fitted to the window has all of them in sight.
- **Using the board**: the wheel pans (Shift: sideways), Ctrl or ⌘ with the wheel or a pinch zooms around the pointer, dragging the ground (or anywhere with Space held, or with the middle button) pans; Fit and 100 % in the bar. A frame takes the pointer only once clicked (it is marked with an accent ring); Escape or a click outside gives the board its pointer back (an Escape that closes a menu inside the frame does not).
- **Light and Dark**: one switch for the whole board in its bar (`?theme=dark` in the link), and one per frame in its title bar.
- **Fake data**: `src/boards/fixtures/` holds a small fake project typed against `@openclapper/model` and the Studio's records (`FileRec`), so the typecheck breaks when they change; `fixtureErrors()` checks every body against the model's rules.
- **Real code**: frames import `@openclapper/design`, and Studio parts through the alias `@studio/…` (`apps/studio/src`). Only parts that need neither the Studio's store nor a server run there: most Studio parts reach the store, the API client or `instance.ts` (which asks the server for its build on import) through `fileKinds.ts` or `shots/picture.ts`; what cannot run without them is rebuilt in the prototype. Check with a build (`pnpm -C apps/specimen build`) that `/api/` calls did not come along.
- **When it is decided**, the board is removed, or what it settled becomes a design-system component with its card.

One board at the moment: `talking` (#744), the rich-text field, threads on a file and Chat. `menus` and `icons` (#709), `property-graph` (#731), `taskbar-overflow` (#735), `folders-tasks` (#742, #746), `home` (#748), `team` (#743), `content-folders` (#774) `registration` (#749) and `second-factor` (#544) are built and gone; what they settled is in [design](design.md), [properties](features/properties.md#the-graph), [desktop](features/desktop.md#taskbar-launcher-palette), [files](features/files.md#default-folders), [home](features/home.md), [accounts](features/accounts.md), [team](features/team.md), [contents](features/files.md#content) and [board](features/board.md#areas). To add one, create `apps/specimen/src/boards/<id>.tsx` as above; it appears in the navigation by itself.

### Links

Every page has its own link, so a page, a board, a frame or a state inside one can be handed over as a URL:

| Link | Shows |
| --- | --- |
| `#/card/<id>` | a card (`#/` alone: the first card) |
| `#/board/<id>` | a board, fitted to the window |
| `#/board/<id>/<frame>` | a board, zoomed to that frame (each frame's title bar copies this link) |
| `#/frame/<board>/<frame>` | one frame alone, what the board embeds ("open alone" in its title bar) |

A query after any of them keeps state: `?theme=dark`, and whatever the board's frames keep with `useParam(name)` (`?variant=b`); a board passes its query to every frame, and a value set inside a frame goes up to the board's link. A link that matches nothing says so, with a way back.

## Testing extra OS windows

The Studio's extra OS windows (#567, [desktop](features/desktop.md#extra-os-windows-567)) are pop-ups: Playwright shows them as pages of the same context. It starts Chrome with the pop-up blocker off (`ignoreDefaultArgs: ["--disable-popup-blocking"]` switches it on) and tells every page that it has the focus. Several monitors: `--screen-info={0,0 1300x1000}{1300,0 1300x1000}` in headless Chrome, the permission with `Browser.setPermission` over CDP. A pointer that crosses OS windows needs a real display (Xvfb with a window manager and xdotool).

## The stencils

The stencil picker's set (#553, [sketch](features/sketch.md), "Stencils") is a committed data file, `packages/draw/src/stencil-set.json`: Tabler's outline icons without its brand logos (4,855) and eight film glyphs drawn in-house, each with its name, tags and drawing as path data. Nothing imports its content: `stencilSet.ts` has only its address (`?url`), so a build writes it as a file of its own and the picker fetches it. It is not a dependency; it is written again when `TABLER_VERSION` in `packages/design/src/core/glyphs.ts` changes (a test fails until then):

```sh
curl -sSfLO https://registry.npmjs.org/@tabler/icons/-/icons-3.51.0.tgz && tar xzf icons-3.51.0.tgz   # in an empty folder outside the checkout
node packages/draw/scripts/stencil-set.mjs <that folder>/package
```

Placed stencils carry their own drawing, so a new set never changes them. Tabler Icons are MIT; the licence is in `packages/design/assets/icons/LICENSE-tabler.txt`, as for the UI glyphs.

## Ports

Every local server has its own port, and each Worker its own debugger port; the table is `scripts/ports.mjs` (`node scripts/ports.mjs list`):

| Server | Port | Debugger |
| --- | --- | --- |
| Worker (`make worker`, `make dev`, `make mobile`) | 8787 | 9229 |
| Studio (`make studio`, `make dev`) | 5173 | |
| Admin board (`make admin`) | 5174 | |
| Admin board's Worker (`make admin`) | 8788 | 9230 |
| Design specimens (`make specimen`) | 5175 | |
| Metro (`make mobile`) | 8081 | |

No server moves to another port when its own is taken (Vite `strictPort`, wrangler `--port`, Expo `--port`). Every start command (`pnpm dev`, `dev:worker`, `dev:studio`, `dev:admin`, `dev:specimen`, `dev:mobile`, `make all`) first checks its ports and, when one is taken, says which process holds it and how to stop it (`make all` running: use it or `make all-down`). `scripts/ports.test.mjs` keeps the configs and commands in step with the table.

## Phone dev loop (development build)

```sh
make dev-build      # once, and after every native change: "OpenClapper Dev Local" APK into the Windows Downloads folder
make mobile         # local Worker behind a quick tunnel + Metro for the dev client; the phone works on LOCAL data
make all            # all of it at once: Worker, Studio, admin board and mobile in one tmux session ("openclapper"), one pane each
make all-down       # stop all of it and close the session · make all-restart: restart the servers in place
make studio      # beside it: the Studio on :5173 against the same local Worker
```

- **The development build** (the dev client) is this app with its native modules plus Expo's dev launcher and menu (`expo-dev-client`). It loads the JavaScript from Metro, so Fast Refresh works as in Expo Go. Rebuild only when the native side changes: a new native module, a plugin or permission in `app.json`, an SDK upgrade. A bundle that calls a native module the build lacks fails at runtime. It comes as two installs, side by side, because Android installs no update signed with another key:
  - **OpenClapper Dev** (`org.openclapper.dev`) from Google Play's internal track: a release build signed with a deployment's key that keeps the launcher and menu (`app.config.ts`, `withDevClientInRelease`), built by Build phone app with `variant: dev` ([Play Store](self-hosting.md#play-store)). After a native change, build it once with `track: internal` and Play updates the phone.
  - **OpenClapper Dev Local** (`org.openclapper.dev.local`): the keyless debug build, `make dev-build`, for quick native iterations without waiting for Play.
- `APP_VARIANT` switches `app.config.ts` to another name, package id, scheme and icon set: `development` (the dev client for Play, and `make mobile`), `development-local` (`make dev-build`; same scheme and icons, so Metro's QR code opens either dev client), `local` (`make apk-local`, also green), `staging` (Build phone app, clay); unset is production, any other value fails. Each has its own package id, so it installs next to the production app with its own storage. The Studio and admin dev servers show the green icons too (tab, installed app); builds the real ones ([design](design.md)).
- `make dev-build` = `VARIANT=dev scripts/apk-local.sh`: `expo prebuild` and `./gradlew assembleDebug` in the Docker toolchain, no account. Signed with the debug key of Expo's prebuild template, the same on every machine. Install the APK from Downloads once (allow installs from the file manager); later builds install over it.
- **On GitHub instead**: Actions → **Build phone app** → Run workflow with `variant: dev` (in a deployment repository its Build phone app workflow passes the same input). Same runner setup as the release build. With the four key secrets in the environment it builds OpenClapper Dev (APK and App Bundle; `track: internal` uploads the bundle); without them OpenClapper Dev Local, `openclapper-dev-local-<version>-<commit>.apk`, from the same template debug key, so it installs over a local `make dev-build` and vice versa. Either is the run's artifact for 3 days.
- In the dev client, open the `exp.direct` URL Metro prints (or pick the server in the launcher). Shake or the notification opens the dev menu.

- `scripts/dev-all.sh` (`make all`) opens a tmux session `openclapper`: Worker, Studio (:5173) and admin board (:5174, its Worker on :8788) stacked on the left, `make mobile` on the right (it and the admin pane wait for the Worker: mobile only adds a tunnel to it, and the admin board's Worker shares its local D1); it checks every port first, and a **control strip** across the bottom showing which servers answer (● up, ○ down). Click it, then `r` restarts the three servers in their panes, `q` stops everything and closes the session, `d` detaches. Mouse mode is on, panes stay open after a crash so the error is readable, and running `make all` again attaches. Ctrl-C in a server pane stops just that server and leaves a shell to run it again. From another terminal: `make all-down` (Ctrl-C to every server, then it stops anything started from this repo that still listens on one of the ports below, plus a stray `cloudflared`; other folders' processes are left alone, then the session closes) and `make all-restart` (the same as `r`).
- `scripts/mobile.sh` starts `wrangler dev --tunnel` on :8787, or, when `make dev`/`make worker` already runs there, only a quick tunnel to it (`wrangler tunnel quick-start`), waits for the `https://….trycloudflare.com` URL (a tunnel name only; the error messages name `api.trycloudflare.com`), tries four times with pauses of 15, 45 and 90 s when no quick tunnel can be had (they have no uptime guarantee: timeouts, 429), checks for up to a minute that the tunnel answers `/api/ping` (the name looked up at Cloudflare's DNS, since a local resolver that asked too early keeps the "no such name" for minutes; only a warning if not), then starts Metro (`expo start --dev-client --tunnel --clear`) with `EXPO_PUBLIC_API_URL` set to it and `EXPO_PUBLIC_STORAGE_SCOPE=local`. It refuses to start while an `apps/mobile/.env*` file sets `EXPO_PUBLIC_*`: in development Expo serves those files ahead of the environment (`expo/virtual/env`), so the app would talk to that server instead of the tunnel. Ctrl-C stops both; the Worker runs in its own process group, so its `cloudflared` stops with it. Both tunnels are needed because WSL2 in NAT mode is not reachable from the phone over LAN.
- **A change of a shared package while it runs** (also a branch switch): Metro runs the changed module and what imports it again in the running app. A module that registers something by name (a file type, an extension, a device kind, a part of a composition) calls `registersHere` of `packages/model/src/registry.ts` before it does; then its second run replaces what its first one registered, while two definitions under one name still throw. The Studio's and the specimen's Vite reload the page for the model and the extensions.
- Expo Go no longer runs the app: react-native-vision-camera (issue #26) is a native module it does not ship.
- Sign in once with `dev@localhost` / `openclapper-local-dev`: `make init` (`scripts/dev-init.sh`) makes that local user.
- The `local` scope keeps the phone's local queue, caches, drafts and session apart from production's (`src/kv.ts`: prefixed kv keys and photo folders), so a production build on the same phone never sees them.
- The tunnel URL is new on every run, so Metro starts with `--clear` (the URL is inlined into the bundle). While it runs, the local Worker is public at that random URL; like production, it answers only with a session.
- Production is reached only by a production APK, built for a deployment ([self-hosting](self-hosting.md#the-phone)). The local loop needs no deployment settings: the quick tunnel takes no account.
- If the tunnel fails with `Cannot read properties of undefined (reading 'body')`, an old ngrok session is still registered: wait 30 s or set `EXPO_TUNNEL_SUBDOMAIN`.
- Expo changed a lot. Read the versioned docs at https://docs.expo.dev/versions/v57.0.0/ before using an Expo API (`apps/mobile/AGENTS.md`). Example: `expo-file-system` exposes `File`/`Directory`/`Paths` with sync `copySync`, `textSync`, `write`, and `File.downloadFileAsync`.

## Deploy and migrations

Not from this checkout: deploying and production APKs belong to a deployment, which runs the GitHub workflows (`deploy-server.yml`, `build-phone-app.yml`) with its own variables and secrets ([self-hosting](self-hosting.md)). The reference installations (production and staging) deploy from the repository `OpenClapper-dev/deploy`, which holds this one as a submodule; nothing in this checkout reads its settings, and none of its workflows runs a target of this Makefile. Versions and releases: [releasing](releasing.md). The tracked `wrangler.jsonc` are for local development only.

- The owner runs production deploys. AI sessions prepare the change and the migration, then ask.
- Migrations are additive: always a new numbered file. Locally: `pnpm -C apps/worker migrate:local` (`make init` runs it).

## APK builds

- **The development build** for the phone loop: `make dev-build`, or Build phone app with `variant: dev` (above).
- **OpenClapper Local** (`org.openclapper.local`, the green icon): `API_URL=https://… make apk-local` (a LAN address of `make worker` works too). A complete app with the JavaScript inside, signed with the template's debug key, so it builds from a fresh clone without a secret. It installs next to every other build and updates none of them. A quick-tunnel address changes with every `make mobile`, so for the tunnel the dev build fits better.
- **Production and staging APKs** belong to a deployment: its Build phone app workflow builds them for its `APP_URL` and signs them with its key from its GitHub secrets ([self-hosting](self-hosting.md#the-phone)). Nothing here builds them or reads a key.

`scripts/apk-local.sh` builds in a Docker container (`docker/android.Dockerfile`: JDK 17, Android SDK 36, build-tools 36.0.0, NDK 27.1.12297006, cmake 3.22.1; nothing installed in WSL). Node comes from `.nvmrc` and pnpm from `packageManager` (via corepack): the script passes both as build arguments, so the image is rebuilt when either changes. The CI's Build phone app uses the GitHub runner's preinstalled SDK instead; both files point at each other, so check the other when an SDK platform, build-tools or NDK version changes.
- Once: Docker Desktop → Settings → Resources → WSL integration → enable this distro.
- It builds the image (cached after the first run), then in the container with the repo mounted and Gradle's cache in the `openclapper-gradle` volume: `expo prebuild --platform android` (generates the gitignored `apps/mobile/android/` from the template in `node_modules/expo`, removed again afterwards) and Gradle. It writes `~/openclapper-builds/openclapper-dev-<commit>.apk` (the local one `openclapper-local-<version>-<commit>.apk`) and copies it to the Windows Downloads folder (`DOWNLOADS=…` overrides).
- `VARIANT=local` (`make apk-local`) needs `API_URL=…` and nothing else: Gradle's release build type, signed with the debug key because no `ANDROID_KEYSTORE` is set. Release signing comes from a config plugin in `app.config.ts` that reads `ANDROID_KEYSTORE*` at Gradle time; the Build phone app workflow fails a release or staging APK that still carries the debug key. The first run downloads Gradle's dependencies (several GB); later builds take about 10 minutes.
- Native code is compiled only for `arm64-v8a` (`-PreactNativeArchitectures`; `ANDROID_ABIS=arm64-v8a,x86_64` for an emulator, comma-separated). All four architectures would take about four times the native build and the APK size.
- `versionCode` and `versionName` come from the root `package.json` version (`app.config.ts`), the commit from `GIT_COMMIT`.

## Debugging on the phone

Turn on Settings › Debug log, reproduce, then share the log ([debug log](features/debug-log.md)). Worker logs: Workers observability is enabled (`wrangler.jsonc`), queryable in the Cloudflare dashboard or through the API.

**Typing over adb** (`input text`) only with a text field open: outside one the dev client takes letters as shortcuts, `p` for its performance monitor, which opens Android's page "Display over other apps".

**Without the server, the device left as it is:** Settings › Debug log › **Pretend the server is away** (development builds only, kept over a restart). Every request, upload and download then fails as on a dead network, what is under way is cut off and sockets drop; the app has to find that out by itself, unlike with its offline mode, which asks nothing. Pages in a web view (maps, the Studio's editors) and pictures the image view loads itself still reach the network, so flight mode stays the real test.
