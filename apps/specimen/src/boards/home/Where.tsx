// What lives where (#748, decided 2027-01-01): the apps and the file types by place, how a place is told from
// another, and what a switch between places does to the windows.
import { AppIcon, Badge, Icon, Segmented } from "@openclapper/design";
import { APPS, TYPES, type AppInfo, type TypeInfo, type Where } from "./data";
import { Desk, type Cue } from "./Desk";
import { AppArt, FromHome, HomeGlyph, Later, Page, Rec, Variant, useGlyph, useGlyphOf } from "./kit";

const COLS: [Where, string][] = [["home", "Home only"], ["both", "Both"], ["project", "Project only"]];
const Grant = () => <Badge icon="lock">With the grant</Badge>;
function AppTile({ a }: { a: AppInfo }) {
  return <div className={a.later ? "hm-tile is-later" : "hm-tile"}><AppArt a={a} size={28} off={a.later} /><span><b>{a.name}{(a.grant || a.later || a.fromHome) && <span className="hm-tags">{a.grant && <Grant />}{a.later && <Later />}</span>}</b>{a.says && <small>{a.says}</small>}{a.fromHome && <small>A project offers it too, from your Home</small>}</span></div>;
}
function TypeTile({ t }: { t: TypeInfo }) {
  const glyph = useGlyphOf();
  return <div className="hm-tile"><AppIcon kind="file" glyph={glyph(t.glyph, t.type)} color={t.color} size={24} /><span><b>{t.name}{(t.grant || t.where !== t.today) && <span className="hm-tags">{t.grant && <Grant />}{t.where !== t.today && <Badge tone="accent" icon="plus">New at home</Badge>}</span>}</b>{t.says && <small>{t.says}</small>}</span></div>;
}
/** The matrix: home only, both, project only, for apps and for file types. */
export function Matrix() {
  return (
    <Page>
      <div className="hm-where">
        {COLS.map(([w, label]) => (
          <section key={w}>
            <h5>{w !== "project" && <HomeGlyph size={20} />}{w !== "home" && <Icon name="reel" size={20} />}{label}</h5>
            <h6>Apps</h6>
            <div className="hm-tiles">{APPS.filter((a) => a.where === w).map((a) => <AppTile key={a.id} a={a} />)}</div>
            <h6>File types</h6>
            <div className="hm-tiles">{TYPES.filter((t) => t.where === w).map((t) => <TypeTile key={t.type} t={t} />)}</div>
          </section>
        ))}
      </div>
      <h4>What changes against today</h4>
      <p>Today every app opens on a project's desktop, and only folders and settings pages exist in both roots. <strong>New at home:</strong> the types one makes without a production. <strong>Stays the project's:</strong> everything that plans a shoot. <strong>Stays the account's:</strong> devices, camera layouts, remotes. A file never lies in both: it is copied from Home into a project (row 8).</p>
    </Page>
  );
}

const CUES: [Cue, string, string][] = [
  ["button", "The place button", "At the start of the taskbar, beside the launcher: the place's glyph and name. It is always in sight and it is the way to another place."],
  ["tint", "And a line on the taskbar", "Home's taskbar carries the accent along its edge. Colour says it twice; a project's bar stays plain."],
  ["ground", "And the name on the ground", "The place's glyph and name on the desktop. Covered as soon as a window is maximised."],
];
/** How one sees which place one is in: three candidates, in Home and in a project, and the glyph Home gets. */
export function Cues() {
  const g = useGlyph();
  return (
    <Page>
      <div className="hm-switches">
        <label>Home's glyph, on the whole board <Segmented label="Home's glyph" value={g.value} onChange={g.pick} options={[{ value: "house", label: "House", icon: "home" }, { value: "person", label: "Person, as in Files today", icon: "user" }]} /></label>
        <span>The house is the Set's glyph today: with it, a set is drawn as a building on this board.</span>
      </div>
      <div className="hm-variants" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
        {CUES.map(([cue, title, says], i) => (
          <Variant key={cue} title={title} pick={i === 0} says={says}>
            <div className="hm-mini" style={{ height: 120 }}><Desk place="home" cue={cue} icons="none" grant /></div>
            <div className="hm-mini" style={{ height: 120, marginTop: 8 }}><Desk place="project" cue={cue} icons="none" grant flows /></div>
          </Variant>
        ))}
      </div>
    </Page>
  );
}

const PLACES: { name: string; home?: boolean; desks: [string, [string, string, boolean?][]][]; pins: string }[] = [
  { name: "Home", home: true, pins: "Files, Settings", desks: [["Desktop 1", [["files", "Files"], ["script", "Harbour, draft 2"], ["settings", "Settings"]]]] },
  { name: "Ruinenlust", pins: "Files, Settings, Shot list", desks: [["Desktop 1", [["files", "Files"], ["shot", "12A · Courtyard, wide"], ["shotlist", "Day 1"]]], ["Lights", [["flows", "Car chase, night"], ["remotes", "Remotes", true]]]] },
  { name: "Nachtzug", pins: "Files, Settings", desks: [["Desktop 1", [["files", "Files"], ["board", "Mood, compartment"]]]] },
];
/** What each place keeps, and what a switch does: as between projects today. */
export function Switching() {
  return (
    <Page>
      <h3>Each place keeps its own desktops and windows <Rec /></h3>
      <p>As between projects today: a switch swaps the whole desktop, and coming back one finds it as it was left. Home is one more such place.</p>
      <div className="hm-cards" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
        {PLACES.map((p) => (
          <div key={p.name} className="hm-card">
            <h5>{p.home ? <HomeGlyph /> : <Icon name="reel" />}{p.name}</h5>
            {p.desks.map(([desk, wins]) => <><h6>{desk}</h6><ul>{wins.map(([a, title, from]) => <li key={title}><AppArt a={APPS.find((x) => x.id === a)!} size={16} />{title}{from && <FromHome />}</li>)}</ul></>)}
            <h6>Pinned to its taskbar</h6><span>{p.pins}</span>
          </div>
        ))}
      </div>
      <h4>What a switch does</h4>
      <table>
        <thead><tr><th /><th>Between projects today</th><th>With Home</th></tr></thead>
        <tbody>
          <tr><th>Windows and desktops</th><td>Each project has its own, kept in this browser. The switch puts the old ones away and brings the new ones back</td><td>The same. A window of a home file does not stay open in a project</td></tr>
          <tr><th>Extra OS windows</th><td>Closed by the switch; they reopen with their desktop</td><td>The same</td></tr>
          <tr><th>Something not saved</th><td>Its app asks first and can stop the switch</td><td>The same</td></tr>
          <tr><th>Pins of the taskbar</th><td>Per project, kept with the account</td><td>Per place: Home has its own</td></tr>
          <tr><th>What the Studio says</th><td>“Now working on Ruinenlust”</td><td>The same; “Now in Home”</td></tr>
          <tr><th>When the Studio starts</th><td>The project used last; the project picker when there is none</td><td>The place used last; Home when there is none. The picker is no longer a screen one must pass</td></tr>
          <tr><th>Apps of the account</th><td>Devices, Camera layouts and Remotes open on a project's desktop</td><td>They open in Home, and in a project from its launcher's group “From your Home” (row 3)</td></tr>
        </tbody>
      </table>
      <h4>Would be settings</h4>
      <p>Settings › Appearance: “When the Studio starts: the place used last · Home · ask” (the place used last). Settings › Taskbar: the place button shown or hidden, as the project button today.</p>
    </Page>
  );
}
