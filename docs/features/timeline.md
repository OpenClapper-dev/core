# Progressions and timelines: one editor

> **Rebuilt with [#611](https://github.com/OpenClapper-dev/core/issues/611)**, for a shot's **progression** and a project's **timeline** alike. Specification of the first ones: [06 timeline](../rewrite/06-timeline.md), [U4 timeline](../rewrite/ux-4-timeline.md). Gone: overlays, the timing modes, hold times, the timeline's one lane with a shot spread into cells, editing a shot inside a timeline. Migration 0005 deleted every progression and timeline from before.

A **stage** with a shape, **tracks** over it, and on them **clips** with a start and a length. Still pictures only: no video, no audio, no export. Inside a shot it is a progression ([shots](shots.md)), in the project a timeline, where a clip can also be a whole shot. The phone plays progressions and lists timelines with their picture; both are edited in the Studio only. Flows keep a model and tracks of their own ([flows](flows.md)).

## The file (`packages/model/src/tracks.ts`, file types `progression` and `timeline`)

```
{ stage: { aspect, color }, colours?,
  tracks: [{ id, name, hidden?, locked?,                          // from the back to the front
    clips: [{ id, kind: file | drawn | placeholder, at, ms,       // by time, never overlapping
              x, y, size, rot, opacity, keys?,                    // where it stands
              file?, frame?, progression?, from?, drawn?, name?, chapter? }] }] }
```

| A clip | Shows |
| --- | --- |
| `file`, a composition | The [composition](compositions.md) as it is now, drawn live. Size 1 is as large as drawn (the stage is 1920 px wide). `mid`: the point of it that stands at the clip's position, so it stays there when the original grows |
| `file`, a photo or a sketch | Its picture as it is now. `frame`: a photo cut to one of its frames ([framing](media.md#framing), `throughFrame`) |
| `file`, a shot (timeline only) | The progression named in `progression` while the shot has it, else what the shot is shown by (its first progression, else its first picture). `from`: how far into the progression it starts |
| `drawn` | One object of the [drawing module](../design.md#drawing-surfaces) (pen stroke, line, arrow, rectangle, ellipse, text, stencil), kept in the clip |
| `placeholder` (timeline only) | A card with its `name`: something is still missing here |

- **Where it stands**: `x`, `y` are the middle in fractions of the stage; `size` 1 is a picture that fits the stage whole (`pictureBox`), whatever its shape, or an object as it was drawn; `rot` in degrees; `opacity` 0 to 1.
- **Keyframes** (`keys`): per property (`place`, `size`, `rot`, `opacity`) a list of `{ at, v, hold? }`, `at` in ms from the clip's start. Up to the next one a value goes **smoothly** (one fixed curve, slow at both ends: 3k² − 2k³) or **holds** and jumps. Before the first and after the last it stays. A push-in is two keyframes on size, a fade two on opacity.
- **References**: a `clip` for every file shown, each once, from the back track to the front; then a `target` for every progression a clip names (`tracksRefs`). The Worker refuses other types than photo, sketch and composition (and shot, in a timeline) with `400`; a file that is gone for good leaves its clip with `file: null` (`forget`); a copy names the files copied along (`remap`).
- **Limits**: 30 tracks, 500 clips, 0.1 s to an hour a clip, 200 keyframes a property. A `chapter` (`{ title, color }`) starts with its clip and runs to the next one.
- **The rules are pure functions** with tests, for the Worker, the Studio and the phone: `stageAt` (what is on the stage at a time, and where), `curveOf` (the same as lines over time, for the phone's animation), `edgeFrom`, `stageTheme`, `lengthOf`, `coverTime`, `insertClips`, `freeFor`, `moveClips`, `trimClip`, `splitClips`, `removeClips`, `restackClip`, `setKey`, `setValue`, `moveKey`, `holdKey`, `chaptersOf`, `tracksError`.

## The editor (`apps/studio/src/tracks/`)

`useTracksEditor` (state and commands), `EditStage`, `TracksPanel` with `TracksBar`, `ClipPanel` (properties), `useTracksDoc` (saving, history, the picture). The Shot and the Timeline window put the parts into their frame.

### The stage

- **The clips at the playhead** are objects of the drawing module: selected, moved, sized, turned, snapped, brought forward with its handles, menu and keys ([sketch](sketch.md)). A press on one selects its clip on the tracks too. What reaches over the stage's edges is seen faintly while it is edited and cut off when it plays.
- **At the end of a selected clip** the stage shows that clip's last moment, with what was on together with it, not what begins there (`endingAt`), so the end of a push-in is seen while it is set. With nothing selected, or while it plays, it shows what begins.
- **A picture, and whatever has a size over time, is sized around its middle** (Alt: from the opposite side), so a push-in stays where it is. A drawn object without keyframes on its size is stretched as on a sketch.
- **Drawing** (pen, line, arrow, rectangle, ellipse, text, stencil) makes a clip at the playhead, as long as a new clip lasts, on the track in use, or on the next free one in front of it, or on a new one. Every object, a pen stroke too, is a clip of its own; for more than a mark, use a sketch. There is no eraser, and there are no groups.
- **Forward and backward** move a clip to another track at the same time. **Lock** and **hide** are a track's.
- **Files dropped on the stage** lie over what is there, on the next free track; on an empty one they become a sequence. The first file gives an empty stage its shape.
- **Colours** read as on a dark ground in both themes, unless the stage's own colour is a light one (`stageTheme`).
- The stage zooms with Ctrl + wheel and pans with the wheel or the middle button; Space plays.

### Source and programme (#709, `tracks/Source.tsx`)

View › Stage, also a switch in the bar, says what the stage shows: **Source** (an item looked at), **Master** (in a shot: **Progression**), or **Both** beside each other with a grip between. The choice is kept with the account, for timelines and for shots.

- **A click on an item** of the list shows it in Source: "In use" in a timeline, Content in a shot. With only the programme on the stage it switches to Both. The docked Files panel keeps its own preview and does not feed Source.
- **A collection, and a shot with a progression**, have a strip of what they hold; ← and → step through it once something in Source was clicked.
- **Add**, or a drag of the picture, puts it into the programme: a photo of a collection by itself, a shot always whole.
- In "In use" the number at the row's end goes to the next clip that shows the file.

### The menus

`useTracksMenus` (`tracks/commands.tsx`) has what a timeline and a progression share: Edit, the zoom, and the menus **Clip** and **Playback**. The transport over the tracks belongs to its panel and stays as it is.

### The tracks

- **One row per track, the front one on top.** Its head: the name (double click or its menu renames), hide, lock, a menu (new tracks, delete); dragged up or down it changes the order. The track in use is marked. The arrow at its left opens a row of keyframes per property.
- **A clip** is dragged in time and to other tracks (Alt: a copy, also when it is pressed on the way), its edges are pulled. It is held by the playhead and by other clips' starts and ends (**Snap**; Ctrl held: off); everything else falls on tenths of a second.
- **Keep together** (on to start with, kept with the account): clips that touch are a sequence. A clip that leaves it closes the gap, one put into it makes room, a longer or shorter one takes along what follows, and the border between two clips moves both. **What lies over a clip goes with it**: a clip on a track further in front that starts over the third photo is still over it when one before gets longer, leaves or comes in (`carried`). It belongs to the clip under its start, on the nearest changed track behind; where two would overlap then, the later one waits. Nothing behind a changed track moves, a locked track stays, and pulling a clip's start carries nothing. Switched off, nothing moves but the clip, which goes where there is room.
- **Split** (B) cuts the selected clips at the playhead, or all that are under it; both halves keep their keyframes, so nothing changes to look at.
- **Several**: Shift adds a range, Ctrl one more, a box drawn from an empty place takes what it touches, Ctrl + A all. Cut, copy and paste (at the playhead, on the track in use; also from one window into another; drawn clips go over what is there, on the next track with room, unless "Paste here" names one), Ctrl + D duplicates after them.
- **The playhead** scrubs on the ruler, steps with ← → (0.1 s, Shift 1 s), goes to the next start or end with ↑ ↓ and to the next keyframe with `,` and `.`. After a press on the stage the arrows move what is selected there instead, and Ctrl + D lays a copy over it.
- **New clips** last what the account says ("New clips 2.0 s", preference `clipHoldMs`; also Clip › Length of new clips); a shot lasts as long as what it plays. The tracks zoom with the slider or Ctrl + wheel. In a narrow panel (with the Files panel open beside it) the bar keeps its icons and drops the words.
- **Files** come from the docked [Files panel](files.md#the-docked-files-panel-appsstudiosrcfilespaneltsx-568), a Files window or the desktop: dropped on a track they go where the line shows; "Add to …" puts them after the selected clip, else at the playhead. A collection brings its photos.

### Keyframes

- **In the properties** position, size, rotation and opacity each have a diamond. Pressed, it makes a keyframe at the playhead with the value there; pressed again it takes it away, and the last one leaves its value. A property without keyframes has one value; once it has some, every change writes the keyframe at the playhead, in the field and on the stage alike. ‹ and › go to the ones before and after.
- **Then: Smooth or Hold** is set for the keyframe at the playhead, or in the menu of the selected ones.
- **On the clip's bar** each time with a keyframe has a mark: a diamond goes on smoothly, a square holds. It is clicked (the playhead goes there), selected with Shift or Ctrl, dragged, deleted.
- Pulling a clip's start or end over a keyframe keeps it, out of sight: pulled back, it is there again.

### Properties

Nothing selected: the stage's shape and colour. A clip: its file, start and length, the frame of a photo, the look of a drawn object, where it stands, then the file's own facts and properties. Fit and Fill put a picture whole on the stage or over all of it.

### Playing and the picture

- **Play** runs on the clock from the playhead; Loop starts over. While it plays only the stage, the playhead and the time are drawn again (`clock.ts`); a press on the stage stops it. `Player` is the same stage to look at, in the Files panel.
- **Its picture**: the stage at its start, or at the first moment that shows something (a fade from nothing), is drawn 2 s after the last change and stored through the render routes (1920 and 400 px on the long side). It stands for the timeline and, for a progression, for its shot, in every list, on boards and on the phone. A sketch or shot on it that changes elsewhere shows at once on the stage; the picture follows if somebody has the file open for editing, else when it is next opened for that.

### Saving, the lock, watching

Changes save 0.6 s after the last one (the mark in the title bar). A timeline has the edit lock and a live room of its own; a progression is saved under its shot's lock and reaches the shot's watchers with each save. Undo and redo: 100 steps, a drag is one; each progression has its own while the window is open.

## The Timeline window (`apps/studio/src/apps/TimelineApp.tsx`)

- **Files, In use, Chapters** at the left (folded to start with), the properties at the right, the tracks below.
- **A shot's clip** has a length of its own: at first that of what it plays. A longer clip keeps the last picture, a shorter one is cut; its start can be pulled into the progression, not before its beginning. When the progression changes, the clip shows it at once and keeps its length ("All 5.5 s" sets it anew); when the progression is deleted, the clip plays what the shot is shown by. A double click opens the shot in its own window.
- **Placeholders** (H) are filled by a file dropped on them, or added from the Files panel while one is selected; they keep time, place, keyframes and chapter.
- **Chapters** (C): a clip starts one or no longer does; title and colour in the properties. They show over the tracks and in their panel.
- **A composition** (#616) comes from the Files panel like a photo, on both kinds of stage; a template dragged in makes an instance. It gives an empty stage no shape. A double click opens it. **Detach** makes a drawn clip of each thing in it, on tracks of their own right in front, at the same time and with the keyframes worked out for each; it is refused where the tracks would be more than 30. **Make a composition of it…** takes drawn clips and compositions that are on the stage at the playhead: a single clip keeps its time and its keyframes, several are taken as they stand there, from the first one's start to the last one's end, without their keyframes.
- **A sketch** is edited in place by a double click ("Edit a copy instead" where it is used elsewhere too). **Draw on this photo** puts a new sketch on the photo into the clip.
- **The address** keeps the playhead: `#/timeline/<id>?t=12.5`.

## The master timeline (`apps/studio/src/apps/MasterApp.tsx`, `projects.master`, route `#/timeline/master`)

Every project has one: an ordered list of its timelines (`PUT /api/projects/:id` with `master`, each once), played end to end, each on its own stage. It opens from the Timeline app's start screen and from a timeline's File menu; its button in the bar says the place. The strip shows each timeline as pictures of its stage; the Timelines panel has those in the master in order (drag, remove) and those outside it (**Add**, **New timeline**); a right-click on one, there or in the strip, opens it, takes it out or adds it (#709). Only membership and order are set here; there is no edit lock: of two people changing the order at once, the last one wins. A timeline that is gone is skipped.
