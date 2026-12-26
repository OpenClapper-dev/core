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
const narrow = { oneSide: true, tree: "folded", filesW: 320 } as const;

export default defineBoard({
  name: "Files panel and start screens",
  issue: 574,
  rows: [
    {
      heading: "1 · The docked Files panel in a Shot window",
      note: <>
        <p>As decided: the panel is Files, docked. The folder tree stands beside the list, the path above it; a folder is also a row in the list (a double click goes in). The panel is 540 px wide here: 176 for the tree, 364 for the list. A click selects (Ctrl and Shift for several), a double click opens, a drag onto the stage, the content or the progression adds, and so does the plus.</p>
        <p><strong>Filter</strong> opens ready-made filters by the window's file (“In this shot”, “In this set”, “In this location”, “Recent”), the saved filters, and the rules: any property, joined by all or any. The filter in force is a chip beside the button; its × removes it. A search or a filter looks through everything below the folder that is open, also inside collections, and each file found says which folder it is in.</p>
        <p><strong>The preview</strong> is there only while a file is selected, under a border you can drag; with the tree beside the list it lies under both, the picture left, the facts right.</p>
        <p><strong>Already in the content:</strong> a check in place of the plus, and no second time. A collection carries the check once all its photos are in.</p>
        <p>The tree shows only folders that hold something the window takes: “Shots” is missing here and there in row 3. See “Still open”.</p>
      </>,
      frames: [
        { id: "panel", title: "A photo selected: the preview", size: "desktop", Component: win({ folder: "d-pier", sel: ["p-quay"] }) },
        { id: "none", title: "Nothing selected: the project", size: "desktop", Component: win() },
        { id: "folder", title: "A folder selected in the tree", size: "desktop", Component: win({ folder: "d-scout" }) },
        { id: "filter-menu", title: "The Filter menu, two rules joined", size: "desktop", Component: win({ filter: "rules", filterOpen: true }) },
        { id: "filter-active", title: "A filter in force: the chip", size: "desktop", Component: win({ filter: "set" }) },
        { id: "search", title: "Search inside a folder, the matches marked", size: "desktop", Component: win({ folder: "d-scout", query: "pier" }) },
        { id: "collection", title: "A collection selected", size: "desktop", Component: win({ folder: "d-ware", sel: ["c-ware"] }) },
        { id: "several", title: "Several selected", size: "desktop", Component: win({ folder: "d-pier", sel: ["c-pier", "p-quay"] }) },
        { id: "used", title: "A file that is already in the content", size: "desktop", Component: win({ folder: "d-pier", sel: ["p-wide"], open: ["c-pier"] }) },
        { id: "rail", title: "The panel folded to its rail", size: "desktop", Component: win({ folded: ["files"] }) },
      ],
    },
    {
      heading: "2 · The same panel in a narrow window (720 px)",
      note: <>
        <p>As decided, one side panel at a time: opening Files folds Properties to its rail and the other way round; “Add files” in Content opens Files. A 540 px panel would leave the stage 140 px, so in a narrow panel the tree folds into the path line: the button before the path opens it (second frame), the path's parts and the folder rows still lead everywhere. The panel is 320 px here, and the preview stacks again, picture above facts.</p>
      </>,
      frames: [
        { id: "narrow", title: "Files open, the tree folded into the path", size: NARROW, Component: win({ ...narrow, folded: ["props"], folder: "d-pier", sel: ["p-quay"] }) },
        { id: "narrow-tree", title: "The tree, opened from the path line", size: NARROW, Component: win({ ...narrow, folded: ["props"], folder: "d-pier", treeOpen: true }) },
        { id: "narrow-props", title: "Properties open, Files folded", size: NARROW, Component: win({ ...narrow, folded: ["files"] }) },
      ],
    },
    {
      heading: "3 · The same panel for another target: a timeline",
      note: <>
        <p>The panel offers only what its target takes and says so in the line under the list (“photos, canvases and shots only”); nothing is greyed out. The tree has the “Shots” folder here, which the Shot window does not show. The ready-made filters follow the window: “In this timeline” and “Recent”, no set or location. A file that is in the timeline shows how often, and its plus adds it again.</p>
      </>,
      frames: [
        { id: "timeline", title: "A Timeline window", size: "desktop", Component: win({ target: "timeline", folder: "d-shots", sel: ["s-03"] }) },
      ],
    },
    {
      heading: "4 · An app's start screen (Shot)",
      note: <>
        <p>As decided: New and “Browse in Files” in the toolbar, a Properties panel that stays, cards with a list switch, the 24 shots opened or changed last with the count in the status bar. Enter or a double click opens, F2 renames in place, Delete moves to the recycle bin, Ctrl + A selects all, a rectangle selects too. A new shot is made with its pattern's name, which opens for editing.</p>
      </>,
      frames: [
        { id: "start", title: "One selected: the inspector", size: "desktop", Component: start({ sel: ["s-02"] }) },
        { id: "start-list", title: "As a list", size: "desktop", Component: start({ view: "list", sel: ["s-02"] }) },
        { id: "start-empty", title: "An empty project", size: "desktop", Component: start({ empty: true }) },
        { id: "start-several", title: "Several selected: one change for all", size: "desktop", Component: start({ sel: ["s-01", "s-02", "s-04"] }) },
        { id: "start-naming", title: "Naming in place (F2)", size: "desktop", Component: start({ sel: ["s-03"], naming: "s-03" }) },
        { id: "start-search", title: "Search, the matches marked", size: "desktop", Component: start({ query: "qu" }) },
      ],
    },
    {
      heading: "5 · Phone and tablet: the Shots tab",
      note: <>
        <p>Web stand-ins, not the phone app: the design system's screen, header and tab bar, with a row and a tile measured after the phone's own (64 dp rows, Media's flush tiles). As decided: the list first (picture, label, the name and a line of facts), the grid behind the header's second action, and “Browse in Files” as the last row of the list. It opens Files narrowed to shots as a screen over this one, with Back, whether or not Files is among the tabs (third frame; tap the row in any frame).</p>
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
      heading: "Decided",
      note: <ul>
        <li><strong>The panel is Files, docked:</strong> a folder tree beside the list, the path above it, and a Filter button with the rule builder (any property, joined by all or any). No row of filter chips, no small sidebar.</li>
        <li><strong>Ready-made filters</strong> (“In this shot”, “In this set”, “In this location”, “Recent”) and the saved filters are in the Filter menu; the filter in force is a chip beside the button that can be removed.</li>
        <li><strong>Search and filters</strong> look through everything below the folder that is open.</li>
        <li><strong>The preview:</strong> large, under a border to drag, only while something is selected.</li>
        <li><strong>The list first</strong> in the panel, the switch to cards remembered per kind of window.</li>
        <li><strong>Already in the content:</strong> a check, and it cannot be added twice. A timeline and a progression count and add again.</li>
        <li><strong>A narrow window:</strong> one side panel at a time.</li>
        <li><strong>The start screen:</strong> New and “Browse in Files” in the toolbar, a Properties panel that stays, the last 24 files of the type with the count; on the phone the list first and “Browse in Files” as its last row.</li>
      </ul>,
    },
    {
      heading: "Still open",
      note: <ol>
        <li><strong>The panel's width and when the tree folds:</strong> 540 px by default (tree 176, list 364), and the tree folds into the path line by itself once the panel is narrower than about 420 px, by dragging its border or in a narrow window? Recommended: yes, by the panel's width alone, with no switch to keep.</li>
        <li><strong>What the tree shows when the window takes only some types:</strong> only folders that hold something it takes (the Shot window has no “Shots” folder), or every folder, the others empty? Recommended: only those that hold something, as the type views in Files do.</li>
        <li><strong>Where the panel starts:</strong> at the project each time, or in the folder it showed last in this kind of window? Recommended: the folder it showed last, kept with the panel layout; the first time the project.</li>
        <li><strong>A folder as a thing to add:</strong> can a folder be dragged or added with a plus, going in as every file below it? Recommended: no; select its files (Ctrl + A) and drag them, so nothing lands in a shot unseen.</li>
        <li><strong>Saving a filter from the panel:</strong> does “Save as a filter” work here as in Files, so the saved filter appears in both? Recommended: yes, it is the same builder and the same filter files.</li>
      </ol>,
    },
  ],
});
