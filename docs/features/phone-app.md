# Phone app overview

> **Mid-rewrite (epic [#371](https://github.com/OpenClapper-dev/core/issues/371)), step B3 ([#375](https://github.com/OpenClapper-dev/core/issues/375)).** The phone app is rebuilt on the new model: this page describes the rebuilt app. Specification: [03 capture](../rewrite/03-capture.md), [09 shells](../rewrite/09-shells.md), [U5 phone](../rewrite/ux-5-phone.md). The first app's phone code is at tag v0.16.0.

One app for phones and tablets. Its apps come from one catalogue and the person chooses, per device, which are tabs.

## Builds

One app, five installs side by side, each with its own package id, storage and icon colour (`APP_VARIANT`, `app.config.ts`): **OpenClapper** (production, blue), **OpenClapper Staging** (`org.openclapper.staging`, clay, for a staging installation; built by Build phone app, same signing key), **OpenClapper Dev** (`org.openclapper.dev`, the dev client from Google Play, moss, JavaScript from Metro), **OpenClapper Dev Local** (`org.openclapper.dev.local`, the same dev client debug-signed, `make dev-build`) and **OpenClapper Local** (`org.openclapper.local`, moss, debug-signed, `make apk-local`). Each talks to the server built into it; the Settings footer names it ([development](../development.md#apk-builds), [self-hosting](../self-hosting.md#the-phone)).

## Shell (`apps/mobile/App.tsx`, `src/shell/`)

- **Start-up** (#523): the start-up clapper of the design system (`src/ui/bootClapper.tsx`, built in React Native with `react-native-svg` and `Animated`, the web's drawing and timings from `@openclapper/design/boot`; still under the system's reduced motion) covers the app while it starts. The shell has one wait of its own, its fonts (the slate says "Fonts"); everything else it reads from the phone at once, and sync and the link run behind. Then the slate says Action, claps (700 ms) and the app, drawn underneath meanwhile, shows. Once per launch; not when the app opens on the sign-in gate, and gone at once if the gate comes up meanwhile. The native splash before it is Android's own starting window (the app has no `expo-splash-screen`), which goes at the first frame; the clapper's ground is the theme's background.
- **One tab bar for every app**: under the screen held upright, at its right edge held in landscape. A label is never cut: a tab is as wide as its label (at least 48 dp), room left over is shared out, and tabs that do not all fit scroll (the bar fades out at that end, the tab in front is brought into view). A label keeps its weight when its tab is chosen; the accent pill marks it. The app turns with the device. Either way the screen and the tab bar keep clear of the system bars (the status bar on top, the navigation or gesture bar at the bottom or side; #426: in landscape they used to run under both).
- **Tabs per device**: the device file's `tabs` (below), in its order, without apps this build does not have (they stay in the file, for a later build or the Studio), and Settings always last. A new device starts with Camera, Media, Shots, Settings. Apps stay mounted once opened, so switching tabs keeps their state.
- **Gates** (`shell/VersionGate.tsx`, `shell/Gates.tsx`, `shell/signin.ts`): a server on another release comes first: nothing works until both are on the same ([offline](offline.md#the-same-release-srcreleasets-srcnetts-srcshellversiongatetsx-709)). Without a session the app opens on the sign-in gate: sign in (email and password, the Studio's account, client `mobile`, a bearer token in the keystore, `src/auth.ts`) or continue without an account. "Create an account" and "Forgot password?" (where the installation has them) open the Studio's pages in the browser; while an account is not active, signing in says why instead of the form: waiting ("Check again"), declined, blocked ([accounts](accounts.md#registering)). After the right password the form goes on to the code, a recovery code or a passkey (`shell/Factor.tsx`, #544, [accounts](accounts.md#the-second-factor)); once signed in with password and code the app offers a passkey for the phone. "Sign in with a passkey" shows where this build has the module (`modules/passkeys`, Android's Credential Manager, a module of our own), Android is 9 or later and the installation has its two settings; Android asks by itself when the form opens and the phone has one. After an operator's reset, or a factor turned on elsewhere, the gate says why one is signed out. Whoever continued without is not asked again at every start; a request answered with 401 shows the gate again. An app that works in a place shows the list of places instead until one is chosen; Settings is always reachable.
- **Places** (#748, `src/place.ts`, `src/projects.ts`, `shell/places.tsx`): one is at [Home](home.md) or in a project. The list of places has Home first, "Yours alone", then the projects (one where one may only look says so), then New project. The place stands under the title of every tab and in the camera's readout; a tap there opens the list over the app. A project that was deleted, or that one does not reach any more, leaves no place chosen: photos never go Home by themselves.
- **Tabs by place**: an app says where it works (`lives` in the registry): Camera, Files, Media, Sketch and Board in every place; Shots, Sets, Locations, Team, Shot list and Flows in a project only, and at home their tabs wait; Hardware and Remotes are the account's, so they are there in every place. Settings › Tabs lists them all and says which are for projects.
- **Flows and hardware** ([features](accounts.md#features), `src/features.ts`): without the feature there is no tab, no choice, no camera control and no light of them. It is read with every sync and kept for offline; before it was read once, what the project has on decides.
- **Android back**: a sheet or a page of an app goes back first (`shell/back.ts`), then the first tab, then out of the app.
- **Sync** (`src/sync.ts`): projects first (a project made on the phone is created on the server; a name that exists there makes the phone take that project and repoint what refers to the old id), then the preferences and the device, then the steps other modules add. It runs at start, on sign-in, when the app comes to the front and when the server answers again. Whether it answers is asked, not assumed ([offline](offline.md#is-the-server-there-srcnetts)). Between syncs, while the app is in front, the socket of the account home (`src/liveRoot.ts`, `/api/live/root?home=1`; #709) says when the preferences were changed in the Studio or on another device, and only then are they read again.
- **Pull down to refresh** (#525, `usePullRefresh` and `Screen`'s `onRefresh` in `src/ui/`): every list of server data loads again when pulled down: Files, Media, Sketch, Board, Shots, Sets, Locations, Team (the list; also a shot's, set's or location's page) take the project's files again, Flows its flows, Hardware the mesh networks and the devices and asks the proxy for its state, Settings (the hub and its pages with the account's data: project, this device, camera, appearance) runs the sync. Not the Camera, and not Tabs on this device: its rows are dragged, and Android's refresh takes a drag downwards for itself.
- **Going back finds the list where it was** (`Layers` in `src/ui/chrome.tsx`): what is opened from Files, Shots, Sets, Locations, Sketch, Board or Media (also each folder and collection on the way) lies over the list, which stays mounted below.
- **The keyboard** covers nothing one types for: a `Screen` and a `Sheet` end above it (`useKeyboardOver`; the app draws edge to edge, so Android does not make room), and Hardware's list scrolls its search field to the top.
- **The catalogue** (`src/apps/registry.ts`): an app has the catalogue's id, a label, a glyph, where it works, and its screen.

## Data on the phone

| What | Where | Notes |
| --- | --- | --- |
| Session | Keystore (`src/auth.ts`) | Token, email, user id |
| Projects, the place one is in | `projects.ts` | Made offline or without an account and created at the next sync; one the server refuses says why, the others go on |
| The account's features | `features.ts` | As last read |
| Preferences | `prefs.ts` | The account's `preferences` file, shared with the Studio. The phone sets theme, collection mark, lens names, asking for a collection's name; it writes back only the keys it knows (`knownPreferences`); only what was changed here is sent, key by key ([outbox](offline.md#the-outbox-srcoutbox)), so the Studio's keys stay. A change made in the Studio shows here within a second or two while the app is in front (#709); an answer older than the one here is not taken. A copy works offline |
| This device | `device.ts` | The `device` file of the account (below) |
| Offline mode, the camera's buttons, debug log | `settings.ts` | This phone only |
| Upload queue, the projects' files, image cache | `media/` | [Capture](capture.md#upload-queue-srcmediaqueuets-rules-in-stepsts-tested); one copy of the files per project, and one of the home per account |
| Changes not on the server yet | `outbox/` | [Offline](offline.md#the-outbox-srcoutbox) |

Everything is kept in the key-value store scoped to the server the build talks to (`src/kv.ts`).

## This device (`src/device.ts`, `src/lenses.ts`)

The app registers its device itself (`POST /api/devices/register`, [api](../api.md#devices-devicests)) once signed in, and again at every sync, so model, real lenses, screen size and app version stay current. The fingerprint is `ANDROID_ID` (stable across reinstalls, new after a factory reset, one per signing key, so each build variant is its own device). Kind: a tablet from 600 dp on the short side.

**Real lenses** (`lenses.ts`, tested): read from the camera library (`react-native-vision-camera`).

1. A logical back camera made of several physical ones: each physical camera is a lens, used by setting the logical camera's zoom. That zoom comes from the library's switch factors when there is one per lens change, else from the ratio of focal lengths to the main lens. A lens with neither is left out.
2. Separate back cameras (wide, ultra-wide, tele): each is opened on its own.
3. Otherwise the default back camera only.

Each lens keeps its 35 mm equivalent (`focal35`: Camera2's focal length × 43.27 mm ÷ the active sensor diagonal, from the app's module `modules/camera-optics`, #426; the camera library's own `focalLength` is the physical one on Android and is not used as an equivalent; none means no optics frame on it, as in a dev client built before the module). Each capture compares it with the photo's EXIF `FocalLengthIn35mmFilm` and logs a difference over 10 % and its name as the phone calls it (0.5×, 1×, 5×). Renaming the device and changing its tabs save to the file through the [outbox](offline.md#the-outbox-srcoutbox), so they work offline.

## Camera

The base camera: [capture](capture.md).

## Lists of files (`src/browse/`, #597)

Files and every app's start screen list files with the same parts (`parts.tsx`): what a file looks like, what it says of itself and how it is found do not depend on the app.

- **List or grid**, by the button in the header, remembered per app on this device (`views.ts`). A list first in Files, Shots, Sets and Locations, a grid first in Media, Sketch and Board. On a card a folder's icon keeps its room: the name and the count are cut to the lines that fit under it, also at a large font size (`cardLines`, `listing.ts`).
- **A row**: the picture (its own, a collection's first photo, a shot's cover), what the file is called, its name where that is something else, then the facts: the set of a shot, the location of a set, when it was changed or taken, whether it still waits to be uploaded; a folder what it holds at any depth (`holdsText`, the Studio's words, #596). Where a list goes beyond one folder, also the folder or collection it is in, unless that is the open one.
- **A card**: the picture with the name on it. A photo's card has no name, unless it was searched for.
- **Search** (the magnifier in the header) finds by name, by any property value and by the name of a photo's collection, as in the Studio, and marks what matched; a value the row does not show is named ("Set: Kitchen"). Android's back closes the search first.

## Files (`src/apps/Files.tsx`, #597)

The project's folders with every type in them, as the Studio's [Files](files.md). A tab one adds (Settings, Tabs on this device); off by default.

- **What it lists** (`browse/listing.ts`, tested, on the shared rules in `packages/model/src/browse.ts`): the [default folders](files.md#default-folders) first, in their own order and in their types' colours (`FolderIcon`), a line, then one's own folders and collections by name; photos by when they were taken, the newest first, in a collection and in Photos. Files inside another file and the Settings folder are not listed.
- **Narrowed to a type** by the chips at the top (the chosen one is scrolled into view): Photos (with their collections), Shots, Sets, Locations, People, Sketches, Compositions, Templates, Boards, Shot lists. That is the filter: every file of the type, wherever it lies, each with its folder. **Folders** lists the folders that hold something of it at any depth instead; the last choice is remembered per type on this device.
- **A search looks through everything below the open folder.**
- **Opening:** a folder or a collection opens over the list; a photo, sketch, board, shot, set and location on its page, a scene, a character and what else a [breakdown](script.md#the-types-of-a-breakdown) makes on one with its name and properties (`PropertiesPage.tsx`), a [shot list](shot-list.md#phone-and-tablet) in its tab, or over Files where Shot list is no tab, a script only in the Studio (`FilePage.tsx`, the same as in their own apps), a shortcut what it points at, a shot list and a flow in their tab, if the device has it. Everything else (a timeline, a filter) says that it opens in the Studio.
- **Import** from the phone puts the pictures into the open folder or collection; at the top they go to Photos.
- No lanes, and nothing is moved, renamed or deleted here.

## Start screens (`src/apps/StartScreen.tsx`, #597)

The Shot list tab has its own ([shot list](shot-list.md#phone-and-tablet)): coming and past days, or today's list on a shooting day.

Shots, Sets, Locations, Sketch and Board open on the 24 files of their type changed last, the newest first (as the Studio's start screens, #573), with New (the plus; also offline, but a sketch and a board open in their editor, which needs a connection) and a search through all of them. The last row, **Browse in Files**, says how many there are and brings up Files at that type: the tab, or, where Files is no tab on this device, Files over the app, which back closes. Media has the same last row under all its photos. What is made here lies in its type's default folder; a notice says so and shows it in Files.

## Media (`src/apps/Media.tsx`, `src/media/library.ts`)

- The active project's photos, collections and folders (`GET /api/files`), kept on the phone so Media opens at once and offline; photos still in the queue are merged in with a badge (waiting, preview sent, stuck). Reloads when the tab comes to the front, on pull, at every sync and when an upload's preview arrived.
- **Every photo of the project**, with its collections and sketches. Folders are browsed in Files (#597).
- **Collections stacked or spread out** (a switch at the top, once there is a collection): a stack in its colour with the count and name, opening on its photos; spread out, each photo carries its collection's mark (Settings, Appearance: bar, bar left, dot or frame, the Studio's preference).
- **Import** from the phone (the upload button in the header): [capture](capture.md#what-a-capture-produces-srcmediapipelinets).
- **Select several** (long-press a photo; the header has no tick since #547): **New collection** puts them into one, named by the project's naming pattern (the server's counter, so a number is never repeated; #548), in a random one of the eight colours, in Photos. Also offline; until the server has it, it is called "New collection".
- **Stepping and full screen** (#557, `apps/PhotoViewer.tsx`): on a photo, a swipe left or right goes to the next or previous one of the list it was opened from (its order; opened from a stack, the collection's photos; opened from elsewhere, its collection's or folder's), photos only; the header says where ("3 / 12"); the ends stop, no wrap. A tap on the picture shows it alone on black: swipe there too, pinch or double-tap to zoom (zoomed in, the original is loaded over the preview; a photo still in the queue stays at its preview), tap or back to leave. Plain touch handling, no gesture library.
- **A photo**: its preview, name (rename), facts (taken, size, lens readout, angle of view, device), where it is (folder, collection), its project properties (`apps/PhotoProperties.tsx`, below), the collection (put in, take out), the recycle bin. A photo not yet announced to the server is deleted for good instead, after asking. A stuck one shows the server's error with Retry and Delete.
- **A photo's frames** (#612, `apps/PhotoFrames.tsx`; [framing](media.md#framing)): the shown ones, the one it was taken with first; a tap shows the photo through it, as Crop, Mask, Outline or Full. **Edit the frames** opens the Studio's framing mode in a web view (`EditorWeb`, `#/embed/photo/<id>`), which saves by itself and before it closes; it needs a connection. A photo still in the queue shows no frames: the server works out its angle of view.
- Images come from the phone when it has them (sent from here, or the project made available offline), else from the server (`GET /api/photos/:id/image`, cached by `expo-image`).

**Properties on a photo** (`apps/PhotoProperties.tsx`, `media/values.ts`): the project's properties shown on photos, in their sections, from the catalogue Media loads with the library. Text, numbers (with unit) and positions ("latitude, longitude") are typed and saved when the field is left; a date opens a sheet with a calendar, where it can be typed too ([dates and times](../design.md#dates-and-times)); yes / no is a switch of three; a choice, several choices or a reference opens a sheet (a dependent choice offers what its parent allows, references list the files they may point at). A value shows at once and waits on the phone until the server has it (offline, or for a photo still in the queue); one the server refuses stays under Settings › Changes with the reason.

**What files are called** (#609, [shown as](properties.md#shown-as)): tiles, rows, page titles, reference values and pickers show the label the project sets for a type (`useNames`, `media/values.ts`), kept with the library, so it holds offline and follows a value that is still to be sent. The name stands under it, or before the facts in a second line; the Name field on a file's page edits the name, and lists stay sorted by it.

## Sketch (`src/apps/Sketches.tsx`, `SketchView.tsx`)

Sketches in Media and the Sketch tab, with the Studio's editor in a web view: [sketch](sketch.md#on-the-phone-and-the-tablet).

## Board (`src/apps/Boards.tsx`, `BoardView.tsx`)

Boards in Files and in a tab one adds, each with its picture, and the Studio's editor in a web view: [board](board.md#on-the-phone).

## Settings (`src/apps/Setup.tsx`)

| Page | What |
| --- | --- |
| Place | Home and the projects to choose from; a new one (works offline) |
| Account | Signed in as; change password (every other session ends); sign out (the queue stays on the phone) or sign in |
| This device | Name (rename), model, kind, screen, the real lenses with what they report |
| Tabs on this device | The tabs in order (dragged by a grip; off); Settings locked; the apps not on the device to add |
| Uploads | The queue photo by photo with its state, Retry and Delete for a stuck one, **To Home** for one whose project does not take it (one may only look there now, or is not in it any more), Send now |
| Changes | What is not on the server yet, what it refused, and what was changed elsewhere too ([offline](offline.md#the-outbox-srcoutbox)) |
| Camera | Lens names (the phone's or focal lengths); a collection's name (by the pattern, ask at start, ask at end) |
| Appearance | Theme (like the device, Light, Dark); how a photo shows its collection (bar, bar left, dot, frame) |
| Offline | Offline mode: no requests at all; a button per project that makes it available offline ([offline](offline.md)) |
| Debug log | Record, share as text, clear |
| Restart | Loads the app again in place (`reloadAppAsync`, `src/shell/restart.ts`), so every screen reads its state again without closing the app. The queue, drafts and unsent edits are kept on the device and go on after. While a photo is being uploaded, a light is being paired or this device holds the hardware connections (they are let go), it asks first |

The footer names the version and the server.

## The UI kit (`src/ui/`)

The phone's components on the design system's tokens (`@openclapper/design/tokens`: the palette is derived from them, Light and Dark) and its glyphs (`@openclapper/design/glyphs`, drawn with `react-native-svg`), the same names as in the Studio.

## Kept, not mounted

The drivers, codecs and mesh stack of lights and the camera control (`src/ext/hardware/ble/`, `src/ext/hardware/bt/`, `modules/video-link/`) belong to the Hardware extension ([hardware](hardware.md)).
