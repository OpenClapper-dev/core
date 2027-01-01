// The Team board's pages of text (#743): the proposed glyphs, the drafted job list, every default with the setting
// that changes it, and the questions only the owner can answer.
import type { ComponentChildren } from "preact";
import { Icon, Segmented, type IconName } from "@openclapper/design";
import { GROUPS_MANY, JOBS, POSITIONS, type Group } from "./data";
import { CALL, CANDIDATES, MAILTO, Page, Rec, TEAM, TeamIcon, Veto, useGlyph, withGlyphs, type Candidate } from "./kit";

/** One candidate at every size it is used at: the plain glyph, the app, a person, the default folder. */
const Sizes = () => (
  <div className="tm-sizes">
    <span><Icon name={TEAM} size={24} /><Icon name={TEAM} size={16} /><Icon name={TEAM} size={12} /></span>
    <span><TeamIcon kind="app" size={48} /><TeamIcon kind="app" size={32} /><TeamIcon kind="app" size={20} /><TeamIcon kind="app" size={16} /></span>
    <span><TeamIcon kind="file" size={32} /><TeamIcon kind="file" size={20} /><TeamIcon kind="file" size={16} /></span>
    <span><TeamIcon kind="folder" size={32} /><TeamIcon kind="folder" size={20} /><TeamIcon kind="folder" size={16} /></span>
  </div>
);
const SAYS: Record<Candidate, string> = {
  pass: "What everyone on a set wears. A card with a head reads as “a person of this production”, and stays apart from the account (a bare head) and the members (two heads).",
  chair: "The picture of a film crew. It says “team” more than “person”, and at 12 px its legs close up.",
  portrait: "A head in a frame. Closest to the photo's glyph and to the account's.",
};
const Shown = Object.fromEntries((Object.keys(CANDIDATES) as Candidate[]).map((c) => [c, withGlyphs(Sizes, c)])) as Record<Candidate, ReturnType<typeof withGlyphs>>;
const Contact = withGlyphs(() => <div className="tm-sizes"><span><Icon name={CALL} size={24} /><Icon name={CALL} size={16} />Phone</span><span><Icon name={MAILTO} size={24} /><Icon name={MAILTO} size={16} />E-mail</span></div>);
const TAKEN: [IconName, string][] = [["user", "The account"], ["users", "Members, a workspace"], ["crowd", "An extra"], ["character", "A character"]];

/** The glyph of Person and Team: three candidates, and the switch the whole board draws with. */
export function Glyphs() {
  const { value, pick } = useGlyph();
  return (
    <Page>
      <h3>A glyph for Person and Team</h3>
      <p>An app and the file type it opens share a glyph (<strong>one glyph per concept</strong>): striped it is the Team app, plain a person, on a folder the default folder “Team”. Each row: the glyph alone at 24, 16 and 12 px, the app, a person, the folder; in Sun and in Set.</p>
      <p className="tm-switch"><span>The board draws with</span><Segmented label="The glyph the board draws with" value={value} onChange={pick} options={(Object.keys(CANDIDATES) as Candidate[]).map((c) => ({ value: c, label: CANDIDATES[c].name }))} /></p>
      <div className="tm-variants">
        {(Object.keys(CANDIDATES) as Candidate[]).map((c) => { const Row = Shown[c]; return (
          <section key={c} className={c === "pass" ? "tm-variant is-pick" : "tm-variant"}>
            <h4>{CANDIDATES[c].name}{c === "pass" && <Rec />}</h4>
            <p>{SAYS[c]}</p>
            <div className="tm-swatch" data-theme="light"><Row /></div>
            <div className="tm-swatch" data-theme="dark"><Row /></div>
          </section>
        ); })}
      </div>
      <h4>Also new: phone and e-mail</h4>
      <p>The field types “phone” and “e-mail” need a glyph each for their buttons. Tabler has both (<code>phone</code>, <code>mail</code>); neither is in the set yet. The phone's device type keeps <code>mobile</code>.</p>
      <Contact />
      <h4>Taken, so not a candidate</h4>
      <div className="tm-sizes"><span>{TAKEN.map(([g, says]) => <span key={g} className="tm-taken"><Icon name={g} size={24} />{says}</span>)}</span></div>
    </Page>
  );
}

