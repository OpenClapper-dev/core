# Offline (phone and tablet)

What the app does without a connection to the server.

## Is the server there? (`src/net.ts`)

A phone with Wi-Fi or mobile data may still not reach the server: a login page of a hotel, a network without internet, a server that is down. So the app asks the server itself (`checkServer`: `GET /api/ping`, no session needed, 5 s to answer; only the server's own answer counts, a web page in its place does not, `reach.ts`, tested).

- It asks at start, when the app comes to the front, when the phone link drops, and every 15 s while the server is away (once nothing was heard for 45 s while it is there), only with the app in front.
- Every request says it too: an answer means reached, a failed one away. A request that takes longer than 10 s goes on only while the server answers a question beside it, so nothing hangs on a dead network.
- `canCall()` is false while the server is away, `useCanCall()` the same for a component: controls that need a connection follow it at once. Pulling a list down asks the server anew (`reach()`).
- When the server is back, the sync runs.
- **Offline mode** (Settings › Offline) makes no request at all, not even this one.

## The same release (`src/release.ts`, `src/net.ts`, `src/shell/VersionGate.tsx`, #709)

The app works only with a server on **exactly its own version**: what one of them writes the other may not understand. The question above answers it, since `GET /api/ping` names the server's version; the app's is `Constants.expoConfig.version` (`APP_RELEASE`), both from the root `package.json`. The rules are tested (`release.test.ts`).

- **No request goes out before the server has said its version** (`wire`): at the start, and again whenever it was away, since it may have been updated meanwhile. While it answers it is asked once a minute as well, so an update during work is seen within a minute, and at once when the phone link drops.
- **On another version** the gate stands in place of the whole app, before the sign-in: both versions, **Update** (Google Play, the page of this build's own package id) and **Check again**. The camera is off, nothing is read, sent or fetched, sockets close, the proxy lets go of its devices and a flow that plays from here stops. A photo that is being taken is kept first (`holdScreen`).
- **What waits stays as it is**: the outbox and the upload queue are not touched, nothing counts as refused, and it is sent once both are the same. The gate says how much waits.
- **It ends** when the server answers with the app's version (asked every 15 s with the app in front, and by Check again), or when the app is updated to the version the server had.

| Case | What happens |
| --- | --- |
| The server cannot be reached | Its version is not known: the app works offline as always |
| Another version was seen, then the server cannot be reached, or the app is restarted | The gate stays (`release.other.v1`) until an answer with the app's version |
| Offline mode | Nothing is asked, so nothing is found out; leaving it asks first. With the gate up, Check again asks all the same |
| The app is updated past the server | The gate stays: the server is the older one and has to be updated |
| A server that names no version | Counts as another version ("unknown") |
| A development build with the local Worker | Both run from one checkout, so they match; after a new version restart both |
| Two builds of the same version from different commits (staging) | Count as the same: only the version is compared |

## Make available offline (`src/media/available.ts`, the page `src/apps/Offline.tsx`)

Settings › Offline lists Home and every project of the account with a button, the place one is in first (#634, #748). **Nothing is fetched ahead unless it is pressed.** One press fetches:

- the project's files again, with the contents of shots, sets, locations, shot lists, progressions, flows, compositions and templates, and all property values;
- the thumbnail and the preview of every photo (the originals stay on the server);
- the stored pictures of sketches, boards, compositions, templates, progressions and timelines, and the paper a sketch is drawn on;
- the forecasts of the coming shot lists whose location has a position, as far ahead as there is one;
- what the account brings along: devices, remotes, camera layouts, preferences.

What a composition placed on a progression or a flow's stage needs is its body, which comes with the files: it is drawn natively.

| Rule | How |
| --- | --- |
| Progress and size | "312 of 400 · 84 MB" with a bar; before the first press the size to come, as far as the server said it (photos) |
| Goes on after a failure | Four pictures at a time; one that fails is passed over, and tried once more at the end |
| A partial download never counts | A picture is written beside its place and moved there once it is whole; a photo's must have the size the server names (`needs.ts`, tested). What is here is read from the phone's folder each time, not from a list of what was fetched |
| What is missing is shown | "7 of 400 missing", with the files' names and the reason; **Fetch what is missing** tries again |
| The connection drops, or the app is closed | It goes on once the server is back, or the app is open again. Android stops it in the background, so the page keeps the screen on while it runs. **Stop** ends it |
| New files, changed pictures | They show as missing after the next time the project's files are read; **Bring up to date** fetches them |
| Too little room | It does not start and says how much is needed and free |

**Remove** takes the project's pictures off the device. The files themselves are kept for every project that was opened, so another project's lists open offline too, their pictures as far as they are here.

A picture's version is when it was made (`rendered_at`), so a file that is renamed or moved keeps it. Without the server an earlier picture stands in for one drawn anew; a picture that is not here is a tile that says so.

## The outbox (`src/outbox/`)

Every change of a file goes through one outbox (#630): kept on the phone first (`outbox.v1`), shown at once wherever files are listed, and sent in the order it was made, with a connection at once, without one when the server is back. It holds what a restart must not lose, so a closed app loses nothing.

| File | What |
| --- | --- |
| `packages/model/src/fields.ts` | A file's fields: reading one, laying changes over a file, and bringing them together with what the server has now (tested) |
| `ops.ts` | The order, what waits for what, how it lies over the files (tested) |
| `outbox.ts` | `change`, `make`, `remove`, `sent`; the sending; the notices |
| `words.ts`, `names.ts` | What a change is called (tested) |

Some files go another way than the file route (`addSender`): a device is added and given a battery by the hardware routes, which keep one battery to one light; the device's own record is found by registering.

**What works offline:** names, property values, the folder or collection of a photo, the [content](files.md#content) of a file with its folders (adding, removing, another order, new folders, renaming, moving, deleting), everything of a shot list (order, shots, blocks, minutes, marks, day, crew call, location), flows, new files (shots, sets, locations, shot lists, flows, folders, collections), a photo to the recycle bin; of the account: a device's name, power source, Keep on, Sleep, adding and deleting one ([hardware](hardware.md)), importing a remote, a camera layout's look, options and copy, this device's name, tabs and layout, the preferences.

**What needs a connection**, and says so on its control: pairing a light; the editors of sketches, boards and frames, so also a new sketch and a new board; running a flow through another device; maps and a new forecast.

- **The library stays as the server had it** (`media/library.ts`, one copy per project): what waits is laid over it when it is shown. So a list read again never takes a change away, and one that is undone leaves the file as it was. The files of the account home that the phone keeps (devices, remotes, layouts) work the same way (`media/homeFiles.ts`); so do this device's own record and the preferences, which the outbox calls by what they are, since the phone may not know their ids yet. The preferences are read again whenever the home's socket says they changed ([phone app](phone-app.md)); what waits here stays laid over them until it is sent, and an answer that was asked for before a save and comes in after it is dropped (#709).
- **Reading the files again changes only what changed.** An unchanged file stays the same record and an unchanged project the same list, and rows and cards are drawn again only when theirs changes: a project of a thousand photos stood still for over a minute otherwise.
- **A content is sent as what was done** ([API](../api.md#the-content-of-a-file)): its list as it was and as it is here, which the server brings together with what it has by then, and a folder that went into another one as a move.
- **Only changed fields are sent.** Before a change goes, the file is read as it is now; the fields changed here are written into it, the others stay as they are there.
- **Order:** the changes of one file go one after the other; a change that names a file the server does not have yet (a photo moved into a folder made offline, a photo still in the upload queue) waits for that file. Nothing else waits for it.
- **An answer that was lost** (the connection drops after the server saved) makes nothing twice: a new file is looked for before it is made again.
- **Refused** by the server (a property that is gone): the change stays, is listed with the reason, and holds back only the later changes of the same file. **Retry** sends it again, **Undo** takes it back. A shot or a flow that someone edits is not a refusal: the change waits until they stop. A flow that is still open here when the server is back is sent under its editor's own lock.
- **Changes belong to the account** they were made with; another account signing in on this device neither sees nor sends them. What was changed before anyone signed in goes to whoever does.
- **Photos and their images keep their own queue** ([capture](capture.md#upload-queue-srcmediaqueuets-rules-in-stepsts-tested)): it sends large files in steps and keeps them until all are stored. What is changed about a photo that waits there goes through the outbox once the server knows the photo.

### Changed on both sides

| What | What happens |
| --- | --- |
| The same field here and elsewhere | The last change to arrive counts, that is this device's. A **notice** lists the field with both contents |
| Different fields | Both stay; no notice |
| The order of a list, or a content | Shots and items added or removed elsewhere stay added or removed. The order is that of the side that changed it; when both did, this device's, with a notice |
| A mark on a row that is no longer in the list | Not saved, with a notice |
| A file that was deleted elsewhere | The change is not saved, with a notice |
| A flow | This device's version is saved beside it as a copy ("… (from this device)", the next one "… (from this device) 2"); an open flow goes on in the copy |
| Deleted here, changed elsewhere since | The app **asks**: Delete it, or keep it. This phone's own changes do not count |

The notices and questions come up as a sheet once the server answered (not over the camera), and stay under **Settings › Changes** (`src/apps/Changes.tsx`), which lists what waits, what was refused and what came of the last ones.
