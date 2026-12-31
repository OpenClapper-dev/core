// Properties as a graph (#731): the catalogue of a project with its file types as nodes and its references as edges,
// as a second view of Settings › Properties. Every frame runs on its own copy of the catalogue: select, drag a type,
// pan and zoom, drag a row onto another type, draw a reference from a type's port. The parts are in `property-graph/`.
// Removed once it is settled.
import { defineBoard } from "../board";
import { CATALOGUE, LARGE, SMALL, SPECIAL, type Def } from "./property-graph/catalogue";
import { ActionsDoc, KeysDoc } from "./property-graph/docs";
import { lone, page } from "./property-graph/Page";

const WIN = { w: 1680, h: 920 }, MID = { w: 1480, h: 780 }, ONE = { w: 1180, h: 500 }, WIDE = { w: 1180, h: 620 };
const SCENE = "sys:shot.scene", PLAYS = "sys:scene.set";
/** After the drop of a reference from shots onto locations: the new property, named after what it refers to, its name ready to be typed over. */
const DROPPED: Def[] = [...SMALL, { id: "new", name: "Location", def: { field: "reference", targets: ["location"], many: false, attached: [{ type: "shot" }], order: 20 } }];
/** A catalogue cut down to a few types: properties and targets elsewhere are left out. */
const only = (defs: readonly Def[], types: string[]): Def[] => defs.map((d) => ({ ...d, def: { ...d.def, attached: d.def.attached.filter((a) => types.includes(a.type)) } })).filter((d) => d.def.attached.length && (d.def.field !== "reference" || d.def.targets!.every((t) => types.includes(t))));
const LOOK = only(SMALL, ["shot", "scene", "set"]);
const OWN = CATALOGUE.filter((d) => d.def.system || ["set", "shot-no", "locations"].includes(d.id));

