# API

> **Mid-rewrite (epic [#371](https://github.com/OpenClapper-dev/core/issues/371)).** This page describes the Worker on `main`, which the rebuild fills step by step ([build order](rewrite/10-conclusion.md#build-order-proposal)). The Studio and the phone app in this repository still speak the first app's API and do not work against it until their steps land.

All routes live in `apps/worker/src/` and are registered in `index.ts`. Every request except the sign-in routes below needs a user (see [Sign-in](#sign-in-authn-epic-107)); without one the answer is `401`. Errors are JSON `{ "error": "…" }` with a 4xx/5xx status. Ids are UUIDs chosen by the client unless noted.

Every JSON answer carries `cache-control: no-store`, `x-content-type-options: nosniff` and `referrer-policy: same-origin` (`json()` in `packages/service-kit`); A JSON body needs `content-type: application/json` exactly (parameters such as `charset` allowed), else `415`. A path parameter with a malformed `%` sequence is `400`. A change (anything but GET/HEAD) that rides on the Studio's cookie and that the browser marks `Sec-Fetch-Site: cross-site` is refused with `403`, the sign-in routes included; bearer requests (the phone) are not affected (#224).

## Sign-in (`authn/`, epic #107)

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/auth/login` | Public. `{ email, password, client?: "studio" \| "mobile" }` (anything but `mobile` is stored as `sessions.client = dashboard`) → `{ user: { id, email, name }, expires_at }`. The Studio gets the session as an HttpOnly cookie `openclapper_session`; `client: "mobile"` gets `token` in the body, to send as `Authorization: Bearer <token>`. An account with a second factor gets `{ step }` instead ([below](#the-second-factor-544)) and nothing else. One `401` for an unknown email and a wrong password , also for an address that is registered but unconfirmed. `429` after fifty tries of a network in a quarter of an hour that did not sign in (no limit per account: #224, [accounts](features/accounts.md)). An account that is not active answers `403 { error, status }`, only after the right password: `status` is `pending`, `rejected` or `blocked` |
| GET | `/api/auth/options` | Public. What the pages before one is signed in show: `{ registration, reset, turnstile, privacy, passkeys, phone_passkeys }`: whether anybody can register, whether a new password comes by mail, Turnstile's site key and the privacy address (both or null), the origin passkeys work at (null: none here) and whether the phone app has them |
| POST | `/api/auth/register` | Public (#749). `{ email, name, turnstile? }` → `{ sent: true, wait, again }`, the same for every address: `wait` seconds until a mail can be sent again, `again` the token for that. What happens to the address happens after the answer ([accounts](features/accounts.md#registering)) |
| POST | `/api/auth/again` | Public. `{ again }` → `{ sent: true, wait }`: the same mail once more. `again` is what a form answered (for a day), or the token of a confirmation link, also an old one, while the address is unconfirmed. `410` when it is over |
| POST | `/api/auth/confirm/check` | Public. `{ token }` (from the link `#/confirm/<token>`) → `{ state }`: `open` or `expired` (both with `email`), `used`, `unknown`. Writes nothing |
| POST | `/api/auth/confirm` | Public. `{ token, password }` → `{ state: "confirmed", email }`: sets the password and confirms the address in one step; for a link that is not open the same as `check` |
| POST | `/api/auth/forgot` | Public. `{ email, turnstile? }` → as `register`; a mail goes only to an active or waiting account |
| POST | `/api/auth/reset/check`, `/api/auth/reset` | Public. `{ token }` → `{ email }`; `{ token, password }` → `204`: sets the password, ends every session of the account, signs nobody in. `410` when the link is old or used |
| POST | `/api/auth/logout` | Public. Deletes the request's session if any and clears the cookie; always `204` |
| POST | `/api/auth/password` | Session required (cookie or bearer; under `/api/auth/` because only the first-party provider has passwords). `{ current, password }` → `204`. The new password follows `passwordProblem` (400), must differ from the current one (400). With a second factor: `403 again` unless it was proved within ten minutes. A wrong current password is `403` (not 401, which the clients read as signed out) and counts as a wrong code. Every other session of the account ends (#148), and a link that would set a new password |
| GET | `/api/me` | `{ user: { id, email, name }, features: [id], workspaces: [{ id, name, role, personal }] }`; the clients' signed-in probe |
| GET | `/api/ping` | Public. `{ ok: true, version, commit, instance }`: the product version (the phone app works only with exactly its own, [offline](features/offline.md)), the deployed commit (`dev` locally, [releasing](releasing.md)) and the installation (`INSTANCE_LABEL`, `""` for production; the Studio shows it as a badge, even on sign-in); touches nothing |
| GET | `/api/workspaces` | The caller's: `[{ id, name, role, personal, member_count, project_count, new_members_all, all_projects, created_at }]`, personal first. `project_count`: the projects the caller reaches. `all_projects`: whether their role reaches every project |
| PUT | `/api/workspaces/:id` | `{ name, new_members_all? }`: a new shared workspace, the caller its owner (201), or a change of it (admin; what is absent is kept). `new_members_all` (default true): who is added from now on reaches every project, else only those they are added to |
| GET | `/api/workspaces/:id/members` | `{ members: [{ user_id, email, name, role, created_at, all_projects }] }`, any member. For an admin each member also has `projects: [{ project_id, role }]`, where a project says otherwise, and the answer has `outside: [{ user_id, email, name, projects }]`, the accounts that are in single projects only |
| POST | `/api/workspaces/:id/members` | `{ email, role, all_projects? }` (admin, editor, viewer): adds an existing account of this installation (`404` for an unknown email) or changes its role. Admins manage editors and viewers, the owner also admins; the owner's role never changes. `all_projects` absent: a new member gets the workspace's `new_members_all`, another keeps theirs |
| DELETE | `/api/workspaces/:id/members/:user` | Remove (same rule), or leave (your own id). The owner cannot leave (`400`). What projects of the workspace said about them goes too |

### The second factor (#544)

`factors.ts`, `second-factor.ts`, `passkeys.ts`; what it means is in [accounts](features/accounts.md#the-second-factor). All under `/api/auth/`.

**The step.** `{ step: { ask, to, token?, wait?, spent?, unsent? } }` is what `login` answers instead of a session: `ask` is `mail`, `app`, `passkey` or `setup`, `to` the masked address; with `mail`, `wait` seconds until another code can be sent, or `spent` (the mails are used up, for so long) or `unsent`. The Studio's step is in an HttpOnly cookie `openclapper_signin` (Path `/api/auth`, SameSite Strict); the phone gets `token` and sends it as `step` in the body of each request below. Neither works as the other. `410 gone` when the step is over.

| Method | Path | Notes |
| --- | --- | --- |
| POST | `step` | `{ code }` or `{ recovery }` → a session as `login` gives it (with `recovery_left` after a recovery code), or the step with `ask: setup` |
| POST | `step/send` | `{}` → `{ wait }`: another code by e-mail |
| POST | `step/app`, `step/app/confirm` | With `ask: setup`: `{}` → `{ key, uri }` (Base32, and `otpauth://` for the QR code); `{ code }` → a session with `recovery`, the ten codes |
| POST | `step/passkey/options`, `step/passkey` | The same with a passkey: `{}` → `{ options }`; `{ credential, name? }` → a session |
| POST | `passkey/options`, `passkey` | `{ client? }` → `{ options }`; `{ credential, client? }` → a session. Options and credentials are WebAuthn's JSON forms. `403 passkey-gone`: it is not known here; `403 passkey`: refused, why is in the log |
| GET | `security` | Session. `SecurityState` (`packages/model`): what is asked, `can`, `requires`, `may`, the passkeys, recovery codes left, the ways to prove it again and for how long it is proved |
| POST | `prove` | Session. `{ code }`, `{ recovery }`, `{ credential }`, or `{ password }` for an account without a second factor → `{ proved }` seconds. `prove/send`, `prove/passkey`: the code by e-mail, the options |
| PUT | `security/mail` | Session. `{ on }` → `204` |
| POST, DELETE | `security/app`, `security/app/confirm` | Session. As in the step; the second → `{ recovery }`. DELETE removes it |
| POST | `security/recovery` | Session. `{}` → `{ recovery }`: ten new ones |
| POST | `passkeys/options`, `passkeys` | Session. → `{ options }`; `{ credential, name? }` → `{ passkey: { id, name } }` (201) |
| PATCH, DELETE | `passkeys/:id` | Session. `{ name }`; removes it and ends the other sessions that go with it |
| POST | `open` | The phone's session. → `{ token }` for `#/open/<token>`, once, for a minute. Public: `open/check` `{ token }` → `{ email }`, `open/use` → a session of the browser |

Everything that weakens the account or lets somebody else in (all of `security` and `passkeys` but reading and renaming) is `403 again` unless it was proved within ten minutes. Further reasons: `code` (403, with `left` tries for a mail's), `tries` and `expired` (403: send a new one; 410 for a setup that took too long), `limit` (after ten wrong codes, `retry_after` up to a day) and `spent` (429, `retry_after`), `unsent` (502), `key` (503: the installation cannot read the app's key), `required` (409), `full` (409), `off` (403, 409: not here).

A `401` of any route carries `reason` `reset` or `factor` where the session was ended by the administrator's reset, or by a factor turned on elsewhere or required by the installation.

`GET /.well-known/assetlinks.json`: public, for Google: the phone app's packages and certificates, from `ANDROID_PACKAGE` and `ANDROID_CERT_SHA256`; `404` without them.

**What the public routes refuse** is `{ error, reason, … }`, for the page to say in its own words: `field` (400, with `field`), `off` and `person` (403: no sign-up or no mail here; Turnstile did not pass), `closed` (409: too many wait), `gone` (410), and with `retry_after` in seconds `limit`, `wait` and `spent` (429: too many tries; a minute between two mails; the day's mails to this address). A body over 16 KB is `413`. The limits are constants in `packages/model` (`registration.ts`).

Who a request is (`index.ts` `identify`): a session (bearer header, else cookie; sliding: Studio 30 days, phone 180, extended at most once a day). Local development too: there is no bypass. Before any change the auth provider's `allow` is asked (`403` when it says no; the first-party provider always allows).

**Access** (`tenancy.ts`, `files.ts`). What an account is in a project is one rule, `roleIn`, which every route, list and room asks: an admin or the owner of its workspace is that here too; else what the project says about the account counts (a role, or `none`); else its role in the workspace, where that reaches every project; else nothing ([accounts](features/accounts.md#access-per-project)). `viewer` reads a project and its files, `editor` changes them, `admin` also manages its members. A route by id answers `404` for a row the caller cannot reach (exactly like a missing one) and `403` when their role is too low. A PUT upsert to an id of another workspace is a `404`, never an overwrite. What needs a **feature** the account does not have (`gate.ts`, [accounts](features/accounts.md#features)) is not there for it: its files and what is internal to them are `404` and in no list, a reference or a value that names one is left out and kept by a save, a composition comes without what the extension keeps in it, its routes are `404`; making one is `403`. A project named in a body that the caller cannot reach is `400 project_id does not exist`, as an unknown one. A file of an **account home** is its owner's alone: `404` for everyone else. Nothing moves between projects, or between a project and an account home; a file of one's home can be copied into a project.

## Projects (`projects.ts`)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/projects` | `{ projects: [{ id, name, workspace_id, role, outside, created_at, updated_at, file_count, live, master, extensions }] }`, every project the caller reaches. `role`: what they are in it; `outside`: they were let into it alone and are no member of its workspace. `file_count`: live files, without the fixed folders and internal files |
| PUT | `/api/projects/:id` | `{ name?, workspace_id?, live?, master?, description?, extensions? }`. Changes only what is sent; `name` is needed for a new project only. `extensions`: the extensions switched on, a list of ids, each once, with every extension one of them needs (else `400`); changed only by who made the project (`created_by`) and has the feature (else `403`), while the list as the caller was given it is no change; ids this build does not know are kept; left out, it stays ([extensions](features/extensions.md)). `master`: the master timeline, a list of timeline ids, each once (else `400`); left out, it stays. `live` (`realtime` or `gradual`, else `400`): how watchers of the project's sketches see them change ([sketch](features/sketch.md)); left out, it stays. A new project (`201`) goes to `workspace_id` (default: the caller's personal workspace) and gets its fixed folders, Desktop and Settings; an existing one is renamed and never changes workspace. A name taken in the workspace (any case) is `409`, with `existing_id` where the caller reaches that project |
| DELETE | `/api/projects/:id` | Only a project without live files: `409` otherwise. Its recycle bin is emptied with it |
| PUT | `/api/projects/:id/picture` | The project's picture (#426): the image bytes, JPEG, PNG or WebP, at most 5 MB and 2048² pixels (read from the header; `413` above, `415` another type) → `{ project }`. Stored in R2 at `projects/<id>/picture`; not a file of the project |
| GET | `/api/projects/:id/picture` | The picture (`404` without one), cacheable for good: the Studio versions its URL with `picture_at` |
| DELETE | `/api/projects/:id/picture` | Removes it → `{ project }` |
| GET | `/api/projects/:id/next-name?type=` | The name the project's naming pattern would give the next file of that type → `{ name }`, without raising the counter (#548: a prompt shows it, a cancel uses up no number). Editors; `400` for an unknown type |
| GET | `/api/home/next-name?type=` | The same for a file of the caller's home; `400` for a type a home does not have |
| GET | `/api/projects/:id/members` | `{ members: [{ user_id, email, name, role, workspace_role, project_role }], can_manage }` (`members.ts`): everyone who reaches the project. `role`: what they are here; `workspace_role`: in its workspace (null: let into this project alone); `project_role`: what the project itself says (null: nothing). Members of the workspace without access (`role` null) are listed for its admins only. A caller who is no member of the workspace gets only the people the project itself names, without `workspace_role` |
| POST | `/api/projects/:id/members` | `{ email, role }` (`viewer`, `editor`, `admin`, or `none`: a member of the workspace without access to this project). Needs the admin role in the project. Only an admin or the owner of the workspace makes and changes its admins, sets and lifts `none`, and lets in an account from outside (`403` else, the same for an unknown email); those themselves are changed by nobody here (`400`). `404` for an unknown email, to them only |
| DELETE | `/api/projects/:id/members/:user` | The project says nothing about the account any more: `{ removed, role }`, the role a member of the workspace has here again, null for anybody else, who is out. Same rule; someone from outside can leave by their own id, a member of the workspace cannot lift what was said about them (`403`) |

## Files (`files.ts`)

Everything a user makes is a file ([organisation](rewrite/07-organisation.md), [target model](rewrite/10-conclusion.md)). One set of routes serves every type; what a type's body and references may hold, and where a file may sit, is decided by `@openclapper/model` (`packages/model`), which the Worker runs on every save.

A file as the API gives it:

| Field | Meaning |
| --- | --- |
| `id` | UUID, chosen by the client |
| `project_id`, `home` | Its root: a project, or (`project_id: null`, `home: true`) the caller's account home |
| `type` | A registered file type. So far `folder`, `shortcut`, `preferences` (a person's preferences, in their account home), `settings` (a settings page, body `{ page }`: `general`, `properties`, `naming`, `extensions`, `customizations` in a project's Settings folder (migration 0011), `appearance`, `account`, `shortcuts` in the home's; made and kept by the server, a PUT is refused; only `general` and `properties` take one, with nothing but a `body`: `{ page, crewList? }` (what the [crew list](features/team.md#the-crew-list) shows) and `{ page, graph? }`, `graph` being how the project's graph of properties is laid out: `{ at: { <file type, * or ->: { x, y } }, folded: [<file type>] }`), `photo`, `collection`, `device` (a phone or tablet, in its owner's account home), `property` and `naming` (a property definition and a naming pattern, only in the project's Settings folder), `filter` (a saved query), `shot`, `set`, `location`, `progression` (only inside a shot, as its internal file; #426 feedback 4), `timeline`, `sketch`, `composition` and `template` ([compositions](features/compositions.md)), `board` and `preset` (an optics preset; [optics](features/optics.md)); each build step adds the types it builds |
| `name` | Free text, up to 120 characters, not unique |
| `container` | The folder or collection it sits in; `null` at the top level |
| `internal_of` | The file it was made inside ([internal files](rewrite/i1-interjection.md)); such a file sits in no container and is left out of lists unless asked for (`internal=1`, `internal_of`) |
| `fixed` | The key of a fixed folder (`desktop`, `settings`, or a [default folder's](features/files.md#default-folders): `photo`, `shot`, `breakdown`, `character` …), else `null` |
| `created_at`, `updated_at`, `created_by`, `deleted_at` | System properties; `deleted_at` is set while the file is in the recycle bin |
| `lock` | `{ by, until }` while someone edits it, else `null`. The routes that take and release it are [below](#sketches-and-the-edit-lock-sketchests) |
| `body_version`, `body` | The type's own document and the version of its shape. `body` is in single-file answers, and in lists only with `body=1`; a script's (its whole text) in single-file answers only |
| `photo` | A photo's facts, on every answer about a photo: `origin`, `media_type`, `taken_at`, `width`, `height` (upright), `stored` (bytes of `thumbnail`, `preview`, `original`; null until it arrived), `angle_of_view` (`{ horizontal, vertical, source }` or null), `device_id`, `readout` (the camera and lens it reports, or null) |
| `rendered` | A sketch, a board, a composition, a template, a progression or a timeline: whether its picture and thumbnail are stored, that is, whether it was ever saved in an editor (a new one that was only named was not) |
| `rendered_at` | When that picture was made; absent before the first. A board shows other files, so its picture is out of date once one of them changed later |
| `refs` | Single-file answers, and lists with `refs=1`: the file's references in order, `[{ kind, to, data, missing }]`. `missing` is true when the file pointed at is gone, binned or not of this root |

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/files` | `?project_id=` or `?home=1` (exactly one). The live files of the root that are not internal (`internal=1`: internal files too), by name. Narrowed by `container` (an id, or `top`), `type` (comma-separated), `q` (search: every word must be in the name or in a property value as text; case, accents and ß folded) and `internal_of`. `values=1` adds each file's stored property `values` (by definition id; a composed property has none, the clients calculate it). `bin=1` lists the bin's entries instead, newest first, each with `binned_with` (how many files went along). `body=1` adds the bodies, `refs=1` each file's `refs`. `limit` (at most 2000) and `offset` page it; the answer says `more`. Listing a home first makes its Settings folder and settings pages when they are missing |
| GET | `/api/files/:id` | `{ file }` with `body`, `refs` and `values`. A binned file answers too |
| GET | `/api/files/:id/uses` | `{ uses: [{ id, type, name, internal_of, kind }] }`: the live files of the root that point at it |
| PUT | `/api/files/:id` | Upsert. `{ type, project_id \| home: true, name?, container?, internal_of?, body?, body_version?, refs? }`. `type`, the root and `internal_of` are set when the file is made and never change (`400`). What is absent is kept; a new file of a project without a name gets one from its type's naming pattern ("Shot 001"; [properties](features/properties.md#naming-patterns)), one in an account home "New <type>"; the type's empty body. Saving a `property` definition's body takes its values along, see [a changed definition](#a-changed-definition). `container: null` is the top level. `refs`, when sent, replaces the file's references; the values of a list's entries stay as they are ([below](#the-entries-of-a-list)). A change of the file's [content](#the-content-of-a-file) that lands while the server works on the save stays too: what it added is in the list, what it took out is not; one that landed before the save came is replaced by it, except that a folder stays. Body and references are checked together by the type's rules (`400` with what is wrong); a reference kind that points only at certain types (a progression's `clip`: photo, sketch or composition; a timeline's `clip`: a shot too, a sketch's and a composition's `placed`: composition, an instance's `target`: template, a timeline's `target`: progression; a shot list's `item`: shot, its `target`: location, [shot list](features/shot-list.md)) is refused with `400` when the file it names is here and of another type, and kept when that file is missing; a composition or a template that would come to itself by its references is refused with `400` ([no circles](features/compositions.md#the-files-packagesmodelsrccompositionts-file-types-composition-and-template)); a body sent at an older `body_version` is upgraded, a newer one refused. `201` when made, `200` when changed, `409` while it is in the bin. A fixed folder cannot be renamed or moved. A type made only inside another (`progression`: inside a shot; `content-folder`: inside a file with a content, or another folder of it) needs `internal_of` naming such a file (`400`). A content folder made here is listed at the end of that content; `refs` with `content` neither loses a folder of the file nor takes in one of another ([the content of a file](#the-content-of-a-file)). A file without a lock of its own inside one with a lock (a shot's progression, a folder of its content however deep) is saved under that one's lock (`423` without the holder's `x-lock-holder`); its save also marks the parent changed (`updated_at`) and tells the parent's live room `saved` |
| GET | `/api/files/:id/copy-to` | What a copy of a file of the caller's home, or of a person of a project they reach, would take along into a project: `{ along: [{ id, type, name }], checkpoints, left }` (`copyto.ts`). `left`, with `?project_id=` and for a person: the properties whose values that project has no place for, and "Account" when the person is linked to one |
| POST | `/api/files/:id/copy-to` | `{ id, project_id, container?, name? }` → `{ file, along: [{ id, type, name }], left }` (`201`; `200` for a repeated `id`): copies a file of the caller's home, or a person, into a project they may edit, with what it needs ([files](features/files.md#at-home)). `400` for any other file of a project, a person's own project, a fixed folder, a shortcut and a type a project does not have; at most 500 files |
| POST | `/api/files/move` | `{ ids, container: id \| null }`. All or none. Refused (`400`): a container that is not a live folder or collection of the same root, a type the container does not hold, a folder inside itself, more than 8 levels of containers, a fixed folder, an internal file. `423` while somebody else edits one of them, naming who |
| POST | `/api/files/bin` | `{ ids }`. To the recycle bin, each with everything inside it and its internal files. A file that is binned already is left as it is. A fixed folder: `400`. `423`, and nothing is binned, while somebody else edits one of the files, one inside or the shot a progression is in, naming who and which ("Lena is editing “Quay board”"); one's own windows do not count |
| POST | `/api/files/restore` | `{ ids }` → `{ restored, to_top }`. Each comes back where it was with everything that went along; when its container is gone or still binned it comes back at the top level and is listed in `to_top`. A [content folder](#the-content-of-a-file) keeps its place in its content meanwhile, though no answer names it there. `400` for a file that went to the recycle bin with another one (restore that one), `409` for an internal file whose parent is still binned |
| POST | `/api/files/purge` | `{ ids }`, each in the recycle bin (`400` otherwise). Deleted for good, with what went along |
| DELETE | `/api/bin` | `?project_id=` or `?home=1`. Empties the root's recycle bin → `{ purged }` (entries) |
| POST | `/api/files/:id/duplicate` | `{ id, name?, container?, into? }`: `id` is the copy's. Copies the file with what is inside it, its internal files, their references and property values; a reference to a file that was copied along points at the copy. Default name "<name> copy", then "<name> copy 2" and so on: one that no file in that place and no file of its type in the root has ([names of copies](design.md#naming)); default place next to the original. Sent again with the same `id` it answers `200` with the copy that exists. At most 500 files in one copy. A content folder is listed in the content it is copied `into` (a file's, or a folder of one), behind the original where that is the same one |
| PUT | `/api/files/:id` with a photo | Only its name and place change; a photo is never made here, nor its body changed (400) |
| POST | `/api/files/:id/release` | `{ container? }`. Makes an internal file a file of its root; one-way. A type made only inside another (a progression) is refused (`400`) |

### The content of a file

A shot, a set, a location, a person, a scene and everything else a script's breakdown makes has a content: links to files in an order, and [content folders](features/files.md#content). It is changed by what was done, not by sending the list (`apps/worker/src/content.ts`; the rules: `packages/model/src/content.ts`), so what two people change at once comes together: a change that meets another one is worked out again on the new list until it applies, also a folder's copy (`duplicate`). Should that never happen, `503`: send it again.

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/files/:id/content` | `{ ops: [<change>] }` (1 to 200, in their order, all or none) → `{ files }`, every file that is different now, with body and references. `:id` is the file or a folder of its content; the changes name the holders they are about, also of another file of the project. `423` while somebody else edits the file (a shot; `x-lock-holder` as for a save), `409` while it is in the recycle bin, `400` for what a content does not take, a folder inside itself or more than 8 deep |
| POST | `/api/files/:id/to-folder` | `{ id, container?, keep? }` of a content folder → `{ file, folders, shortcuts }` (`201`; `200` for a repeated `id`): a folder of the project with its name, its folders and a shortcut to each file it links. The content folder goes to the recycle bin, unless `keep: true`. At most 500 files |

| Change | What |
| --- | --- |
| `{ op: "add", to, files, before? }` | Links files, each once per holder |
| `{ op: "remove", from, files }` | Takes links away. A folder is not removed but binned (`POST /api/files/bin`) |
| `{ op: "move", from, to, files, before? }` | Links or folders to another holder, or another place in the same one |
| `{ op: "folder", to, id, name, before? }` | A new folder |
| `{ op: "order", of, was, list }` | A list as it was and as somebody made it, merged with what it is now ([offline](features/offline.md)) |

`before` is the entry it goes before; without one, or when that is gone, the end. What a change names that is gone is passed over, and a change sent twice does nothing the second time. A file the server does not know is linked and shows as missing until it does.

### The entries of a list

A shot carries values in a shot list that are the list's, not the shot's: `minutes` and `state` (`left`, `done`, `skipped`; [entry values](data-model.md#tables)). Two clients work on the same list, so they are changed entry by entry (`apps/worker/src/entries.ts`).

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/files/:id/entries` | `{ changes: [{ entries: [<key>], values: { minutes?: 0–720 \| null, state? } }] }` (at most 100 changes, made in their order, all or none) → `{ file, missing }`. A key is the shot's id, or `block:<id>` for a block. Only the named values of the named entries change. An entry that is no longer in the list is passed over and named in `missing`. `400`: a type whose entries have no values, an unknown value, a block that would be skipped; `409` while the list is in the recycle bin |

`PUT /api/files/:id` of a list says which entries there are, in which order, and what a block is called. What it sends as values counts for entries that are new in the list only; for the others the stored ones stay, so a save made from an older copy never undoes a mark.

## Properties (`properties.ts`)

Values of a project's properties on its files ([properties](features/properties.md)). A property must be live, of the file's project and attached to the file's type; a value must fit its field type, strictly (`400` with the property's name and what is wrong). `null` (or an empty value) removes one. A dependent choice whose parent changes keeps only a value that still fits. A reference names live files of the project of the types it allows. A composed property takes no value (`400`). Each answer carries the file's values after the change.

| Method | Path | Notes |
| --- | --- | --- |
| PUT | `/api/files/:id/properties` | `{ values: { <property id>: value \| null } }` → `{ values, updated_at }` (the file's new version) |
| POST | `/api/properties/set` | Bulk edit: `{ ids, values }` (files of one project, at most 500) → `{ values: { <file id>: values } }`. All or none |

### The app's own properties

A definition with `system` (a key of `SYSTEM_PROPERTIES`, [properties](features/properties.md#the-apps-own-properties)) is made by the server with a project's first script, scene or other file of a breakdown. `PUT /api/files/:id` refuses (`400`) to make one, to take `system` off, and to change what the app relies on in it; binning and copying one are refused too.

### A changed definition

`PUT /api/files/:id` of a `property` that exists, with a `body`, changes the definition and its values in one write (#598; what converts: [properties](features/properties.md#changing-a-definition)). A value that converts without a loss is converted. Any other is a conflict, and the save needs `values` for it:

```json
{ "body": { "field": "number", … }, "values": { "<file id>": 35, "<file id>": null } }
```

- `values` holds new values by file id; `null` clears one. They are used before anything is converted and checked strictly like any value, a reference's files too: `400` names the property, the file and what is wrong. A file of another project is `400`; one that has no value of the property gets none. `values` without the changed body of a property is `400`.
- A conflict without an entry: `409` with `{ error, conflicts: [{ id, name, type, binned, value, parent? }] }`, the files with the value each has (`parent`: that of the property it depends on). Files in the recycle bin count too.
- After a `400` or `409` nothing is changed, neither the definition nor a value.
- Choices that depend on the property keep what the parent's new value still allows; the rest is cleared, as when the parent changes on a file.

A `composed` definition ([properties](features/properties.md#definitions-packagesmodelsrcpropertiests)) is refused (`400`) when its pattern has the wrong form, when it would be made from itself (the error names the way), or when it newly names a property that is not in the project.

A `reference` definition is refused the same way when a label would be made from itself through it. A `naming` file's `shownAs` ([shown as](features/properties.md#shown-as)) must name a live property of the project, a `text` or `composed` one on the type in `for`, whose value is not made from that label (`400`); one stored before may stay when its property is gone since. Leave `shownAs` out to show the name.

A new project has its [default folders](features/files.md#default-folders) from the start; switching an extension on makes those of its types. A new file that names no `container` starts in its type's default folder, so does a photo whose folder is gone and an internal file that is released; `container: null` is the top level. The fixed folders are refused (`400`) where a file is renamed, moved, binned or copied.

A new project (`PUT /api/projects/:id`) starts without property definitions (#426); the clients add them to its Settings folder. Definitions are not counted in `file_count` and do not keep a project from being deleted.

## Sketches and the edit lock (`sketches.ts`)

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/files/:id/lock` | `{ holder, take_over? }` (the editing window's token) → `{ lock: { by, until }, renewed }`: taken when free, run out or this window's (`take_over: true`: also from another window of the same person, #556); renewed the same way (it holds 60 s). `renewed`: this window held it until now; false for one that had run out, been let go or taken over, so somebody may have saved in between and the file is to be read before it is saved (#775). `423` with `lock` when someone else holds it. Lockable types only (sketch, board, shot, timeline, flow) |
| DELETE | `/api/files/:id/lock?holder=` | Lets go; only the holder's call changes anything. `204` |
| GET | `/api/files/:id/live?holder=` | WebSocket (`426` without the upgrade) to the file's `LiveRoom` (`live.ts`; any lockable file: sketch, board, shot, timeline, else `400`): the editor when the window `holder` holds the lock, else a viewer (viewer access is enough), in every project (#426; `live` only decides whether clients stream the content). Editor sends `doc { body, refs? }`, `draft { draft }`, `saved`, `held`; viewers get those and `editor { by }` (a user id or null). The room also hears the lock routes (taken, renewed, let go: `editor` to every socket, and to a viewer that joins), every save of the file (`saved`), and the lock running out (an alarm at its end: `editor { by: null }`). Other messages, and anything a viewer sends, are dropped |
| GET | `/api/live/root?project_id=` or `?home=1` | WebSocket to the root's room (#426; the `LiveRoom` class under the name `root:<project id>` or `root:home:<user id>`): it hears `{ type: "changed" }` after every write that changed a file of the root, from any client, noted by the access checks (`touched`); taking or renewing an edit lock does not count. A write that changed nothing but the own records of at most 16 files names them, `{ type: "changed", files: [ids] }` (#599: a file's name, body, references, place or values through `PUT /api/files/:id` or the property routes, a sketch's render, a photo and its images; not a changed property definition, nor a new file others already point at), so a client reads those with `GET /api/files/:id` instead of the root; without `files` anything in the root may have changed. Viewer access is enough |
| PUT | `/api/files/:id/render/render`, `/render/thumbnail` | The picture of a sketch, a board, a composition, a template, a progression or a timeline (another type: `400`), under its lock; a progression's under its shot's (`423`). The body is the image (PNG, JPEG, WebP; 12 MB and 600 KB). Replaces the one stored |
| GET | `/api/web?to=<path>` | The bearer session (the phone's) as the cookie of the same session, and a `302` to that path of this site (for the Studio in the phone's web view). `400` for a path that is not of this site or without a bearer token |
| GET | `/api/files/:id/render?size=render\|thumbnail` | Default `render`. An ETag; with `?v=` (the file's `updated_at`) cached for good, else revalidated. `404` until made |

While a lockable file is held by someone else, `PUT /api/files/:id` and a render upload answer `423`; send the holder as `x-lock-holder`. Saving a photo's frames keeps them in `frames`. Saving an optics preset follows the additive rule (`400` with the lenses in use); binning one that frames use is `409` (archive it). Copies take a photo's frames and the renders of sketches and boards along; purging removes the renders.

## Checkpoints (`checkpoints.ts`)

Copies of a file's body to go back to ([script](features/script.md#checkpoints)); another type than a script answers `400`. A checkpoint is `{ id, name, auto, created_at, created_by, broken_down, last }` (when it was last [broken down](features/script.md#the-breakdown), and whether that is the script's last breakdown); an empty `name` is shown by its time, `auto` is one the app set before a roll back.

| Method | Path | What |
| --- | --- | --- |
| GET | `/api/files/:id/checkpoints` | `{ checkpoints }`, the newest first, without bodies |
| GET | `/api/files/:id/checkpoints/:checkpoint` | One with `body` and `body_version` |
| PUT | `/api/files/:id/checkpoints/:checkpoint` | `{ name? }`. A new id sets a checkpoint of the file **as it is stored** (save first; `201`), under the edit lock when someone holds it (`423`); at most 100 a person set. One that exists is renamed (`200`), without the lock; naming one the app set makes it the writer's own |
| DELETE | `/api/files/:id/checkpoints/:checkpoint` | Deletes it for good; the one the last breakdown was made from answers `409` |
| POST | `/api/files/:id/checkpoints/:checkpoint/restore` | `{ id }`. Rolls the file back, under the edit lock. In the same batch the state it had becomes the checkpoint `id` (`auto`), unless one with the same body is there; of those the newest 20 stay. Answers `{ file, kept }`, `kept` null when nothing had to be kept |

## Breakdowns (`breakdowns.ts`)

A checkpoint of a script broken down ([script](features/script.md#the-breakdown)). What it changes is worked out and reviewed in the client (`compare`, `reviewOf` in `packages/model`); the server checks the plan and applies it. A script's file record has `breakdown`, the id of its last one or null.

| Method | Path | What |
| --- | --- | --- |
| GET | `/api/files/:id/breakdown` | `{ breakdown }`: the last one, `{ id, checkpoint, at, by, state }`, null before the first. `checkpoint` is null when it was deleted since |
| POST | `/api/files/:id/checkpoints/:checkpoint/breakdown` | A `BreakdownPlan`: `{ id, after, make, rename, bin, restore, values, saw, state }`. Applied in one batch, all or nothing (`201`); the same `id` again answers as before (`200`). `after` is the breakdown it was compared with, `saw` the values the review saw, `rename` has the old name: where the project is not like that any more, `409` with `problems: [{ file, name, reason }]` and nothing changed. `values` takes the app's own properties of scenes only, by their key |
| DELETE | `/api/files/:id/breakdown/:breakdown` | Undoes the last one: `{ breakdown, binned, restored, changed, left, kept }`, the one that is last now and how many files were moved to the recycle bin, restored, put back as before, left because they were changed since, or kept because another file points at them by now. Another than the last: `409` |

## Photos (`photos.ts`)

A photo is a file made by uploading it ([media](rewrite/01-media.md)): first what is known about it, then its three images, each on its own and in any order. The adding client makes the thumbnail (about 400 px) and the preview (about 2048 px); the original is the untouched file. A photo is usable as soon as its preview is there. Every step can be sent again and answers the same, so a client may retry anything.

| Method | Path | Notes |
| --- | --- | --- |
| PUT | `/api/photos/:id` | `{ project_id \| home: true, origin: capture \| import, media_type?, taken_at?, width, height, name?, container?, internal_of?, exif?, readout?, device_id?, frame? }` → `{ file }`, `201`. `internal_of`: the file it is made inside (an image pasted on a [board](features/board.md)), then `container` is ignored; one that is gone or an internal file itself is left out and the photo is one of the project. `frame`: the frame the camera showed (frame values; for a preset its factors and `presetName`); one that does not fit the rules is left out, the photo kept; one of a preset of the caller's own home names, in a project, the project's copy of it ([optics](features/optics.md)). Answers carry it as `photo.frame`, with the photo's own frames as `photo.frames` and `photo.taken_hidden` (below). `width`/`height`: the original as shown (upright). `exif`: the raw tags by name (text, numbers, lists of numbers; others are dropped). `readout`: `make`, `model`, `lens`. The angle of view is computed here from `FocalLengthIn35mmFilm`, else `FocalLength` with the focal-plane resolution (`packages/fov-math` `photoAov`). Without `name` the project's naming pattern for photos names it (its device and focal tokens read the readout's model and `FocalLengthIn35mmFilm`). A `container` that is gone or cannot hold photos is dropped (the photo comes in at the top level), a missing `taken_at` is the time of the upload. Sent again for a photo that exists: nothing changes, `200`. An id of another file: `409` |
| PUT | `/api/photos/:id/frames` | `{ frames, taken_hidden? }` → `{ file }`: replaces the photo's own frames ([framing](features/media.md#framing)), at most 60, checked strictly (`photoFramesError` in `packages/model`, else `400`). `taken_hidden`: the frame it was taken with is not drawn among them; left out, it stays as it is. The frame itself (`photo.frame`) never changes. `409` for a photo in the recycle bin, `404` for a file that is no photo |
| PUT | `/api/photos/:id/thumbnail`, `/preview`, `/original` | The body is the image. Thumbnail up to 400 KB, preview up to 4 MB, JPEG or WebP; original up to 60 MB, JPEG, PNG, WebP or HEIC. The type is read from the bytes (`415` otherwise). Stored once: a second upload is not read and answers `200` with `already: true`. Asks the auth provider for `upload` |
| GET | `/api/photos/:id/image?size=thumbnail\|preview\|original` | Default `preview`. `404` until that image arrived. Its stored type, `nosniff`, an ETag, `private, max-age=31536000, immutable`; `If-None-Match` answers `304`, a failed `If-Match` `412` |

A **copy** of a photo (`duplicate`) shares the stored images: it costs no storage. Images are removed when the last photo using them is purged.

## Devices (`devices.ts`)

A device is a phone or tablet running the app ([capture](rewrite/03-capture.md)): a file of the type `device` in its owner's account home, made only by registering itself. Its body holds what it reports (`kind`, `make`, `model`, `lenses` with the 35 mm equivalent and zoom of each real lens, `screen`, `app`) and the person's choice of `tabs`, which can be changed through `PUT /api/files/:id` from the phone or the Studio.

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/devices/register` | `{ fingerprint, kind: phone \| tablet, make, model, lenses, screen, camera?, app }` → `{ file }`. `camera`: the camera's area per orientation (kept when not sent). The record is found by the caller and the fingerprint (on Android `ANDROID_ID`): `201` the first time (named after the model, tabs Camera, Media, Shots, Settings (`setup`)), else `200` with what is reported replaced and the name, tabs and camera layout kept; a device in the recycle bin comes back (`restored: true`). The same fingerprint under another account is another record |

### Hardware (the Hardware extension, [hardware](features/hardware.md))

For accounts with the feature; for any other these addresses are `404`.

Every route works whatever a project has switched on; devices and networks belong to the caller's account (another account's answers 404, or 400 where it is only named in the body).

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/hardware/devices` | `{ id, model, address, name? }` → `{ file }`: a device file of the account home (`201`); the same id again answers it as it is (`200`), an id taken by another account `409`. `model` from the catalogue, `address` a Bluetooth address (none for a Wi-Fi model) |
| PUT | `/api/hardware/devices/:id/power` | `{ battery }` (a battery's id, or null for a socket) → `{ file }`. Only a light that takes a battery; the battery leaves any other light it powered |
| PUT | `/api/hardware/devices/:id/mesh` | `{ network, unicast, elements? }` or `{ network: null }` → `{ file }`. Mesh models only; one unicast address per network (`409`) |
| GET | `/api/hardware/mesh-networks` | `{ mesh_networks: [{ id, name, iv_index, next_unicast, holder, seq_floor, created_at, updated_at }] }` |
| PUT | `/api/hardware/mesh-networks/:id` | `{ name, iv_index?, next_unicast?, holder?, seq_floor? }`, upsert. `seq_floor` only rises; `holder` is taken when the network has none, another one is `409` |
| POST | `/api/hardware/mesh-networks/:id/claim` | `{ holder }`: this phone takes the network over (it imported a key file) |
| DELETE | `/api/hardware/mesh-networks/:id` | Its lights stay, without their mesh place |
| GET | `/api/link?role=phone\|studio` | WebSocket (`426` without the upgrade) into the caller's phone link: channels `link` (hello, presence, readout), `layout` (preview, stop, exit) and extensions' channels carried unread, those of extensions that are there for the account ([camera layouts](features/camera-layouts.md)) |

Bulk routes take at most 500 ids, all of one root; an id the caller cannot reach makes the whole request `404`.

**The recycle bin.** A binned file is kept 30 days, then the daily cron purges it. References are never touched by binning: a binned file shows as `missing` where it was used and is back everywhere once restored. When a container is purged, a file that was binned on its own inside it stays in the bin and restores to the top level.

**Limits** (`packages/model/src/files.ts`): a body of at most 1 500 000 bytes of JSON (D1 takes 2 000 000 bytes per string and per row), 2 000 references per file, 2 000 bytes of `data` per reference.

## Other

- `GET /health`: D1 and R2 reachability plus the caller's email; needs a user.
