// Compositions and templates, to settle before they are built (#616): flow objects widened into reusable drawings that
// are placed in sketches, boards, stages and each other, and templates that several compositions are made from. What
// the flow-objects board settled for a flow (lanes, Mute and Solo, kept keyframes, dragging from Files) is not drawn
// again; its parts are reused (`flow-objects/`). Every frame runs; the parts are in `compositions/`. Removed once decided.
import { defineBoard } from "../board";
import { CAR_NOTHING, COMPS, flowWith, nest, ROOF_RACK, SLATE, type Comps } from "./compositions/data";
import { filesWindow, startScreen, Three } from "./compositions/start";
import { win } from "./compositions/window";
import { flowWindow } from "./flow-objects/flow";
import type { Words } from "./flow-objects/lanes";

const FLOW = { w: 1440, h: 900 };
const WORDS: Words = { one: "composition", many: "compositions", Many: "Compositions", the: "the composition", slate: SLATE.composition };
/** The template before anything but the devices is exposed; with only the paint exposed; with a part added later. */
const bare = (all: Comps): Comps => ({ ...all, car: CAR_NOTHING });
const paintOnly = (all: Comps): Comps => ({ ...all, car: { ...all.car, exposed: all.car.exposed!.filter((e) => e.kind === "device" || e.id === "paint") } });
const withRack = (all: Comps): Comps => ({ ...all, car: { ...all.car, objects: [...all.car.objects, ...ROOF_RACK] } });
const longBar = (all: Comps): Comps => ({ ...all, "car-2": { ...all["car-2"], set: { ...all["car-2"].set, bar: "bar-long" } } });
const sameDevice = (all: Comps): Comps => ({ ...all, "car-2": { ...all["car-2"], set: { ...all["car-2"].set, "d-hl": "mc-1" } } });
const without = (id: string) => (all: Comps): Comps => Object.fromEntries(Object.entries(all).filter(([k]) => k !== id));
const held = (all: Comps): Comps => ({ ...all, harbour: { id: "harbour", name: "Harbour, all sets", type: "composition", lights: [], objects: [nest("at-set", "set", "Pier 4 at night", 0, 0, 0.94, 0.7)] } });
const van1 = (all: Comps): Comps => ({ ...all, van: { ...all.van, name: "Van 1" } });
const BOAT = ["hull", "cabin", "ramp", "ferry"];