export default defineBoard({
  name: "Properties as a graph",
  issue: 731,
  rows: [
    {
      heading: "1 · The page: List and Graph",
      note: <>
        <p>As decided: the graph is the <strong>catalogue</strong>, a second view of Settings › Properties. The switch <strong>List · Graph</strong> stands first in the page's head and in <strong>View › Shown as</strong>; what is selected stays selected, and the form at the side is the same. A file type is a node with the properties on it; a reference is an edge from its row to the type it refers to. “Set” is on shots and on photos, so it has two rows and two edges: selecting one marks all of them.</p>
        <p>The fixture is the seed “Ruinenlust” after its script was broken down: its own properties (a composed ID, a lens that depends on the lens set, a status hidden on sketches) and the app's own (a scene's, and a shot's scene).</p>
        <p><strong>The frames run.</strong> Click into one, then: select a row or an edge, drag a type by its head, drag the ground, Ctrl with the wheel, <strong>Arrange</strong>. Drag a row onto another type, or up and down in its own. Point at a type's head and drag the round port at its right edge onto another type. Right-click a row or a head. Nothing is saved; reloading puts it back.</p>
        <p><strong>Layout, as decided:</strong> Arrange puts the types in columns from left to right along the references and runs an edge around the types in its way. A type that was dragged stays where it was put, and a change of the catalogue moves nothing; in the build the places are kept with the project.</p>
        <p><strong>To decide here:</strong> the page as a whole. The single points follow, one row each. The icon of “Graph” is a stand-in; a glyph of its own comes with the build.</p>
      </>,
      frames: [
        { id: "main", title: "Graph: “Set” selected", size: WIN, Component: page({ defs: CATALOGUE, sel: "set" }) },
        { id: "main-other", title: "The same in the other theme", size: WIN, Component: page({ defs: CATALOGUE, sel: "set", otherTheme: true }) },
        { id: "list", title: "List: the same selection", size: WIN, Component: page({ defs: CATALOGUE, sel: "set", view: "list" }) },
      ],
    },
    {
      heading: "2 · What an edge says",
      note: <>
        <p>Decided: the property's name, and whether it holds one or several. Four ways to say the second. <strong>A · Name only</strong>, to compare. <strong>B · “one” and “several” as words</strong> on every edge. <strong>C · “several” only (recommended):</strong> one file is the usual case and stays unmarked, so the word stands out where it matters and short edges stay short. <strong>D · Drawn at the end:</strong> a double arrowhead for several, no word; quiet, but has to be learnt.</p>
        <p>The words are the form's (“Several files”). An edge of a property the app brings has the extension mark before its name.</p>
      </>,
      frames: [
        { id: "edge-name", title: "A · Name only", size: ONE, Component: lone({ defs: SMALL, opts: { edgeText: "name" } }) },
        { id: "edge-words", title: "B · One and several as words", size: ONE, Component: lone({ defs: SMALL, opts: { edgeText: "words" } }) },
        { id: "edge-several", title: "C · Only “several” (recommended)", size: ONE, Component: lone({ defs: SMALL, opts: { edgeText: "several" } }) },
        { id: "edge-mark", title: "D · A double arrowhead for several", size: ONE, Component: lone({ defs: SMALL, opts: { edgeText: "mark" } }) },
      ],
    },
    {
      heading: "3 · Several types, any type, its own type",
      note: <>
        <p><strong>A reference to several types</strong> (“Plays at” refers to sets or locations). <strong>A · One line that parts (recommended):</strong> one property is one edge with one label, and it is selected as one. <strong>B · A line per type</strong>, each with the name: simpler to draw, but reads as two properties.</p>
        <p><strong>A reference to any type</strong> (“See also”). <strong>A · A short line that ends in “any file” (recommended):</strong> it says so at the row and pulls nothing together. <strong>B · A node “Any file”</strong> that all such references point at: it becomes the busiest node of the graph without being a file type. Dragging such an edge's end onto a type narrows it to that type either way.</p>
        <p><strong>A reference to its own type</strong> (“Follows” refers to shots) is a loop at the node's right, in every variant: nothing to decide unless it looks wrong.</p>
      </>,
      frames: [
        { id: "multi-fork", title: "A · Several types: one line that parts · any file: a short line (recommended)", size: ONE, Component: lone({ defs: SPECIAL, sel: "plays-at" }) },
        { id: "multi-each", title: "B · Several types: a line per type", size: ONE, Component: lone({ defs: SPECIAL, sel: "plays-at", opts: { fork: false } }) },
        { id: "any-node", title: "B · Any type: a node “Any file”", size: ONE, Component: lone({ defs: SPECIAL, sel: "see-also", opts: { anyNode: true } }) },
      ],
    },
    {
      heading: "4 · The two lighter edges: “depends on” and “made from”",
      note: <>
        <p>They run between properties, not types: “Lens” <em>depends on</em> “Lens set” (dashed), “ID” is <em>made from</em> “Scene”, “Shot no.” and, through the scene, its “Scene number” (dotted). On one type they are arcs at the node's left; to another type's property they cross over.</p>
        <p><strong>A · With what is selected or pointed at (recommended):</strong> the graph stays a picture of the references; a small ring at a row's left says that it has such an edge, and selecting the property, or pointing at it, draws them and outlines the other ends. <strong>B · Always:</strong> everything at once; with a composed ID and two dependent choices already a second web over the first. <strong>C · A switch in View</strong> (“Depends on and made from”), off at first, on top of A: one more setting, kept with the account, for those who want B.</p>
        <p>Recommended: <strong>A</strong>, and C only if B is missed in use.</p>
      </>,
      frames: [
        { id: "light-selected", title: "A · “ID” selected: its parts (recommended)", size: ONE, Component: lone({ defs: SMALL, sel: "id" }) },
        { id: "light-rest", title: "A · Nothing selected: only the rings", size: ONE, Component: lone({ defs: SMALL }) },
        { id: "light-always", title: "B · Always", size: ONE, Component: lone({ defs: SMALL, opts: { light: "always" } }) },
        { id: "light-view", title: "C · A switch in View", size: WIN, Component: page({ defs: SMALL, opts: { light: "always" }, lightSwitch: true, viewMenu: true }) },
      ],
    },
    {
      heading: "5 · Editing: a new reference, drawn from type to type",
      note: <>
        <p><strong>A drag.</strong> 1 · Pointing at a type's head (or with the keyboard on it) shows a round <strong>port</strong> on its right edge. 2 · Dragged from there, a line follows the pointer with the card “Reference” and under it what a drop does: <strong>New reference to locations</strong>; over the type itself “New reference to shots”, over the ground <strong>Not here</strong>. The type that would take it lights up. 3 · Dropped: the property is there, named after what it refers to (“Location”, one file), selected, its name ready to be typed over, the form open at the side. Esc on the way cancels.</p>
        <p><strong>Without a drag:</strong> the type's menu › New reference to ›. <strong>To decide:</strong> the port (recommended: a reference starts at the type, the head itself stays the handle that moves the node) or a drag with Alt from anywhere on the head, which has nothing to point at.</p>
      </>,
      frames: [
        { id: "ref-1", title: "1 · The port, on a pointed-at head", size: ONE, Component: lone({ defs: SMALL, force: { hover: "head:shot" } }) },
        { id: "ref-2", title: "2 · On the way: what a drop does", size: ONE, Component: lone({ defs: SMALL, force: { ghost: { from: "port:shot", over: "location", dx: 60, dy: 20, card: { icon: "link", name: "Reference" }, says: "New reference to locations" }, drop: "location" } }) },
        { id: "ref-2-no", title: "2 · Over the ground: not here", size: ONE, Component: lone({ defs: SMALL, force: { ghost: { from: "port:shot", over: "set", dx: 20, dy: 150, card: { icon: "link", name: "Reference" }, says: null } } }) },
        { id: "ref-3", title: "3 · Dropped: named in place", size: WIN, Component: page({ defs: DROPPED, sel: "new", force: { rename: "shot:new" } }) },
        { id: "ref-menu", title: "Without a drag: the type's menu", size: WIDE, Component: lone({ defs: SMALL, force: { menu: { at: "head:shot", open: "ref", cursor: "ref-location" }, focus: "head:shot" } }) },
      ],
    },
    {
      heading: "6 · Editing: rows, and the end of an edge",
      note: <>
        <p><strong>Onto another type</strong> (a drag): a row dragged out of its node becomes a card; over a type that does not have it: <strong>Add to sets</strong>. It is then on both, as ticking the type under “On” does. There is one thing such a drop can do, so Ctrl and Alt change nothing. <strong>To decide:</strong> add (recommended) or move (off the old type, on the new one: that would take the property from the files that have values).</p>
        <p><strong>Another place</strong> (a drag): inside its own node the row lifts and the others make room, <strong>Move here</strong>. It is the property's place in the catalogue, which the list cannot change today. <strong>To decide:</strong> the build gives the list the same drag (recommended), or the order stays a thing of the graph.</p>
        <p><strong>New property of another field type</strong> (a menu): + in the head, or the type's menu › New property. It appears in the node with its name ready to be typed over.</p>
        <p><strong>Rename, hide on a type, remove from a type, delete</strong> (the row's menu, F2 and Del): no drag. Delete asks as the form does.</p>
        <p><strong>Another target</strong> (a drag): a selected reference has a grip where it arrives. Dragged onto another type: <strong>Refer to locations instead</strong>. Only this end moves; the other end is the type that carries it, which is “Add to” and “Remove from”. Files that name a set would lose that value: the migration step asks first, as in the form.</p>
        <p>The last frame lists every action with all its ways.</p>
      </>,
      frames: [
        { id: "attach", title: "A row onto another type: Add to sets", size: ONE, Component: lone({ defs: SMALL, sel: "status", force: { ghost: { over: "set", dx: 40, dy: 30, card: { icon: "tag", name: "Status" }, says: "Add to sets" }, drop: "set" } }) },
        { id: "reorder", title: "Another place: Move here", size: ONE, Component: lone({ defs: SMALL, sel: "light", force: { ghost: { over: "shot", dx: 70, dy: 76, card: { icon: "sun", name: "Light" }, says: "Move here", sort: { type: "shot", id: "light", to: "shot-no" } } } }) },
        { id: "new", title: "New property: the field types", size: ONE, Component: lone({ defs: SMALL, force: { menu: { at: "add:set", cursor: "new-date" } } }) },
        { id: "row-menu", title: "A row's menu", size: WIDE, Component: lone({ defs: SMALL, sel: "set", force: { menu: { at: "row:shot:set", open: "add", cursor: "add-collection" } } }) },
        { id: "replug", title: "Another target: Refer to locations instead", size: ONE, Component: lone({ defs: SMALL, sel: "set", force: { ghost: { from: "end:shot:set", over: "location", dx: 50, dy: 24, card: { icon: "link", name: "Set" }, says: "Refer to locations instead" }, drop: "location" } }) },
        { id: "actions", title: "Every action: drag, menu, key or form", size: { w: 1280, h: 620 }, Component: ActionsDoc },
      ],
    },
    {
      heading: "7 · The app's own properties",
      note: <>
        <p>What a script's breakdown brings (“Provided by apps and extensions” in the list) carries the <strong>extension mark</strong> at the end of its row and before its edge's name. <strong>Fixed:</strong> the field type, what it refers to, the type it belongs on. So a selected edge of such a property has <strong>no grip</strong>, and in its menu “Refers to”, “Remove from scenes” and “Delete” are off. <strong>The project's:</strong> its name, its place, hiding it, and more types: its row can be renamed, dragged to another place and onto another type like any other.</p>
        <p><strong>To decide. A · A mark per row (recommended):</strong> the rows keep the catalogue's order, the project's and the app's mixed as the project placed them. <strong>B · A group of their own</strong> at the foot of the node, under the list's heading: nearer to the list, but a scene's node is then one long group, and the order can only be changed inside it.</p>
      </>,
      frames: [
        { id: "own", title: "“Plays in” selected: an edge without a grip", size: WIDE, Component: lone({ defs: OWN, sel: PLAYS, folded: [] }) },
        { id: "own-menu", title: "Its menu: what is fixed is off", size: WIDE, Component: lone({ defs: OWN, sel: SCENE, force: { menu: { at: `row:shot:${SCENE}` } } }) },
      ],
    },
    {
      heading: "8 · A large catalogue",
      note: <>
        <p>Thirty-five properties more, from four departments. <strong>Folding:</strong> the arrow in a head leaves only the type's references, with “12 more” below; the edges keep their rows. <strong>A section</strong> picked in the head narrows both views to it: the types and edges that are left are arranged afresh. The first select narrows to a type, as in the list. <strong>Zoom and pan:</strong> the wheel pans, Ctrl with the wheel zooms around the pointer, the ground is dragged; − % + and Fit stand at the lower right and in View.</p>
        <p><strong>A type without properties</strong> is in the graph when something refers to it (a head alone, with + and the port). <strong>To decide:</strong> the other types stay out until <strong>View › File types without properties</strong> is set (recommended: the graph shows what the catalogue has; a new property on such a type is also made from “New property” and the form), or all twenty always stand there.</p>
        <p><strong>To decide:</strong> whether a large catalogue opens with every node folded (recommended: no; folding is the person's, kept with the node's place).</p>
      </>,
      frames: [
        { id: "large", title: "Everything, fitted", size: WIN, Component: page({ defs: LARGE }) },
        { id: "large-folded", title: "Every node folded to its references", size: WIN, Component: page({ defs: LARGE, folded: ["shot", "photo", "set", "location", "scene", "character", "costume", "prop", "vehicle", "board"] }) },
        { id: "large-section", title: "Narrowed to the section “Places”", size: MID, Component: page({ defs: LARGE, section: "Places", sel: "locations" }) },
        { id: "empties", title: "View › File types without properties", size: WIN, Component: page({ defs: SMALL, empties: true }) },
      ],
    },
    {
      heading: "9 · States and keys",
      note: <>
        <p><strong>Pointed at:</strong> a row has the wash of a list row, its edges turn full and thicker, the label gets a ground. <strong>Selected:</strong> the row and the label in the selection colour, the edges in the accent, the grip at the end. <strong>Keyboard focus:</strong> the ring, inside a row and around a head. <strong>A target of a drag:</strong> the dashed accent outline of every drop target (rows 5 and 6). A hidden property is struck through and dimmed, with the eye.</p>
        <p>Everything a drag does has a menu entry or a key; the table says which. Try it in the first frame: Tab to a head, ↓, F2, Alt + ↓, Shift + F10.</p>
      </>,
      frames: [
        { id: "state-hover", title: "Pointed at: a row and its edge", size: ONE, Component: lone({ defs: SMALL, force: { hover: "row:set:locations" } }) },
        { id: "state-selected", title: "Selected: “Status”, hidden on sketches", size: ONE, Component: lone({ defs: [...SMALL], sel: "status" }) },
        { id: "state-focus", title: "Keyboard focus: a row", size: ONE, Component: lone({ defs: SMALL, force: { focus: "row:shot:shot-no" } }) },
        { id: "state-focus-head", title: "Keyboard focus: a head, with its port", size: ONE, Component: lone({ defs: SMALL, force: { focus: "head:set", hover: "port:set" } }) },
        { id: "keys", title: "The keys", size: { w: 900, h: 560 }, Component: KeysDoc },
      ],
    },
    {
      heading: "10 · A node's look",
      note: <>
        <p><strong>A · Compact (recommended):</strong> the field type's glyph and the name; the type as words is in the form and the list. Narrow nodes leave the room to the edges, which are what the graph is for. <strong>B · With the type as words</strong>, as the list's rows have it (“Reference → Sets”, “Single choice · 4”): the whole catalogue readable without a click, half as many nodes per screen, and the reference rows say twice what their edges say. <strong>C · With the sections as headings</strong> inside the node: the list's grouping, but a row's place then follows its section, so the order cannot be dragged freely.</p>
        <p>The head is the file type's slate and its plural, as everywhere.</p>
      </>,
      frames: [
        { id: "look-compact", title: "A · Compact (recommended)", size: WIDE, Component: lone({ defs: LOOK, sel: "lens" }) },
        { id: "look-typed", title: "B · With the type as words", size: WIDE, Component: lone({ defs: LOOK, sel: "lens", opts: { look: "typed" } }) },
        { id: "look-sections", title: "C · With the sections as headings", size: WIDE, Component: lone({ defs: LOOK, sel: "lens", opts: { look: "sections" } }) },
      ],
    },
  ],
});
