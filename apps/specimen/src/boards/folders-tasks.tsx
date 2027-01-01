// Phase 1 of the round #756, to decide on: a default folder per file type (#746) and the task manager (#742). Part 1:
// candidates for a default folder's icon, the starting layout of a project, what replaces Quick access, where a new
// file goes, and what "fixed" means for such a folder. Part 2: the task manager as a window that runs. The parts are in
// `folders-tasks/`; the candidate icons stay there until one is chosen. Nothing in the Studio or the phone changes here.
import { defineBoard } from "../board";
import { FIXED_MENU, LinkIcons, NEW, States, USED, files, side, type Node } from "./folders-tasks/Files";
import { Sheet, WholeSet } from "./folders-tasks/Icons";
import { Desk, FixedRules, FromApp, Import, Rules, phone } from "./folders-tasks/Steps";
import { Columns, DESK_MENU, Keys, MOVE_MENU, OS_MENU, WITH_EMPTY, manager, managerBoth, winMenu } from "./folders-tasks/Tasks";

const WIN = { w: 1100, h: 780 }, TM = { w: 1000, h: 1090 };
const NEW_SHOT: Node[] = [...USED, { id: "new", name: "15 · New shot", type: "shot", in: "d-shot", meta: "No photo yet" }];
const LINKED: Node[] = [...USED, { id: "lk", name: "Shots", type: "shortcut", to: "d-shot", in: "o-day1" }];

