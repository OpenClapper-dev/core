// The taskbar with more windows than room, and a glyph of its own for the project or for shots (#735). Part 1: the
// rule "shrink, then a list" as bars that run (click, close, sort, open "»"), its open points as variants. Part 2:
// candidates for both glyphs where they would stand. The parts are in `taskbar-overflow/`; the candidate glyphs stay
// there until one is chosen. Removed once it is settled.
import { defineBoard } from "../board";
import type { Rule } from "./taskbar-overflow/Bar";
import { desk, ListDoc, Live, States, strips, type Init } from "./taskbar-overflow/Frames";
import { context, directions, phone, Sheet, type Pair } from "./taskbar-overflow/Icons";

/** Twenty windows at 1024 px: "Orange car" is active, before it "First cut", the script and shot 12A were used. */
const BUSY: Init = { n: 20, active: 3, recent: [0, 13, 7] };
const rule = (r: Partial<Rule>): Partial<Rule> => r;
const HALVES = { w: 1480, h: 640 };
/** What the board recommends for each direction. */
const PROJECT: Pair = { project: "p-chair", shot: "slate" }, SHOTS: Pair = { project: "slate", shot: "s-take" };

export default defineBoard({
  name: "Taskbar: more windows than room · Project and Shots",
  issue: 735,
  rows: [
    {
      heading: "1 · The rule: shrink, then a list",
      note: <>
        <p>As decided: a window's button first gets a <strong>narrower name</strong>, then all become <strong>icons</strong> (the name when the pointer rests on one), and what still has no room goes behind <strong>“»”</strong>, which lists the rest. Today the buttons run under the right-hand group and are cut off.</p>
        <p><strong>The steps.</strong> 1 · Names as today, up to 180 px. 2 · All names get narrower together, down to 88 px (about seven letters). 3 · Below that every button is an icon of 32 px: a mix of names and icons would make the buttons jump with every window that opens. 4 · When the icons no longer fit, the last place is “»” with the number of windows behind it. The pins and the right-hand group keep their room throughout.</p>
        <p><strong>The first frame runs.</strong> Click into it: add and close windows, drag the blue edge or pick a width, and set every open point of rows 3 and 5 with its switch. The other frames run too (click a button, open “»”, drag a button to another place); nothing is kept.</p>
        <p><strong>To decide here:</strong> the narrowest name: 88 px (recommended), 64 px (four letters, three more windows keep a name) or 120 px.</p>
      </>,
      frames: [
        { id: "live", title: "To try: windows, width, every switch", size: { w: 1920, h: 560 }, Component: Live },
        { id: "steps", title: "At 1440 px: 4, 8, 12, 20 and 30 windows", size: { w: 1464, h: 520 }, Component: strips([
          { says: "4 windows", note: "names as today", n: 4, active: 1, width: 1440 },
          { says: "8 windows", note: "narrower names", n: 8, active: 3, width: 1440 },
          { says: "12 windows", note: "icons", n: 12, active: 3, width: 1440 },
          { says: "20 windows", note: "icons", n: 20, active: 3, width: 1440 },
          { says: "30 windows", note: "icons, the rest behind “»”", n: 30, active: 3, width: 1440 },
        ]) },
        { id: "widths", title: "The same 12 windows at 1920, 1440 and 1024 px", size: { w: 1944, h: 330 }, Component: strips([
          { says: "1920 px", note: "narrower names", n: 12, active: 3, width: 1920 },
          { says: "1440 px", note: "icons", n: 12, active: 3, width: 1440 },
          { says: "1024 px", note: "icons, the rest behind “»”", n: 12, active: 3, width: 1024 },
        ]) },
      ],
    },
    {
      heading: "2 · The list behind “»”",
      note: <>
        <p>It opens above the button, as the menus of the bar do, and holds a row per window that has no button: slate, name, the app where the name does not say it, “Minimised”. A click goes to the window and closes the list; the window then has a button in the bar (row 3 says which one gives way). <strong>Closing from the list:</strong> the middle button, the ✕ of the row under the pointer, or Del; the list stays open, so several can be closed in a row.</p>
        <p>The rows are in the bar's order and are this desktop's in this OS window: the bar never showed another desktop's windows, the task view does. With more than twelve rows it scrolls. Typing goes to a name; there is no search field, Ctrl + K finds every window already.</p>
        <p><strong>To decide here:</strong> nothing unless something is missing. The frames run: open one and use ↑ ↓, ↵, Del, Esc.</p>
      </>,
      frames: [
        { id: "list", title: "Open: 20 windows at 1024 px", size: { w: 1024, h: 460 }, Component: desk({ ...BUSY, open: true }) },
        { id: "list-pointer", title: "A row under the pointer: its ✕", size: { w: 1024, h: 460 }, Component: desk({ ...BUSY, open: true, force: { row: { i: 3, state: "hover" } } }) },
        { id: "list-close", title: "✕ pointed at", size: { w: 1024, h: 460 }, Component: desk({ ...BUSY, open: true, force: { row: { i: 3, state: "close" } } }) },
        { id: "list-keys", title: "Pointer and keys", size: { w: 900, h: 560 }, Component: ListDoc },
      ],
    },
    {
      heading: "3 · To decide: which windows go into the list",
      note: <>
        <p>Twenty windows at 1024 px in every frame; “Orange car” is active, before it “First cut”, the script and shot 12A were used.</p>
        <p><strong>A · The least recently used (recommended):</strong> the bar holds the windows last worked with, in the order they always had, and the list what was not touched for the longest. A window picked from the list takes the place of the one unused for the longest; nothing else moves. The active window is in the bar by itself. <strong>B · Those opened first:</strong> simple to say, but the timeline opened in the morning and used all day is the first to go. <strong>C · From the bar's end:</strong> no button ever moves, and the order one dragged decides; a new window opens straight into the list, so the active one needs a rule of its own (it takes the last place).</p>
        <p><strong>The active window</strong> always has a button in the bar, in every variant (recommended): otherwise “»” would have to stand for it, as in the frame “not kept”. <strong>Its name among icons</strong> (the fifth frame): it says where one is, but costs three places and the button's width changes with every click. Recommended: no; the title bar says it.</p>
        <p><strong>Windows of one app.</strong> A · Each for itself, the list in the bar's order (recommended): the order is the person's since #426. B · Headings per app in the list: easier to scan with thirty rows, but the order is then the apps'. C · One button per app in the bar with its count, which opens the list of its windows: far fewer buttons, but a shot is then two clicks away and has no name in the bar, and it is a second kind of overflow beside “»”.</p>
      </>,
      frames: [
        { id: "order-lru", title: "A · The least recently used go first (recommended)", size: { w: 1048, h: 500 }, Component: strips([{ says: "In the bar: what was used last", note: "in the bar's order", ...BUSY, open: true, tall: true, width: 1024 }]) },
        { id: "order-oldest", title: "B · Those opened first go first", size: { w: 1048, h: 500 }, Component: strips([{ says: "In the bar: what was opened last", note: "and the active window", ...BUSY, open: true, tall: true, width: 1024, rule: rule({ order: "oldest" }) }]) },
        { id: "order-end", title: "C · From the bar's end", size: { w: 1048, h: 500 }, Component: strips([{ says: "In the bar: the first ones", note: "the active window in the last place", ...BUSY, active: 13, recent: [3, 0, 7], open: true, tall: true, width: 1024, rule: rule({ order: "end" }) }]) },
        { id: "active-list", title: "The active window not kept: “»” stands for it", size: { w: 1048, h: 500 }, Component: strips([{ says: "From the bar's end, the active window in the list", note: "not recommended", ...BUSY, active: 13, recent: [3, 0, 7], open: true, tall: true, width: 1024, rule: rule({ order: "end", keepActive: false }) }]) },
        { id: "active-name", title: "The active window keeps its name among icons", size: { w: 1048, h: 160 }, Component: strips([{ says: "A name for the active window", note: "three places fewer", ...BUSY, width: 1024, rule: rule({ activeName: true }) }]) },
        { id: "group-list", title: "B · Windows of one app: headings in the list", size: { w: 1048, h: 500 }, Component: strips([{ says: "The list under the apps' names", ...BUSY, open: true, tall: true, width: 1024, rule: rule({ group: "list" }) }]) },
        { id: "group-bar", title: "C · Windows of one app: one button", size: { w: 1048, h: 160 }, Component: strips([{ says: "A button per app, with its count", note: "it opens the list of its windows", ...BUSY, width: 1024, rule: rule({ group: "bar" }) }]) },
      ],
    },
    {
      heading: "4 · To decide: the pins, where “»” sits, its count",
      note: <>
        <p><strong>Pinned apps and files</strong> are icons already, so they cannot shrink. A · They never give way: a bar with many pins in a narrow window then has no room for a single window (first strip), and a little narrower “»” itself is pushed under the right-hand group. <strong>B · They go into the list last (recommended):</strong> as long as the active window and “»” have room nothing happens to them; below that the pinned files go into the list from the end, then the pinned apps, under the heading “Pinned” (second strip, and open in the next frame). So nothing is ever unreachable, at any width.</p>
        <p><strong>Where “»” sits.</strong> A · After the last window (recommended): it is where the row goes on, and since the windows fill the room up to the right-hand group it stands at the same spot whenever it is there. B · Before the first window: the list then opens at the left, far from where a new window appears.</p>
        <p><strong>Its count.</strong> A · A small number in the corner (recommended), as the task view's button and a pin with several windows have it. B · Beside it as text: easier to read, 20 px wider. C · None: “»” says only that there is more. The glyph is Tabler's double chevron along the bar (<code>chevrons-right</code>, at the side <code>chevrons-down</code>).</p>
      </>,
      frames: [
        { id: "pins", title: "Five pinned files, 12 windows, 820 px", size: { w: 844, h: 240 }, Component: strips([
          { says: "A · Pins never give way", note: "no window has a button", n: 12, active: 3, files: 5, width: 820, rule: rule({ pins: "stay" }) },
          { says: "B · Pins go into the list last (recommended)", note: "one pinned file made room for the active window", n: 12, active: 3, files: 5, width: 820 },
        ]) },
        { id: "pins-list", title: "B · The list with what was pinned", size: { w: 844, h: 500 }, Component: strips([{ says: "Windows first, then “Pinned”", n: 12, active: 3, files: 5, width: 820, open: true, tall: true }]) },
        { id: "more", title: "Where “»” sits, and its count", size: { w: 1048, h: 420 }, Component: strips([
          { says: "A · Last, the count in the corner (recommended)", ...BUSY, width: 1024 },
          { says: "B · First", ...BUSY, width: 1024, rule: rule({ more: "start" }) },
          { says: "The count beside it", ...BUSY, width: 1024, rule: rule({ count: "text" }) },
          { says: "No count", ...BUSY, width: 1024, rule: rule({ count: "none" }) },
        ]) },
      ],
    },
    {
      heading: "5 · Dragging while the bar overflows",
      note: <>
        <p><strong>A file onto the pins</strong> is as today: the line shows where it would be pinned, the label says “Pin to the taskbar”. The pins keep their room, so the place is always there.</p>
        <p><strong>A file onto a window.</strong> Today a window's button takes no drop, and a drag cannot bring a window forward. <strong>Proposed (recommended):</strong> a drag that rests on a window's button for half a second brings that window forward, so the file can be dropped into it; resting on “»” opens the list, and resting on a row does the same for its window. Nothing is dropped on the bar itself, so the card has no label there. The alternative is to leave it: then a file is dropped into a window of the list only after that window was brought forward by hand, and the list does not open during a drag.</p>
        <p><strong>Sorting.</strong> A button is dragged along the bar among those that are there, the others make room, the label says “Move here” (Alt with an arrow does the same). The list has no drag of its own: it follows the bar's order. With variant A of row 3 a button can go into the list only by not being used.</p>
      </>,
      frames: [
        { id: "drag-pin", title: "A file onto the pins: as today", size: { w: 1024, h: 200 }, Component: desk({ ...BUSY, force: { pinAt: 1, ghost: { x: 252, y: 46, card: { glyph: "image", color: 4, name: "Gate, backlit" }, says: "Pin to the taskbar" } } }) },
        { id: "drag-list", title: "A file rests on a row: its window comes forward", size: { w: 1024, h: 460 }, Component: desk({ ...BUSY, open: true, force: { row: { i: 5, state: "rest" }, ghost: { x: 470, y: 150, card: { glyph: "image", color: 4, name: "Gate, backlit" } } } }) },
        { id: "drag-sort", title: "A button dragged to another place", size: { w: 1024, h: 200 }, Component: desk({ ...BUSY, force: { task: { i: 2, state: "lifted" }, ghost: { x: 392, y: 46, card: { glyph: "slate", color: 1, name: "12A · Courtyard, wide" }, says: "Move here" } } }) },
      ],
    },
    {
      heading: "6 · A taskbar at the side, and an extra OS window's",
      note: <>
        <p><strong>At the side</strong> the buttons are icons already, so the rule starts at its third step: when the column is full, the last place is “»” (the chevrons point down, along the bar) and the list opens beside it. The pins give way in the same order as at the foot.</p>
        <p><strong>An extra OS window</strong> has its own windows and so its own “»” and list; its right-hand group is only its name and Search, so there is more room. The rule and the switches are the same: one setting for all bars.</p>
      </>,
      frames: [
        { id: "side", title: "At the left: 20 windows in 760 px", size: { w: 520, h: 760 }, Component: desk({ ...BUSY, edge: "left", open: true }) },
        { id: "side-closed", title: "At the left, the list closed", size: { w: 200, h: 760 }, Component: desk({ ...BUSY, edge: "left" }) },
        { id: "extra", title: "An extra OS window, 640 px wide", size: { w: 640, h: 460 }, Component: desk({ ...BUSY, extra: true, open: true }) },
      ],
    },
    {
      heading: "7 · States of the new parts",
      note: <p>“»” is a taskbar button and has its states: the wash under the pointer, the stronger one when pressed, the ring for the keyboard, and the pressed ground while its list is open. A row has the wash of a menu's row; the row the keys act on has the ring. ✕ turns to the danger colour under the pointer, as in the task view. Sun at the left, Set at the right.</p>,
      frames: [{ id: "states", title: "“»”, an icon button, a row: Sun and Set", size: { w: 1480, h: 620 }, Component: States }],
    },
    {
      heading: "8 · Project and Shots: the candidates",
      note: <>
        <p>Both have the clapperboard today (the known exception in docs/design.md, “Glyphs”). As asked, candidates for both: four for the project, four for shots, each at 48, 24, 16 and 12 px and on a file's and an app's slate. Tabler's are taken as they are (3.51); the others are drawn in-house on the 24 grid with stroke 2 and round caps and joins. None of them is used in <code>TYPE_GLYPHS</code> or elsewhere.</p>
        <p>Not among them, and why: Tabler's <code>movie</code> (the film strip) is the scene's, <code>aperture</code> the optics presets', <code>video</code> and <code>camera</code> the recording's and the Camera tab's, <code>focus-centered</code> the focus aids'. Tabler 3.51 has no reel and no clapperboard.</p>
      </>,
      frames: [{ id: "glyphs", title: "The candidates: Sun and Set", size: { w: 1920, h: 600 }, Component: Sheet }],
    },
    {
      heading: "9 · A new glyph for the project (shots keep the clapperboard)",
      note: <>
        <p>Each frame is one candidate where a project's glyph stands: the taskbar's button, the root of the tree in Files, a project's card without a picture, the phone's list of projects; beside the shot's clapperboard, and in the last line next to the glyphs it could be taken for.</p>
        <p><strong>Director's chair (recommended of the four):</strong> its outline is like no other glyph's, it reads at 12 px, and it is Tabler's, so the phone has it without a drawing of ours. <strong>Reel:</strong> says “the film” best, but in the taskbar it is a second circle two buttons from the theme's sun and the search's lens. <strong>Production folder:</strong> the project is the root of the folders, so it is honest, but at 16 px the star is a blot and it reads as “a folder”. <strong>Slate with a star:</strong> still the clapperboard; the two stay as alike as they are.</p>
      </>,
      frames: [
        { id: "project-chair", title: "Director's chair (recommended)", size: HALVES, Component: context({ project: "p-chair" }) },
        { id: "project-reel", title: "Reel", size: HALVES, Component: context({ project: "p-reel" }) },
        { id: "project-folder", title: "Production folder", size: HALVES, Component: context({ project: "p-folder" }) },
        { id: "project-star", title: "Slate with a star", size: HALVES, Component: context({ project: "p-star" }) },
      ],
    },
    {
      heading: "10 · A new glyph for shots (the project keeps the clapperboard)",
      note: <>
        <p>Each frame is one candidate where a shot's glyph stands: the app Shot in the launcher and as a pin, a shot's window, rows and cards in Files, the tab “Shots” on the phone; beside the project's clapperboard.</p>
        <p><strong>Take (recommended of the four):</strong> a frame that runs. The corners say “what the camera sees”, the triangle tells it from the focus and framing glyphs, which have the same corners. <strong>Frame and subject</strong> (Tabler's <code>capture</code>): clean, but one dot away from “Focus”. <strong>Film frame:</strong> reads as a strip only when large; small it is a domino. <strong>Cine camera:</strong> says “shooting”, but stands beside the Camera tab on the phone and the video glyph in the Studio.</p>
      </>,
      frames: [
        { id: "shot-take", title: "Take (recommended)", size: HALVES, Component: context({ shot: "s-take" }) },
        { id: "shot-capture", title: "Frame and subject", size: HALVES, Component: context({ shot: "s-capture" }) },
        { id: "shot-frame", title: "Film frame", size: HALVES, Component: context({ shot: "s-frame" }) },
        { id: "shot-camera", title: "Cine camera", size: HALVES, Component: context({ shot: "s-camera" }) },
      ],
    },
    {
      heading: "11 · The two directions",
      note: <>
        <p>Left: the project gets the chair, shots keep the clapperboard. Right: shots get the take, the project keeps the clapperboard. The phones show Settings with the project's row, two shots and the tab bar.</p>
        <p><strong>Recommended: the project changes.</strong> 1 · On a set the clapperboard marks a take: scene, shot, take. It is the shot's sign, not the production's. 2 · The rule in docs/design.md already says who keeps a glyph: the app or file type, and the other thing takes another. The shot is a file type with an app; the project is neither. 3 · It is the smaller change: the project's glyph stands in a handful of places (the taskbar, the roots of the trees, Settings › General, the project cards, the phone's project rows), the shot's in every list, card, slate, menu and tab on both clients. 4 · What speaks for the other direction: every slate is itself a small clapperboard, so a shot's file icon is a clapperboard on a clapperboard, and the app's mark would then stand for the project. That is a matter of taste; the first three are not.</p>
        <p><strong>To decide:</strong> the direction, and the candidate for it.</p>
      </>,
      frames: [
        { id: "directions", title: "Project changes · Shots change", size: { w: 1480, h: 680 }, Component: directions(PROJECT, SHOTS) },
        { id: "phone-project", title: "Project changes", size: "phone", device: true, Component: phone(PROJECT) },
        { id: "phone-shots", title: "Shots change", size: "phone", device: true, Component: phone(SHOTS) },
      ],
    },
  ],
});
