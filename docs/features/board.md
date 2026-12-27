# Board

> Built in [#610](https://github.com/OpenClapper-dev/core/issues/610) (the app) and [#576](https://github.com/OpenClapper-dev/core/issues/576) (placed files). Areas that link what is dropped into them, and pasting pictures, are [#590](https://github.com/OpenClapper-dev/core/issues/590), not built yet.

A **board** is an endless surface that organises files: photos, sketches, shots, sets and locations, each placed by its picture, with everything one can draw between them. A [sketch](sketch.md) is the other thing: a drawing on one paper, without files. Neither becomes the other, and a shot holds no boards.

## The file (`packages/model/src/board.ts`, file type `board`)

A body `{ surface, objects, colours? }`:

| Part | What |
| --- | --- |
| `surface` | `{ color, grid?, gridColor? }`. `color`: behind everything, null (as a new board has it) is none. `grid`: square cells of 4 to 2000 px |
| `objects` | One stack, last on top: the drawing module's objects ([sketch](sketch.md)) and placed files, `kind: "file"` with `file` (an id; null: that file is gone for good) and, for a photo, `through?: { frame, as: "crop" \| "outline" }` |
| `colours` | Colours of one's own, as in a sketch |

- **Places and sizes**: a board has no width to take fractions of. 1 is 1000 px of the board (`BOARD_UNIT`), counted from its zero, which stands in the middle of the view at rest; an object lies at most a million px away. Line widths and text sizes are then px of the board.
- **References**: one `placed` reference per file, however often it is placed, in the order of the stack; the Worker checks that they fit the objects. So "Used in" names the board, "Belongs to board" finds what is on it, and a copy of a file made with its board shows the copy.
- **What can be placed**: photos, sketches, shots, sets and locations (`PLACEABLE`). A collection is placed as its photos. Not a board, so none can show itself, and nothing without a picture (flows, timelines, shot lists, filters).
- **A file that is gone**: in the recycle bin it keeps its place and says so; it is back when it is restored. One deleted for good, or of another project, is let go with the next save: the reference is dropped and `file` becomes null, never a refusal.
- At most 5,000 objects and 2,000 different files.

## Placed files (`apps/studio/src/board/placed.tsx`)

- **They read as files**: a frame in the type's colour, a bar with its icon and its label ([label](../design.md#a-files-label)), and the picture: a photo's own, a sketch's, the cover of a shot, a set or a location (a progression by its first picture, nothing plays). Without a picture: the type's icon. The same in both themes, and in the board's own picture.
- **They follow their file**: picture and label are read when the board is drawn, never stored. A sketch saved in another window changes on the board at once. The shape may change with it (another cover, another paper, a frame): the width and the top left corner stay, the height follows (`fitFile`), and nothing is ever stretched. With Move and with Scale alike a placed file is sized in proportion.
- **Size**: every file is placed with a longer side of 320 px, so rows line up and labels are as large, whatever the zoom.
- **Double click** opens the file in its own window, also for who only watches the board. The menu has Open, Replace with…, Show in Files and, for a photo with frames, Show the whole picture and Show through each of its first five frames.
- **Through a frame**: Show and As in the properties give one of the photo's [frames](media.md#framing), cut to it or as an outline over the whole picture. The frame is the photo's: changed there, it changes here. One that is gone shows the whole picture and says so.
- **Several times**: a file may stand in several places. Duplicate and Alt-drag copy the place, not the file. Selecting one outlines the others; Next place goes from one to the next.
- **Replace with…** brings up the Files panel; the next file chosen there takes the place, as large as the one before. Esc or another selection leaves it.
- **The eraser** leaves placed files alone: it erases what is drawn over them.
- **Properties**: below the object's own, the file's properties as in Files, for several files a bulk edit with the same rules. They are saved with the files at once, are no part of the board's undo, and a refusal is said in a toast.

## The window (`apps/studio/src/apps/BoardApp.tsx`, `board/BoardEditor.tsx`)

- **Files come from the docked [Files panel](files.md#the-docked-files-panel-appsstudiosrcfilespaneltsx-568)** and from Files windows and the desktop. A drag places at the pointer, several in rows around it; a double click, Enter or the plus in the middle of the view, a step aside when something stands exactly there. The panel says how often each file is on the board.
- **Drawing** is the drawing module, as in a [sketch](sketch.md): tools, sizing, groups, locks, the menu, text, stencils, snapping. Snapping goes by what is in view. There are no comments on a board.
- **The view**: 2 to 400 %. A board opens with everything on it in view; 0 does that again, 1 is 100 %, Z shows what is selected.
- **The grid** shows every fifth line from far away, and nothing snaps to it then.
- **Editing and watching** are as for a sketch ([the lock](sketch.md#in-the-studio-the-sketch-app-appsstudiosrcappssketchapptsx-sketch)): one window edits, the others see every change and the stroke being drawn (`useEditLock`), Stop editing, Edit, Take over.
- **Saving** 0.7 s after the last change; undo and redo as in a sketch.
- **Boards in Files**: Quick access, New (Enter on the new name opens it), the naming pattern and its counter ("Board 001"), properties, a start screen.

## Its picture (`apps/studio/src/board/render.ts`)

Everything on the board, fitted, with a little room around: a WebP of at most 4096 px on the long side and at most 2 px to one of the board, and a thumbnail of 400 px. It is drawn 3 s after the last change and when the window closes, also when only a placed file changed while the board was open for editing; a board nobody has open keeps the picture it has. Without a colour it is transparent and lies on the surface colour wherever it is shown. The grid is never in it. A board with nothing on it has no picture: it shows its icon.

## Many files

Only what lies in the view, and half a view around it, is drawn, and a picture is its thumbnail until it is wider than 480 px on the screen. The lists beside the board are not drawn again while the view moves. Measured with 220 photos on one board (headless Chrome, a 1600 × 1000 window): opened in 0.3 to 0.7 s; with all of them in view, panning has a median frame of 16.7 ms and 95 % under 17 ms, zooming under 34 ms, moving one file under 50 ms; at 100 % 16 of them are drawn.

## On the phone

Not yet: boards are not listed there ([#610](https://github.com/OpenClapper-dev/core/issues/610), the last step).