export default defineBoard({
  name: "Default folders · Task manager",
  issue: 756,
  rows: [
    {
      heading: "1 · Default folders: the icon",
      note: <>
        <p>Every project starts with one folder per file type one can make, and <strong>Breakdown</strong> with one per breakdown type (#746). They are <strong>fixed</strong>: always there, under their name, at the top of the project. What tells them from a folder of one's own is the icon: a folder that carries its type's glyph and colour.</p>
        <p><strong>Four candidates</strong>, each at the sizes the app uses (16 a tree's row, 20 and 24 a list's, 36 a desktop icon, 48 a card, 64 a large card), in Sun and in Set, and beside a folder, a file of the type and the type's app, which it must not be taken for. <strong>Recommended: B</strong>, the folder in the type's colour: it is the only one that is told from a file of its type at 16 px without looking twice, since nothing else in a list is coloured all over. A is the quieter second: one family with the slates, but in a tree only the notch says “folder”. C and D lose the type at 16 px.</p>
        <p>The second frame has the whole set, and <strong>two switches the whole board follows</strong>: the design, and how a folder of one's own is drawn. Recommended there: the plain folder of the same design, in the folders' blue and without a glyph, so “a folder with a glyph on it is a default folder” is the whole rule; today's folder is a file's slate with the folder glyph. Desktop and Settings, the two fixed folders there are today, take the same shape.</p>
        <p><strong>To decide: the design (A, B, C, D), and whether a folder of one's own becomes the plain folder.</strong></p>
      </>,
      frames: [
        { id: "icons", title: "Four candidates at every size", size: { w: 1900, h: 1350 }, Component: Sheet },
        { id: "icons-set", title: "The whole set · the board's two switches", size: { w: 1900, h: 560 }, Component: WholeSet },
      ],
    },
    {
      heading: "2 · A new project",
      note: <>
        <p>Fifteen folders at the top: the eleven types, Breakdown, Flows while its extension is on, and Desktop and Settings as today. Their <strong>order is their own</strong> (the launcher's, not the alphabet's), the same in the tree, the list, the cards and on the phone, so a folder is found by its place.</p>
        <p>The desktop shows the Desktop folder, as today: no default folder stands on it. A shortcut to one can (row 6).</p>
        <p><strong>Would be settings:</strong> which default folders a project starts with is not one (they are fixed); hiding one from the tree could become “Hide in the side bar” later.</p>
      </>,
      frames: [
        { id: "start-list", title: "Files: the list", size: WIN, Component: files({ start: NEW }) },
        { id: "start-cards", title: "Files: cards", size: WIN, Component: files({ start: NEW, view: "cards", open: ["d-breakdown"] }) },
        { id: "start-phone", title: "The phone: Files", size: "phone", device: true, Component: phone() },
        { id: "start-phone-cards", title: "The phone: Breakdown, as cards", size: "phone", device: true, Component: phone({ inside: "breakdown", cards: true }) },
        { id: "start-desktop", title: "The desktop: shortcuts only", size: { w: 700, h: 460 }, Component: Desk },
      ],
    },
    {
      heading: "3 · A project in use: how the list stays calm",
      note: <>
        <p><strong>Recommended: default folders first</strong>, in their order, under a heading that folds; then the folders one made, then the files. In the tree a thin line stands between the two. So fifteen fixed rows never mix with one's own, and one fold takes them out of sight.</p>
        <p>The other frame sorts everything by name, as today: a folder of one's own lands between Compositions and Desktop.</p>
        <p><strong>Would be a setting:</strong> View › Default folders first (on). Sorting and grouping by a property stay as they are and apply below the heading.</p>
      </>,
      frames: [
        { id: "calm", title: "Recommended: default folders first", size: WIN, Component: files({ start: USED }) },
        { id: "calm-cards", title: "The same as cards", size: WIN, Component: files({ start: USED, view: "cards" }) },
        { id: "plain", title: "Everything by name", size: WIN, Component: files({ start: USED, calm: false }) },
      ],
    },
    {
      heading: "4 · What replaces Quick access",
      note: <>
        <p>The type entries go: they looked like folders and were filters. The side bar is <strong>the tree</strong>, with the default folders where the entries were, then Home, the saved filters and the recycle bin.</p>
        <p><strong>Every shot, wherever it lies:</strong> the Filter menu (Type: Shot), which adds a column “In”, or the Shots app's start screen. A filter can be saved and then stands under Filters, as today.</p>
        <p><strong>Recommended: “Pinned” only once something is pinned</strong> (a folder's menu: Pin to the side bar), no list of recent folders: Ctrl + K and the start screens already lead to what was used last.</p>
        <p><strong>Would be a setting:</strong> none. Pins are the person's own, kept with the account.</p>
      </>,
      frames: [
        { id: "side-before", title: "Today", size: { w: 250, h: 1010 }, Component: side({ before: true }) },
        { id: "side-after", title: "With default folders", size: { w: 250, h: 1010 }, Component: side({ open: ["d-breakdown"] }) },
        { id: "side-pinned", title: "With something pinned", size: { w: 250, h: 1010 }, Component: side({ pins: ["o-day1", "d-character"] }) },
        { id: "all-shots", title: "Every shot, wherever it lies", size: WIN, Component: files({ start: USED, filter: "shot" }) },
      ],
    },
    {
      heading: "5 · Where a new file goes",
      note: <>
        <p><strong>One rule:</strong> made inside a folder, it stays there; made anywhere else (its app, the launcher, an import without a target, the phone's camera), it starts in its type's default folder. The table has every case.</p>
        <p><strong>Recommended for “New” at the top of the project in Files:</strong> it goes to the default folder and the browser goes there with it, so the top stays tidy without the file vanishing from sight.</p>
        <p><strong>Would be settings:</strong> “New files made at the top of the project stay at the top” (off); on the phone “A folder per day in Photos” (off).</p>
      </>,
      frames: [
        { id: "new-rules", title: "Every case", size: { w: 1900, h: 740 }, Component: Rules },
        { id: "new-app", title: "Made from the Shot app: a toast, and the status bar", size: { w: 900, h: 520 }, Component: FromApp },
        { id: "new-top", title: "New › Shot at the top of the project: the browser goes to Shots", size: WIN, Component: files({ start: NEW_SHOT, at: "d-shot", sel: ["new"], toast: "15 · New shot is in Shots" }) },
        { id: "new-import", title: "An import without a folder under it", size: { w: 620, h: 360 }, Component: Import },
        { id: "new-phone", title: "The phone: a photo was taken", size: "phone", device: true, Component: phone({ toast: "Photo saved in Photos" }) },
      ],
    },
    {
      heading: "6 · A default folder is fixed",
      note: <>
        <p>As decided: it cannot be renamed, deleted or moved. <strong>Rename, Duplicate, Move to… and Move to the recycle bin are off</strong> in its menus (off, not gone: the same menu serves the row beside it), F2 and Del do nothing on it, and the reason shows where the pointer rests on an entry. No padlock on the icon: the glyph on the folder is the mark.</p>
        <p><strong>Dragging one makes a shortcut</strong>, with any key, and the label says so (“Link in Day 1”): the one thing a drag of it can do, as the rule for drags has it. The shortcut is the folder's icon with the arrow, in a folder and on the desktop. Files still go in and out freely, and folders are made inside.</p>
        <p><strong>An empty one</strong> says what belongs there and offers the one action.</p>
        <p>These frames run: drag Shots onto “Day 1”, a file onto a folder, open a folder.</p>
      </>,
      frames: [
        { id: "fixed-rules", title: "A default folder and a folder of one's own", size: { w: 1900, h: 400 }, Component: FixedRules },
        { id: "fixed-menu", title: "Its menu: what would change it is off", size: WIN, Component: files({ start: USED, sel: ["d-shot"], over: { x: 330, y: 212, menu: FIXED_MENU, cursor: "rename", tip: "Shots is a default folder: it keeps its name and its place" } }) },
        { id: "fixed-drag", title: "Dragged onto a folder: a shortcut", size: WIN, Component: files({ start: USED, sel: ["d-shot"], drop: "o-day1", over: { x: 470, y: 700, drag: { node: "d-shot", says: "Link in Day 1" } } }) },
        { id: "fixed-linked", title: "The shortcut in “Day 1”", size: WIN, Component: files({ start: LINKED, at: "o-day1", toast: "Shortcut to Shots made in Day 1" }) },
        { id: "fixed-empty", title: "An empty default folder", size: WIN, Component: files({ start: NEW, at: "d-shot" }) },
        { id: "fixed-link-icons", title: "The folder and a shortcut to it", size: { w: 620, h: 170 }, Component: LinkIcons },
      ],
    },
    {
      heading: "7 · States",
      note: <p>A default folder's row, and a folder's of one's own under it, in the tree, the list and as a card: at rest, pointed at, selected, focused, as the target of a drop. Below: what follows the pointer and what its label says. All on the design system's states; nothing new.</p>,
      frames: [{ id: "states", title: "Rows, cards and drag labels in Sun and in Set", size: { w: 1900, h: 480 }, Component: States }],
    },
    {
      heading: "8 · Task manager",
      note: <>
        <p>A window of its own, one at a time (#742): <strong>Desktop › OS window › window</strong>, a detached panel under the window it belongs to. The state here: three desktops, two extra OS windows on the second monitor and one that is closed with its desktop, twenty windows, three detached panels.</p>
        <p><strong>It runs.</strong> Click into a frame: select (Ctrl, Shift, ↑ ↓), close with ✕ or Del (“First cut” is not saved and asks), double-click to go to a window, fold a desktop, type in the search, pick an app, and <strong>drag a window onto a desktop or an OS window</strong>.</p>
        <p><strong>Recommended:</strong> the name “Task manager”; the key Ctrl + Alt + T (Ctrl + Shift + Esc never reaches a page, see the last row); two columns, Name and State; an OS window gets a row only where a desktop has several. It complements the task view (pictures, for switching) and does not replace it.</p>
        <p><strong>Would be View options:</strong> grouped by desktop, app or nothing; OS windows always or never as rows; leaving out detached panels or minimised windows; App and Opened as columns.</p>
      </>,
      frames: [
        { id: "tm", title: "To try", size: TM, Component: manager({}) },
        { id: "tm-themes", title: "Sun and Set, one window selected", size: { w: 2000, h: 1090 }, Component: managerBoth({ sel: ["a3"], hover: "a4" }) },
      ],
    },
    {
      heading: "9 · Task manager: menus and several at once",
      note: <>
        <p>A row's menu is the Window menu's: Go to, Minimise or Restore, Dock again for a detached panel, Move to, Close, Close all of its app. Several selected: the count stands on top and on the entry that closes. <strong>Move to</strong> lists desktops and OS windows, with a new one of each. A desktop's menu renames and removes it; an extra OS window's closes it (its windows go to the main window, as today) or brings it to this monitor.</p>
        <p>The bar has the three one reaches for: Go to, Move to, Close. Everything else is in the menus.</p>
      </>,
      frames: [
        { id: "tm-menu", title: "A window's menu", size: TM, Component: manager({ sel: ["a6"], over: { x: 300, y: 348, menu: winMenu("a6") } }) },
        { id: "tm-panel-menu", title: "A detached panel's: Dock again", size: TM, Component: manager({ sel: ["p1"], over: { x: 320, y: 378, menu: winMenu("p1") } }) },
        { id: "tm-multi", title: "Four selected", size: TM, Component: manager({ sel: ["a2", "a3", "a4", "b2"], over: { x: 330, y: 290, menu: winMenu("a2", 4) } }) },
        { id: "tm-move", title: "Move to", size: TM, Component: manager({ sel: ["a4"], over: { x: 82, y: 68, menu: MOVE_MENU } }) },
        { id: "tm-desk-menu", title: "A desktop's menu", size: TM, Component: manager({ over: { x: 130, y: 624, menu: DESK_MENU }, hover: "d2" }) },
        { id: "tm-os-menu", title: "An extra OS window's menu", size: TM, Component: manager({ over: { x: 170, y: 410, menu: OS_MENU }, hover: "d1.2" }) },
      ],
    },
    {
      heading: "10 · Task manager: dragging, searching, closing, a narrow window",
      note: <>
        <p><strong>A drag</strong> of one window or several onto a desktop or an OS window moves them there; the label says where (“Move to Edit”), and “Not here” where they already stand. <strong>The search</strong> narrows the tree to what matches, with the desktops and OS windows above it; the app's name matches too. <strong>An empty desktop</strong> says so and can be removed from its menu. <strong>Narrow</strong>, the states are icons with their words on hover.</p>
        <p>Closing goes through each window's own guard: what is not saved asks first, once per window.</p>
      </>,
      frames: [
        { id: "tm-drag", title: "A window dragged onto a desktop", size: TM, Component: manager({ sel: ["a4"], drop: "d2", over: { x: 300, y: 602, drag: { name: "Gate, backlit", says: "Move to Edit", app: "photo" } } }) },
        { id: "tm-drag-many", title: "Three dragged onto an OS window", size: TM, Component: manager({ sel: ["a2", "a3", "a4"], drop: "d1.3", over: { x: 330, y: 452, drag: { name: "3 windows", count: 3, says: "Move to OS window 3" } } }) },
        { id: "tm-search", title: "The search narrows the tree", size: TM, Component: manager({ query: "ga" }) },
        { id: "tm-app", title: "One app", size: TM, Component: manager({ app: "photo" }) },
        { id: "tm-empty", title: "An empty desktop · two folded", size: TM, Component: manager({ start: WITH_EMPTY, folded: ["d1", "d2"] }) },
        { id: "tm-confirm", title: "Closing what is not saved", size: TM, Component: manager({ sel: ["c1"], confirm: "c1" }) },
        { id: "tm-narrow", title: "A narrow window", size: { w: 440, h: 1090 }, Component: manager({ sel: ["a6"] }) },
      ],
    },
    {
      heading: "11 · Task manager: keys and columns",
      frames: [
        { id: "tm-keys", title: "Pointer and keys", size: { w: 1900, h: 560 }, Component: Keys },
        { id: "tm-columns", title: "What it shows, and what would be a choice", size: { w: 1900, h: 460 }, Component: Columns },
      ],
    },
  ],
});
