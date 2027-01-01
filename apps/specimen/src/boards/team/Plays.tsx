// Plays from the other side (#743): a character says who plays it, and a shot, a scene and a shot list say which
// people they need. Nothing is stored twice: all of it is read from the people's "Plays" and the breakdown's lists.
import { useState } from "preact/hooks";
import { AppFrame, Badge, Banner, Button, Icon, PropertyList, PropertyRow, PropertySection, Table, type CommandMenu, type DockLayout } from "@openclapper/design";
import { showDate } from "@openclapper/model";
import { CHARACTERS, DAY, DAY_SHOTS, PEOPLE, character, covers, groupOf, person, playedBy, type Person } from "./data";
import { showPeriod } from "./Periods";
import { Face, FileArt, Ref, TEAM, Win } from "./kit";

const PersonRef = ({ p, says }: { p: Person; says?: string }) => <Ref icon={<Face p={p} size="sm" />} says={says}>{p.name}</Ref>;
const out = (p: Person) => p.blocked?.find((x) => covers(x, DAY));

/** A character's Properties: "Played by" is the people whose Plays names it. */
export const characterFile = (id: string) => function CharacterFile() {
  const c = character(id), by = playedBy(id);
  return (
    <div className="tm-panel">
      <PropertyList>
        <div className="tm-phead"><FileArt type="character" size={40} /><span><strong>{c.name}</strong><br /><span className="tm-quiet">Character</span></span></div>
        <PropertySection title="Script" icon="script">
          <PropertyRow label="Scenes" value={c.scenes} numeric />
          <PropertyRow label="Script" value="Ruinenlust, draft 3" />
        </PropertySection>
        <PropertySection title="Cast" icon={TEAM}>
          <div className="tm-block"><span className="tm-label">Played by</span>
            <span className="tm-refs">
              {by.map((p) => <PersonRef key={p.id} p={p} says={p.pos} />)}
              {!by.length && <span className="tm-quiet">Nobody yet</span>}
              <Button size="sm" variant="quiet" icon="plus">{by.length ? "Add a person" : "Choose a person"}</Button>
            </span>
          </div>
        </PropertySection>
      </PropertyList>
    </div>
  );
};

/** A shot's Properties: the characters its scene names, each with who plays it, and the extras with their head count. */
export function ShotFile() {
  const s = DAY_SHOTS[3];
  return (
    <div className="tm-panel">
      <PropertyList>
        <div className="tm-phead"><FileArt type="shot" size={40} /><span><strong>{s.code} · {s.name}</strong><br /><span className="tm-quiet">Shot · scene 15 · {s.set}</span></span></div>
        <PropertySection title="Script" icon="script">
          <div className="tm-block"><span className="tm-label">Characters</span>
            <ul className="tm-needs">{s.characters.map((c) => <li key={c}><Ref icon={<FileArt type="character" size={16} />}>{character(c).name}</Ref><Icon name="arrow-right" size={12} />{playedBy(c).map((p) => <PersonRef key={p.id} p={p} />)}</li>)}</ul>
          </div>
          <div className="tm-block"><span className="tm-label">Extras</span>
            <ul className="tm-needs"><li><Ref icon={<FileArt type="extra" size={16} />} says="6 people">PILGRIMS</Ref><Icon name="arrow-right" size={12} /><PersonRef p={person("henrik")} /><span className="tm-quiet">and 5 not named</span></li></ul>
          </div>
        </PropertySection>
      </PropertyList>
    </div>
  );
}
/** An extra of the breakdown: a head count, and the people it may name. */
export function ExtraFile() {
  return (
    <div className="tm-panel">
      <PropertyList>
        <div className="tm-phead"><FileArt type="extra" size={40} /><span><strong>PILGRIMS</strong><br /><span className="tm-quiet">Extra</span></span></div>
        <PropertySection title="Cast" icon={TEAM}>
          <PropertyRow label="Head count" value={6} numeric />
          <div className="tm-block"><span className="tm-label">People</span>
            <span className="tm-refs"><PersonRef p={person("henrik")} says="Featured Extra" /><Button size="sm" variant="quiet" icon="plus">Add a person</Button></span>
            <span className="tm-quiet">1 of 6 named.</span>
          </div>
        </PropertySection>
      </PropertyList>
    </div>
  );
}

