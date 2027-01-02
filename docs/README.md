# OpenClapper docs

Reference documentation for the whole app. Start with [architecture](architecture.md), then read the feature page for whatever you are changing.

## Project

| Page | What it covers |
| --- | --- |
| [architecture.md](architecture.md) | Repo layout, stack per app, how data flows from the phone to the Studio, auth |
| [data-model.md](data-model.md) | D1 tables: accounts, projects, files with references and property values; what is a table and what is a file's body |
| [api.md](api.md) | Every Worker endpoint, with request and response shapes |
| [development.md](development.md) | Local dev loops, checks, the specimen app (cards, prototype boards, links), deploy, migrations, APK builds |
| [testing.md](testing.md) | What runs where (unit, Worker and admin route tests), the route-test helpers, the tenancy map rule |
| [infrastructure.md](infrastructure.md) | Cloudflare resources, auth, secrets |
| [releasing.md](releasing.md) | One product version (SemVer 0.x), cutting a release, what a deployment does after |
| [self-hosting.md](self-hosting.md) | Running your own installation: API token, settings, the deploy workflow, the admin plane's Access app, updates, the phone |
| [known-issues.md](known-issues.md) | Risks and untested cases we know about, with where they live |
| [design.md](design.md) | Design system: Sun/Set themes, contrast rules, tokens, icons, where the styles live |

## Features

