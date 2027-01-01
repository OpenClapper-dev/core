# Data model

> **Mid-rewrite (epic [#371](https://github.com/OpenClapper-dev/core/issues/371)).** This is the schema on `main`: the baseline of the rebuild, which each build step extends ([target model](rewrite/10-conclusion.md#target-data-model)). The first app's schema is in the history up to release v0.16.0.

D1 (SQLite) database `openclapper-db`, schema in `apps/worker/migrations/`. Stored images live in the R2 bucket `openclapper-media` (see `photos`).

## Migrations

| File | What |
| --- | --- |
| `0001_rewrite_baseline.sql` | The baseline of the rewrite: the whole schema as the build steps B0 to B10 left it (their thirteen migrations had only run on local databases and were folded into this file before the first deployment, #383). For databases created new: it carries nothing over, and it fails on purpose on a database of the first app |
| `0002_drop_mesh_key_backup.sql` | Drops the sealed mesh key backup (#546) |
| `0003_drop_id_properties.sql` | Deletes the property definitions of the interim type `id` (#609); they held no values |
| `0004_sketches.sql`, `0005_tracks.sql` | Sketches instead of canvases (#610); progressions and timelines with tracks (#611). Both delete what they replace |
| `0006_checkpoints.sql` | The table `checkpoints` (#619) |
| `0007_breakdowns.sql` | The table `breakdowns` (#619) |
| `0008_shot_lists.sql` | Deletes the shot lists of the interim (#617) with the shortcuts to them: their shots were done or not, now they are left, done or skipped (#633) |
| `0009_default_folders.sql` | `fixed` holds the keys of the default folders too, and existing projects get those folders (#746); nothing is moved into them |

A new numbered file for every change; an applied one is never edited.

## Tables

**Tenancy** (epic #107). `users(id, email UNIQUE NOCASE, name, password_hash, status active|blocked, failed_logins, locked_until, created_at, updated_at)` (`failed_logins` and `locked_until` are unused since the lockout was dropped, #224): `password_hash` is `pbkdf2-sha256$<iterations>$<salt>$<hash>`, or `!`, which never verifies (sign-in disabled). `sessions(id, user_id → users CASCADE, client dashboard|mobile, expires_at, last_used_at, created_at)`: the id is the SHA-256 (hex) of the opaque token; the token itself is never stored; `dashboard` is the Studio (the value predates the rename and is kept, not migrated). `workspaces(id, name, owner_user_id → users, kind personal|shared, created_at, updated_at)` and `workspace_members(workspace_id → CASCADE, user_id → CASCADE, role owner|admin|editor|viewer)`, primary key (workspace, user). Access is decided by `workspace_members` alone; `owner_user_id` is bookkeeping and nullable, so organisations can own workspaces later (an added `owner_org_id`). `kind`: each user's own workspace is `personal` (where their new projects go by default); the ones they create to share are `shared`.

`projects(id, workspace_id → workspaces, name UNIQUE NOCASE per workspace, description, picture_type, picture_at, live realtime|gradual, master JSON, extensions JSON, created_at, updated_at)`: a project is a root of files and a hard scope. `live` is the project's choice of live updates for what is edited under a lock ([sketch](features/sketch.md)); `master` its master timeline, the order of its timelines ([timeline](features/timeline.md)); `extensions` the extensions it has on ([extensions](features/extensions.md)).

`files(id, project_id → projects CASCADE, home_of → users CASCADE, type, name, container → files SET NULL, internal_of → files CASCADE, fixed, created_at, updated_at, created_by → users SET NULL, deleted_at, deleted_with, lock_by → users SET NULL, lock_holder, lock_until, body JSON, body_version)`: everything a user makes ([organisation](rewrite/07-organisation.md)).

| Column | Meaning |
| --- | --- |
| `project_id`, `home_of` | The root, exactly one of the two: a project, or the account home of a user |
| `type` | A file type registered in `packages/model` |
| `name` | Free text, not unique |
| `container` | The folder or collection it sits in; null at the top level. Cleared when the container is purged, so a file binned on its own inside it restores to the top level |
| `internal_of` | The file it was made inside; never together with `container`. Purged with its parent |
| `fixed` | The key of a fixed folder, one of each per project: `desktop`, `settings`, and the [default folders](features/files.md#default-folders) by the type that starts there (`photo`, `shot`, … `scene`, `character` inside `breakdown`, `flow` once its extension is on; the list is `defaultFolders()` in `packages/model`, so the column has no check). Made with the project, or when the extension is switched on; a home's `settings` folder, made when the home is first listed (`ensureHome`; migrations 0010 and 0011 add the project pages, one per settings tab) |
| `deleted_at`, `deleted_with` | The recycle bin. `deleted_with` names the file whose binning took this one along (a folder's contents, a file's internal files); null for the file the user binned |
| `lock_by`, `lock_holder`, `lock_until` | One editor at a time: the user, the editing window's own token, and until when. Written from step B5 |
| `body`, `body_version` | The type's own document, saved whole and checked by `packages/model` on every save, and the version of its shape. A change of shape raises the version and upgrades stored bodies when they are read; it needs no migration |

`refs(from_file → files CASCADE, kind, position, to_file, data JSON | null)`, primary key (from_file, kind, position): one row per pointer from a file to a file. `kind` is what it is for (`content`, `item`, `clip`, `base`, `placed`, `property`, `target`), `position` its place in the file's list, `data` what the kind needs besides (what a shot carries in a shot list). `to_file` has no foreign key on purpose: a removed file leaves a missing reference, and a restore brings every use back. A board keeps `placed` for its placed files and `target` for the files only its areas stand for. A [progression or a timeline](features/timeline.md) keeps a `clip` for each file it shows and a timeline a `target` for each progression a clip names. A sketch keeps `placed` for the compositions in it, after the `base` photo; a [composition or a template](features/compositions.md) keeps `placed` for those in it, and an instance its template as `target`. A type whose body names its files (`forget`: a [board](features/board.md), a sketch, a composition, a template, a progression, a timeline) lets go of one that is gone for good with its next save; a sketch keeps the reference to its photo. Indexed on `to_file` for "where is this used".

**Shot lists (#633).** A file of the type `shotlist` in a project is one shooting day ([shot list](features/shot-list.md)): body `{ date: "YYYY-MM-DD", notes?, call?: "HH:MM", blocks?: [{ id, name, at, minutes?, state?: "done" }] }` (the crew call; blocks between the shots, `at` the number of shots before each), its shots in shooting order as `item` references to shots with `data` `{ state?: "done" | "skipped", minutes? }` or null, its location as one `target` reference to a location (the sun times and the forecast use that location's Position value). No table of its own.

**Entry values** (#622, `packages/model/src/entries.ts`): what an entry carries in one list only. A list-like type declares them (`FileType.entries`; so far the shot list: `minutes` and `state`), nobody defines their own. They are in the `data` of the reference, for an entry that is no file (a block) in its object in the body, and only where they differ from what an entry starts with. They change through [a route of their own](api.md#the-entries-of-a-list), entry by entry; a save of the list keeps those of the entries it has already, whatever was sent for them.

`photos(file_id → files CASCADE, object_id, origin capture|import, media_type, taken_at, width, height, original_bytes, preview_bytes, preview_type, thumbnail_bytes, thumbnail_type, aov_horizontal, aov_vertical, aov_source, device_id, frame JSON)`: what the server searches and counts about a photo ([media](rewrite/01-media.md)). The raw EXIF and the device readout are in the file's body, and so are the frames people put on the photo ([framing](features/media.md#framing)): `{ exif, readout, frames?: [{ id, name, color, kind: preset | free | aspect | rect, …, cx, cy, portrait, visible }], takenHidden? }`, written by `PUT /api/photos/:id/frames` only and answered as `photo.frames` and `photo.taken_hidden` (no migration). `object_id` names the stored images, in R2 under `photos/<object_id>/original|preview|thumbnail.<ext>`; a copy of a photo has the same `object_id`, and the images go when the last row with it is purged. A size that is null: that image has not arrived. `device_id` is filled from step B3; `frame` (the frame the camera showed when it was taken, a fact, [camera layouts](features/camera-layouts.md)) from B8.

`devices(file_id → files CASCADE, user_id → users CASCADE, fingerprint, seen_at)`, unique on (user, fingerprint): ties a device file to the hardware it stands for, so a reinstall finds its record and two phones of one model are two devices. What the device reports is the file's body, with the person's choices for it (tabs, camera layout). Camera layouts are files of the account home (type `layout`, [camera layouts](features/camera-layouts.md)).

`hw_mesh_networks(id, user_id → users CASCADE, name, iv_index, next_unicast, holder, seq_floor, created_at, updated_at)`: the Hardware extension's own table, one Bluetooth Mesh network the phone provisions for its lights. `holder` is the device file of the phone that sends in it. The keys never reach the server (migration 0002 dropped the sealed backup's columns, #546). Hardware devices themselves are device files of the account home whose kind is a hardware type ([hardware](features/hardware.md)); they have no `devices` row (no fingerprint: they are added by pairing).

`property_values(file_id → files CASCADE, definition_id → files CASCADE, value JSON)`, primary key (file, definition): a property's value on a file ([properties](features/properties.md)). The definition is a file of the type `property` in the project's Settings folder; the value's shape follows its field type (`packages/model/src/properties.ts`; a `light` stores one of `dawn`, `golden`, `day`, `dusk`, `night`; a `composed` one stores nothing: it is made from its definition's `pattern` when read; migration 0003 deleted the definitions of the interim type `id` that it replaces, #609). A reference value also keeps `refs` rows of kind `property` with `data: { property }`, rewritten whenever the file's values change and removed when the definition is purged.

**The graph of the properties** (#731, `packages/model/src/propertyGraph.ts`): how a project's graph is laid out is in the body of its settings page Properties, `{ page: "properties", graph?: { at: { <node>: { x, y } }, folded: [<node>] } }`. A node is a file type, `*` (any file) or `-` (the properties on no file type); `at` in px at 100 %. The definitions know nothing of it.

`frames(photo_id → files CASCADE, frame_id, preset_id, focal)`: the frames of a photo, rewritten from its body on every save, so whether a preset's lens is in use is one query ([optics](features/optics.md)).

`renders(file_id → files CASCADE, part render|thumbnail, type, bytes, at)`: the flattened images of a sketch, a [board](features/board.md), a [composition or a template](features/compositions.md), a progression or a timeline (its stage at the start) in R2 under `renders/<file id>/<part>` (under `sketches/` until #610's Board, on `main` for a day: a sketch saved then shows no picture until it is saved again). Migration 0004 (#610) deleted every canvas, as the sketch was called; their images under `canvases/` are orphaned. Migration 0005 (#611) deleted every progression and every timeline, in the recycle bin too, with what was made inside them (overlays), the shortcuts, pins and values that named one and the master timelines; the images of the overlays under `renders/` are orphaned.

`checkpoints(id, file_id → files CASCADE, name, auto, created_at, created_by → users SET NULL, body JSON, body_version)`: copies of a file's body its writer can go back to ([script](features/script.md#checkpoints)), for types that say so in the model (`checkpoints`; so far a script). `auto` is 1 for one the app set before a roll back. In D1 and not in R2: a roll back writes the file and the checkpoint before it in one batch, and a checkpoint goes with its file. A script of 120 pages is about 0.4 MB, so 100 checkpoints of one are about 40 MB; lists never read the bodies.

`breakdowns(id, file_id → files CASCADE, checkpoint_id → checkpoints SET NULL, after, at, by → users SET NULL, state JSON, undo JSON)`: a script's breakdowns, the newest 20 ([script](features/script.md#what-is-remembered-and-where)). `state` is what it settled: `{ scenes: { <heading id>: { file, name, sign, seen, kept?, gone? } }, names: { "<type>:<words>": { file, name, gone? } }, folder, skipped }`; `undo` what it changed, as before and after. The last one counts; undoing deletes its row, so the one before it does. `after` is the breakdown it was compared with, unique per script, so two made at once from the same state cannot both go through. In a table and not in the script's body: a roll back replaces the body.

**Scripts and their breakdown (#619).** A file of the type `script` holds a screenplay ([script](features/script.md#the-file)): body `{ title?, elements: [{ id, type, text, number?, tags? }] }`, its tags' files as `target` references. Scenes, characters, extras, props, vehicles, costumes, make-up, animals, sounds, special effects and set dressing are types of their own with an empty body: what is known of them is property values. The app's own properties for them are definitions with `system`, the property's key; their ids follow from the project's id and the key (`apps/worker/src/system.ts`).

What the files of a type are shown as instead of their name (#609) is no column: it is `shownAs`, a definition's id, in the body of the type's `naming` file. Nothing cleans it up when the definition is purged; it then reads as the name.

`name_counters(project_id → projects CASCADE, type, next)`: the counter of a file type's naming pattern in a project, raised in the statement that reads it.

## What is a table and what is a body

Decided in [workshop 10](rewrite/10-conclusion.md#tables-and-json-bodies): what the server searches, joins or keeps consistent across rows is in tables (files, references, property values; photos, frames and devices from their steps on); what one editor loads and saves whole is the file's JSON body (a sketch's objects, a board's, a flow's tracks, a layout's bars).

D1 takes at most 2 000 000 bytes per string and per row. A body is therefore limited to 1 500 000 bytes of JSON (`MAX_BODY_BYTES`). A type that could outgrow that (a sketch with very many pen strokes, step B5) has to store its strokes compactly or move the large part out of the row.

## Monitoring

`storage_daily(day YYYY-MM-DD UTC, workspace_id, bytes, objects, unsized)`, primary key (day, workspace): the app Worker's daily cron writes one row per workspace with photos (`bytes`: its stored images, each shared image once; `objects`: its photos) and one row with `workspace_id = ''` for the bound bucket's total from an R2 listing. No foreign key: the history outlives a deleted workspace. `admin_settings(key, value JSON, updated_at, updated_by)`: the admin plane's own settings, written by the admin Worker (the operator's storage marks). `cf_usage_daily(day, metric, value, taken_at)`: the Cloudflare analytics the admin Worker's cron keeps beyond the API's window, key/value so a new metric needs no migration. See [monitoring](features/monitoring.md).

`admin_audit(id, at, operator_email, action, target_user_id, target_email, detail JSON)`: the admin plane's audit trail (#224). `action` is `user.create`, `user.update`, `user.password`, `user.delete` or `settings.update`; `target_email` is the account's email at the time; `detail` what changed (never a password). Each row goes in the same D1 batch as the change it records. No foreign key: the trail outlives a deleted account. Indexed on `(at DESC, id DESC)` for the newest-first pages.