const MENUS: CommandMenu[] = [
  { id: "file", label: "File", entries: [{ id: "print", label: "Print…", icon: "printer" }] },
  { id: "edit", label: "Edit", entries: [{ id: "add", label: "Add shots", icon: "plus", button: { text: true } }] },
  { id: "view", label: "View", entries: [{ id: "check", label: "Check availability", value: "cast", pick: () => {}, options: [{ value: "cast", label: "Cast" }, { value: "all", label: "Cast and crew" }, { value: "off", label: "Off" }] }] },
];
const PANELS: DockLayout = { right: { tabs: ["people"] } };
/** A shot list with its people: a Cast column, and the panel "People" with who is needed on the day. `warn`: the availability check speaks. */
export const day = ({ warn }: { warn?: boolean } = {}) => function Day() {
  const [layout, setLayout] = useState(PANELS);
  const cast = CHARACTERS.filter((c) => DAY_SHOTS.some((s) => s.characters.includes(c.id)));
  const crew = PEOPLE.filter((p) => groupOf(p) === "crew"), mara = person("mara"), hit = out(mara)!;
  const people = (
    <PropertyList>
      <PropertySection title={`Cast · ${cast.length}`} icon="character">
        <ul className="tm-needed">{cast.map((c) => { const by = playedBy(c.id), shots = DAY_SHOTS.filter((s) => s.characters.includes(c.id)), p = by[0]; return (
          <li key={c.id}>{p ? <Face p={p} /> : <FileArt type="character" size={24} />}
            <span><strong>{p?.name ?? "Nobody yet"}</strong><br /><span className="tm-quiet">{c.name} · {shots.map((s) => s.code).join(", ")}</span></span>
            {!p ? <Badge icon="alert">Not cast</Badge> : warn && out(p) ? <Badge tone="warning" icon="warning">Not available</Badge> : null}
          </li>
        ); })}</ul>
      </PropertySection>
      <PropertySection title="Extras · 6" icon="crowd">
        <ul className="tm-needed"><li><FileArt type="extra" size={24} /><span><strong>PILGRIMS</strong><br /><span className="tm-quiet">6 people · 15A · 1 named</span></span></li></ul>
      </PropertySection>
      <PropertySection title={`Crew · ${crew.length}`} icon={TEAM} defaultOpen={false}>
        <ul className="tm-needed">{crew.map((p) => <li key={p.id}><Face p={p} /><span><strong>{p.name}</strong><br /><span className="tm-quiet">{p.pos}</span></span></li>)}</ul>
      </PropertySection>
    </PropertyList>
  );
  return (
    <Win title="Day 4 · Ruin">
      <AppFrame slate={{ kind: "file", glyph: "list", color: 11 }} name="Day 4 · Ruin" menus={MENUS} toolbar={{ first: ["add"], choice: {}, onChange: () => {} }}
        status={<>{DAY_SHOTS.length} shots · {cast.length} cast, 6 extras, {crew.length} crew{warn && <> · <strong>1 not available</strong></>}</>}
        dock={{ layout, onLayoutChange: setLayout, onReset: () => setLayout(PANELS), zoneSizes: { right: 330 }, panels: [{ id: "people", title: "People", icon: TEAM, body: people }] }}>
        <div className="tm-day">
          <p className="tm-day__head"><strong>{showDate(DAY)}</strong><span className="tm-quiet">Crew call 07:30 · Ruin, upper yard</span></p>
          {warn && <Banner tone="warning" title={`${mara.name} is not available on this day`} action={<Button size="sm">Open {mara.name.split(" ")[0]}</Button>}>Plays ELSA, needed for 14 and 15A. {showPeriod(hit)}: {hit.note}.</Banner>}
          <Table columns={[{ key: "code", label: "ID", mono: true, width: 56 }, { key: "name", label: "Shot" }, { key: "set", label: "Set", width: 190 }, { key: "cast", label: "Cast", width: 150 }, { key: "min", label: "Min", numeric: true, width: 50 }]}
            rows={DAY_SHOTS.map((s) => ({
              id: s.id, code: s.code, name: s.name, set: s.set, min: s.minutes,
              cast: <span className="tm-faces">{s.characters.map((c) => { const p = playedBy(c)[0]; return p ? <span key={c} className={warn && out(p) ? "is-out" : undefined}><Face p={p} size="sm" /></span> : <span key={c} title={`${character(c).name}: nobody yet`}><FileArt type="character" size={20} /></span>; })}{s.extras && <span className="tm-quiet">+{s.extras}</span>}{warn && s.characters.some((c) => playedBy(c).some(out)) && <Icon name="warning" className="tm-warnmark" label="Someone is not available" />}</span>,
            }))} />
        </div>
      </AppFrame>
    </Win>
  );
};
