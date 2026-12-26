// The file browser's two new shapes, to decide before they are built (#574, with #568 and #573): the docked Files
// panel a window chooses files from, and an app's start screen. Every frame runs: a click selects, the search filters
// and marks, the preview follows the selection, a drag out of the panel lands in the content. The parts are in
// `files-panel/`. Removed once decided; what it settles becomes the browser component of `@openclapper/design`.
import "./files-panel.css";
import { defineBoard } from "../board";
import { PhoneShots } from "./files-panel/phone";
import { start } from "./files-panel/start";
import { win } from "./files-panel/windows";

const NARROW = { w: 720, h: 800 };

export default defineBoard({
  name: "Files panel and start screens",
  issue: 574,
  rows: [
    {
      heading: "1 · The docked Files panel in a Shot window: the choices",
      note: <>
        <p>The first frame is the form I recommend; each of the others changes one thing. In all of them: a click selects (Ctrl and Shift for several), a double click opens, a drag onto the stage, the content or the progression adds, and so does the plus.</p>
        <p><strong>Preview</strong> (frames 1 and 2): large, under a border you can drag, against a strip of fixed height. I recommend large: the preview is there to judge a picture before it goes in, and a 96 px strip shows barely more than a card. It is only there while something is selected, so the list has the whole panel otherwise.</p>
        <p><strong>Quick filters</strong> (frames 1 and 3): chips above the list against a small sidebar as in Files. I recommend chips: the sidebar costs 148 of 400 px for six entries and makes the panel wider than the stage can spare; what it has over the chips is the set's and location's names and the counts.</p>
        <p><strong>List or cards first</strong> (frames 1 and 4): I recommend the list, with the switch remembered per kind of window: with the preview open it keeps seven files in sight where cards keep two, and the preview does the looking.</p>
        <p>To answer: large or compact preview; chips or sidebar; list or cards first.</p>
      </>,
      frames: [
        { id: "panel", title: "Recommended: chips, list, large preview", size: "desktop", Component: win({ sel: ["p-quay"] }) },
        { id: "panel-compact", title: "Preview: a compact strip", size: "desktop", Component: win({ preview: "compact", sel: ["p-quay"] }) },
        { id: "panel-side", title: "Quick filters: a sidebar", size: "desktop", Component: win({ filters: "side", filesW: 400, sel: ["p-quay"] }) },
        { id: "panel-cards", title: "Cards first", size: "desktop", Component: win({ view: "cards", sel: ["p-quay"] }) },
      ],
    },
    {
      heading: "1 · The same panel: its states",
      note: <>
        <p>All in the recommended form. A collection goes in as its photos, one item each. Several selected files are dragged as one pile; what is already in the content is left out, and the button says how many items go in.</p>
        <p><strong>Already in the content</strong> (last frame): a shot's content holds a file once, so such a file carries a check in place of its plus, the preview says “In the content”, and a drag of it finds no place to drop. A collection carries the check once all its photos are in. A timeline or a progression takes a picture as often as wanted: there the plus stays and a count says how often it is in (row 3).</p>
        <p>To answer: is “a check in place of the plus, no second time” right for the content?</p>
      </>,
      frames: [
        { id: "none", title: "Nothing selected: no preview", size: "desktop", Component: win() },
        { id: "collection", title: "A collection selected", size: "desktop", Component: win({ sel: ["c-ware"] }) },
        { id: "several", title: "Several selected", size: "desktop", Component: win({ sel: ["p-crane", "p-office", "c-ware"] }) },
        { id: "search", title: "Search, the matches marked", size: "desktop", Component: win({ query: "pier" }) },
        { id: "here-empty", title: "“In this shot” with nothing in it", size: "desktop", Component: win({ filter: "here", content: [] }) },
        { id: "rail", title: "The panel folded to its rail", size: "desktop", Component: win({ folded: ["files"] }) },
        { id: "used", title: "A file that is already in the content", size: "desktop", Component: win({ sel: ["p-wide"], open: ["c-pier"] }) },
      ],
    },
    {
      heading: "2 · The same panel in a narrow window (720 px)",
      note: <>
        <p>The content shrinks; the panel never lies over it. A drag needs its target in sight, and a panel over the window would cover the stage and half the content. What gives way instead is the Properties panel: at this width opening Files folds Properties to its rail, and the other way round (second frame). “Add files” in Content opens the Files panel from its rail.</p>
        <p>To answer: is one side panel at a time right below about 900 px, or should the panel lie over the stage?</p>
      </>,
      frames: [
        { id: "narrow", title: "Files open, Properties folded", size: NARROW, Component: win({ oneSide: true, folded: ["props"], filesW: 300, sel: ["p-quay"] }) },
        { id: "narrow-props", title: "Properties open, Files folded", size: NARROW, Component: win({ oneSide: true, folded: ["files"], filesW: 300 }) },
      ],
    },
    {
      heading: "3 · The same panel for another target: a timeline",
      note: <>
        <p>The panel offers only what its target takes, and says so in the line under the list (“photos, canvases and shots only”); nothing is greyed out. The quick filters follow the window: “In this timeline”, and no set or location, which a timeline has none of. A file that is in the timeline shows how often, and its plus adds it again.</p>
        <p>To answer: is one line under the list enough to say what is offered, or should the types be a filter one can see and not change?</p>
      </>,
      frames: [
        { id: "timeline", title: "A Timeline window", size: "desktop", Component: win({ target: "timeline", sel: ["s-03"] }) },
      ],
    },
    {
      heading: "4 · An app's start screen (Shot): the choices",
      note: <>
        <p>The first frame is the form I recommend. Enter or a double click opens, F2 renames in place, Delete moves to the recycle bin, Ctrl + A selects all, a rectangle selects too.</p>
        <p><strong>Cards or list</strong> (frames 1 and 2): cards first for types with a picture (shots, sets, locations, photos, canvases), the switch remembered per app.</p>
        <p><strong>New and “Browse in Files”</strong> (frames 1 and 3): in the toolbar's fixed places, against the first and the last card. I recommend the toolbar: both stay in reach however far the list is scrolled, the list view has no cards to put them on, and it is where every other window has its main action.</p>
        <p><strong>The inspector</strong> (frames 1 and 4): a Properties panel that stays, against one that opens with the selection. I recommend the one that stays, as in Files: a panel that opens on the first click reflows the cards under the pointer, so the second click of a double click lands on another shot. Click a card in frame 4 to see it.</p>
        <p>To answer: toolbar or cards for New and “Browse in Files”; a panel that stays or one that opens.</p>
      </>,
      frames: [
        { id: "start", title: "Recommended: cards, toolbar, a panel that stays", size: "desktop", Component: start({ sel: ["s-02"] }) },
        { id: "start-list", title: "As a list", size: "desktop", Component: start({ view: "list", sel: ["s-02"] }) },
        { id: "start-grid", title: "New and “Browse in Files” as cards", size: "desktop", Component: start({ actions: "grid", sel: ["s-02"] }) },
        { id: "start-onselect", title: "The inspector opens with a selection", size: "desktop", Component: start({ inspector: "onselect" }) },
      ],
    },
    {
      heading: "4 · The start screen: its states",
      note: <>
        <p>The status bar says how many of the project's shots are listed: the start screen shows those opened or changed last, “Browse in Files” has all of them. A new shot is made with its pattern's name, which opens for editing (as everywhere since #587).</p>
        <p>To answer: does the start screen list every shot in order of last use, or only the last 24 or so, with Files for the rest?</p>
      </>,
      frames: [
        { id: "start-empty", title: "An empty project", size: "desktop", Component: start({ empty: true }) },
        { id: "start-several", title: "Several selected: one change for all", size: "desktop", Component: start({ sel: ["s-01", "s-02", "s-04"] }) },
        { id: "start-naming", title: "Naming in place (F2)", size: "desktop", Component: start({ sel: ["s-03"], naming: "s-03" }) },
        { id: "start-search", title: "Search, the matches marked", size: "desktop", Component: start({ query: "qu" }) },
      ],
    },
    {
      heading: "5 · Phone and tablet: the Shots tab",
      note: <>
        <p>Web stand-ins, not the phone app: the design system's screen, header and tab bar, with a row and a tile measured after the phone's own (64 dp rows, Media's flush tiles). The list is the decided default: picture, label, the name and a line of facts. The header's second action switches to the grid.</p>
        <p>“Browse in Files” is the last row of the list. It opens Files narrowed to shots as a screen over this one, with Back, so it works whether or not Files is among the tabs (third frame; tap the row in any frame).</p>
        <p>To answer: “Browse in Files” as the last row, or as an action in the header?</p>
      </>,
      frames: [
        { id: "phone-list", title: "Phone: list (the default)", size: "phone", device: true, Component: () => <PhoneShots /> },
        { id: "phone-grid", title: "Phone: grid", size: "phone", device: true, Component: () => <PhoneShots view="grid" /> },
        { id: "phone-files", title: "Phone: after “Browse in Files”", size: "phone", device: true, Component: () => <PhoneShots files /> },
        { id: "tablet-list", title: "Tablet: list", size: "tablet", device: true, Component: () => <PhoneShots tablet /> },
        { id: "tablet-grid", title: "Tablet: grid", size: "tablet", device: true, Component: () => <PhoneShots tablet view="grid" /> },
      ],
    },
    {
      heading: "Questions for you",
      note: <ol>
        <li><strong>The preview in the panel:</strong> large under a border you can drag, or a compact strip? Recommended: large, shown only while something is selected.</li>
        <li><strong>Quick filters:</strong> chips above the list, or a sidebar as in Files? Recommended: chips.</li>
        <li><strong>List or cards first in the panel:</strong> recommended: the list, the switch remembered per kind of window.</li>
        <li><strong>A file that is already in the content:</strong> a check in place of the plus and no second time (a timeline and a progression count and add again)? Recommended: yes.</li>
        <li><strong>A narrow window:</strong> the content shrinks and only one side panel is open at a time, or the panel lies over the stage? Recommended: one side panel at a time.</li>
        <li><strong>The start screen's New and “Browse in Files”:</strong> in the toolbar or as cards; the inspector as a panel that stays or one that opens with a selection? Recommended: the toolbar, and a panel that stays.</li>
        <li><strong>How much a start screen lists, and “Browse in Files” on the phone:</strong> every file of the type in order of last use, or the last 24; on the phone the last row of the list, or a header action? Recommended: the last 24 with the count in the status bar, and the last row.</li>
      </ol>,
    },
  ],
});
