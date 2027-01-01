// Phase 4 of the round #756, to decide on (#743): the project's people as files of one type, Person, and the Team app
// that lists them; who plays which character and who a day needs; the crew list as a document; availability as a field
// type "periods". The parts are in `team/`. Nothing in the Studio, the phone, the model or the Worker changes here.
import type { ComponentType } from "preact";
import { defineBoard } from "../board";
import { team } from "./team/App";
import { CastSheet, Printing } from "./team/Document";
import { themed, withGlyphs } from "./team/kit";
import { Defaults, Glyphs, Jobs, Questions } from "./team/Notes";
import { Editing, PropertySettings, Reading } from "./team/Periods";
import { personWindow, reading } from "./team/Person";
import { list, sheet, Tablet } from "./team/Phone";
import { ExtraFile, ShotFile, characterFile, day } from "./team/Plays";

/** Every frame but the glyphs' own draws with the glyph the board's switch says. */
const g = (c: ComponentType) => withGlyphs(c);
const DESK = { w: 1280, h: 800 }, WIN = { w: 1180, h: 760 }, PANEL = { w: 380, h: 460 }, SMALL = { w: 960, h: 560 };

export default defineBoard({
  name: "Team",
  issue: 743,
  rows: [
    {
      heading: "1 · The Team app",
      note: <>
        <p><strong>Decided:</strong> one file type, <strong>Person</strong>; crew, cast or extra is its property <strong>Group</strong>; a project type only; contact details are seen by everyone who can open the project.</p>
        <p><strong>Default, open to a veto:</strong> the app is <strong>Team</strong>, a start screen on the file browser like the Shot app's, its files in the default folder “Team”. The list is grouped by <strong>Department</strong>; the cast and the extras are departments of their own group and stand last. Phone and e-mail are links. The frames work: select, fold, filter, search, switch the view.</p>
        <p><strong>Would be settings:</strong> View › List, Cards or Lanes by a property; the group filter; the columns. Kept as Files keeps its own.</p>
      </>,
      frames: [
        { id: "list", title: "The list, by department", size: DESK, Component: g(team({ sel: ["mara"] })) },
        { id: "cast", title: "The group filter: Cast", size: { w: 1280, h: 420 }, Component: g(team({ group: "cast" })) },
        { id: "cards", title: "Cards, with portraits", size: DESK, Component: g(team({ view: "cards", sel: ["jonas"] })) },
        { id: "lanes", title: "Lanes by department", size: { w: 1700, h: 800 }, Component: g(team({ view: "lanes" })) },
        { id: "list-set", title: "The list · Set", size: DESK, Component: g(themed(team({ sel: ["mara"] }), "dark")) },
      ],
    },
    {
      heading: "2 · A person",
      note: <>
        <p><strong>A person opens in a window of the Team app</strong>: its content in the middle (photos; the first is the portrait, as a shot's first is its cover), Properties beside it.</p>
        <p><strong>Group → Department → Position</strong> are three choices, each depending on the one before (change one in the frame). <strong>Phone</strong> and <strong>E-mail</strong> are field types of their own. <strong>Plays</strong> refers to characters, several. Agency and the agency's phone are starters shown for the cast. <strong>Account</strong> links a person to an account of the project and grants nothing.</p>
        <p><strong>Would be settings:</strong> every property here is a starter, edited in Settings › Properties; a project adds what it needs (address, rate, diet).</p>
      </>,
      frames: [
        { id: "person", title: "A cast member", size: WIN, Component: g(personWindow("mara")) },
        { id: "person-read", title: "A crew member, as a viewer reads it", size: { w: 380, h: 760 }, Component: g(reading("jonas")) },
        { id: "person-set", title: "A cast member · Set", size: WIN, Component: g(themed(personWindow("ruth"), "dark")) },
      ],
    },
    {
      heading: "3 · Plays, seen from the other side",
      note: <>
        <p><strong>“Played by”</strong> on a character is the people whose Plays names it: one link, read both ways, set from either side. A shot shows the characters its scene names with who plays each. <strong>An extra</strong> keeps a head count and may name people.</p>
        <p><strong>A shot list has a panel “People”</strong> and a column Cast: the cast its shots need, the extras by their count, the crew. A character nobody plays yet says so.</p>
        <p><strong>Would be a setting:</strong> the crew of a day is everyone of the group Crew; a shot list's own property “Crew” names fewer.</p>
      </>,
      frames: [
        { id: "character", title: "A character: Played by", size: PANEL, Component: g(characterFile("elsa")) },
        { id: "character-none", title: "A character nobody plays yet", size: PANEL, Component: g(characterFile("ferryman")) },
        { id: "shot", title: "A shot: its characters and who plays them", size: PANEL, Component: g(ShotFile) },
        { id: "extra", title: "An extra: head count and people", size: PANEL, Component: g(ExtraFile) },
        { id: "day", title: "A shot list: who is needed on this day", size: { w: 1180, h: 640 }, Component: g(day()) },
      ],
    },
    {
      heading: "4 · The crew list as a document",
      note: <>
        <p><strong>File › Print the crew list…</strong> in the Team app: the crew by department with position, name, phone and e-mail, then the cast with role and agency. Paper is white in both themes. The options work in the frame.</p>
        <p><strong>Configurable:</strong> who is listed (crew, cast, extras), the columns, portraits, the title, the paper and the order; kept for the project. Whether the list is a print view or a file of its own is question 2.</p>
      </>,
      frames: [
        { id: "print", title: "The options, and page 1", size: { w: 1200, h: 1200 }, Component: g(Printing) },
        { id: "print-cast", title: "Page 2: the cast, here with the extras", size: { w: 860, h: 1200 }, Component: g(CastSheet) },
      ],
    },
    {
      heading: "5 · Availability",
      note: <>
        <p><strong>A field type “periods”</strong>: a list of from and to days, times where the agency gave them, and a note. The property says what its periods mean; the starter on people is “Not available”. Entered with the date and time fields (the rows work in the frame); the calendar follows, with the shooting days dotted.</p>
        <p><strong>A shot list checks its day</strong> against the cast its shots need: a line above the list, a mark on the row and in the panel.</p>
        <p><strong>Would be settings:</strong> per property “Its periods mean: Not available · Available” and “Periods can have times”; per shot list View › Check availability: Cast · Cast and crew · Off.</p>
      </>,
      frames: [
        { id: "periods-edit", title: "The periods being edited", size: { w: 460, h: 780 }, Component: g(Editing) },
        { id: "periods-read", title: "As it reads", size: { w: 400, h: 600 }, Component: g(Reading) },
        { id: "periods-property", title: "The property", size: { w: 760, h: 560 }, Component: g(PropertySettings) },
        { id: "day-warn", title: "A shot list on a day its lead is not available", size: { w: 1180, h: 640 }, Component: g(day({ warn: true })) },
        { id: "day-warn-set", title: "The same · Set", size: { w: 1180, h: 640 }, Component: g(themed(day({ warn: true }), "dark")) },
      ],
    },
    {
      heading: "6 · The phone and the tablet",
      note: <>
        <p><strong>Team is a tab</strong>: a contact list by department with a call button in every row; a person's page has Call and E-mail on top. Drawn only: nothing is dialled here.</p>
        <p><strong>Would be a setting:</strong> Devices › a phone or tablet: whether it has the Team tab (a new device does not).</p>
      </>,
      frames: [
        { id: "phone-list", title: "The Team tab", size: "phone", device: true, Component: g(list()) },
        { id: "phone-person", title: "A person", size: "phone", device: true, Component: g(sheet("mara")) },
        { id: "phone-crew", title: "A crew member without a photo", size: "phone", device: true, Component: g(sheet("felix")) },
        { id: "tablet", title: "The tablet", size: "tablet", device: true, Component: g(Tablet) },
      ],
    },
    {
      heading: "7 · Empty states and the new glyphs",
      note: <>
        <p>The clapperboard is the product's, the reel the project, the film frame a shot, the house Home; a bare head is the account and two heads the members. <strong>Recommended: the crew pass</strong>, for the app, a person and the folder. The switch in the last frame redraws the whole board with another candidate.</p>
      </>,
      frames: [
        { id: "empty", title: "A project without people", size: SMALL, Component: g(team({ none: true })) },
        { id: "empty-search", title: "Nobody found", size: SMALL, Component: g(team({ q: "drone pilot" })) },
        { id: "empty-phone", title: "The phone, nobody yet", size: "phone", device: true, Component: g(list({ none: true })) },
        { id: "glyphs", title: "A glyph for Person and Team", size: { w: 1500, h: 800 }, Component: Glyphs },
      ],
    },
    {
      heading: "8 · Defaults, the job list, open questions",
      note: <p>What was set without asking, each with the setting that changes it; the drafted job list in full; and the four questions a setting cannot answer.</p>,
      frames: [
        { id: "defaults", title: "Defaults and settings", size: { w: 1400, h: 980 }, Component: Defaults },
        { id: "jobs", title: "The job list", size: { w: 1500, h: 980 }, Component: Jobs },
        { id: "questions", title: "Open questions", size: { w: 1400, h: 980 }, Component: Questions },
      ],
    },
  ],
});
