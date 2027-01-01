# Compositions and templates

> Decided in [#616](https://github.com/OpenClapper-dev/core/issues/616) (comments of 2026-12-28). The core is the drawing; the Flows extension puts [lights](#lights-packagesext-flowssrclightsts) on it.

A **composition** is a drawing made once and used in many places: a floor plan, a car, a set. It is placed in [sketches](sketch.md), on [boards](board.md), on the [stages of a flow](flows.md#compositions-in-a-flow-packagesext-flowssrcplacedts), on the stage of a [progression or a timeline](timeline.md) and in other compositions, any number of times. Everywhere it is one piece that follows its original. It has no paper and no background: it is see-through like a PNG, and as large as what is drawn.

A **template** is drawn the same way and says what differs: what it **exposes** (a text, a colour, whether a part is shown, which composition stands somewhere). An **instance** is a composition made from a template: it follows the template's drawing and sets only what is exposed. Three cars are three instances of one car.

## The files (`packages/model/src/composition.ts`, file types `composition` and `template`)

| Body | What |
| --- | --- |
| A composition drawn here | `{ objects, colours?, ext? }` |
| An instance | `{ of, values, ext? }`: `of` is its template (null: gone for good), `values` what it sets, by the id of the exposed property |
| A template | `{ objects, colours?, exposed, ext? }`: `exposed` is a list of `{ id, name, object, what }`, `what` one of `text`, `colour`, `shown`, `swap`. The default is what the template's own object has |

- **Objects** are the drawing module's, in the units of a board: 1 is 1000 px from the composition's zero (`BOARD_UNIT`); 40 px are one square of a flow's stage (`STAGE_SQUARE`). A placed composition is an object of the kind `file`.
- **Values**: `{ text, em?, lines? }` (the text's width in sizes of its letters and its wrapped lines, since only an editor measures letters), `{ colour }` (a shape's fill where the template has one, else its line; a text's letters), `{ shown }`, `{ file }`. A value of something that is not exposed any more does nothing.
- **References**: `placed` for each composition placed in it, once (an instance: each it swaps in), then the instance's template as `target`. The Worker checks that they fit the body, that only compositions are placed and that `of` is a template.
- **No circles**: a composition that comes to itself through what is placed in it, a template or a swapped composition is refused with `400` (`assertNoCircle`; clients ask `holdsComposition` first). What an instance swaps away still counts, and so do files in the recycle bin: both can come back.
- **`ext`** is what extensions add, by their id. An extension registers its part (`registerCompositionPart`): how it is checked, told whether it stands in a composition, a template or an instance; the **marks** it puts on the drawing and the plain objects that stand for one; and what becomes of its data when an instance leaves its template (`leave`), a composition becomes a template's first instance (`split`) or a placed one is taken apart in another (`take`). It never counts for the size. A project without the extension shows nothing of it, and nothing is lost.
- Both types are edited under a [lock](sketch.md#the-edit-lock-appsworkersrcsketchests) and have a stored picture.

## In the Studio: the Compositions app (`apps/studio/src/apps/CompositionApp.tsx`, `composition/`)

- **Opened without a file** it shows a row of compositions and a row of templates (the start screen of every app). **New composition**, **New template**, and **New from template**, which asks for a name and opens the instance. A card says "Instance of “Car”", "Drawn here" or "3 instances"; as a list there are the columns Template, Instances and Exposed. In Files both types have an entry, and the filter of compositions offers "Instances of “Car”" for each template (in the filter builder: Instance of the template).
- **The window** is the drawing module on a surface without edges, on the theme's ground, which is no part of the drawing: a background is a rectangle one draws. A dashed line around everything says how large it is. Tools, sizing, groups, locks, stencils and the keys are those of a [sketch](sketch.md) and a [board](board.md); the panel **Placed in** lists the files that show it.
- **Placed** in it, by the docked Files panel or a drag, a composition stands at the size it was drawn and is one piece: moved, turned and scaled in proportion, never changed or erased in part. A double click opens it. Its properties and its menu have **Open**, Open its template and **Detach**. One that would make a circle is refused with the reason. A **template** dragged in makes a new instance there.
- **Detach** makes plain drawings of it that follow nothing, everything nested too, each where it stood, as a group with its name. A toast offers Undo.
- **Make a composition of it…** (properties and menu of a selection) asks for a name; the new composition stands where the selection stood. Undo in the toast also deletes the new file; the window's own Undo only puts the drawings back.
- **A template's window** also has **Set in each instance** in the properties of the selected object: a switch each for Text, Colour, Shown and Swap, as far as the object has them, and a name. **Exposed** lists them with what the template has and who sets it; an object with something exposed has a mark at its corner. Stopping to expose what instances set asks first and names them. The values then do nothing and go with the instance's next change; until then Undo brings them back. An exposed object that is deleted takes its properties along.
- **An instance's window** shows the drawing read-only beside the form of what it sets. A click on an exposed part goes to its row; the arrow beside a value goes back to the template's. A swap is chosen in the docked Files panel or dragged onto its row. It has its name, **Open the template** and **Detach from the template**: a drawing of its own from then on, in which compositions go on following theirs.
- **Make a template of it…** (the window's menu): the drawing goes to a new template and this composition becomes its first instance, so it stays in all its places.
- **Deleted**: where it is placed its box says "Missing file" (or that it is in the recycle bin, with **Restore it**), and it is back once restored. A template with instances asks first, naming them: without it they have no drawing. Deleted for good, their drawing is lost.

## Lights (`packages/ext-flows/src/lights.ts`)

With the **Flows** extension on, a composition and a template carry lights (#616); without it they are only drawings and the tools for lights are not there. A light has a name, a model of the catalogue, a colour, how it is mounted and how wide its beam is drawn, as a light on a flow's [stage](flows.md) has, and it names the **device** it drives. In a flow each of them is a track.

| Kept under `ext.flows` | What |
| --- | --- |
| A composition | `{ lights, removed?, groups? }`: each light `{ id, name, model, color?, x, y, rot, mount?, angle?, device? }` on the composition's plane; `removed`: lights taken away that flows still have keyframes for; `groups`: `{ id, name, lights }`, named light groups by the lights' ids |
| A template | the same without devices: its lights are slots, without a default |
| An instance | `{ devices }`: a device by the id of the template's light |

- **In the window** (`apps/studio/src/ext/flows/compositionLights.tsx`): **Add a light** puts one in the middle of what is seen; it is moved and turned on the drawing, and that is all: no handles to size it, no groups, no copy. The panel **Lights** lists them, Properties has the selected one. An instance's form has a device for each light.
- **A device another composition names** is still offered, with that composition's name beside it. Two on one device are a conflict only inside a flow, which can pick another device for itself ([flows](flows.md#compositions-in-a-flow-packagesext-flowssrcplacedts), #709): the composition's device is the default there.
- **A light that flows have keyframes for** names them before it is removed. Afterwards it is listed under "Removed, kept by flows" with **Put back**, which brings its programming back in every flow, and **Delete for good**, after which it cannot be put back; the flows keep its keyframes until they are deleted there.
- **Light groups** (#709): lights that a flow sends as one message where they change alike, by the rules of a [flow's own groups](flows.md) (`parseGroups`, checked on save): only lights in a mesh (today the Aputure MC), each in one group, a name of 1 to 40 characters, at most 32. Declared in the properties of a light: **Group** with No group, the groups and **New group**, then its name and **Delete the group**; the panel Lights says which group a light is in. A template's groups hold for every instance, each its own; an instance names them in its form and does not change them. A group goes with its last light; a removed light that flows keep finds its group again when it is put back. In a flow: [Compositions in a flow](flows.md#compositions-in-a-flow-packagesext-flowssrcplacedts).
- **A nested composition keeps its own devices and light groups**, also inside a template, and a swap brings the other one's.
- **Anywhere but in a flow** (a sketch, a board, a stage of clips, another composition, the phone) lights are symbols with name tags, without any live state. The symbols are as large as the composition is placed; the names keep one size there and stand upright, also while a clip turns and grows as it plays. A switch in the properties of the placed composition hides them (`bare` on the object or the clip).
- **Stored pictures have no lights** (#748): a picture is the same for everybody, and who does not have the feature ([accounts](accounts.md#features)) is not to see them. Cards, rows and the phone's pictures of a board or a sketch show a composition without its lights. Pictures from before are drawn once more when somebody who may edit opens the project in the Studio.
- **Detach** leaves the symbols that show as plain drawings; in another composition the lights become that one's own, with their devices and groups. **Make a template of it** moves the lights and their groups to the template and the devices to the first instance; **Detach from the template** brings them back together. A copy keeps the devices.
- Devices are files of the account, not of the project: a composition names them by id, without a reference, as a flow's track does. One that is gone says "Device gone".

## Pictures

In the Studio a placed composition is drawn live (`composition/Art.tsx`), so every place follows at once. The stored pictures (a WebP on nothing, 1600 px, and a thumbnail of 400 px) are for cards, rows and the phone. They are kept in step like this (`composition/follow.ts`, `pictures.ts`):

1. Whoever edits a composition or a template draws its picture 1.5 s after the last change.
2. 4 s later that window draws the pictures of everything that shows it, from the inside out: instances, compositions it is placed in, and so on.
3. A file somebody else is editing is left to that window, which sees the change and draws its own.
4. What was missed (the page was closed meanwhile) is drawn when a project is opened in the Studio, or when the file is next opened to edit: a picture is behind when the file, or anything it shows however deep, changed after it was made.

So a phone may show a picture that is behind until somebody opens the project in the Studio.

## On the phone

Compositions and templates are looked at, not edited (`apps/mobile/src/apps/CompositionPage.tsx`): in Files, with a chip of their own each, by their picture; their page has the picture, the name and the properties, for an instance its template and for a template its instances and what they set. A sketch or a board shows its stored picture as before.

A progression that has a composition on its stage draws it natively (`drawing/compositions.ts`, `CompositionArt.tsx`) from the same plain objects as the Studio. The library keeps the bodies of all compositions and templates, so it plays offline, and as they are now, whatever the stored pictures show.

## How one is read

`drawings(files).of(id)` gives a composition as plain objects from the back to the front, everything nested already moved, scaled and turned into its place and an instance's values set, with the box around them, and what extensions put on it (`marks`). `inView` and `everything` add the marks as plain objects too. Every renderer draws those, so none of them knows of nesting or templates. A composition that is missing in it stays as an object of the kind `file`, drawn as a missing file. An instance whose template is missing is missing itself.

- **The size** is the box around what is shown: turned things by their corners, lines with their width.
- **Placed in a sketch or a composition**, the object keeps the part of the original's plane its box shows (`view`). When the original grows, `seated` grows the box by it, so what was drawn before keeps its size and its place.
- **On a stage** it is a clip whose size 1 is as large as drawn (the stage is 1920 px wide); it keeps the point of the original that stands at the clip's position (`mid`).
- **On a board** it stands in a placed file's frame, sized like any other file.
