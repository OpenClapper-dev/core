// Flow objects, solo and a window per flow, to settle before they are built (#616, with #631 and #615): the object's
// editor, an object on a flow's stage with its group of tracks, mute and solo, what a flow keeps of a removed light,
// "Make an object of it", who drives the lights with two flows open, and the tablet. Every frame runs; the parts are in
// `flow-objects/`. Removed once decided.
import { defineBoard } from "../board";
import { objectEditor } from "./flow-objects/editor";
import { flowWindow } from "./flow-objects/flow";
import { startScreen, TwoWindows } from "./flow-objects/start";
import { tablet } from "./flow-objects/tablet";

/** A flow's window (the Flows app opens at 1320 × 820), and the tablet's screen upright in dp (font scale 1.3). */
const FLOW = { w: 1440, h: 900 }, TABLET = { w: 823, h: 1317 };
const KEYS = ["key-l", "key-r"];

export default defineBoard({
  name: "Flow objects",
  issue: 616,
  rows: [
    {
      heading: "1 · The flow object's editor",
      note: <>
        <p>A flow object is a file with a window of its own, on the window frame: its icon and name, Edit, Saved, Undo and Redo, <strong>Add a light</strong> as the one action (it asks for the model), Paper size, Duplicate and the recycle bin in the menu. The middle is the stage's dark paper with today's drawing tools; a light is moved and turned on it as on a stage. Its paper is in the stage's squares, so a car drawn 9 squares long is 9 squares long on every stage.</p>
        <p><strong>Lights</strong> (left) has a row per light: colour, name, model, device, Remove. A device is offered once per object. <strong>Properties</strong> (right) is the selected light (mounted, beam, turn, the flows that have keyframes for it), a drawn object's inspector, or the object's facts. <strong>Used in</strong> names the flows.</p>
        <p><strong>Removing a light that flows use</strong> asks first and names them with their keyframes. Afterwards the light is listed under “Removed, kept by flows” with <strong>Put back</strong>: that is how the decided “putting it back restores it” is reached after the session's Undo is gone (open point 3).</p>
        <p>The lights are drawn lit at a level of their own so the beams show; the object has no keyframes. The stage's name tags are far too large on a paper as tight as the thing, so they start off here (the tag button shows them); a row of Lights under the pointer rings its light on the paper.</p>
      </>,
      frames: [
        { id: "editor-new", title: "New and empty", size: "desktop", Component: objectEditor({ object: "new" }) },
        { id: "editor-car", title: "A car with four lights", size: "desktop", Component: objectEditor({ object: "car-a" }) },
        { id: "editor-light", title: "A light selected", size: "desktop", Component: objectEditor({ object: "car-a", light: "dash" }) },
        { id: "editor-room", title: "A room with six lights", size: "desktop", Component: objectEditor({ object: "office" }) },
        { id: "editor-remove", title: "Removing a light two flows use", size: "desktop", Component: objectEditor({ object: "car-a", light: "tail", asks: true }) },
        { id: "editor-removed", title: "After it: listed as removed, to put back", size: "desktop", Component: objectEditor({ object: "car-a", removed: true }) },
      ],
    },
    {
      heading: "2 · The start screen",
      note: <>
        <p><strong>A · One app, two kinds (recommended).</strong> Flows' start screen lists flows and, under them, flow objects; New flow is the action, New flow object stands beside the search. An object exists only to be used in a flow, so one launcher entry and one taskbar pin find both; both icons have the Flows colour, told apart by the glyph.</p>
        <p><strong>B · An app of its own.</strong> “Flow objects” in the launcher with its own start screen; Flows lists flows only. Cleaner lists, but a second app for a file that is never used alone.</p>
      </>,
      frames: [
        { id: "start-a", title: "A · Flows lists both (recommended)", size: "desktop", Component: startScreen({ lists: "both", sel: ["car-a"] }) },
        { id: "start-a-list", title: "A · as a list", size: "desktop", Component: startScreen({ lists: "both", view: "list" }) },
        { id: "start-b-flows", title: "B · Flows lists flows", size: "desktop", Component: startScreen({ lists: "flows" }) },
        { id: "start-b-objects", title: "B · The app Flow objects", size: "desktop", Component: startScreen({ lists: "objects", sel: ["office"] }) },
      ],
    },
    {
      heading: "3 · An object in a flow",
      note: <>
        <p>The flow's window is drawn on the window frame, as every window will be (#615): icon, name, Edit, Saved and who drives the lights (row 8) in the toolbar, the transport in the second bar, Properties at the right. The stage and the lanes are where they are today.</p>
        <p><strong>How it gets there. A · From the docked Files panel (recommended):</strong> Files, narrowed to flow objects, as cards; drag one onto the stage. One that is in the flow already is greyed and says so. It is the way shots get into a shot list, and nothing new lists files. <strong>B · From the Place panel:</strong> “Place a light” becomes “Place” and lists the project's flow objects under the flow's light tracks, with Place and drag. Everything that goes onto the stage is in one panel, but it is a second list of files beside Files.</p>
        <p><strong>On the stage</strong> an object is one piece: one box with eight handles; it is moved, turned just outside a corner and scaled in proportion. Its lights go along and keep their size, as on a larger paper. A click on one of its lights selects the object. Its name stands under it. Properties shows facts only, <strong>Open the object</strong> and <strong>Remove from the flow</strong>; Delete asks the same. Try it: drag Car C in, turn Car A, press Play.</p>
        <p>The name tags of eight lights cover a stage, so these frames start with them off (the tag button in the bar); see open point 6.</p>
      </>,
      frames: [
        { id: "place-a", title: "A · Drag from Files (recommended)", size: FLOW, Component: flowWindow({ left: "files", stageH: 440 }) },
        { id: "place-b", title: "B · The Place panel lists objects", size: FLOW, Component: flowWindow({ left: "place", from: "panel", stageH: 440 }) },
        { id: "stage-selected", title: "An object selected: one box, Properties", size: FLOW, Component: flowWindow({ select: "car-a", stageH: 440 }) },
        { id: "stage-two", title: "Two objects and two lights of the flow's own, with labels", size: FLOW, Component: flowWindow({ tags: true, stageH: 520 }) },
      ],
    },
    {
      heading: "4 · The lanes: an object's group, Mute and Solo",
      note: <>
        <p>An object's tracks stand together under a <strong>head</strong> with the object's icon and name, a bracket beside the labels, and what the group counts (“4 lights · 2 muted”). The head folds the group to one line with every keyframe as a tick. A click on the name selects the object on the stage, a double click opens it. A track of an object has no grip, no device field, no colour and no bin: those are the object's. The flow's own tracks stand beside the groups as today.</p>
        <p><strong>Mute and Solo. A · Letters beside the name (recommended):</strong> M and S, as in every audio editor, 24 px each in the label's first line; the same two letters on the tablet. The row keeps its height. <strong>B · Icons in the label's column:</strong> the bulb of today and a second icon for Solo; a track of the flow's own then has four icons in a column and grows from 58 to 112 px.</p>
        <p><strong>Muted:</strong> M filled, the lane hatched and pale (today's look), the device's dot grey. <strong>Soloed:</strong> S filled in the accent and an accent edge on the label. <strong>While a solo is on</strong> a band says so above the stage, names what is driven and has <strong>Clear solo</strong>; every other lane is pale without the hatch, and the stage shows those lights dark. The status bar counts the solos.</p>
        <p><strong>The head's M (recommended)</strong> mutes or unmutes all tracks of the object; hatched while only some are muted. It is a shortcut for the tracks' own mutes, not a group's state, so it does not reopen “no groups for solo and mute”. No S on the head.</p>
        <p><strong>A device two tracks name:</strong> the upper track drives it. The other says “MC 5 is driven by “Fill””, its lane is hatched in the warning colour, and Properties offers to mute the other one. Placing an object says so too.</p>
      </>,
      frames: [
        { id: "lanes-a", title: "A · M and S beside the name (recommended)", size: FLOW, Component: flowWindow({ stage: false }) },
        { id: "lanes-b", title: "B · Icons in the label's column", size: FLOW, Component: flowWindow({ stage: false, buttons: "icons" }) },
        { id: "lanes-folded", title: "A group folded", size: FLOW, Component: flowWindow({ stage: false, folded: ["car-b"] }) },
        { id: "lanes-muted", title: "Two tracks muted, and a whole object", size: FLOW, Component: flowWindow({ stageH: 330, muted: ["car-a.dash", "car-a.tail", "car-b.hl", "car-b.hr", "car-b.dash", "car-b.tail"] }) },
        { id: "lanes-solo", title: "Solo on the two keys", size: FLOW, Component: flowWindow({ stageH: 330, solo: KEYS }) },
        { id: "lanes-conflict", title: "A device two tracks name", size: FLOW, Component: flowWindow({ stage: false, conflict: true }) },
      ],
    },
    {
      heading: "5 · What a flow keeps of a removed light",
      note: <>
        <p>Car A lost its tail light; this flow has three keyframes for it.</p>
        <p><strong>A · A line that opens (recommended):</strong> under the group, “1 track without its light”. Opened, the track is shown greyed with its keyframes and <strong>Delete its keyframes</strong>. One line says why the light comes back programmed, and what is kept can be thrown away.</p>
        <p><strong>B · Not in the lanes:</strong> only the object's Properties in the flow say “Kept: keyframes of 1 removed light”. Nothing in the way, but hard to find.</p>
        <p><strong>C · Always as a greyed track:</strong> plain, but every removed light costs a row in every flow for good.</p>
      </>,
      frames: [
        { id: "kept-a", title: "A · A line under the group (recommended)", size: FLOW, Component: flowWindow({ stage: false, kept: "line" }) },
        { id: "kept-a-open", title: "A · opened", size: FLOW, Component: flowWindow({ stage: false, kept: "line", keptOpen: true }) },
        { id: "kept-b", title: "B · Only in the object's Properties", size: FLOW, Component: flowWindow({ stageH: 330, kept: "none", select: "car-a" }) },
        { id: "kept-c", title: "C · Always a greyed track", size: FLOW, Component: flowWindow({ stage: false, kept: "ghost" }) },
      ],
    },
    {
      heading: "6 · “Make an object of it”",
      note: <>
        <p><strong>1.</strong> Select the drawings on the stage; Shift + click adds lights of the flow's own to them (ringed). Properties counts what is selected and has <strong>Make an object of it…</strong>; the right-click menu gets the same entry. <strong>2.</strong> A name, and what will happen. <strong>3.</strong> The flow object is a new file; it stands where the selection stood, selected, and the lights' tracks have moved into its group with their keyframes. Undo takes it back.</p>
        <p>Today a stage selects either drawings or one light. Lights and drawings in one selection is new and needs building (open point 5).</p>
      </>,
      frames: [
        { id: "make-1", title: "1 · Three drawings and two lights selected", size: FLOW, Component: flowWindow({ flow: "van", make: 1, stageH: 440 }) },
        { id: "make-2", title: "2 · The name, and what happens", size: FLOW, Component: flowWindow({ flow: "van", make: 2, stageH: 440 }) },
        { id: "make-3", title: "3 · The object in its place, its tracks a group", size: FLOW, Component: flowWindow({ flow: "van", make: 3, stageH: 440 }) },
      ],
    },
    {
      heading: "7 · Flows follow the object",
      note: <p>Car A got a fifth light, Roof. In a flow that uses the car it arrives as an empty track: off, with <strong>New</strong> on its label and “No keyframes yet: off” until the flow does something with it (a keyframe, Mute, Solo). The stage shows the light where the object has it. A toast says it once when the flow is opened.</p>,
      frames: [
        { id: "follow-new", title: "A new light of Car A in “Night drive”", size: { w: 1440, h: 1000 }, Component: flowWindow({ fresh: true, stageH: 330, folded: ["car-b"] }) },
      ],
    },
    {
      heading: "8 · A window per flow: who drives the lights",
      note: <>
        <p>Each flow has its window and its task. Flows' start screen is row 2. <strong>One flow drives the lights</strong> (Live, Play, Passive, Run on device): a green “Drives the lights” in its toolbar and a green dot on its window's icon and on its task. The other window says which flow drives and has <strong>Drive from here</strong>; until then Live, Passive and Run on device are off there, and Play is “Play on the stage”, as today without a proxy. Editing is never blocked.</p>
        <p>Drive from here switches at once while the other flow stands still. While it <strong>plays</strong>, a question says what happens to the lights. While the tablet <strong>runs</strong> a flow, every window says so with Stop, as today.</p>
        <p>Try it in the first frame: Drive from here in the right window, then the tasks.</p>
      </>,
      frames: [
        { id: "windows", title: "Two flows open, “Night drive” drives", size: { w: 1800, h: 920 }, Component: () => <TwoWindows /> },
        { id: "windows-other", title: "The window that does not drive", size: FLOW, Component: flowWindow({ flow: "garage", driving: "other", stageH: 400 }) },
        { id: "windows-ask", title: "Drive from here while the other plays", size: FLOW, Component: flowWindow({ flow: "garage", driving: "ask", stageH: 400 }) },
        { id: "windows-run", title: "The tablet runs the other flow", size: FLOW, Component: flowWindow({ flow: "garage", driving: "run", stageH: 400 }) },
      ],
    },
    {
      heading: "9 · Tablet, upright (823 dp, font scale 1.3)",
      note: <>
        <p>The lanes with the object's group: a head 56 dp high that folds, with the object's M; each track's label has its name, its device, and <strong>M and S at 48 dp</strong>. The label grows from 112 to 288 dp for them, which leaves 535 dp of lane. The band “Solo is on” with <strong>Clear solo</strong> stands above lanes and stage alike. <strong>B</strong> keeps the label at 196 dp and puts Mute and Solo into the track's sheet: more lane, but two taps per track, which is what made exposing slow.</p>
        <p>The stage is read only as today; an object is drawn with its name, its lights as widgets.</p>
        <p><strong>An exposure check:</strong> 1 · S on the two keys. 2 · The practicals are dark, the band says so. 3 · The remote “Keys” under the flow sets them by hand. 4 · Clear solo: every light is driven again. What the remote set is not in the flow: the keys go back to their keyframes (open point 7).</p>
      </>,
      frames: [
        { id: "tablet-lanes", title: "A · M and S in the label (recommended)", size: TABLET, device: true, Component: tablet({ muted: ["car-a.tail"], folded: ["car-b"] }) },
        { id: "tablet-sheet", title: "B · Mute and Solo in the track's sheet", size: TABLET, device: true, Component: tablet({ buttons: false, sheet: "car-a.hl" }) },
        { id: "tablet-stage", title: "The stage, read only, with two objects", size: TABLET, device: true, Component: tablet({ view: "stage" }) },
        { id: "tablet-exp-1", title: "Exposure 1 · Tap S on Key left and Key right", size: TABLET, device: true, Component: tablet() },
        { id: "tablet-exp-2", title: "Exposure 2 · Solo is on: the practicals are dark", size: TABLET, device: true, Component: tablet({ solo: KEYS }) },
        { id: "tablet-exp-3", title: "Exposure 3 · Set the keys from the remote", size: TABLET, device: true, Component: tablet({ solo: KEYS, remote: [82, 40] }) },
        { id: "tablet-exp-4", title: "Exposure 4 · Clear solo: all driven again", size: TABLET, device: true, Component: tablet() },
      ],
    },
    {
      heading: "10 · Empty states",
      frames: [
        { id: "empty-objects", title: "A project without flow objects", size: "desktop", Component: startScreen({ lists: "both", none: "objects" }) },
        { id: "empty-project", title: "A project without flows", size: "desktop", Component: startScreen({ lists: "both", none: "all" }) },
        { id: "empty-object", title: "An object without lights on a stage", size: FLOW, Component: flowWindow({ flow: "garage", bare: true, select: "truck", stageH: 440, folded: ["car-a"] }) },
        { id: "empty-flow", title: "A new flow, Files open", size: FLOW, Component: flowWindow({ flow: "empty", left: "files", stageH: 440 }) },
      ],
    },
    {
      heading: "Decided",
      note: <ol>
        <li><strong>A flow object is a file type of its own:</strong> a drawn thing (a car, a room) that carries lights; each light is a track with its device. It is not the stage. Three cars are three flow objects; a flow uses one, all, or only some lights of one.</li>
        <li><strong>In a flow it cannot be changed, except muting its tracks.</strong> It stands on the stage as one piece: placed, turned and scaled as a whole. Its tracks are a named group, programmed per flow. A muted track leaves its light free for another track of that flow. An object is in a flow once.</li>
        <li><strong>Lights placed directly in a flow stay.</strong> “Make an object of it” turns selected drawings and lights of a stage into a flow object. A device is driven by one track per flow.</li>
        <li><strong>Flows follow the object.</strong> A new light arrives as an empty track. A removed light's keyframes are kept hidden in the flow, and putting it back brings them back; the editor names the flows before a light is removed.</li>
        <li><strong>Solo per track,</strong> beside Mute, saved with the flow as mute is. While any track is soloed only the soloed ones are driven and the flow's other lights are dark. No groups for solo and mute, no track modes.</li>
        <li><strong>A window and a task per flow,</strong> a start screen like the other apps. One flow drives the lights at a time, marked in its window and on the taskbar; the others only edit until they are switched to driving.</li>
      </ol>,
    },
    {
      heading: "Still open",
      note: <ol>
        <li><strong>Where do flow objects live?</strong> A · in Flows' start screen as a second kind (recommended); B · an app of their own. Row 2.</li>
        <li><strong>How does an object get onto a stage?</strong> A · dragged from the docked Files panel (recommended); B · from a Place panel that lists objects. Row 3.</li>
        <li><strong>How is a removed light put back once Undo is gone?</strong> A · the editor lists it under “Removed, kept by flows” with Put back and Delete for good (recommended, drawn in row 1); B · only Undo, and the kept keyframes are then lost when the window closes.</li>
        <li><strong>What do the lanes show of kept keyframes?</strong> A · a line that opens (recommended); B · nothing, only Properties; C · always a greyed track. Row 5.</li>
        <li><strong>What goes into “Make an object of it”?</strong> A · drawings and lights selected together, which a stage cannot do today (recommended, drawn in row 6); B · the selected drawings and every light that stands within their box, without a new kind of selection, but a light beside a car is then left out.</li>
        <li><strong>The lights' name tags of an object on a stage.</strong> A · shown only while the object is selected, its name always (recommended; the board can only switch all tags); B · as today, one switch for all.</li>
        <li><strong>After an exposure check, how do the values get into the flow?</strong> A · nothing new: change the keys' keyframes with Live on while solo is on, the remote is not needed (recommended to start with); B · a remote beside a flow gets “Write to the keyframe at the playhead”.</li>
        <li><strong>Mute and Solo: letters or icons?</strong> A · M and S beside the name (recommended); B · icons in the label's column. Row 4. And on the tablet: in the label (recommended) or in the track's sheet. Row 9.</li>
        <li><strong>A Mute on the object's head?</strong> A · yes, it sets all its tracks' mutes (recommended); B · no, tracks only.</li>
        <li><strong>Two tracks name one device: who drives?</strong> A · the upper track, the other is marked and waits (recommended); B · neither until one is muted; C · an object whose device is taken cannot be placed.</li>
        <li><strong>Scaling an object:</strong> A · the drawing scales, the lights keep their size as on a larger paper (drawn); B · the lights scale too. And does an object come onto the stage at its own size in squares (drawn), or fitted?</li>
        <li><strong>When is a track of an object no longer “New”?</strong> A · once the flow does anything with it (recommended); B · when the flow is next saved.</li>
      </ol>,
    },
  ],
});
