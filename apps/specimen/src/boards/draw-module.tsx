// The shared drawing module (#558, with #613, #575, #589, #585, #583, #571, #591, #588, #553), to settle before it is
// built into the editors: one small live editor per topic. The rules are pure modules in `draw-module/` (geom, snap,
// text, stack), written to be lifted into `packages/draw`; Editor.tsx around them is the board's own. Removed once
// decided.
import "./draw-module.css";
import type { ComponentChildren } from "preact";
import { Kbd } from "@openclapper/design";
import { defineBoard } from "../board";
import { Editor } from "./draw-module/Editor";
import { GROUPS, HANDLES, LOCKED, MENU, SNAPPING, STENCILS, TEXT, type Scene } from "./draw-module/scenes";

const SIZE = { w: 1180, h: 700 };
const frame = (scene: Scene) => () => <Editor scene={scene} />;
const K = ({ k }: { k: string }) => <Kbd keys={k} />;
/** A detail the decisions do not cover: the frame shows one answer, the owner says whether it stays. */
const Open = ({ children }: { children: ComponentChildren }) => <p className="dm-open"><strong>Open:</strong> {children}</p>;

export default defineBoard({
  name: "Drawing module",
  issue: 558,
  rows: [
    {
      heading: "1 · Handles and scaling",
      note: <>
        <p>Click the frame, then drag a handle. With <strong>Move</strong> (<K k="V" />) every handle stretches: an edge changes the width or the height alone, a corner both, freely. With <strong>Scale</strong> (<K k="K" />) every handle, the edges too, scales the object in proportion, and its line width with it: watch “Line” in Properties. No key changes that; <K k="Shift" /> does nothing while resizing. <K k="Alt" /> resizes from the centre, with both tools.</p>
        <p>The chain between W and H keeps one object's ratio with Move too (its line width stays): it is on for the photo and always on for the stencil, and typing W then changes H. Rotate from just outside a corner (<K k="Shift" />: steps of 15°). <K k="Ctrl + Z" /> takes a drag back.</p>
        <p>Handles are white with a blue outline and a thin white edge, so they show on dark and on light objects. While Scale is on they are round and the box's line is dashed.</p>
        <Open>how Scale shows (see “Still open”). An arrow has its two end points with Move and a box with Scale. The size is shown under the box while it changes.</Open>
      </>,
      frames: [{ id: "handles", title: "A rectangle, a photo, a stencil, an arrow and a pen stroke", size: SIZE, Component: frame(HANDLES) }],
    },
    {
      heading: "2 · Snapping while resizing",
      note: <>
        <p>Drag the rectangle's right edge towards the photo's width: at 480 px it holds, both widths get a bracket and the label says “same width as Photo”. A corner holds the width and the height each on its own. Edges also hold on other objects' edges and middles and on the paper's edges and middle (a pink line), and with <strong>Grid</strong> on, on its lines (80 px). <K k="Ctrl" /> held: no snapping.</p>
        <Open>an object that is turned does not snap while it is resized, as it does not when it is moved today.</Open>
      </>,
      frames: [{ id: "snap", title: "Edges on lines, sizes on other sizes", size: SIZE, Component: frame(SNAPPING) }],
    },
    {
      heading: "3 · Groups and several objects",
      note: <>
        <p>The group “Set” is selected: one box. With Move its handles stretch the box, and what is in it with it: lines stay as wide and the text as large as they were, and a stencil keeps its ratio. With Scale (<K k="K" />) every handle scales the group in proportion, lines and text too. Rotate from outside a corner: the whole group turns around the middle of its box, which then stands upright again.</p>
        <p>Several objects: drag a box over the photo and the rectangle from empty paper, or <K k="Shift" /> + click. <K k="Ctrl + G" /> groups, <K k="Ctrl + Shift + G" /> takes apart.</p>
        <Open>the chain of a group and of several objects is off when they are made, as for a rectangle (see “Still open”). With Move a text keeps its letters: one with a wrap width gets a wider or narrower box, one without only moves.</Open>
      </>,
      frames: [{ id: "groups", title: "One box for a group and for several objects", size: SIZE, Component: frame(GROUPS) }],
    },
    {
      heading: "4 · Text box",
      note: <>
        <p>Choose Text (<K k="T" />) and click the paper: type, <K k="Shift + Enter" /> for a new line, <K k="Enter" /> to finish; a double click edits a text. A new text grows with what is typed and wraps only once a side was dragged. Drag a side: the width is where it wraps, the letters keep their size, the height follows. Change “Size” (px), then make a new text: it starts with that size. “Fill” puts a colour behind the box. In Layers a text is its first line; it has no name. With Scale (<K k="K" />) a text has all eight handles, and each scales the letters.</p>
        <Open>a text left empty is deleted. The size used last is kept with the account in the app; on this board for the frame only.</Open>
      </>,
      frames: [{ id: "text", title: "Typing, wrapping, size, fill", size: SIZE, Component: frame(TEXT) }],
    },
    {
      heading: "5 · Locked objects",
      note: <>
        <p>The grey background and the photo “Plan” are locked. Click the background: nothing is selected. Drag on it: the box that selects starts. Rest the pointer on the background where nothing lies on it: the lock badge shows in its top right corner. A short click on it says how; press and hold, the ring fills and it is unlocked. Lock it again in Layers. A locked object selected in Layers has a dashed outline and no handles.</p>
        <Open>a right click on a locked object offers only “Unlock”.</Open>
      </>,
      frames: [{ id: "locked", title: "Clicks pass through; the badge unlocks", size: SIZE, Component: frame(LOCKED) }],
    },
    {
      heading: "6 · Right-click menu",
      note: <>
        <p>Right click an object on the paper or a row in Layers: the same menu; an object outside the selection is selected first. The order: <K k="Ctrl + ↑" /> brings forward, <K k="Ctrl + ↓" /> sends backward, with <K k="Shift" /> all the way to the front or the back. Several selected keep their order among themselves; a member of the group (select it in Layers) moves inside its group. Duplicate numbers the copy (“Blue 2”, then “Blue 3”), also with <K k="Alt" /> + drag.</p>
        <Open>the arrows without Ctrl move the selection by 1 px, with Shift by 10 (the canvas has no such keys today). A right click on empty paper opens nothing.</Open>
      </>,
      frames: [{ id: "menu", title: "On an object and on a Layers row", size: SIZE, Component: frame(MENU) }],
    },
    {
      heading: "7 · Stencil picker",
      note: <>
        <p>Choose Stencil (<K k="S" />): the picker opens over the paper and only then fetches the set. Search Tabler's outline set without its brand logos (4,855 drawings, plus 8 film glyphs drawn for OpenClapper) by name and by Tabler's tags; a match in a tag shows the tag. Click a stencil: the picker closes; click the paper: it is placed and Move is back. Open the picker again: “Used last” is on top.</p>
        <p><strong>Measured:</strong> the set as a file of its own is 1,558 KB, 302 KB compressed (gzip): names, categories, tags and drawings. With the 378 brand logos it was 1,695 KB and 348 KB. The line at the bottom of the picker says how long loading and each search took here; it is not part of the picker.</p>
        <Open>Tabler's names and tags are English, so the search is too. “Used last” is kept with the account in the app; on this board for the frame only.</Open>
      </>,
      frames: [{ id: "stencils", title: "Search, common, used last, placing", size: SIZE, Component: frame(STENCILS) }],
    },
    {
      heading: "Decided",
      note: <ul>
        <li><strong>Move stretches, Scale scales (#575):</strong> with Move an edge changes one side and a corner both, freely. With Scale (K) every handle, the edges too, scales in proportion, line widths and text sizes with it. Shift does nothing while resizing; Alt resizes from the centre with both tools.</li>
        <li><strong>The chain</strong> is per object: on, its handles scale in proportion with Move too (line widths and text stay), and typing W changes H. On for photos, fixed on for stencils.</li>
        <li><strong>Handles:</strong> a blue outline with a white fill, in both themes.</li>
        <li><strong>Groups and several objects (#589):</strong> one box with handles and rotation, by the same rules. After a rotation the box stands upright again.</li>
        <li><strong>Snapping while resizing:</strong> edges on other objects, the paper and the grid; sizes on other objects' sizes, with a guide and a label.</li>
        <li><strong>Properties:</strong> X, Y, W, H in px with the chain.</li>
        <li><strong>Text (#571, #591, #588):</strong> a new text grows with its text and wraps once a side was dragged; the width wraps, the height follows, line breaks are kept; side handles only, all handles with Scale; a size in px, the last size reused (kept with the account); no shadow, an optional fill, the first line in Layers, copies numbered.</li>
        <li><strong>Locked (#585):</strong> clicks pass through; the badge shows while the pointer is on the locked object itself; a long press unlocks; selected in Layers it has a dashed outline.</li>
        <li><strong>Right-click menu (#583):</strong> the four order entries, Duplicate, Group or Ungroup, Lock or Unlock, Hide, Delete; on objects and on Layers rows. Order keys: Ctrl + ↑ and Ctrl + ↓, with Shift all the way.</li>
        <li><strong>Stencils (#553):</strong> Tabler's outline set without the brand logos, with a search; the picker opens over the paper, loads the set then, and closes on a choice; the 20 common stencils shown, the ones used last (kept with the account), no favourites, no shadow.</li>
      </ul>,
    },
    {
      heading: "Still open",
      note: <ol>
        <li><strong>The chain of a group and of several objects:</strong> off when they are made (shown), so Move stretches the box as it does a rectangle and Scale is the way to keep proportions; or on, so a group is safe from being squeezed by accident? Recommended: off, one rule for everything.</li>
        <li><strong>How “Scale is on” shows</strong>, now that handles are white in both tools: round handles and a dashed box (shown); or the same handles and only the tool in the rail and the status line; or a label “Scale” at the box? Recommended: as shown.</li>
        <li><strong>A stencil's handles with Move:</strong> all eight, each scaling in proportion since its ratio is fixed (shown); or corners only, so an edge handle always means “one side”? Recommended: as shown, the same as a photo with the chain on.</li>
        <li><strong>A stencil or a photo with the chain on inside a stretched group:</strong> it keeps its ratio and takes the smaller of the two factors (shown), so it may no longer fill its place in the box; or it stretches with the group? Recommended: as shown.</li>
        <li><strong>Arrow keys without Ctrl:</strong> move the selection by 1 px, with Shift by 10 (shown; new, the canvas has none today), or nothing? Recommended: as shown.</li>
      </ol>,
    },
  ],
});
