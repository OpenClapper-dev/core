# Board

> Built in [#610](https://github.com/OpenClapper-dev/core/issues/610) (the app) and [#576](https://github.com/OpenClapper-dev/core/issues/576) (placed files) and [#590](https://github.com/OpenClapper-dev/core/issues/590) (areas, pasted images).

A **board** is an endless surface that organises files: photos, sketches, shots, sets and locations, each placed by its picture, with everything one can draw between them. A [sketch](sketch.md) is the other thing: a drawing on one paper, without files. Neither becomes the other, and a shot holds no boards.

## The file (`packages/model/src/board.ts`, file type `board`)

A body `{ surface, objects, colours? }`:

| Part | What |
| --- | --- |
| `surface` | `{ color, grid?, gridColor? }`. `color`: behind everything, null (as a new board has it) is none. `grid`: square cells of 4 to 2000 px |
| `objects` | One stack, last on top: the drawing module's objects ([sketch](sketch.md)), areas, `kind: "area"` with what they do in `link` ([below](#areas)), and placed files, `kind: "file"` with `file` (an id; null: that file is gone for good) and, for a photo, `through?: { frame, as: "crop" \| "outline" }` |
| `colours` | Colours of one's own, as in a sketch |

- **Places and sizes**: a board has no width to take fractions of. 1 is 1000 px of the board (`BOARD_UNIT`), counted from its zero, which stands in the middle of the view at rest; an object lies at most a million px away. Line widths and text sizes are then px of the board.
- **References**: one `placed` reference per file, however often it is placed, in the order of the stack, then one `target` reference per file that only an area stands for; the Worker checks that they fit the objects. So "Used in" names the board, "Belongs to board" finds what is on it, and a copy of a file made with its board shows the copy.
- **What can be placed**: photos, sketches, [compositions](compositions.md), shots, sets, locations and what a [script's breakdown](script.md#the-types-of-a-breakdown) makes, which has no picture and stands there by its icon (`PLACEABLE`). A collection is placed as its photos. Not a board, so none can show itself, and nothing without a picture (flows, timelines, shot lists, filters).
- **A file that is gone**: in the recycle bin it keeps its place and says so; it is back when it is restored; so does one that went there with another file (a sketch inside a shot). One deleted for good, or of another project, is let go with the next save: the reference is dropped and `file` (or the area's `link.file`) becomes null, never a refusal.
- At most 5,000 objects and 2,000 different files.

## Placed files (`apps/studio/src/board/placed.tsx`)

- **They read as files**: a frame in the type's colour, a bar with its icon and its label ([label](../design.md#a-files-label)), and the picture: a photo's own, a sketch's, the cover of a shot, a set or a location (a progression by the start of its stage, nothing plays). Without a picture: the type's icon. The same in both themes, and in the board's own picture.
- **They follow their file**: picture and label are read when the board is drawn, never stored. A sketch saved in another window changes on the board at once. The shape may change with it (another cover, another paper, a frame): the width and the top left corner stay, the height follows (`fitFile`), and nothing is ever stretched. With Move and with Scale alike a placed file is sized in proportion.
- **A composition** ([compositions](compositions.md)) stands in the same frame, drawn live and sharp at any zoom. A template placed makes an instance. Detach leaves its drawings where they stood in the frame; **Make a composition of it…** puts the frame around the drawings it was made of, and the areas it stands in take it like any file.
- **Size**: every file is placed with a longer side of 320 px, so rows line up and labels are as large, whatever the zoom.
- **Double click** opens the file in its own window, also for who only watches the board (whose menu has Open, Show in Files and Go to the next place). The menu has Open, Replace with…, Make an area of it (any file with a [content](files.md#content)), for several selected **Make areas of them**, Show in Files and, for a photo with frames, Show the whole picture and Show through each of its first five frames.
- **Through a frame**: Show and As in the properties give one of the photo's [frames](media.md#framing), cut to it or as an outline over the whole picture. The frame is the photo's: changed there, it changes here. One that is gone shows the whole picture and says so.
- **Several times**: a file may stand in several places. Duplicate and Alt-drag copy the place, not the file. Selecting one outlines the others; Next place (N, also in the menu) goes from one to the next.
- **Replace with…** brings up the Files panel; the next file chosen there takes the place, as large as the one before. In an [area](#areas) the file that was there loses its link as if it had been dragged out (also when it is the shot's thumbnail; not while the shot uses it otherwise), and the new one gets it; one Undo takes back both. Esc or another selection leaves it.
- **The eraser** leaves placed files alone: it erases what is drawn over them.
- **Properties**: below the object's own, the file's properties as in Files, for several files a bulk edit with the same rules. They are saved with the files at once, are no part of the board's undo, and a refusal is said in a toast.

## Areas

An **area** is a region with a title bar (tool F: drawn as a box, or a click for a usual size). What is dropped into it is linked, if the area stands for something. The rules are pure and shared (`packages/model/src/areas.ts`): what an area can do, what lies in it, what a drop changes, the states.

**What it stands for** is chosen in its properties, at any time:

| Stands for | `link` | What a file dropped in gets |
| --- | --- | --- |
| Nothing | absent | Nothing: a section with a title (`name`) and a colour (`stroke`) |
| A file, its content | `{ kind: "content", file }` | A place at the end of that file's [content](files.md#content): a shot takes photos and sketches; the others any file |
| A folder of a content | the same, `file` its [content folder](files.md#content) | A place at the end of that folder |
| A file, as a property | `{ kind: "file", property, file }` | That file as its value of a reference property (Set = The quay); one that holds several gets one more |
| A value | `{ kind: "value", property, value }` | That option of a choice, or yes or no |

- The file is chosen in the Files panel. A shot starts with its content, another file with the property made for its type (Set for a set), else its content; **On drop** offers everything it can do. A bound area has the title and the colour of what it stands for ("Yes · Permit needed" for yes or no). Zoomed out, the title keeps 11 px on the screen down to a zoom of 20 %: the bar grows into the area, and what is beside the title gives way first.
- **Make areas of them** (#774), for several placed files with a content, puts an area for each one's content in rows, in the order they stood: a breakdown's props dragged onto a board are areas in two steps. One Undo.
- **Make an area of it**, in the menu of a placed file with a content, puts an area that stands for the file in its place, around the same middle. As with an area that is drawn, files that lie under it are not linked by that: its properties offer to.
- **An area is an ordinary object**: moved by its title bar, or from anywhere in it once selected; resized, locked, ordered, grouped, copied. Below the bar a press goes through to what lies in it. Moving or copying it takes along what lies in it (also what is locked, when it moves); resizing and rotating do not. A new one goes under what it is drawn around.
- **In** is the middle of the object, a group as one. Anything but a file must be smaller than the area too, so a backdrop does not lie in it. A hidden area does nothing.

- **Folders as areas** (#774): **New folder** in the menu of an area for a content, or of a folder's, makes a [content folder](files.md#content) and its area inside, named in its bar; "On drop" offers the folders a content has, and a new one. Areas in areas are folders in folders: what lies in a folder's area is that folder's alone, not besides the file's around it. Its title is the folder's name, and names the file too ("Car key › Light") where no area of that file is around it. An empty one says what it is for.
  - **A file dropped in** is linked into the folder, and stays where it lies in Files. Dragged on into the file's own area, in no folder, it stays in the content; into another folder or content, it goes there; out of all of them its link is removed.
  - **The area of a folder is that folder**: let go in another folder's area, or another file's, the folder is moved there with everything in it. Out of its file's area nothing changes.
  - **Ctrl, when it is let go, copies** instead of moving (as in Files): a folder is copied with its folders and links and its areas with it, a file stays linked where it was too. **Alt** places the same thing a second time: a second area for the same folder, which moves nothing.
  - **A folder dragged from a window's content** is placed as an area with what it holds.
  - A folder that is deleted leaves its area, grey: "Its folder is gone".
- **An area that grows** for what is placed in it, or for a new folder, moves what stands beside and under it on, with what lies in that, and the areas around it grow too (`growArea`).
- **What is dragged lights up** the area it would go into; a file from a panel also says so ("Add to Ideas").
- **A shot counts for its scene's set**: in an area that stands for a set by its Set (or Plays in), a shot whose [scene plays there](shots.md#the-files-packagesmodelsrcshotts-typests) is linked without a Set of its own. Dropping it in changes nothing; dragged out it stays linked, and the toast names the scene. Only a Set of its own is taken away.

**A drop** (a drag that is let go, a file placed, replaced or pasted) changes the files at once:

- Every area the object lands in counts, and an area that stands for a file is that file: a shot's area dropped into a set's sets the shot's Set. Of two areas for one property with one value the inner one counts. Several files dropped together into an area are laid out in it, and it grows downwards for them.
- A file the area does not take changes nothing and a toast says why (unless another area it landed in takes it): the content does not take the type, or the property is not on the type or hidden there.
- **Dragged out**, the link is removed. It stays, and the toast says why, when the file is shown by a progression of the shot, is its thumbnail (**Remove it anyway** in the toast), lies under one of its internal sketches or was made inside it; or when the file stands in the area a second time.
- A shot's content is changed under its [edit lock](sketch.md#in-the-studio-the-sketch-app-appsstudiosrcappssketchapptsx-sketch), held for the moment of the change (`board/links.ts`). A window of the same browser tab that shows the file makes the change itself (`content/change.ts`): it shows there at once and nothing is refused. Somebody else has the lock, or one's own window in another tab or on another device: nothing changes, the toast says who, and the object stays where it was dropped, marked.
- Not a drop: arrow keys and typed places, resizing an area, drawing one around files, choosing what it stands for, deleting a placed file or an area. None of these changes a link; the marks below show what is different.

**Undo.** A drop and its links are one step: Undo (Edit, the bar, the key) puts the object back and takes the links back, Redo does both again. **Undo in the toast** does the same while the drop is the last step; later it takes back the links only. What somebody changed since stays: a value that is another one by now, a file that is no longer in the content. Links made with Restore link or Link the … are no step of the board; only their toast takes them back.

**The states** are read from the files, never stored:

| State | How it shows |
| --- | --- |
| Linked | As ever |
| Not linked: in an area, but the files say otherwise | Dashed and greyed; menu Restore link, Remove from the board; the area's properties link all of them |
| Linked, outside its area: a file whose area is on the board, and that lies in none that does the same | A link sign in its bar; Remove the link in the menu, unless the shot still uses it |

- **+3 not placed** in an area's bar: what is linked but nowhere on the board, a folder without an area counted as one. A press lists it and places one or all of it in the area (also Place what is not placed, in the menu); a folder is placed as an area with everything in it.
- What an area stood for is in the recycle bin or gone, or its property or value is: the area keeps its place, is grey, says so in its bar, and does nothing.

## Images from outside (`apps/studio/src/board/pasted.tsx`)

- **Ctrl + V** with an image copied, or an image dropped from the computer or another browser window, places it at the pointer (else in the middle of the view) in its own proportions, as large as any placed file. PNG, JPEG and WebP are stored as they are; GIF (its first frame), AVIF and BMP become a PNG.
- It is **a photo made inside the board** (`internal_of`), uploaded through the import's queue: not in Files, copied and deleted with the board. A pasted one is called "Pasted image 1, 2, …". While it uploads a placeholder stands there; the file is placed, in one step, when the server has it. A refused upload says why, with Try again and Remove. A board closed meanwhile places what arrives within 40 s and then lets its lock go; what an area would have linked is then marked as not linked.
- **Make it a project file…** (menu, properties, and **Only on this board**, the list in the board's properties) makes it a photo of the project. Its last place deleted, it stays in that list as not used any more, to place again or delete.
- **In an area**: a property is set on it like on any photo, and a content or a folder links it (#774). It stays the board's all the same, and the toast and its properties say so: when the board is deleted the link says that its file is gone, until the board is restored. Make it a project file… keeps it.
- **Where it lies** is a setting (Settings › Files, A picture pasted on a board): it stays on the board (default), goes to Photos, or to a folder Pasted in Photos. In Photos it is a file of the project from the start.
- A copied link of an image is not fetched; a toast says so.
- The board's own objects cannot be copied and pasted yet; Duplicate and Alt-drag copy on one board.

## The window (`apps/studio/src/apps/BoardApp.tsx`, `board/BoardEditor.tsx`)

- **Files come from the docked [Files panel](files.md#the-docked-files-panel-appsstudiosrcfilespaneltsx-568)** and from Files windows and the desktop. A drag places at the pointer, several in rows around it; a double click, Enter or the plus in the middle of the view, a step aside when something stands exactly there. The panel says how often each file is on the board.
- **Drawing** is the drawing module, as in a [sketch](sketch.md): tools, sizing, groups, locks, the menu, text, stencils, snapping. Snapping goes by what is in view. There are no comments on a board.
- **The view**: 2 to 400 %. A board opens with everything on it in view; 0 does that again, 1 is 100 %, Z shows what is selected.
- **The grid** shows every fifth line from far away, and nothing snaps to it then.
- **Editing and watching** are as for a sketch ([the lock](sketch.md#in-the-studio-the-sketch-app-appsstudiosrcappssketchapptsx-sketch)): one window edits, the others see every change and the stroke being drawn (`useEditLock`), Stop editing, Edit, Take over.
- **Saving** 0.7 s after the last change; undo and redo as in a sketch.
- **Boards in Files**: their default folder, New (Enter on the new name opens it), the naming pattern and its counter ("Board 001"), properties, a start screen.

## Its picture (`apps/studio/src/board/render.ts`)

Everything on the board, fitted, with a little room around: a WebP of at most 4096 px on the long side and at most 2 px to one of the board, and a thumbnail of 400 px. It is drawn 3 s after the last change and when the window closes, also when only a placed file changed while the board was open for editing; a board nobody has open keeps the picture it has, and is drawn again when somebody opens it to edit, if one of its files changed since (`stale.ts`, by `rendered_at`). Without a colour it is transparent and lies on the surface colour wherever it is shown, so what is drawn on it has the tones that read in both themes ([sketch](sketch.md#renders)). The grid is never in it, and neither are the marks of files that are not linked. A board with nothing on it has no picture: it shows its icon.

## Many files

Only what lies in the view, and half a view around it, is drawn, and a picture is its thumbnail until it is wider than 480 px on the screen. The lists beside the board are not drawn again while the view moves. Measured with 220 photos on one board (headless Chrome, a 1600 × 1000 window): opened in 0.3 to 0.7 s; with all of them in view, panning has a median frame of 16.7 ms and 95 % under 17 ms, zooming under 34 ms, moving one file under 50 ms; at 100 % 16 of them are drawn.

## On the phone

- **Board** is a tab one adds (Settings, Tabs on this device, or the Studio's Devices; off by default), on the shared [start screen](phone-app.md#start-screens-srcappsstartscreentsx-597): the boards changed last, New (needs a connection; it opens in the editor), search, Browse in Files. **Files** lists boards in their folders and with a chip of their own.
- **A board's page** (`apps/mobile/src/apps/BoardView.tsx`) shows its picture as it was last saved, kept on the phone once seen, or with the project made available offline (Settings › Offline). **Edit the board** needs a connection.
- **The editor** is the Studio's in a web view (`#/embed/board/<id>`), as for a [sketch](sketch.md#on-the-phone-and-the-tablet): signed in, under the edit lock, saving on its own. Back waits up to 10 s ("Saving…"; a second press does not) for the last save, the picture and the lock; Android's back closes an open menu, then an open sheet first.
- **Its panels are sheets** on a phone and an upright tablet ([on a small screen](../design.md#on-a-small-screen)); a tablet held sideways has them at the sides, Files folded at first.
- **By finger**: one finger draws or moves, two pan and zoom, a long press opens the menu. An area is taken by 40 px of the screen around its bar at any zoom (files in it are pressed first). The magnifier with the percentage shows everything. Without a Shift key several objects are selected by a box from the empty board.
- **Files** are added with the plus in the Files sheet. **Pictures of the phone** come in with the picture button (the system's chooser): photos made inside the board, as a dropped image is. A finger has no paste there.
- **Opening a placed file** (a double tap, Open in the menu or the properties) shows its page of the phone app over the board, for photos, sketches, shots, sets and locations; back returns to the board, which keeps its lock meanwhile. The page asks the app with `{"open":"<id>"}`, and the app says in the address which types it opens (`opens=`). Show in Files and Move to the recycle bin are not offered there.