export default defineBoard({
  name: "Compositions and templates",
  issue: 616,
  rows: [
    {
      heading: "1 · The Compositions app, opened without a file",
      note: <>
        <p>One row of compositions, one row of templates, on the file browser as every start screen. <strong>New composition</strong> is the action; <strong>New template</strong> and <strong>New from template</strong> (a menu of the templates, then a name) stand beside the search, with Browse in Files.</p>
        <p><strong>Words.</strong> “Instance” is taken: the glossary uses it for a copy of OpenClapper on a server. Proposed: a composition is <strong>made from</strong> a template, and says <strong>From “Car”</strong> under its name, in the list's Template column and in Properties. One drawn directly says “Drawn here”. The file types are <strong>composition</strong> (the puzzle piece) and <strong>template</strong> (the copy glyph), both in one colour; a composition on a surface is a <strong>placed composition</strong>, as a placed file.</p>
        <p>A template's card counts the compositions made from it; its Properties lists them and has New from this template.</p>
      </>,
      frames: [
        { id: "start", title: "Two rows, “Car 1” selected", size: "desktop", Component: startScreen({ sel: ["car-1"] }) },
        { id: "start-template", title: "A template selected", size: "desktop", Component: startScreen({ sel: ["car"] }) },
        { id: "start-list", title: "As a list: the Template column", size: "desktop", Component: startScreen({ view: "list" }) },
        { id: "start-from", title: "New from template", size: "desktop", Component: startScreen({ asks: true }) },
        { id: "start-no-templates", title: "Compositions, no template yet", size: "desktop", Component: startScreen({ none: "templates" }) },
        { id: "start-empty", title: "An empty project", size: "desktop", Component: startScreen({ none: "all" }) },
      ],
    },
    {
      heading: "2 · A composition drawn directly",
      note: <>
        <p>The drawing module with all its tools, on a surface <strong>without a paper</strong>: it has no edges, as a board. A dashed line around what is drawn says how large the composition is, in px; that box is what gets placed. Tools at the left, Properties and Layers at the right, <strong>Placed in</strong> names the files it stands in.</p>
        <p><strong>Without the Flows extension</strong> there is nothing about lights: no Add a light, no Lights panel, no label switch. <strong>With it</strong>, Add a light asks for the model; a light is an object of the drawing (moved and turned with the module's handles, listed in Layers and in Lights), drawn as its symbol with its name. Its device is set here, since this composition has no template.</p>
        <p><strong>The ground. A · As a board (recommended):</strong> the ground of the theme, light in Sun, dark in Set; a floor plan for any department reads as a drawing, and the lights are symbols as they are wherever it is placed but a flow. <strong>B · The stage's dark ground with its squares:</strong> what the flow-objects board drew; right for a thing made only for flows, wrong for a floor plan.</p>
      </>,
      frames: [
        { id: "edit-new", title: "New and empty, Flows off", size: "desktop", Component: win({ file: "new", flows: false }) },
        { id: "edit-plan", title: "A floor plan, Flows off: only a drawing", size: "desktop", Component: win({ file: "plan", flows: false }) },
        { id: "edit-van", title: "A van with two lights, Flows on", size: "desktop", Component: win({ file: "van" }) },
        { id: "edit-light", title: "A light selected: its device is set here", size: "desktop", Component: win({ file: "van", select: ["light:in"] }) },
        { id: "edit-ground-b", title: "B · On the stage's dark ground", size: "desktop", Component: win({ file: "van", ground: "stage" }) },
      ],
    },
    {
      heading: "3 · A template",
      note: <>
        <p>The same editor. What is new is <strong>Exposed</strong>: what each composition made from it sets itself. Everything else of the drawing is the same in all of them.</p>
        <p><strong>How something is exposed (recommended):</strong> select a drawing; Properties gets a section <strong>Set in each composition</strong> with a switch per thing this object can leave open: a text's <strong>Text</strong>, a shape's <strong>Colour</strong>, <strong>Shown</strong> for any object, <strong>Swap</strong> for a placed composition. Switched on, it gets a name (“Paint”), which is the label in the compositions' form. The default is what the template has. An object with something exposed has an accent corner on the surface.</p>
        <p><strong>Exposed</strong> lists them: name, what of which object, the default, and who sets it. <strong>Devices</strong> are listed apart: every light of a template is a device slot, always set in each composition, never in the template, and cannot be switched off.</p>
        <p><strong>Stop exposing</strong> something compositions set asks first and names them with their values; they then show the template's. Undo brings it back with their values.</p>
      </>,
      frames: [
        { id: "tpl-none", title: "Nothing exposed yet: only the device slots", size: "desktop", Component: win({ file: "car", comps: bare }) },
        { id: "tpl-expose", title: "The body selected: its colour exposed as “Paint”", size: "desktop", Component: win({ file: "car", comps: paintOnly, select: ["body"] }) },
        { id: "tpl-exposed", title: "One of each kind exposed, and three device slots", size: "desktop", Component: win({ file: "car" }) },
        { id: "tpl-swap", title: "The placed light bar selected: Swap", size: "desktop", Component: win({ file: "car", select: ["bar"] }) },
        { id: "tpl-remove", title: "Stop exposing what three compositions set", size: "desktop", Component: win({ file: "car", ask: "unexpose" }) },
      ],
    },
    {
      heading: "4 · A composition made from a template",
      note: <>
        <p>Its window shows the drawing <strong>read only</strong> (no tools, no Layers) and, beside it, the form of what the template exposes: a device per light, then each property with the control of its kind: a text field, the colour swatches, a switch, a composition to choose. A value that differs from the template's has a button back to it. <strong>Open the template</strong> is the window's action; <strong>Detach from the template</strong> makes it a composition drawn here, with Undo.</p>
        <p>A light without a device is said at the top and marked in its row. A device another composition names too is offered, with that composition's name beside it: the clash only matters in a flow (row 11).</p>
        <p>Without Flows the form has no devices. Try it: change the number, the paint, the light bar.</p>
      </>,
      frames: [
        { id: "from-car1", title: "“Car 1”, from “Car”", size: "desktop", Component: win({ file: "car-1" }) },
        { id: "from-unset", title: "“Car 3”: the tail light has no device", size: "desktop", Component: win({ file: "car-3" }) },
        { id: "from-three", title: "Three cars of one template", size: { w: 1280, h: 620 }, Component: () => <Three /> },
        { id: "from-flows-off", title: "Flows off: no devices", size: "desktop", Component: win({ file: "car-2", flows: false }) },
      ],
    },
    {
      heading: "5 · A composition in a composition",
      note: <>
        <p>“Pier 4 at night” holds the floor plan and two cars beside a kerb of its own. A placed composition is <strong>one piece</strong>: one box, moved, turned and scaled in proportion; a double click opens it. Properties: what it is, its template, its size against its own, the switch for its lights, <strong>Open</strong> and <strong>Detach</strong>. Its lights are symbols with names.</p>
        <p><strong>Swap:</strong> the car's light bar is itself a composition, one of two; the template exposes which. “Car 2” takes the long one.</p>
        <p><strong>No circles:</strong> in the Files panel the composition itself and every one that holds it are greyed and say why; placing one anyway is refused with the reason. (The panel here is a stand-in for the docked Files panel, settled on the flow-objects board.)</p>
      </>,
      frames: [
        { id: "nest-set", title: "A set: a floor plan and two cars", size: "desktop", Component: win({ file: "set" }) },
        { id: "nest-selected", title: "“Car 1” selected in it", size: "desktop", Component: win({ file: "set", select: ["at-car-1"] }) },
        { id: "nest-swap", title: "Swap: “Car 2” with the long light bar", size: "desktop", Component: win({ file: "car-2", comps: longBar }) },
        { id: "nest-cycle", title: "Placing it into itself is refused", size: "desktop", Component: win({ file: "set", comps: held, files: true, said: { text: "“Pier 4 at night” cannot be placed in itself", tone: "danger" } }) },
      ],
    },
    {
      heading: "6 · Placed on a board",
      note: <>
        <p>Beside photos and notes, a placed composition is its <strong>drawing alone</strong>, without the frame and bar a placed file has: it is part of the picture. Selected it has one box; Properties and the right-click menu offer <strong>Open the composition</strong>, Open its template, <strong>Hide its lights</strong> and <strong>Detach</strong>.</p>
        <p>Lights are symbols with name tags and no state; the switch on the placed composition hides them there only. Without Flows no symbol is drawn and the switch is gone.</p>
        <p>The surface is the drawing module on the board's ground; the photos are painted stand-ins, since the board's own editor needs the Studio's store.</p>
      </>,
      frames: [
        { id: "board", title: "“Car 1” selected: one box", size: "desktop", Component: win({ file: "board", select: ["at-car-1"] }) },
        { id: "board-menu", title: "Its menu", size: "desktop", Component: win({ file: "board", select: ["at-car-1"], menu: true }) },
        { id: "board-hidden", title: "The cars' lights hidden", size: "desktop", Component: win({ file: "board", select: ["at-car-1"], hidden: ["at-car-1", "at-car-3"] }) },
        { id: "board-flows-off", title: "Flows off: drawings only", size: "desktop", Component: win({ file: "board", flows: false }) },
      ],
    },
    {
      heading: "7 · Placed in a sketch and on a progression's stage",
      note: <p>The same piece on a paper: over a sketch's photo, and on the stage of a shot's progression, where it is a clip's drawing. Both are stand-ins around the drawing module (a painted photo, three tracks that do nothing).</p>,
      frames: [
        { id: "sketch", title: "In a sketch, over a photo", size: "desktop", Component: win({ file: "sketch", select: ["at-car-2"] }) },
        { id: "stage", title: "On a progression's stage", size: "desktop", Component: win({ file: "stage", select: ["at-car-1"] }) },
      ],
    },
    {
      heading: "8 · “Make a composition of it” and “Make a template of it”",
      note: <>
        <p><strong>Make a composition of it. 1 ·</strong> Select drawings in any drawing; Properties has the button (the right-click menu gets the same entry). <strong>2 ·</strong> A name, and what happens. <strong>3 ·</strong> The composition is a new file and stands where the selection stood, selected. Undo takes it back. In a composition with Flows on, selected lights go along.</p>
        <p><strong>Make a template of it</strong> (in a composition's ⋯ menu). <strong>A (recommended, drawn):</strong> the drawing and the lights go to a new template, and this composition becomes the first one made from it: it stays in every place, keeps its devices, and its window turns into the form. <strong>B:</strong> the template is a copy and the composition stays as it is; simpler, but the car one already has does not follow the template made of it.</p>
      </>,
      frames: [
        { id: "make-1", title: "1 · Four drawings selected on a board", size: "desktop", Component: win({ file: "make", select: BOAT }) },
        { id: "make-2", title: "2 · The name, and what happens", size: "desktop", Component: win({ file: "make", select: BOAT, ask: "make" }) },
        { id: "make-3", title: "3 · One piece in their place", size: "desktop", Component: win({ file: "make", select: BOAT, first: "make" }) },
        { id: "tpl-make-1", title: "Make a template of “Van 1”", size: "desktop", Component: win({ file: "van", comps: van1, ask: "template" }) },
        { id: "tpl-make-2", title: "After it: “Van 1” is made from “Van”", size: "desktop", Component: win({ file: "van", comps: van1, first: "template" }) },
      ],
    },
    {
      heading: "9 · Following",
      note: <>
        <p><strong>A template changed:</strong> “Car” got a roof rack. Every composition made from it shows it, in every place, with nothing to confirm; the template's status bar counts them and <strong>Made from it</strong> lists them.</p>
        <p><strong>A composition deleted while it is placed:</strong> its place keeps its box and says <strong>Missing file</strong>; while the file is in the recycle bin, Properties restores it from there, or removes the place. Nothing of the drawing is kept in the board.</p>
      </>,
      frames: [
        { id: "follow-template", title: "The template with its new part", size: "desktop", Component: win({ file: "car", comps: withRack, select: ["rack-a", "rack-b"] }) },
        { id: "follow-board", title: "The board: both cars have it", size: "desktop", Component: win({ file: "board", comps: withRack }) },
        { id: "follow-gone", title: "“Car 3” was deleted", size: "desktop", Component: win({ file: "board", comps: without("car-3"), select: ["at-car-3"] }) },
      ],
    },
    {
      heading: "10 · Detach",
      note: <>
        <p>Detach turns a placed composition into plain drawings of this file, selected, that follow nothing; a toast offers <strong>Undo</strong>. Open point: its lights. Drawn here: on a board, where they were shown, each stays as a plain drawing (a stencil); in another composition they become that composition's own lights and keep their devices; in a flow they become the flow's tracks with their keyframes (decided).</p>
      </>,
      frames: [
        { id: "detach-before", title: "Before", size: "desktop", Component: win({ file: "board", select: ["at-car-1"] }) },
        { id: "detach-after", title: "After: plain drawings and three light symbols", size: "desktop", Component: win({ file: "board", select: ["at-car-1"], first: "detach" }) },
        { id: "detach-nested", title: "In a composition: its lights become the set's", size: "desktop", Component: win({ file: "set", select: ["at-car-1"], first: "detach" }) },
      ],
    },
    {
      heading: "11 · In a flow: only what is new",
      note: <>
        <p>The flow's window, lanes, Mute and Solo are the flow-objects board's, with “composition” for “flow object”.</p>
        <p><strong>A device that is not set:</strong> “Car 3” has no device for its tail light. Its track says <strong>No device: set in the composition</strong> and is not driven; the flow cannot set it.</p>
        <p><strong>Two compositions of one template on one device:</strong> “Car 1” and “Car 2” both name MC 1 for the left headlight. <strong>Neither is driven</strong> until one is muted here or gets another device in its composition; both lanes are hatched and name the other track with its composition. Properties of either offers both mutes.</p>
      </>,
      frames: [
        { id: "flow-unset", title: "“Car 3”: a light without a device", size: FLOW, Component: flowWindow({ scene: flowWith(["car-1", "car-3"], COMPS), words: WORDS, clash: "neither", stageH: 280 }) },
        { id: "flow-same", title: "Two cars on MC 1: neither drives", size: FLOW, Component: flowWindow({ scene: flowWith(["car-1", "car-2"], sameDevice(COMPS)), words: WORDS, clash: "neither", stageH: 280, track: "car-2.hl" }) },
      ],
    },
    {
      heading: "12 · In Files",
      note: <p>Both are files like any other: plain icons in the app's colour, the puzzle piece for a composition and the copy glyph for a template. The list has a <strong>Template</strong> column; the filter <strong>Made from a template</strong> narrows to the compositions of one.</p>,
      frames: [
        { id: "files", title: "Both types among other files", size: "desktop", Component: filesWindow() },
        { id: "files-filter", title: "Made from “Car”", size: "desktop", Component: filesWindow({ from: "car" }) },
        { id: "files-cards", title: "As cards", size: "desktop", Component: filesWindow({ view: "cards" }) },
      ],
    },
    {
      heading: "Decided",
      note: <ol>
        <li><strong>A composition is a reusable drawing,</strong> a core file type with an app of its own. It has no paper: its size is what is drawn. It is of use without lights.</li>
        <li><strong>It is placed</strong> in a sketch, a board, a flow's stage, a progression's or timeline's stage and in another composition. Placed, it is one piece that follows its original: moved, turned and scaled as a whole, its lights with it, not changed there.</li>
        <li><strong>Sketch and composition stay two types.</strong> “Make a composition of it” turns a selection of any drawing into one.</li>
        <li><strong>Lights come with the Flows extension.</strong> Anywhere but a flow they are symbols with name tags and no state; a switch on the placed composition hides them.</li>
        <li><strong>Any number of times</strong> in a drawing or a composition; in a flow, one that carries lights is placed once.</li>
        <li><strong>Detach, with Undo:</strong> a placed composition becomes plain drawings; in a flow its lights become the flow's tracks and keep their keyframes.</li>
        <li><strong>A template is a second file type of the same app.</strong> A composition can be made from one: it follows the template's drawing and lights and sets only what the template exposes. Both ways: “Make a template of it”, “New from template”, and compositions drawn directly.</li>
        <li><strong>A template exposes,</strong> each with a name and a default: every light's device (always), a text, an object's colour, whether a part is shown, a placed composition to swap.</li>
        <li><strong>Two compositions on one device in a flow:</strong> neither is driven until one is muted or gets another device.</li>
        <li><strong>From the flow-objects board, for a composition in a flow:</strong> its tracks as a group with Mute and Solo as M and S, the head's Mute, kept keyframes of a removed light, dragging from the docked Files panel, a window per flow. No solo banner.</li>
      </ol>,
    },
    {
      heading: "Still open",
      note: <ol>
        <li><strong>The words.</strong> A · “made from a template”, shown as From “Car”; no “instance”, which the glossary has for a server (recommended, drawn). B · “instance” after all, and the glossary's instance becomes something else.</li>
        <li><strong>The ground of a composition's editor.</strong> A · the theme's, as a board (recommended); B · the stage's dark ground with squares. Row 2.</li>
        <li><strong>A composition's unit.</strong> A · px as on a board, 40 px being one square of a flow's stage, so it comes onto a stage at the size it was drawn (recommended, drawn); B · the stage's squares everywhere, which means nothing on a board or a photo.</li>
        <li><strong>How something is exposed.</strong> A · switches in Properties of the selected object (recommended, drawn); B · “Expose…” in the Exposed panel, which then asks for the object and the kind. Row 3.</li>
        <li><strong>Stop exposing what compositions set.</strong> A · after the question their values are gone, Undo aside (recommended: a colour is set again in a second); B · kept hidden and back when it is exposed again, as a flow keeps a removed light's keyframes.</li>
        <li><strong>A template's light: a default device?</strong> A · never, the slot starts empty (recommended, drawn: a default would put every new composition on the same device); B · the template may name one.</li>
        <li><strong>What may a composition made from a template do besides the form?</strong> A · nothing but its name and Detach from the template (recommended, drawn); B · also drawings of its own on top. For more, it is placed in another composition.</li>
        <li><strong>“Make a template of it”.</strong> A · the composition becomes the first one made from it (recommended, drawn); B · the template is a copy. Row 8.</li>
        <li><strong>A placed composition on a board.</strong> A · its drawing alone (recommended, drawn); B · in the frame and bar of a placed file.</li>
        <li><strong>Detach outside a flow: the lights.</strong> A · where shown they stay as plain drawings, in a composition they become its lights (recommended, drawn); B · they are dropped. Row 10.</li>
        <li><strong>Lights of a composition placed in a template.</strong> A · they keep the devices set in that composition, and Swap is how another set of devices comes in (recommended); B · the template exposes a slot for each of them too.</li>
        <li><strong>A deleted composition's places.</strong> A · “Missing file” in its box, restored from the recycle bin (recommended, drawn); B · the last drawing stays, greyed, which needs a copy kept in every place.</li>
        <li><strong>A template dragged onto a drawing.</strong> A · makes a new composition from it there, named with the next number (recommended, not drawn); B · refused: only compositions are placed.</li>
        <li><strong>Name tags of a scaled composition.</strong> A · the symbols scale, the tags keep a readable size on screen (recommended; the board draws both scaled); B · both scale.</li>
        <li><strong>Icons and colour.</strong> The puzzle piece and the copy glyph in Sketch's colour, since all fifteen app colours are taken (drawn); or glyphs drawn for them, and which colour they share.</li>
      </ol>,
    },
  ],
});