| Page | What it covers |
| --- | --- |
| [features/accounts.md](features/accounts.md) | Sign-in, the second factor and passkeys, sessions, workspaces and their members and roles, the Account settings |
| [features/admin.md](features/admin.md) | The admin plane: its own Worker and board behind its own Access app, accounts and workspaces across the installation |
| [features/monitoring.md](features/monitoring.md) | Storage monitoring in the admin plane: the daily snapshot, the operator's marks, the optional Cloudflare overlay |
| [features/projects.md](features/projects.md) | Projects as a hard scope, the active project on both clients |
| [features/capture.md](features/capture.md) | Phone camera: real lenses, what a capture produces, import, the upload queue |
| [features/flows.md](features/flows.md) | The Flows extension: flows as files, light and camera tracks, playing, running on the phone (rebuild, B10) |
| [features/hardware.md](features/hardware.md) | The Hardware extension: catalogue with declared controls, hardware devices in the registry, mesh networks, the `hardware` channel (rebuild, B9) |
| [features/extensions.md](features/extensions.md) | Extensions: the per-project switch, packaging, the build rule, the registration points (rebuild, B9) |
| [features/camera-layouts.md](features/camera-layouts.md) | Camera layouts (bars, controls, readouts, look, options), the device's layout, the phone link with channels (rebuild, B8) |
| [features/review-and-tagging.md](features/review-and-tagging.md) | Tags (light model, INT/EXT, weather, location, spot), the shot view, Metadata board, History on the phone, view modes (mask/frame/fit/raw) |
| [features/script.md](features/script.md) | Scripts: the file, writing (Enter and Tab), scenes, checkpoints, tagging, the breakdown and its review, Fountain import |
| [features/board.md](features/board.md) | The board: an endless surface with files placed by their picture and drawings; its file, its window, its picture |
| [features/compositions.md](features/compositions.md) | Compositions and templates: reusable drawings that are placed and followed, instances, how one is read |
| [features/sketch.md](features/sketch.md) | The sketch: its file, the drawing editor, comments, the edit lock, live updates, renders, the editor on the tablet |
| [features/optics.md](features/optics.md) | Optics (generic factors, formats), optics presets and their additive rule, the Optics presets app |
| [features/shots.md](features/shots.md) | Shots (content, progressions, thumbnail), sets and locations, internal files (rebuild, B6) |
| [features/properties.md](features/properties.md) | Properties (catalogue, values, dependent choices, references), naming patterns, search, filters (rebuild, B4) |
| [features/extra-fields.md](features/extra-fields.md) | User-defined fields as JSON, AI import, per-project selection |
| [features/positions.md](features/positions.md) | GPS modes (High · Low · Off), photos without a position, manual pin correction, location pins and shots synced to them |
| [features/rig-explorer.md](features/rig-explorer.md) | Framing: re-frame a photo (other rig + lens, moved), saved framings, the root frame, Compare A / B |
| [features/media.md](features/media.md) | Photos and collections: the three stored images, facts and angle of view, import in the Studio, the Media and Photo apps |
| [features/schedule.md](features/schedule.md) | Shooting days, daylight phases, forecast, shootable windows |
| [features/shot-list.md](features/shot-list.md) | The shot list, one shooting day's shots in order, each left, done or skipped, with the day's light, forecast and plan; the Studio's window, the phone's and tablet's tab, marks offline |
| [features/team.md](features/team.md) | The people of a project: crew, cast and extras as files, the starter properties and the job list, who plays whom and who is needed |
| [features/timeline.md](features/timeline.md) | Progressions and timelines: the stage, tracks, clips and keyframes, their one editor, chapters, placeholders, the master timeline (#611) |
| [features/offline.md](features/offline.md) | The phone and the tablet without a connection: whether the server is there, making a project available offline, the outbox every change of a file goes through, what happens when both sides changed something |
| [features/phone-app.md](features/phone-app.md) | Phone shell: 5 tabs, gates, pushed screens, header and sync state, Settings hub, shared components |
| [features/files.md](features/files.md) | Files on the desktop: folders, the Desktop folder, the Files app, desktop icons and selection, the recycle bin |
| [features/home.md](features/home.md) | The account's Home as a desktop of its own: the places and the way between them, what lives where, one's own apps in a project, settings by scope |
| [features/desktop.md](features/desktop.md) | The Studio desktop: startup and projects, windows and the side-by-side split, workspaces and task view, taskbar and pins, launcher, the apps, URL and keys, the Gallery (grid/list/map, filters, views) |
| [shortcuts.md](shortcuts.md) | Every Studio keyboard shortcut, generated from `apps/studio/src/shortcuts.ts` |
| [features/lights.md](features/lights.md) | Lights: pairing NEEWER and Aputure fixtures and the NEEWER battery over Bluetooth, the connection manager, the synced list (epic #206) |
| [features/live-picture.md](features/live-picture.md) | Live picture: the Hollyland Mars 400S Pro transmitter's picture on the phone (HCCP login, RTSP/UDP, native H.264 decoder; #302) |
| [features/cameras.md](features/cameras.md) | Cameras: the Blackmagic Pocket 6K over Bluetooth through the phone proxy (camera control protocol, pairing, the per-output test; #318) |
| [features/debug-log.md](features/debug-log.md) | The phone's background debug log |

## History

- Before 2026-09-27: prototype with one shot = one photo, districts and a hard-coded U-Bahn list.
- 2026-09-27: rework from [GitHub issue #1](https://github.com/OpenClapper-dev/core/issues/1). Schema reset to `0001_baseline.sql` (prototype data dropped), then all features above. The implementation plan is in the git history of branch `rework/phase-1-projects-photos`.
- 2026-09-28: redesign on a design system from Claude Design ([design.md](design.md)), then a ground-up rework of the Studio and the phone screens from Claude Design ([Studio](features/desktop.md), [phone app](features/phone-app.md)); features unchanged.
- 2026-10-16: the Studio became a desktop scoped to one project (epic #72): apps in windows, a taskbar, folders and desktop shortcuts on the server ([desktop](features/desktop.md), [files](features/files.md)).
- 2026-10-16: desktop v2 (epic #90): a recycle bin for every delete (30 days), the Desktop folder with real icons on a grid and rubber-band selection, workspaces with a task view, a split grip for side-by-side windows, taskbar position, alignment and server-side pins.
