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
        <p>Click the frame, then drag a handle. <strong>An edge</strong> changes the width or the height alone; <strong>a corner</strong> both. With the chain between W and H on (the photo; always for the stencil) or <K k="Shift" /> held, an edge scales the whole object, evenly to both sides. On a corner <K k="Shift" /> turns the chain round for that drag. <K k="Alt" />: from the centre.</p>
        <p><strong>Scale</strong> (<K k="K" />; <K k="V" /> is Move again): every handle scales the object as a whole. Watch “Line” in Properties: it grows with Scale and stays with Move. Rotate from just outside a corner (<K k="Shift" />: steps of 15°). X, Y, W and H can be typed. <K k="Ctrl + Z" /> takes a drag back.</p>
        <Open>with the chain on, <K k="Shift" /> on an edge still scales (see “Still open”). A stencil has corners only, since its ratio is fixed. An arrow has its two end points with Move and a box with Scale. The size is shown under the box while it changes.</Open>
      </>,
      frames: [{ id: "handles", title: "A rectangle, a photo, a stencil, an arrow and a pen stroke", size: SIZE, Component: frame(HANDLES) }],
    },
    {
      heading: "2 · Snapping while resizing",
      note: <>
        <p>Drag the rectangle's right edge towards the photo's width: at 480 px it holds, both widths get a bracket and the label says “same width as Photo”. Edges also hold on other objects' edges and middles and on the paper's edges and middle (a pink line), and with <strong>Grid</strong> on, on its lines (80 px). <K k="Ctrl" /> held: no snapping.</p>
        <Open>an object that is turned does not snap while it is resized, as it does not when it is moved today.</Open>
      </>,
      frames: [{ id: "snap", title: "Edges on lines, sizes on other sizes", size: SIZE, Component: frame(SNAPPING) }],
    },
    {
      heading: "3 · Groups and several objects",
      note: <>
        <p>The group “Set” is selected: one box. Drag a corner with Move: lines stay as wide and the text as large as they were. With Scale (<K k="K" />) they grow too. Rotate from outside a corner: the whole group turns around the middle of its box.</p>
        <p>Several objects: drag a box over the photo and the rectangle from empty paper, or <K k="Shift" /> + click. <K k="Ctrl + G" /> groups, <K k="Ctrl + Shift + G" /> takes apart. The chain is on for a group and for several objects; switch it off to stretch.</p>
        <Open>the chain's default, and the box after a rotation (see “Still open”). Without Scale a text keeps its letters: one with a wrap width gets a wider or narrower box, one without only moves.</Open>
      </>,
      frames: [{ id: "groups", title: "One box for a group and for several objects", size: SIZE, Component: frame(GROUPS) }],
    },
    {
      heading: "4 · Text box",
      note: <>
        <p>Choose Text (<K k="T" />) and click the paper: type, <K k="Shift + Enter" /> for a new line, <K k="Enter" /> to finish; a double click edits a text. Drag a side: the width is where it wraps, the letters keep their size, the height follows. Change “Size” (px), then make a new text: it starts with that size. “Fill” puts a colour behind the box. In Layers a text is its first line; it has no name. With Scale (<K k="K" />) a corner scales the letters.</p>
        <Open>how wide a new text starts, and the handles of a text (see “Still open”). A text left empty is deleted. The size used last is kept for this frame only.</Open>
      </>,
      frames: [{ id: "text", title: "Typing, wrapping, size, fill", size: SIZE, Component: frame(TEXT) }],
    },
    {
      heading: "5 · Locked objects",
      note: <>
        <p>The grey background and the photo “Plan” are locked. Click the background: nothing is selected. Drag on it: the box that selects starts. Rest the pointer on the background where nothing lies on it: the lock badge shows in its top right corner. A short click on it says how; press and hold, the ring fills and it is unlocked. Lock it again in Layers.</p>
        <Open>when the badge shows, and what a locked object selected in Layers looks like (see “Still open”). A right click on a locked object offers only “Unlock”.</Open>
      </>,
      frames: [{ id: "locked", title: "Clicks pass through; the badge unlocks", size: SIZE, Component: frame(LOCKED) }],
    },
    {
      heading: "6 · Right-click menu",
      note: <>
        <p>Right click an object on the paper or a row in Layers: the same menu; an object outside the selection is selected first. The four order entries work, with their keys. Several selected keep their order among themselves; a member of the group (select it in Layers) moves inside its group. Duplicate numbers the copy (“Blue 2”, then “Blue 3”), also with <K k="Alt" /> + drag.</p>
        <Open>the bracket keys on a German keyboard (see “Still open”). A right click on empty paper opens nothing.</Open>
      </>,
      frames: [{ id: "menu", title: "On an object and on a Layers row", size: SIZE, Component: frame(MENU) }],
    },
    {
      heading: "7 · Stencil picker",
      note: <>
        <p>Choose Stencil (<K k="S" />): the picker opens and only then fetches the set. Search Tabler's whole outline set (5,233 drawings, plus 8 film glyphs drawn for OpenClapper) by name and by Tabler's tags; a match in a tag shows the tag. Click a stencil, then the paper: it is placed and Move is back. Open the picker again: “Used last” is on top.</p>
        <p><strong>Measured:</strong> the set as a file of its own is 1,695 KB, 348 KB compressed (gzip): names, categories, tags and drawings. The line at the bottom of the picker says how long loading and each search took here; it is not part of the picker.</p>
        <Open>what is in “Film and location”, and the brand logos (see “Still open”). Tabler's names and tags are English, so the search is too. “Used last” is kept for this frame only.</Open>
      </>,
      frames: [{ id: "stencils", title: "Search, common, used last, placing", size: SIZE, Component: frame(STENCILS) }],
    },
    {
      heading: "Decided",
      note: <ul>
        <li><strong>Edges and corners (#575):</strong> an edge changes one side; with the chain on or Shift held it scales in proportion, evenly to both sides. A corner follows the chain, Shift turns it round, Alt resizes from the centre. Stencils always keep their ratio; the chain is on for photos.</li>
        <li><strong>Scale (K):</strong> a tool. Without it line widths and text sizes stay; with it every handle scales the whole. Groups and several objects follow the same rule, with one box and its rotation (#589).</li>
        <li><strong>Snapping while resizing:</strong> edges on other objects, the paper and the grid; sizes on other objects' sizes, with a guide and a label.</li>
        <li><strong>Properties:</strong> X, Y, W, H in px with the chain.</li>
        <li><strong>Text (#571, #591, #588):</strong> the width wraps, the height follows, line breaks are kept, a size in px, the last size reused, no shadow, an optional fill, the first line in Layers, copies numbered.</li>
        <li><strong>Locked (#585):</strong> clicks pass through, a badge on hover, a long press unlocks.</li>
        <li><strong>Right-click menu (#583):</strong> the four order entries with keys, Duplicate, Group or Ungroup, Lock or Unlock, Hide, Delete; on objects and on Layers rows.</li>
        <li><strong>Stencils (#553):</strong> the whole set with a search, loaded when the picker opens, a common row, the ones used last, no favourites, no shadow.</li>
      </ul>,
    },
    {
      heading: "Still open",
      note: <ol>
        <li><strong>Chain on, Shift on an edge:</strong> scale in proportion (as decided: “lock on or Shift”), or turn the chain round as on a corner, so the edge stretches? Shown: it scales. Recommended: turn it round, so Shift means the same on every handle.</li>
        <li><strong>The chain of a group and of several objects:</strong> on by default (shown), so every handle scales in proportion until it is switched off, or off, so edges stretch as for a rectangle? Recommended: on.</li>
        <li><strong>A group after a rotation:</strong> its box stands upright again around what is in it (shown), or the group remembers its angle and keeps a turned box? Recommended: upright for now; a remembered angle needs a new field on the group.</li>
        <li><strong>A new text:</strong> as wide as its longest line, growing while it is typed, and wrapping only once a side was dragged (shown), or a first width that fits “Text” (the issue), or a fixed first width such as 320 px? Recommended: as shown.</li>
        <li><strong>A text's handles:</strong> the two sides only, corners with Scale (shown), or corners that set the width too? Recommended: as shown.</li>
        <li><strong>The lock badge:</strong> only while the pointer is on the locked object itself (shown), or also while it is on an unlocked object lying on it? And a locked object selected in Layers: a dashed outline without handles (shown), or nothing on the paper? Recommended: as shown.</li>
        <li><strong>The bracket keys:</strong> by where they are on the keyboard (shown; on a German keyboard the keys Ü and +), or other keys that every layout has at hand, such as Ctrl + ↑ and Ctrl + ↓ with Shift for all the way? Recommended: by position, and the shortcut table shows the keys of the layout.</li>
        <li><strong>“Film and location”:</strong> the 20 shown, or which? Recommended: start with these and change the list with use.</li>
        <li><strong>Brand logos:</strong> the set has 378 of them (Tabler's “Brand”). Keep them, or leave them out (the file is then 1,558 KB, 301 KB compressed)? Recommended: leave them out.</li>
        <li><strong>Where the picker opens:</strong> over the left of the paper, closing once a stencil is chosen (shown), or as a panel that stays open beside the paper? Recommended: as shown.</li>
        <li><strong>What is remembered where:</strong> the text size used last and the stencils used last, with the account (as other preferences) or per file? Recommended: with the account.</li>
      </ol>,
    },
  ],
});
