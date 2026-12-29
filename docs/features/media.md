# Media: photos and collections

> **Mid-rewrite (epic [#371](https://github.com/OpenClapper-dev/core/issues/371)).** This page describes the rebuilt Studio (step B2, [#374](https://github.com/OpenClapper-dev/core/issues/374)). Photos taken on the phone come with step B3; properties, search over them and lanes with B4.

A photo is a still image that exists on its own: it belongs to one project and to nothing else ([01 · media](../rewrite/01-media.md)). Photos that belong together can be put in a **collection** ([I1](../rewrite/i1-interjection.md)). Both are files ([files](files.md)); the server side is in [the API](../api.md#photos-photosts).

## What is stored

- **Three images per photo:** the untouched original (never re-encoded), a preview of about 2048 px and a thumbnail of about 400 px. The client that adds the photo makes the preview and the thumbnail and sends them first; a photo is usable everywhere as soon as its preview is there.
- **Facts**, read-only: when it was taken (EXIF time, else the file's time), its size as shown, the **angle of view** with its source, the camera and lens as EXIF names them, where it came from (camera or import), and the raw EXIF.
- **Angle of view** (`photoAov` in `packages/fov-math`, computed by the server when the photo is added): from EXIF `FocalLengthIn35mmFilm` with the picture's own aspect ratio, else from `FocalLength` and the focal-plane resolution, else none. A photo cropped in another program keeps its EXIF, so its angle of view is then wrong without warning ([02](../rewrite/02-optics.md)).
- **A copy** of a photo (Duplicate) is a new photo that shares the stored images: it costs no storage. The images go when the last photo using them is purged from the bin.

On the phone: Media and import in [phone app](phone-app.md#media-srcappsmediatsx-srcmedialibraryts) and [capture](capture.md).

## Importing in the Studio (`media.ts`)

- **Import** in File (a button of the bar in Media and Files), or drop image files from the computer onto either window (onto a folder or a collection to put them there). JPEG, PNG and WebP; HEIC cannot be drawn by the browser and comes from the phone.
- **A look first** (#521, `importDialog.tsx`): every way in (Import, the context menu's Import photos…, the empty view's button, a drop) opens the import dialog before anything is sent: the photos as thumbnails straight from the files (object URLs, revoked when one is left out or the dialog goes), each with its name and size, the count, the total size and where they go ("into “Day 2”"); **Leave it out** (×) on a photo; files that cannot be imported are listed apart with the reason. **Upload** sends them, **Cancel** sends nothing.
- **Progress in the dialog**: after Upload it shows done of total with a bar and each photo's state: waiting, uploading, uploaded, failed with the reason (a failed one is stuck in the queue; it may still be tried again by itself, below). Finished, it says how many were uploaded, with **Try again** when any failed.
- **Left while uploading** (Hide, keep uploading, the ×, Escape, or another import taking its place): the upload goes on and a **toast** in the corner follows it, "Uploading photos · 3 of 12" with a bar along its foot (`progress` of the design system's `Toast`), until every photo is uploaded or stuck; it then says "12 photos uploaded", or "10 of 12 uploaded · 2 failed: …" with Try again. Dismissed, it stays away until that import ends. The queue follows a batch with `importBatch` / `batchProgress` (`media.ts`).
- For each photo the browser reads the EXIF (`readExif` in `packages/model`), draws the thumbnail and the preview (upright, by the EXIF orientation), then sends what is known, the thumbnail, the preview and the original, one at a time, two photos at once.
- **Where an upload stands** shows as a badge on its tile and its row: waiting, preview sent (the original follows), stuck. A step the server refuses as wrong stays stuck; anything else (no connection, a server error) is tried again by itself, waiting longer each time. The status bar counts running and stuck uploads, with Try again and Remove. Closing the page while uploads run asks first.
- The name of a new photo is the file's name without its extension (naming patterns come with step B4).

## Photos in Files (`apps/FilesApp.tsx`, quick access "Photos", route `#/files/photos[/<folderId>]`)

The one file browser, set to photos ([09 · shells](../rewrite/09-shells.md)). Everything of [Files](files.md) holds (clicking and selecting, the properties panel, context menus, keys, panels); in addition:

- **Side bar:** the folders that hold photos or collections, All photos, Collections, Not in a collection, and each collection with its count. It starts with the folders, or with All photos when that was used last.
- **Cards** (the default) and **list**; sorted by time taken, newest first (or by name). A collection sits among the photos by its newest photo.
- **A collection is one stacked tile** that can be **scrubbed**: moving the pointer across it shows each photo in turn under a red line, with "n / count" in the corner. The switch next to the views spreads collections out into their photos ([files](files.md)).
- **The collection mark:** a photo of a collection carries its colour, drawn as a bar below (the default), a bar to the left, a dot or a thin frame (a stack's tiles behind take the colour too). How it is drawn is a preference of the account (Settings › Appearance › Media). The list shows the collection as a coloured tag.
- **Open** a collection (double-click) to see its photos; open a photo for the Photo app.
- **Collections from the menu or the panel:** Group into a collection… (the selected photos; a name, prefilled with the one the naming pattern gives next: kept as it is, the server names it, so a cancel uses up no number (#548); a random colour, in the place they share), Add to collection…, Remove from the collection (back to where the collection is), Ungroup (the photos stay; the empty collection goes to the recycle bin). Nothing of this deletes a photo.
- **A collection's panel:** the properties of its photos, set on all of them at once ([properties](properties.md#in-the-studio-the-file-browser-appsstudiosrcappsfilesapptsx)), its count, its order (by time, or by hand: then its photos are reordered by dragging them in its grid, across rows too, or with Alt and the arrows), and its colour: the eight colours and "+" for any other (the design system's `ColorChooser`). The colour is stored with the collection, so everyone sees the same.
- **A photo's panel:** the preview, the name, its facts (Photo, Device; Stored and EXIF folded) and its **Frames** to read, with "Open in framing" (also in a photo's menu).
- Download the original from a photo's menu.

In **Files** photos show with their thumbnails (in a list inside the photo type's slate, [files](files.md)) and collections as folders you can open; dropping image files imports them into the open folder.

## Photo app (`apps/PhotoApp.tsx`, route `#/photo/<id>`)

One photo, large, with its facts in a panel. ← and → step through the list it was opened from (else its collection, else its folder), and the window follows the photo it shows. The preview shows at once and the original replaces it as soon as it has loaded (the status bar says while it loads; #426: no Preview / Full size switch). File has Make a sketch, Download the original, Rename, Duplicate and the recycle bin; the photo before and the next one are in View.

**Zoom and pan** (#614, `framing/usePhotoView.ts` on the drawing module's `useDrawView`): the wheel or two fingers zoom at the pointer, a drag (or a held Space) moves the photo, which stays in sight; a double click fits it, or shows 100 % at the pointer when it is fitted. The bar has −, the zoom (a click fits), + and 1:1; keys + − 0 and 1. The percentage is against the photo's own pixels on the screen's, so 100 % is one to one. Another photo starts fitted.

## Framing

What would this place look like with that camera and lens (#612)? **Framing** is a mode of the Photo app (View, the switch in the bar, F, "Open in framing" elsewhere): frames are tried over one picture, compared, and **stay on the photo**. Nothing else has frames of its own: a board, a progression and a timeline show a photo whole or through one of these.

- **A frame** (`packages/model/src/framing.ts`, `PhotoFrame`) comes from an [optics preset](optics.md#optics-presets-packagesmodelsrcopticsts-file-type-preset) with one of its focal lengths, from free-form optics (format, multiplier, squeeze, focal length, delivery), is an **aspect ratio**, or a free **rectangle**. It has a name, a colour, a centre, and is shown or hidden. At most 60 on a photo. The size of one with optics follows from them and the photo's angle of view, so it only moves; a photo without an angle of view takes ratios and rectangles only.
- **The frame it was taken with** (the viewfinder's, [camera layouts](camera-layouts.md)) is a fact and the first of its frames, id `taken`. It can be hidden, never changed or deleted; Duplicate makes a frame of one's own from it. It is measured with the factors copied when the photo was taken, so it stays right after its preset changed or went.
- **`throughFrame(photo, id or frame, presets)`** is the one answer to "this photo through that frame", for every client: `crop` (the rectangle in fractions of the photo, the delivery's when the optics have one), `outer` (all the camera sees), the crop's `aspect`, and what the optics see; null when it cannot be shown. `pictureIn(crop)` says where the whole picture lies in a box that shows the crop, `beyondPhoto` whether a frame sees more than the photo.
- **Stored** in the photo's body by `PUT /api/photos/:id/frames` ([API](../api.md#photos-photosts)), all of them at once, and answered as `photo.frames` in every list. The focal lengths they use count as in use for their preset.

In the Studio (`apps/studio/src/framing/`):

- **The stage:** each frame with its name, over the photo; hatched where one sees more than the photo. A frame is taken by its edge or its name, the selected one anywhere inside; a ratio has handles at its corners, a rectangle on every side (Alt: from the centre). What moves holds on the photo's edges and middle and on the other frames (Ctrl: not). Arrow keys move the selected frame by 1 px of the photo, with Shift 10.
- **Frame** adds one: from a preset (or a new one), free-form, a ratio, a rectangle (R: drag it on the photo, a click makes one). **Frames** lists them: select, show or hide, rename in place (F2, or a click on the name of the selected one), duplicate and delete (also in the menu, a right click there or on the frame itself), another order by dragging. **Link centres** moves the photo's own frames as one, for as long as the window has it on. **Properties** has what the selected frame is, or the photo's facts. A frame is named after what it is until somebody names it.
- **View modes** Outline (all shown frames), Mask and Crop (the selected one, else the first shown), Full (none). **Compare** (C) shows every shown frame side by side as a crop. None of this is stored.
- **Saving** (`draft.ts`, `frames.ts`): a change is saved 0.7 s after the last one and can be undone (one drag is one step). Photos have **no edit lock**: the list is small and a lock would also close the photo's name and properties. A change made elsewhere is taken over once nothing is on its way from here, and the history starts afresh; of two changes at the same moment the later one counts. What the server cannot be reached for is tried again every 5 s; what it refuses goes back.

On the phone: [phone app](phone-app.md#media-srcappsmediatsx-srcmedialibraryts).
