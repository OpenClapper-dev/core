# Keyboard shortcuts (Studio)

Generated from `apps/studio/src/shortcuts.ts`; `shortcuts.test.ts` fails when this file drifts. Regenerate with `node apps/studio/src/shortcuts.docs.ts > docs/shortcuts.md`.
The same list is in the app: `?`, and Settings › Shortcuts. Single keys never fire while you type in a field, nor do select all, copy, cut, paste, undo and redo (they act on the text); plain letters wait while a G jump is pending.

## Everywhere

| Keys | What |
| --- | --- |
| Ctrl + K | Search files, apps and windows |
| ? | All shortcuts |
| G F | Open Files |
| G M | Open Photos (Files) |
| G P | Open the project's settings |
| G , | Open Settings |
| Esc | Close or back out one level; cancel a drag |
| Alt + ↓ | In a date or time field: open the calendar or the times |
| Alt + ← → ↑ ↓ | Move the focused item of a list one place (cards that wrap also a row up or down) |
| Shift + F10 | The menu of the selected row, card or icon, as a right-click on it (the menu key too) |

## Windows (always live, like Everywhere)

| Keys | What |
| --- | --- |
| Ctrl + ` / Ctrl + Alt + PageDown | Next window |
| Ctrl + Alt + PageUp | Previous window |
| Ctrl + Alt + W | Close the window |
| Ctrl + Alt + ↓ | Minimise the window |
| Ctrl + Alt + ↑ | Maximise or restore the window |
| Ctrl + Alt + ← | Snap the window to the left half |
| Ctrl + Alt + → | Snap the window to the right half |
| Ctrl + Alt + D | Show the desktop (again: bring the windows back) |
| Alt / F10 | To the window's menus, and back (Alt: pressed and let go alone); arrows, a letter, Enter and Esc from there |
| Ctrl + Alt + V | Task view: every desktop and its windows |
| Ctrl + Alt + T | Task manager: every window, to go to, move or close |
| Ctrl + Alt + Shift + → | Next desktop |
| Ctrl + Alt + Shift + ← | Previous desktop |
| Ctrl + Alt + N | New desktop (and go there) |
| Ctrl + Alt + 1–9 | Go to desktop 1–9 |
| Ctrl + Alt + Shift + 1–9 | Move the window to desktop 1–9 |

## Taskbar, and the lists of windows that open from it

| Keys | What |
| --- | --- |
| ↑ / ↓ | On “»” or an app's button: open the list (on a bar at the side ← →) · in the list: the window above or below |
| A letter | In the list: the next window whose name starts with it (several typed quickly count together) |
| ↵ | In the list: go to the window |
| Del / Middle-click | In the list: close the window (the middle button also on a window's button) |

## Files

| Keys | What |
| --- | --- |
| / | Focus the search |
| J / ↓ | Next file |
| K / ↑ | Previous file |
| ↵ | Open the file (a folder: go into it) |
| ⌫ / Alt + ↑ | Up to the folder above (without folders: back from a collection) |
| F2 | Rename in place (or click the name of the selected file, after a pause) |
| Del | Move to the recycle bin |
| Shift + N | New folder here |
| Ctrl + A | Select everything listed (Ctrl + click selects one more file, Shift + click a range) |
| Esc | Clear the selection |
| Ctrl + click / Middle-click | On a folder or a collection: open it in a new window |
| Drag | Onto a folder, a collection, the tree or the path: move there · onto the desktop: into the Desktop folder · onto the recycle bin: delete · onto the taskbar: pin · onto a progression's track: items · image files from the computer: import |
| Ctrl + drag | Copy to where it is dropped (also pressed on the way) |
| Alt + drag | Make a shortcut where it is dropped (also pressed on the way) |
| Right-click | Open, rename, duplicate, collections (group, add to, remove from, ungroup), move, shortcut on the desktop, pin, recycle bin |
| Right-click / Shift + F10 | On the header row of the list (Shift + F10: on a focused header): show and hide columns, sort, size to fit |

## Shot list

| Keys | What |
| --- | --- |
| J / ↓ | Next row |
| K / ↑ | Previous row |
| ↵ | Open the selected shot (a block: rename it) |
| F2 | Rename the selected block in place |
| Del | Remove the selected rows from the list |
| Ctrl + A | Select every row shown (Ctrl + click selects one more, Shift + click a range) |
| Esc | Clear the selection |
| Alt + ↑ ↓ | On a row's grip: move the row |
| Right-click | On a row: state, light, add a block, clear the duration, remove; on the header row: sort, columns |

## Files panel in a shot, set, location, timeline, sketch, composition, board or shot list (after a click in it)

| Keys | What |
| --- | --- |
| / | Focus the search |
| J / ↓ | Next file |
| K / ↑ | Previous file |
| ↵ | Add the selected files (a folder or a collection: go into it) |
| ⌫ | Up to the folder above |
| Ctrl + A | Select everything listed |
| Esc | Clear the selection |
| Drag | Onto the content, the progression, the timeline or the stage: add there |

## Task manager

| Keys | What |
| --- | --- |
| / | Focus the search |
| ↓ | The row below |
| ↑ | The row above |
| Shift + ↑ ↓ | Select the next window too |
| ← | Fold a desktop or an OS window; on a window, go to what it stands in |
| → | Open it again |
| ↵ | Go to it (or a double-click): its desktop is shown, its OS window and the window come forward |
| Del | Close what is selected; a window with changes that are not saved asks first |
| F2 | Rename the selected desktop in its row |
| Ctrl + A | Select every window in sight (Ctrl + click selects one more, Shift + click a range) |
| Esc | Clear the selection |
| Middle-click | Close that window |
| Right-click / Shift + F10 | On a row: what can be done with it |
| Drag | Windows onto a desktop or an OS window: move them there |

## Desktop icons

| Keys | What |
| --- | --- |
| ↵ | Open the selected icon (or double-click it) |
| Ctrl + A | Select every icon |
| Esc | Clear the selection |
| F2 | Rename the selected icon in place (or click its name, after a pause) |
| Del | Selected icons to the recycle bin |
| ← | Select the icon to the left |
| → | Select the icon to the right |
| ↑ | Select the icon above |
| ↓ | Select the icon below |
| Click / Drag | Ctrl + click toggles, Shift + click adds; drag on the empty desktop to select with a rubber band |
| Drag | Move the selected icons, each to a free cell · onto a folder icon: into that folder · onto the recycle bin: delete |
| Ctrl + drag | Copy to where it is dropped |
| Alt + drag | Make a shortcut where it is dropped |
| Right-click | On an icon: open, rename, show in Files, recycle bin · on the desktop: new folder, new shortcut, arrange |

## Recycle bin

| Keys | What |
| --- | --- |
| / | Focus the search |
| Ctrl + A | Select everything listed |
| R | Restore the selected entries (or double-click one) |
| Del | Delete the selected entries for good |
| Right-click | On an entry: restore, delete for good |

## Photo

| Keys | What |
| --- | --- |
| ← | Previous photo |
| → | Next photo |
| F | Framing: try cameras, lenses and aspect ratios on the photo (again: back to the photo) |
| + | Zoom in |
| - | Zoom out |
| 0 | Fit the photo into the view |
| 1 | 100 %: one pixel of the photo on one of the screen |
| Wheel | Zoom at the pointer |
| Drag | Move the zoomed photo |
| Space | Held: drag the view, over a frame too |
| Double-click | Fit the photo; when it is fitted, 100 % at the pointer |

## Photo · framing

| Keys | What |
| --- | --- |
| Ctrl + Z | Undo |
| Ctrl + Shift + Z | Redo |
| R | Draw a rectangle as a frame |
| C | Compare the shown frames side by side |
| F2 | Rename the selected frame in place (or click its name, after a pause) |
| Ctrl + D | Duplicate the selected frame |
| Del | Delete the selected frame |
| ← → ↑ ↓ | Move the selected frame by 1 px of the photo (none selected: the previous or next photo) |
| Shift + ← → ↑ ↓ | Move the selected frame by 10 px |
| Esc | Stop drawing, then clear the selection |
| Alt | Held while resizing: from the centre |
| Ctrl | Held while moving or resizing: no snapping |

## Sketch

| Keys | What |
| --- | --- |
| Ctrl + Z | Undo |
| Ctrl + Shift + Z | Redo |
| V | Move |
| K | Scale: every handle in proportion, line widths and text too |
| P | Pen |
| E | Eraser |
| L | Line |
| A | Arrow |
| R | Rectangle |
| O | Ellipse |
| T | Text |
| S | Stencil |
| C | Comment |
| Del | Delete the selected objects |
| ← → ↑ ↓ | Move the selected objects by 1 px |
| Shift + ← → ↑ ↓ | Move the selected objects by 10 px |
| Ctrl + ↑ | Bring the selected objects forward, one step |
| Ctrl + ↓ | Send the selected objects backward, one step |
| Ctrl + Shift + ↑ | Bring the selected objects to the front |
| Ctrl + Shift + ↓ | Send the selected objects to the back |
| Ctrl + D | Duplicate the selected objects |
| Ctrl + G | Group the selected objects |
| Ctrl + Shift + G | Ungroup |
| Esc | Clear the selection, back to Move |
| ↵ | Type in the selected text (or double-click it) |
| Shift + click | Add an object to the selection, or leave it out |
| Alt + drag | Drag a copy |
| Alt | Held while resizing: from the centre |
| Ctrl | Held while moving or resizing: no snapping |
| Shift | Held while rotating: steps of 15° |
| Space | Held: drag the view |
| Ctrl + wheel | Zoom at the pointer |
| + | Zoom in |
| - | Zoom out |
| 0 | Fit the sketch into the view |

## Compositions and templates

| Keys | What |
| --- | --- |
| Ctrl + Z | Undo |
| Ctrl + Shift + Z | Redo |
| V | Move |
| K | Scale: every handle in proportion, line widths and text too |
| P | Pen |
| E | Eraser |
| L | Line |
| A | Arrow |
| R | Rectangle |
| O | Ellipse |
| T | Text |
| S | Stencil |
| Del | Delete the selected objects |
| ← → ↑ ↓ | Move the selected objects by 1 px |
| Shift + ← → ↑ ↓ | Move the selected objects by 10 px |
| Ctrl + ↑ | Bring the selected objects forward, one step |
| Ctrl + ↓ | Send the selected objects backward, one step |
| Ctrl + Shift + ↑ | Bring the selected objects to the front |
| Ctrl + Shift + ↓ | Send the selected objects to the back |
| Ctrl + D | Duplicate the selected objects |
| Ctrl + G | Group the selected objects |
| Ctrl + Shift + G | Ungroup |
| Esc | Clear the selection, back to Move |
| ↵ | Type in the selected text (or double-click it) |
| Shift + click | Add an object to the selection, or leave it out |
| Alt + drag | Drag a copy |
| Alt | Held while resizing: from the centre |
| Ctrl | Held while moving or resizing: no snapping |
| Shift | Held while rotating: steps of 15° |
| Space | Held: drag the view |
| Ctrl + wheel | Zoom at the pointer |
| + | Zoom in |
| - | Zoom out |
| 0 | Show everything |
| 1 | Zoom to 100 % |
| Z | Show the selected objects |
| Double-click | Open the placed composition in its own window |

## Board

| Keys | What |
| --- | --- |
| Ctrl + Z | Undo |
| Ctrl + Shift + Z | Redo |
| V | Move |
| K | Scale: every handle in proportion, line widths and text too |
| P | Pen |
| E | Eraser |
| L | Line |
| A | Arrow |
| R | Rectangle |
| O | Ellipse |
| T | Text |
| S | Stencil |
| F | Area |
| Del | Delete the selected objects |
| ← → ↑ ↓ | Move the selected objects by 1 px |
| Shift + ← → ↑ ↓ | Move the selected objects by 10 px |
| Ctrl + ↑ | Bring the selected objects forward, one step |
| Ctrl + ↓ | Send the selected objects backward, one step |
| Ctrl + Shift + ↑ | Bring the selected objects to the front |
| Ctrl + Shift + ↓ | Send the selected objects to the back |
| Ctrl + D | Duplicate the selected objects |
| Ctrl + G | Group the selected objects |
| Ctrl + Shift + G | Ungroup |
| Esc | Clear the selection, back to Move |
| ↵ | Type in the selected text (or double-click it) |
| Shift + click | Add an object to the selection, or leave it out |
| Alt + drag | Drag a copy |
| Alt | Held while resizing: from the centre |
| Ctrl | Held while moving or resizing: no snapping |
| Shift | Held while rotating: steps of 15° |
| Space | Held: drag the view |
| Ctrl + wheel | Zoom at the pointer |
| + | Zoom in |
| - | Zoom out |
| 0 | Show everything on the board |
| 1 | Zoom to 100 % |
| Z | Show the selected objects |
| N | Go to the next place of the selected file |
| Double-click | Open the placed file, or the one an area stands for, in its own window |
| Ctrl + V | Paste a copied image at the pointer |

## Script

| Keys | What |
| --- | --- |
| ↵ | The next element: action after a heading, dialogue after a character; twice after dialogue, action |
| Shift + ↵ | Another paragraph of the same element |
| Tab | On an empty line the next element type; after action a character, in dialogue a parenthetical |
| Shift + Tab | The element type before |
| ↓ / ↑ | Through the characters, places and times offered; Enter or Tab takes one, Esc closes them |
| Ctrl + A | Select the whole script |
| Alt + 1 | Make it a scene heading |
| Alt + 2 | Make it action |
| Alt + 3 | Make it a character |
| Alt + 4 | Make it a parenthetical |
| Alt + 5 | Make it dialogue |
| Alt + 6 | Make it a transition |
| Alt + 7 | Make it a shot |
| Alt + 8 | Make it a section |
| Alt + 9 | Make it a synopsis |
| Alt + 0 | Make it a note |
| Alt + Shift + 1 | Tag the selected words, or the word at the caret, as a character |
| Alt + Shift + 2 | Tag the selected words, or the word at the caret, as an extra |
| Alt + Shift + 3 | Tag the selected words, or the word at the caret, as a prop |
| Alt + Shift + 4 | Tag the selected words, or the word at the caret, as a vehicle |
| Alt + Shift + 5 | Tag the selected words, or the word at the caret, as a costume |
| Alt + Shift + 6 | Tag the selected words, or the word at the caret, as make-up |
| Alt + Shift + 7 | Tag the selected words, or the word at the caret, as an animal |
| Alt + Shift + 8 | Tag the selected words, or the word at the caret, as a sound |
| Alt + Shift + 9 | Tag the selected words, or the word at the caret, as a special effect |
| Alt + Shift + 0 | Tag the selected words, or the word at the caret, as set dressing |
| Alt + T | What the tag at the caret stands for; with words selected, to the buttons that tag them |
| Alt + ↑ | To the scene before |
| Alt + ↓ | To the next scene |
| Ctrl + F | Find in the script |
| ↵ / Shift + ↵ | In the Find field: the next match, the one before |
| F3 / Ctrl + G | Next match |
| Shift + F3 | Previous match |
| Ctrl + S | Save now (it saves by itself a moment after the last key) |
| Ctrl + Shift + S | Set a checkpoint |
| Ctrl + Z | Undo |
| Ctrl + Shift + Z | Redo |

## Start screens (an app opened without a file)

| Keys | What |
| --- | --- |
| / | Focus the search |
| J / ↓ | Next file |
| K / ↑ | Previous file |
| ↵ | Open the file in this window |
| F2 | Rename in place |
| Del | Move to the recycle bin |
| Ctrl + A | Select everything listed (Ctrl + click selects one more file, Shift + click a range) |
| Esc | Clear the selection |
| Right-click | On a file: open, rename, duplicate, move, recycle bin |

## Timeline and progression (play and the zoom also in the Master timeline)

| Keys | What |
| --- | --- |
| Space | Play or pause |
| ← → ↑ ↓ | After a press on the stage: move the selected clips by 1 px of it |
| Shift + ← → ↑ ↓ | After a press on the stage: move the selected clips by 10 px |
| ← | Playhead 0.1 s back |
| → | Playhead 0.1 s on |
| Shift + ← | Playhead 1 s back |
| Shift + → | Playhead 1 s on |
| ↑ | Playhead to the start or end of a clip before it |
| ↓ | Playhead to the next start or end of a clip |
| , | Playhead to the keyframe before it (of the selected clips) |
| . | Playhead to the next keyframe (of the selected clips) |
| Home | Playhead to the start |
| End | Playhead to the end |
| B | Split the selected clips at the playhead, or every clip there |
| Del | Delete the selected keyframes, else the selected clips |
| Ctrl + X | Cut the selected clips |
| Ctrl + C | Copy the selected clips |
| Ctrl + V | Paste at the playhead |
| Ctrl + D | Duplicate the selected clips: after them, or over them after a press on the stage |
| Ctrl + A | Select every clip |
| Ctrl + Z | Undo |
| Ctrl + Shift + Z | Redo |
| H | Timeline: a placeholder after the selected clip |
| C | Timeline: a chapter starts at the selected clip (or no more) |
| V | Move |
| K | Scale: every handle in proportion, line widths and text too |
| P | Pen |
| L | Line |
| A | Arrow |
| R | Rectangle |
| O | Ellipse |
| T | Text |
| S | Stencil |
| Ctrl + ↑ | Bring the selected clips forward, one step |
| Ctrl + ↓ | Send the selected clips backward, one step |
| Ctrl + Shift + ↑ | Bring the selected clips to the front |
| Ctrl + Shift + ↓ | Send the selected clips to the back |
| ↵ | Type in the selected text (or double-click it) |
| Esc | Clear the selection, back to Move |
| Shift + click | Select several clips: Shift adds a range on the track, Ctrl one more |
| Alt + drag | Drag a copy |
| Alt | Held while resizing on the stage: a picture from the opposite side, a drawn object from the centre |
| Ctrl | Held while dragging: no snapping |
| Shift | Held while rotating: steps of 15° |
| Ctrl + wheel | Zoom the tracks, or the stage |

## The content of a file (a shot, a set, a location, a person, a scene, a prop …)

| Keys | What |
| --- | --- |
| F2 | Rename the focused item of the content in place (a folder, or a file made inside the file) |
| Del | Take the focused file out of the content, or delete the focused folder |
| Alt + ↑ / Alt + ↓ | Move the focused item among its neighbours (cards also with Alt + ← →) |
| ← / → | Fold or unfold the focused folder |

## Properties (Settings, as a graph)

| Keys | What |
| --- | --- |
| F2 | Rename the property in place (or double-click it) |
| Del | Delete the property |
| + | Zoom in |
| - | Zoom out |
| 0 | Show everything |
| 1 | Zoom to 100 % |
| Ctrl + wheel | Zoom at the pointer; the wheel alone moves the view, with Shift sideways |
| ↑ / ↓ | From the head of a file type into its properties, and through them |
| → | On a reference: to the file type it refers to |
| ↵ / Space | Select the property; on the head of a file type (Enter): only its references, and back |
| Alt + ↑ / Alt + ↓ | Move the property up or down among those of its file type |
| Alt + ← → ↑ ↓ | On the head of a file type: move it |
| Drag | A property: to another place, or onto another file type · the round port of a file type: a new reference · the end of the selected reference: to another file type · a head: move the file type |
| Right-click | On a property or a file type: everything a drag does, and more |

## Flows (extension)

| Keys | What |
| --- | --- |
| Space | Play from the playhead; again: stop and go back to where play started |
| K | While it plays: stop where it is |
| V | Select mode: clicks select, never add; on the stage, Move |
| I | Insert mode: a click on a lane adds a keyframe |
| M | A marker at the playhead |
| Shift + M | A range marker: in, then out |
| Del | Delete the selected keyframes and markers, or what is selected on the stage |
| Ctrl + Z | Undo (tracks and stage together) |
| Ctrl + Shift + Z | Redo |
| K | Stage: scale, every handle in proportion, line widths and text too |
| P | Stage: pen |
| L | Stage: line |
| A | Stage: arrow |
| R | Stage: rectangle |
| O | Stage: ellipse |
| T | Stage: text |
| S | Stage: stencil |
| E | Stage: eraser |
| ← → ↑ ↓ | Stage: move the selected objects by a fortieth of a square |
| Shift + ← → ↑ ↓ | Stage: move the selected objects by a quarter of a square |
| Ctrl + ↑ | Stage: bring the selected objects forward, one step |
| Ctrl + ↓ | Stage: send the selected objects backward, one step |
| Ctrl + Shift + ↑ | Stage: bring the selected objects to the front |
| Ctrl + Shift + ↓ | Stage: send the selected objects to the back |
| Ctrl + D | Stage: duplicate the selected objects |
| Ctrl + G | Stage: group the selected objects |
| Ctrl + Shift + G | Stage: ungroup |
| ↵ | Stage: type in the selected text (or double-click it) |
| + | Stage: zoom in |
| - | Stage: zoom out |
| 0 | Stage: fit it into the view |
| Alt + drag | On the stage: drag a copy |
| Shift + click | On the stage: adds lights and drawings to the selection |
| Shift + S | Show or hide the stage |
| Alt + wheel | Over the tracks: the timeline wider or narrower, at the pointer |
| Ctrl + wheel | Over the stage: zoom |
| Alt | Held while resizing something on the stage: from the centre |
| Ctrl | Held while moving or resizing something on the stage: no snapping |
| Shift | Held while turning a light on the stage: no steps |
| Shift | Held while turning something drawn on the stage: steps of 15° |
| Shift + click | On the buttons that turn the stage: 90° instead of 15° |
| Ctrl + A | Select every keyframe and marker |
| Esc | Clear the selection |
| Alt + click | Add a keyframe in Select mode too |
| Shift + click / Drag | Shift + click adds to the selection; drag over the lanes for a box |

