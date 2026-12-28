// The shot list that replaces the interim one, to settle before it is built (#633, with #622 and #632): the phone's
// row and card at a phone's width, the look of done and skipped, the filter, how a shot is marked on set, and the
// Studio's list as a window per file with entry values as columns, bulk edit, a sorted view and the docked Files
// panel. Every frame runs. The parts are in `shot-list/`. Removed once decided.
import { defineBoard } from "../board";
import { ROWS, type State } from "./shot-list/data";
import { CardStates, PhoneStart, RowStates, phone } from "./shot-list/phone";
import { listWindow, startScreen } from "./shot-list/studio";

/** The phone's screen in dp (1220 × 2712 px), and the tablet's upright (1440 × 2304 px at 280 dpi, font scale 1.3). */
const PHONE = { w: 407, h: 904 }, TABLET = { w: 823, h: 1317 };
const done = { "s-wh-02": "done" } as const;
const allDone: Record<string, State> = Object.fromEntries(ROWS.filter((r) => r.state === "left").map((r) => [r.id, "done"]));

export default defineBoard({
  name: "Shot list",
  issue: 633,
  rows: [
    {
      heading: "1 · Phone: the row at 407 dp",
      note: <>
        <p>The interim row needs about 610 dp before the name. These three fit 407 dp with the name at 17 dp bold and a 56 dp mark. Each column shows every state of the row; the grey captions are the board's, not the app's.</p>
        <p><strong>A · Two lines, no picture.</strong> ID and name, under them time, duration, light and set. The name gets the most room (315 dp); the times do not line up.</p>
        <p><strong>B · A small picture</strong> (72 × 40 dp) leads. The shot is recognised by its picture; the name is left with 237 dp and the second line with the start, the duration and the light only.</p>
        <p><strong>C · The time first (recommended).</strong> Start and duration are a column of their own, which is also the button that sets the duration; the starts line up like a call sheet, and the name has 255 dp. The picture is what Cards are for.</p>
        <p><strong>Done and skipped, the same in all three:</strong> done is a filled green mark with a check, a green bar at the edge, a tinted ground and the name struck through; skipped is a dashed mark with the skip glyph, a dashed bar, a sunken ground and the name greyed, not struck. Never colour alone. A block without a time is a heading between the shots.</p>
        <p>The other screens on this board draw row C; add <code>?row=a</code> or <code>?row=b</code> to the board's link to see them with another row.</p>
      </>,
      frames: [
        { id: "row-a", title: "A · Two lines, no picture", size: { w: 407, h: 1840 }, Component: () => <RowStates variant="a" /> },
        { id: "row-b", title: "B · A small picture", size: { w: 407, h: 1840 }, Component: () => <RowStates variant="b" /> },
        { id: "row-c", title: "C · The time first (recommended)", size: { w: 407, h: 1840 }, Component: () => <RowStates variant="c" /> },
      ],
    },
    {
      heading: "2 · Phone: the screen",
      note: <>
        <p>The header names the list and, under it, the day and the location; its two actions switch list and cards and open the menu (name, date, crew call and location; Add shots; Add a block; Arrange; Duplicate). The day's head is one line and the band until it is tapped, then whole: the six times, the band with the plan, the forecast with Weather, a budget per light and the sum. The filter is one bar of four with their counts; the list opens on Left while its day runs.</p>
        <p><strong>Arrange</strong> is a mode: a permanent grip and a menu button would cost 96 dp of every row. In it each row has its grip and its menu (how long it takes, add a block after this, move to the top, remove from the list) in place of the mark. It needs a connection, as today.</p>
        <p><strong>Offline</strong> the marks work and are counted in a line under the header; a row marked there says “Not sent yet”. The duration and the menu's entries wait for the connection.</p>
        <p>The tab's first screen lists the shot lists, coming then past, as every app's start screen does; a list opens over it with Back.</p>
      </>,
      frames: [
        { id: "phone-left", title: "On set: Left, the head slim", size: PHONE, device: true, Component: phone() },
        { id: "phone-all", title: "All: every state in the order", size: PHONE, device: true, Component: phone({ filter: "all" }) },
        { id: "phone-head", title: "The day's head, whole", size: PHONE, device: true, Component: phone({ head: "open" }) },
        { id: "phone-offline", title: "Offline: two ticks not sent yet", size: PHONE, device: true, Component: phone({ offline: true, filter: "all", set: { "s-wh-02": "done", "s-wh-03": "done" }, pending: ["s-wh-02", "s-wh-03"] }) },
        { id: "phone-menu", title: "The header's menu", size: PHONE, device: true, Component: phone({ menu: true }) },
        { id: "phone-arrange", title: "Arrange", size: PHONE, device: true, Component: phone({ arrange: true }) },
        { id: "phone-start", title: "The tab's first screen", size: PHONE, device: true, Component: PhoneStart },
      ],
    },
    {
      heading: "3 · Phone: cards",
      note: <p>The picture across the width with the light on it, and the row's bar under it: ID, name, set and short properties, the start and the duration, the mark. Done and skipped dim the picture and put the mark on it, large and opaque, with the word; the card's edge follows (green, dashed, red for a shot out of its light).</p>,
      frames: [
        { id: "cards-states", title: "Left, done, skipped, late", size: { w: 407, h: 1300 }, Component: () => <CardStates /> },
        { id: "phone-cards", title: "The screen as cards", size: PHONE, device: true, Component: phone({ view: "cards", filter: "all" }) },
      ],
    },
    {
      heading: "4 · Phone: marking a shot done or skipped",
      note: <>
        <p><strong>Recommended:</strong> a tap on the mark is done, the one thing done thirty times a day. Pressing and holding the mark opens the three states (try it: hold the mouse button, or right-click). A tap on a mark that is done or skipped sets the shot back to left. The shot's sheet has both marks as buttons (row 5), so nothing depends on knowing the long press.</p>
        <p>Under Left a shot that was just marked stays where it is, in its new look, until its toast goes (4 s here); the toast has Undo. Then it leaves the list and is found under Done or Skipped.</p>
        <p><strong>Alternatives for skipping:</strong> B · a swipe on the row (quick, but invisible, and it fights with scrolling and the drag in Arrange); C · only in the shot's sheet (two taps, nothing hidden). Both can be had on top of the long press.</p>
      </>,
      frames: [
        { id: "mark-1", title: "1 · Left: tap the mark of WH-02", size: PHONE, device: true, Component: phone() },
        { id: "mark-2", title: "2 · Done, in place, with Undo", size: PHONE, device: true, Component: phone({ set: done, toast: { id: "s-wh-02", to: "done" } }) },
        { id: "mark-3", title: "3 · The toast is gone: the row has left", size: PHONE, device: true, Component: phone({ set: done }) },
        { id: "mark-4", title: "4 · Press and hold a mark: the three states", size: PHONE, device: true, Component: phone({ set: done, hold: "s-wh-03" }) },
        { id: "mark-5", title: "5 · Skipped, in place, with Undo", size: PHONE, device: true, Component: phone({ set: { ...done, "s-wh-03": "skipped" }, toast: { id: "s-wh-03", to: "skipped" } }) },
        { id: "mark-6", title: "6 · Under Skipped: a tap on the mark sets it back", size: PHONE, device: true, Component: phone({ set: { ...done, "s-wh-03": "skipped" }, filter: "skipped" }) },
      ],
    },
    {
      heading: "5 · Phone: the shot's sheet",
      note: <p>Opened by a tap on a row, the whole screen: ID and name, the picture with the strip of its other pictures (a progression plays in it), when it happens in its light, how long it takes in steps of five minutes, its facts, notes and content. At the foot the shot before, <strong>Skipped</strong>, <strong>Done</strong> and the shot after; the two marks are switches, filled while on, and a band under the name says the state.</p>,
      frames: [
        { id: "sheet-left", title: "A shot that is left", size: PHONE, device: true, Component: phone({ open: "s-wh-02" }) },
        { id: "sheet-done", title: "Done", size: PHONE, device: true, Component: phone({ open: "s-wh-02", set: done }) },
        { id: "sheet-skipped", title: "Skipped", size: PHONE, device: true, Component: phone({ open: "s-wh-02", set: { "s-wh-02": "skipped" } }) },
      ],
    },
    {
      heading: "6 · Tablet, upright (823 dp, font scale 1.3)",
      note: <p>The phone's row C with what the width allows: the grip, the start and the duration, the picture, ID and name over light, set and short properties, the row's menu and the mark. No Arrange mode: the grip and the menu stay in the row (offline they go, as today). The states and the filter are the phone's.</p>,
      frames: [
        { id: "tablet-rows", title: "The row's states", size: { w: 823, h: 1860 }, Component: () => <RowStates tablet /> },
        { id: "tablet", title: "The screen, All", size: TABLET, device: true, Component: phone({ tablet: true, filter: "all", head: "open" }) },
        { id: "tablet-cards", title: "Cards, two a row", size: TABLET, device: true, Component: phone({ tablet: true, filter: "all", view: "cards" }) },
      ],
    },
    {
      heading: "7 · Studio: a window per list",
      note: <>
        <p>On the window frame: the list's icon and name, date, crew call and location as tools, <strong>Add shots</strong> as the one action (it opens the Files panel), blocks, Duplicate and the recycle bin in the menu. The second bar is the filter with its counts and what is planned. The rows are a table: grip, place in the order, ID, time of day, picture and name, light, minutes, state, then the properties chosen from the header's menu. Minutes and state are edited in the row. Between the rows stand the sun's times and the waits; a block is a row of its own.</p>
        <p><strong>A · The day is a panel at the bottom (recommended)</strong>, like every other thing over time in a window: it folds to its rail and is sized by its border, and the rows keep the middle. <strong>B · The day stands above the rows</strong> as in the interim list, folded to one line by its chevron; nearer to how the phone reads, but it takes the rows' height whenever it is open.</p>
      </>,
      frames: [
        { id: "studio", title: "A · The day as a panel", size: "desktop", Component: listWindow() },
        { id: "studio-head", title: "B · The day above the rows", size: "desktop", Component: listWindow({ day: "head" }) },
        { id: "studio-left", title: "Filtered: Left", size: "desktop", Component: listWindow({ filter: "left" }) },
      ],
    },
    {
      heading: "8 · Studio: selection and bulk edit",
      note: <p>A click selects a row, Ctrl and Shift several. Properties shows what belongs to the shot <em>in this list</em> first (minutes, state), then the shot's own properties; with several selected a value they do not share reads “Mixed”, and a change goes to all of them. A block in the selection takes “Skipped” away, since a block cannot be skipped.</p>,
      frames: [
        { id: "select-one", title: "One shot selected", size: "desktop", Component: listWindow({ sel: ["s-wh-02"] }) },
        { id: "select-many", title: "Four shots selected: Mixed", size: "desktop", Component: listWindow({ sel: ["s-wh-02", "s-wh-03", "s-of-01", "s-of-02"] }) },
        { id: "select-block", title: "Shots and a block selected", size: "desktop", Component: listWindow({ sel: ["s-wh-03", "b-meal", "s-of-01"] }) },
      ],
    },
    {
      heading: "9 · Studio: a sorted view",
      note: <p>A click on a column's header sorts by it; a second one turns it round, a third goes back to the shooting order. Sorted, the list is a view: the times stay those of the shooting order (the # column shows each shot's real place), the grips are off, blocks and the lines between the rows are not listed. <strong>Make this the order</strong> turns the view into the order, with Undo in the toast; each block stays after as many shots as before.</p>,
      frames: [
        { id: "sorted", title: "Sorted by minutes, longest first", size: "desktop", Component: listWindow({ sort: { key: "min", dir: "desc" } }) },
        { id: "sorted-light", title: "Sorted by light", size: "desktop", Component: listWindow({ sort: { key: "light", dir: "asc" } }) },
      ],
    },
    {
      heading: "10 · Studio: shots come from the docked Files panel",
      note: <p>No picker dialog: Add shots opens Files, docked, narrowed to shots that are not in this list. Its filter can ask for a shot's state in a shot list; here “Skipped”, so what earlier days left over is put into a new list by hand. Select, then drag into the rows (a line shows where they land); they arrive as left, without a duration.</p>,
      frames: [
        { id: "files", title: "The Files panel, shots not in this list", size: "desktop", Component: listWindow({ files: true }) },
        { id: "files-skipped", title: "Filtered: skipped in a shot list", size: "desktop", Component: listWindow({ files: true, filesFilter: true }) },
      ],
    },
    {
      heading: "11 · Studio: the start screen",
      note: <p>The Shot list app opened without a file, as the other apps' start screens: the coming lists first (the soonest on top), then the past ones, New shot list, a search by name and Browse in Files. A click selects and shows the list's facts in Properties, a double click opens its window.</p>,
      frames: [
        { id: "start", title: "Coming and past, as cards", size: "desktop", Component: startScreen({ sel: ["l-1"] }) },
        { id: "start-list", title: "As a list", size: "desktop", Component: startScreen({ view: "list" }) },
        { id: "start-empty", title: "No shot list yet", size: "desktop", Component: startScreen({ empty: true }) },
      ],
    },
    {
      heading: "12 · Empty states",
      frames: [
        { id: "empty-new", title: "Studio: a new list", size: "desktop", Component: listWindow({ empty: true }) },
        { id: "empty-left", title: "Studio: Left, and nothing is left", size: "desktop", Component: listWindow({ allDone: true }) },
        { id: "empty-phone-new", title: "Phone: a new list", size: PHONE, device: true, Component: phone({ none: true }) },
        { id: "empty-phone-left", title: "Phone: Left, and nothing is left", size: PHONE, device: true, Component: phone({ set: allDone }) },
      ],
    },
    {
      heading: "Decided",
      note: <ul>
        <li><strong>A window per list</strong> and a start screen; the one window with Coming and Past at its side goes.</li>
        <li><strong>Left, done, skipped.</strong> No reason for a skip, no “Move to…”. A skipped shot takes no time in the day. A block is done or not, and starts without a time.</li>
        <li><strong>Minutes and state are columns</strong>, edited like properties, also for several rows at once. Sorting is a view; “Make this the order” applies it, with Undo.</li>
        <li><strong>Left · Done · Skipped · All</strong> with counts, remembered per list; Left while the day runs.</li>
        <li><strong>Files can filter shots by their state in a shot list</strong>; shots are added by dragging from the docked Files panel.</li>
        <li><strong>The phone gets a row that fits a phone</strong>; everything the interim list does stays.</li>
      </ul>,
    },
    {
      heading: "Still open",
      note: <ol>
        <li><strong>The phone's row:</strong> A two lines without a picture, B a small picture, or C the time first? Recommended: C; pictures are what Cards are for.</li>
        <li><strong>Skipping on the phone:</strong> press and hold the mark for the three states (recommended, with the two buttons in the shot's sheet), a swipe on the row, or the sheet alone?</li>
        <li><strong>After a mark under Left:</strong> the row stays until its toast with Undo goes, then leaves (recommended), or leaves at once?</li>
        <li><strong>Reordering on the phone:</strong> an Arrange mode from the header's menu (recommended; the row keeps its width), or a grip in every row (48 dp less for the name)? The tablet keeps its grip either way.</li>
        <li><strong>A block without a time</strong> as a heading between the shots (recommended), or as a block's row with “– min”?</li>
        <li><strong>The day in the Studio:</strong> A a panel at the bottom (recommended), or B above the rows?</li>
        <li><strong>The state in a Studio row:</strong> three small buttons (left, done, skipped), one click each, as drawn; or a checkbox for done with Skipped in the row's menu?</li>
        <li><strong>Blocks in a sorted view:</strong> not listed, and each stays after as many shots as before when the view becomes the order (as drawn); or sorted along by their minutes and state?</li>
        <li><strong>The phone's tab:</strong> does it open on its list of lists (as drawn, like every start screen), or straight on today's list when there is one, with Back to the lists (recommended on a shooting day)?</li>
      </ol>,
    },
  ],
});
