// Menus per app, the bar by choice and panels that can be hidden (#709, part A), with the label at the pointer of a
// drag and the taskbar's pinned files (parts C and B). Every window runs: menus open, check marks set, the bar and the
// panels follow. The parts are in `menus/`. Removed once it is settled.
import { defineBoard } from "../board";
import { DetachedPanel, DragLabel, Guideline, KeysDoc, OsWindow, phone, Taskbars } from "./menus/extras";
import { sheet, Today, win } from "./menus/window";

const W = { w: 1180, h: 640 }, SHEET = { w: 1700, h: 1000 };

export default defineBoard({
  name: "Menus per app",
  issue: 709,
  rows: [
    {
      heading: "1 · The title bar with its menus",
      note: <>
        <p>As decided: slate, name, then <strong>File · Edit · View</strong>, the app's own menus, <strong>Go</strong> and <strong>Panels</strong>. The bar below has no second slate and no name, only tools; ⋯ is gone. The saved state and the lock stand at the end of the title bar (row 5 has the other place). Every frame runs: open the menus, tick things, hide a panel. What an entry would do is named in the status bar.</p>
        <p>What each app does today (its bar, second bar, panel rows, ⋯ and right-click menus) is sorted into the menus; keys are the shortcut table's. <strong>Go</strong> is new: moving through what is open (the next photo, the scene before, the folder above) is neither File nor View.</p>
        <p>Timeline and Shot: <strong>View › Stage › Source · Both · Master</strong> (in a shot: Progression), also as a switch in the bar. Script: <strong>View › Paper › White always · Follow the theme</strong>; switch the frame to Set to see it. Flows: the view switches are in View, the former View panel is gone.</p>
      </>,
      frames: [
        { id: "today", title: "Today, to compare: Timeline", size: W, Component: () => <Today app="timeline" /> },
        { id: "timeline", title: "Timeline", size: W, Component: win({ app: "timeline" }) },
        { id: "files", title: "Files", size: W, Component: win({ app: "files" }) },
        { id: "photo", title: "Photo", size: W, Component: win({ app: "photo" }) },
        { id: "script", title: "Script", size: W, Component: win({ app: "script" }) },
        { id: "flows", title: "Flows", size: W, Component: win({ app: "flows" }) },
      ],
    },
    {
      heading: "2 · What each menu holds",
      note: <p>Every menu of the five apps laid open, with its submenus below it: the whole inventory in one look. Nothing floats here; the live ones are in row 1.</p>,
      frames: [
        { id: "all-timeline", title: "Timeline: every menu", size: SHEET, Component: sheet({ app: "timeline" }) },
        { id: "all-files", title: "Files: every menu", size: SHEET, Component: sheet({ app: "files" }) },
        { id: "all-photo", title: "Photo, in Framing: every menu", size: SHEET, Component: sheet({ app: "photo", state: { mode: "framing" } }) },
        { id: "all-script", title: "Script: every menu", size: SHEET, Component: sheet({ app: "script" }) },
        { id: "all-flows", title: "Flows: every menu", size: SHEET, Component: sheet({ app: "flows" }) },
      ],
    },
    {
      heading: "3 · Submenus, and New nested",
      note: <>
        <p>The design system's menu gets real submenus: one opens beside its entry under the pointer after a moment, or with →, and to the other side where the window ends. <strong>New</strong> has the types one makes oneself in four groups, and what a script's breakdown makes one step further in. The New button of the bar opens the same menu.</p>
        <p>Today's New, for comparison: one list of 23 with a heading.</p>
      </>,
      frames: [
        { id: "new", title: "File › New", size: W, Component: win({ app: "files", open: ["file", "new"] }) },
        { id: "new-breakdown", title: "File › New › Breakdown", size: W, Component: win({ app: "files", open: ["file", "new", "new.breakdown"] }) },
        { id: "new-today", title: "Today: one list", size: W, Component: win({ app: "files", open: ["file", "new"], state: { newFlat: true } }) },
        { id: "sub-format", title: "Script: Format › Element, with its keys", size: W, Component: win({ app: "script", open: ["format", "element"] }) },
      ],
    },
    {
      heading: "4 · View › Toolbar: the bar by choice",
      note: <>
        <p><strong>View › Toolbar</strong> lists what can be a button, under the menu it comes from; ticking keeps the menu open, and the bar follows at once. The search, the saved state and the lock are always there. <strong>Reset the toolbar</strong> brings the app's own choice back. An app with more than ten such tools has them one step further in, by menu (all but the Script here).</p>
        <p><strong>A bar with nothing in it is not drawn</strong> (third frame: Photo with everything unticked). A bar fuller than its window wraps to a second line (fourth frame); there is no ⋯.</p>
        <p><strong>To decide:</strong> the Tracks panel's own row (play, split, snap) stays as it is and is not chosen, since it is the panel's; its commands are in Clip and Playback too and can be ticked into the bar. Recommended. The other way: the row goes, and what is ticked stands in the one bar.</p>
      </>,
      frames: [
        { id: "toolbar", title: "Files: the app's own choice", size: W, Component: win({ app: "files", open: ["view", "toolbar"] }) },
        { id: "toolbar-more", title: "Timeline: by menu, Clip opened", size: W, Component: win({ app: "timeline", open: ["view", "toolbar", "tools.Clip"] }) },
        { id: "toolbar-none", title: "Photo, nothing ticked: no bar", size: W, Component: win({ app: "photo", ticked: [], open: ["view", "toolbar"] }) },
        { id: "toolbar-full", title: "Flows, everything ticked, narrow: the bar wraps", size: { w: 640, h: 640 }, Component: win({ app: "flows", ticked: ["undo", "redo", "click", "live", "passive", "reconnect", "groups", "marker", "loop", "customize", "stage", "start", "run", "runhere", "play"] }) },
      ],
    },
    {
      heading: "5 · What stands in the title bar",
      note: <>
        <p><strong>The lock and the saved state. A · At the end of the title bar (recommended):</strong> they say something about the file, whose name stands there; the bar below is then free to be empty. <strong>B · In the bar below</strong>, as today: a file that can be edited always has a bar.</p>
        <p><strong>The slate. A · The file's plain one (recommended):</strong> the name beside it is the file's, and the bar's slate, which went, was the file's. The taskbar keeps the app's striped one. <strong>C · The app's striped one</strong>, as the title bar has today.</p>
        <p><strong>Rename:</strong> File › Rename turns the name into a field (try it). A click on the name does not: the title bar is what the window is dragged by, and a double click maximises.</p>
      </>,
      frames: [
        { id: "marks-title", title: "A · Lock and saved in the title bar, the file's slate", size: W, Component: win({ app: "script" }) },
        { id: "marks-bar", title: "B · Lock and saved in the bar below", size: W, Component: win({ app: "script", marks: "bar" }) },
        { id: "slate-app", title: "C · The app's striped slate", size: W, Component: win({ app: "script", slate: "app" }) },
      ],
    },
    {
      heading: "6 · Panels",
      note: <>
        <p>One entry per panel; the check mark says it is shown. A hidden panel is <strong>gone</strong>: no rail, no tab. Its place is kept, so ticking it again puts it back where it was. Collapsing, moving, tabbing and detaching stay as they are. <strong>Reset panels</strong> shows all of them in the app's own arrangement.</p>
        <p><strong>To decide. A · Panels is a menu of its own, always the last (recommended):</strong> found in the same place in every app, one click to the list. <strong>B · View › Panels:</strong> one menu less in the row, one step more to every panel; View is then the place for all that is shown or not.</p>
      </>,
      frames: [
        { id: "panels", title: "A · Its own menu: all shown", size: W, Component: win({ app: "timeline", open: ["panels"] }) },
        { id: "panels-hidden", title: "Tools, Chapters and Properties hidden", size: W, Component: win({ app: "timeline", open: ["panels"], hide: ["tools", "chapters", "props"] }) },
        { id: "panels-view", title: "B · Under View", size: W, Component: win({ app: "timeline", panels: "view", open: ["view", "panels"] }) },
      ],
    },
    {
      heading: "7 · The other choices",
      note: <>
        <p><strong>The app's own menus. A · Named after what their commands act on (recommended):</strong> Clip and Playback, Frame, Format, Lights; at most two. <strong>B · One menu named after the app:</strong> shorter row, but “Timeline › Split” says less than “Clip › Split”, and the menu gets long.</p>
        <p><strong>Duplicate and Move to the recycle bin. A · In File (recommended):</strong> they are done to the file, as Rename is; Edit is what is done inside it (Edit › Duplicate the clips). <strong>B · In Edit:</strong> beside the content's own Duplicate and Delete, which is what makes it unclear.</p>
        <p><strong>A menu with nothing to do right now</strong> (Photo outside Framing: nothing to undo, no frame). <strong>A · It stays, its entries off (recommended):</strong> the row does not jump when the mode changes. <strong>B · It is left out</strong> until it has something. A menu an app never fills (Edit in a window with nothing to edit) is left out either way.</p>
      </>,
      frames: [
        { id: "own-object", title: "A · Clip and Playback", size: W, Component: win({ app: "timeline", open: ["clip"] }) },
        { id: "own-app", title: "B · One menu “Timeline”", size: W, Component: win({ app: "timeline", own: "app", open: ["own"] }) },
        { id: "dup-file", title: "A · Duplicate and the recycle bin in File", size: W, Component: win({ app: "timeline", open: ["file"] }) },
        { id: "dup-edit", title: "B · In Edit", size: W, Component: win({ app: "timeline", dup: "edit", open: ["edit"] }) },
        { id: "empty-keep", title: "A · Photo: Edit and Frame stay, off", size: W, Component: win({ app: "photo", open: ["frame"] }) },
        { id: "empty-omit", title: "B · Photo: they are left out", size: W, Component: win({ app: "photo", empty: "omit" }) },
      ],
    },
    {
      heading: "8 · A narrow window, and windows without such a title bar",
      note: <>
        <p><strong>Narrow:</strong> the row folds into <strong>one menu button</strong> after the name, with the same menus one step in. Proposed: it folds when the row and the name no longer fit beside the lock, not at a fixed width.</p>
        <p><strong>An extra OS window</strong> changes nothing: its windows are windows as any, with their title bars.</p>
        <p><strong>A detached panel's window</strong> (“Files – First cut”) gets <strong>no menus</strong>: a panel has no commands of its own, and its window's menus are one click away. It stays ticked under Panels of its window.</p>
        <p><strong>An editor in the phone app</strong> has no window, so no title bar. Proposed: the menu button is the <strong>first thing in its bar</strong>, and its menu shows <strong>one list at a time</strong> (a group is entered, the first row goes back), since nothing can open beside it there. No keys are shown; Android's back goes one step back. The other way would be the app's own header (a native ⋮), which the editor's page cannot fill by itself.</p>
      </>,
      frames: [
        { id: "narrow", title: "Narrow: one menu button", size: { w: 520, h: 640 }, Component: win({ app: "script", folded: true }) },
        { id: "narrow-open", title: "Opened: View › Paper", size: { w: 520, h: 640 }, Component: win({ app: "script", folded: true, open: ["view", "paper"] }) },
        { id: "os-window", title: "An extra OS window", size: { w: 980, h: 620 }, Component: OsWindow },
        { id: "detached", title: "A detached panel's window: no menus", size: { w: 1240, h: 620 }, Component: DetachedPanel },
        { id: "phone", title: "In the phone app: the menu button", size: "phone", device: true, Component: phone() },
        { id: "phone-open", title: "Its menu, one list at a time: View", size: "phone", device: true, Component: phone(["view"]) },
      ],
    },
    {
      heading: "9 · Keys",
      note: <p><strong>Alt</strong> or <strong>F10</strong> puts the keyboard on File (first frame: as it looks then); arrows, Enter and Esc from there. Click into a frame of row 1 and try. The keys at the right of the entries are read from the shortcut table.</p>,
      frames: [
        { id: "keys-focus", title: "After Alt: the keyboard on File", size: W, Component: win({ app: "timeline", focus: "file" }) },
        { id: "keys-open", title: "Edit, with the table's keys", size: W, Component: win({ app: "timeline", open: ["edit"] }) },
        { id: "keys", title: "The keys of the menus", size: { w: 820, h: 640 }, Component: KeysDoc },
      ],
    },
    {
      heading: "10 · The guideline",
      note: <p>What would go into <code>docs/design.md</code>, “Windows”, in place of the toolbar's table of places: which menu holds what, when to nest, the bar, and the windows without a title bar. It says what rows 1 to 9 recommend; it changes with the answers.</p>,
      frames: [{ id: "guideline", title: "Menus: the proposed text", size: { w: 1180, h: 760 }, Component: Guideline }],
    },
    {
      heading: "11 · A drag says what a drop does (#709 C)",
      note: <>
        <p>Move the pointer over the places: the card follows as in a drag, with what a drop <em>here</em> does. Plain moves, Ctrl copies, Alt makes a link; a place that takes it in one way only says that way; a place that does not take it says <strong>Not here</strong> (today such a place shows nothing).</p>
        <p><strong>To decide. A · Under the card (recommended):</strong> the card stays what is dragged, the dark label what happens; it changes without the card changing its size. <strong>B · In the card</strong>, as its second line. The switch at the right changes both the live one and the list.</p>
      </>,
      frames: [{ id: "drag-label", title: "The label at the pointer", size: { w: 980, h: 520 }, Component: DragLabel }],
    },
    {
      heading: "12 · Pinned files in the taskbar (#709 B)",
      note: <p>The pinned files stand in a group of their own after the pinned apps, before the windows. Three ways to mark them as links. <strong>Recommended: A</strong>, the arrow the desktop's shortcuts have: one mark for one meaning.</p>,
      frames: [{ id: "taskbar", title: "Three ways, and today", size: { w: 900, h: 420 }, Component: Taskbars }],
    },
  ],
});