/** The drafted starter list in full. */
export function Jobs() {
  const col = (g: Group) => JOBS.filter((d) => d.group === g);
  const list = (g: Group) => col(g).map((d) => <section key={d.id}><h5>{d.name}<span className="tm-quiet">{d.positions.length}</span></h5><ul>{d.positions.map((x) => <li key={x}>{x}</li>)}</ul></section>);
  return (
    <Page>
      <h3>The job list: {JOBS.length} departments, {POSITIONS} positions <Veto /></h3>
      <p>Three choices, each depending on the one before: <strong>Group → Department → Position</strong>. The cast and the extras are departments of their own group, so a list by department has them last and a cast member's position says the size of the part. Offered as starter properties; afterwards a department or a position is added, renamed or removed in Settings › Properties like any choice.</p>
      <h4>{GROUPS_MANY.crew} · {col("crew").length} departments</h4>
      <div className="tm-jobs">{list("crew")}</div>
      <h4>{GROUPS_MANY.cast} and {GROUPS_MANY.extra}</h4>
      <div className="tm-jobs">{list("cast")}{list("extra")}</div>
    </Page>
  );
}

const DEFAULTS: [string, ComponentChildren, ComponentChildren][] = [
  ["Names", <>The app is <strong>Team</strong>, the file type <strong>Person</strong>, its default folder <strong>Team</strong>.</>, "None: say another word."],
  ["Colour", <>Cyan, shared with Camera layouts: all fifteen app colours are taken. The glyph tells them apart.</>, "None (question 4)."],
  ["Group", <>A choice: Crew, Cast, Extra.</>, "Settings › Properties: its options, like any choice."],
  ["Job list", <>{JOBS.length} departments and {POSITIONS} positions as two dependent choices, offered as starters (the frame “The job list”).</>, "Settings › Properties: add, rename, remove, reorder; nothing is forced on a project."],
  ["Phone, e-mail", <>Two field types. The Studio shows a link and a button (the system's app answers), the phone calls or opens the mail app on a tap.</>, "Any property can be of these types; none per type."],
  ["Who sees contact details", <>Everyone who can open the project, viewers too.</>, <>Later, per property: “Only admins see this”.</>],
  ["Other personal data", <>Starters are phone, e-mail, agency and the agency's phone. No address, rate, diet or emergency contact unless a project adds the property. A deleted person goes to the recycle bin and from there for good.</>, "Settings › Properties: add what the production needs."],
  ["The portrait", <>A person's first content photo, as a shot has its cover. Without one: the glyph, or initials where a face stands.</>, "Settings › Appearance, “Rows” and “Cards”: picture or icon only (exists)."],
  ["The list", <>Grouped by department, everyone shown; columns Name, Position, Phone, E-mail, Not available (a count).</>, "View: List, Cards, Lanes by a property; the group filter; the columns. Kept per person as in Files."],
  ["Plays", <>A reference on the person to characters, several. “Played by” on the character is the same link read backwards and can be set there too. A character can have several people (a child and an adult, a double).</>, "None."],
  ["Who is needed", <>The cast: whoever plays a character of the day's shots. The crew: everyone of the group Crew.</>, <>A shot list's own property “Crew” (people) names fewer.</>],
  ["Availability", <>A field type <strong>periods</strong>; the starter on people is “Not available”, with times allowed.</>, <>Per property: “Its periods mean: Not available · Available”, “Periods can have times”.</>],
  ["The check", <>A shot list warns when someone of its cast is not available on its day: a line above the list, a mark on the row and in the panel People.</>, <>Shot list › View › Check availability: Cast · Cast and crew · Off.</>],
  ["Extras", <>An extra of the breakdown keeps a head count and may name people; those not named are counted only.</>, "None."],
  ["Account", <>A person may be linked to an account of the project. The link names the same human twice and grants nothing; access stays in Settings › Members. It is offered when the e-mail matches a member's, never made by itself.</>, "None."],
  ["The crew list", <>A4, crew by department (Position, Name, Phone, E-mail), then the cast with role and agency. No extras, no portraits.</>, "The print dialog: who, which columns, portraits, title, paper, order; kept for the project."],
  ["On the phone", <>Team is a tab a device can be given; it is not among a new device's tabs.</>, "Devices › a phone or tablet: its tabs (exists)."],
  ["The same person in another project", <>“Copy to a project…” on the file. No address book.</>, "None."],
];
/** Every default nobody was asked about, with what changes it. Each stands unless vetoed. */
export function Defaults() {
  return (
    <Page>
      <h3>Defaults and the settings that change them <Veto /></h3>
      <p>Decided already: one file type Person with a property Group; a project type only; contact details for everyone who can open the project. The rest was set without asking. A line stands unless it is struck.</p>
      <table>
        <thead><tr><th>Topic</th><th>Default</th><th>Changed by</th></tr></thead>
        <tbody>{DEFAULTS.map(([topic, is, by]) => <tr key={topic}><th>{topic}</th><td>{is}</td><td>{by}</td></tr>)}</tbody>
      </table>
    </Page>
  );
}

interface Question { asks: string; why: string; options: [string, string][]; pick: number }
const QUESTIONS: Question[] = [
  { asks: "Which glyph stands for Person and Team?", why: "It is on the app, every person, the folder and the phone's tab. The frame “A glyph for Person and Team” switches the board between them.", pick: 0, options: [
    ["Crew pass", "A card with a head on a clip. Apart from the account and the members at every size."],
    ["Director's chair", "Says film crew at once; weaker for one person and at 12 px."],
    ["Portrait", "A head in a frame; close to the photo and the account."],
  ] },
  { asks: "Is the crew list a print view or a file?", why: "A print view is one list per project. A file could be several lists, each with its own people and columns, listed in Files.", pick: 0, options: [
    ["A print view of the Team app", "File › Print the crew list…; its options are kept for the project. Nothing new in Files."],
    ["A file type “Crew list”", "Several lists (per unit, per block of days), each a file with its selection. More to build, and a second place where people are listed."],
  ] },
  { asks: "How far does this round build?", why: "The issue names five steps. Availability needs a new field type on both clients; the owner noted it may go too far for a first step.", pick: 0, options: [
    ["All five, a PR each", "Person and the Team app · Plays and who is needed · the crew list · periods and the check · the link to an account."],
    ["The first three", "Availability and the account link wait for a later round; the model leaves room for them."],
    ["The first only", "Person and the Team app on both clients, then look again."],
  ] },
  { asks: "Which colour has Team?", why: "All fifteen app colours are taken; two apps share one already (Sketch and Compositions).", pick: 0, options: [
    ["Cyan, with Camera layouts", "Camera layouts is an app of Home; in a project it is offered under “From your Home”, so the two rarely stand side by side."],
    ["Brown, with Script", "People stand beside the characters they play; but the brown says “made by a breakdown” today."],
    ["A sixteenth colour", "Its own, at the cost of a new token checked for contrast in both themes and on the phone."],
  ] },
];
/** What cannot be a setting: each with its options, the recommended one marked. */
export function Questions() {
  return (
    <Page>
      <h3>Open questions</h3>
      <p>Only what a setting cannot answer. The recommended answer is framed; everything else on this board is a default (the frame “Defaults and the settings that change them”).</p>
      <div className="tm-questions">
        {QUESTIONS.map((q, n) => (
          <section key={q.asks}>
            <h4>{n + 1} · {q.asks}</h4>
            <p>{q.why}</p>
            <ol type="A">{q.options.map(([name, says], i) => <li key={name} className={i === q.pick ? "is-pick" : undefined}><strong>{name}</strong>{i === q.pick && <Rec />}<br /><span>{says}</span></li>)}</ol>
          </section>
        ))}
      </div>
    </Page>
  );
}
