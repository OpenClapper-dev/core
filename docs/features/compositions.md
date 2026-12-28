# Compositions and templates

> Decided in [#616](https://github.com/OpenClapper-dev/core/issues/616) (comments of 2026-12-28). The core part: drawings. Lights on a composition, and compositions on a flow's stage, come with the Flows extension's own step.

A **composition** is a drawing made once and used in many places: a floor plan, a car, a set. It is placed in [sketches](sketch.md), on [boards](board.md), on the stage of a [progression or a timeline](timeline.md) and in other compositions, any number of times. Everywhere it is one piece that follows its original. It has no paper and no background: it is see-through like a PNG, and as large as what is drawn.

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
- **`ext`** is what extensions add, by their id. An extension registers how its part is checked (`registerCompositionPart`), told whether it stands in a composition, a template or an instance. It never counts for the size.
- Both types are edited under a [lock](sketch.md#the-edit-lock-appsworkersrcsketchests) and have a stored picture.

## How one is read

`drawings(files).of(id)` gives a composition as plain objects from the back to the front, everything nested already moved, scaled and turned into its place and an instance's values set, with the box around them. Every renderer draws those, so none of them knows of nesting or templates. A composition that is missing in it stays as an object of the kind `file`, drawn as a missing file. An instance whose template is missing is missing itself.

- **The size** is the box around what is shown: turned things by their corners, lines with their width.
- **Placed in a sketch or a composition**, the object keeps the part of the original's plane its box shows (`view`). When the original grows, `seated` grows the box by it, so what was drawn before keeps its size and its place.
- **On a stage** it is a clip whose size 1 is as large as drawn (the stage is 1920 px wide); it keeps the point of the original that stands at the clip's position (`mid`).
- **On a board** it stands in a placed file's frame, sized like any other file.
