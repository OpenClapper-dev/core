// The phone and the tablet (#743): Team as a tab, a contact list by department with a call button in every row, and a
// person's page with Call and E-mail. Drawn only: the buttons do nothing here.
import { Fragment, type ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { BottomTabs, EmptyState, HeaderAction, Icon, List, ListRow, Screen, ScreenHeader, SearchInput, Segmented, TouchButton, type IconName } from "@openclapper/design";
import { matchesSearch } from "@openclapper/model";
import { GROUPS_MANY, JOBS, PEOPLE, character, dept, groupOf, person, portrait, type Person } from "./data";
import { showPeriod } from "./Periods";
import { CALL, MAILTO, TEAM } from "./kit";

const TABS: { id: string; label: string; icon: IconName }[] = [{ id: "camera", label: "Camera", icon: "camera" }, { id: "files", label: "Files", icon: "folder" }, { id: "list", label: "Shot list", icon: "list" }, { id: "team", label: "Team", icon: TEAM }, { id: "settings", label: "Settings", icon: "settings" }];
const tabs = (side?: boolean) => <BottomTabs value="team" tabs={TABS} side={side} />;
/** A face on the phone: the portrait, or the glyph on a round ground (the phone draws no slates). */
const Pic = ({ p, size }: { p: Person; size: number }) => (p.hue === undefined ? <span className="tm-m-pic tm-m-pic--none" style={{ width: size, height: size }}><Icon name={TEAM} size={Math.round(size * 0.55)} /></span> : <img className="tm-m-pic" style={{ width: size, height: size }} src={portrait(p.hue)} alt="" />);
const roleOf = (p: Person) => (p.plays?.length ? p.plays.map((c) => character(c).name).join(", ") : p.pos);

/** The list: a search, the group filter, departments as headings, and a call button in every row. */
function People({ none, selected }: { none?: boolean; selected?: string }) {
  const [q, setQ] = useState(""), [group, setGroup] = useState("all");
  const shown = (none ? [] : PEOPLE).filter((p) => (group === "all" || groupOf(p) === group) && matchesSearch(q, [p.name, p.pos, dept(p.dept).name]));
  if (none) return <EmptyState icon={TEAM} title="Nobody in the team yet" action={<TouchButton variant="primary" icon="plus">New person</TouchButton>}>The crew and the cast of this project, to call and to write to.</EmptyState>;
  return (
    <>
      <div className="tm-m-tools">
        <SearchInput size="lg" value={q} onChange={setQ} placeholder="Names, positions" />
        <Segmented label="Group" value={group} onChange={setGroup} options={[{ value: "all", label: "Everyone" }, ...(["crew", "cast", "extra"] as const).map((g) => ({ value: g, label: GROUPS_MANY[g] }))]} />
      </div>
      <List>
        {JOBS.map((d) => { const list = shown.filter((p) => p.dept === d.id); return list.length > 0 && <Fragment key={d.id}>
          <li className="tm-m-label">{d.name}</li>
          {list.map((p) => <ListRow key={p.id} size="touch" selected={p.id === selected} className="tm-m-row" leading={<Pic p={p} size={40} />} trailing={<button type="button" className="oc-m-btn" aria-label={`Call ${p.name}`}><Icon name={CALL} size={24} /></button>}><span className="tm-m-who">{p.name}<br /><span className="tm-quiet">{roleOf(p)}</span></span></ListRow>)}
        </Fragment>; })}
      </List>
    </>
  );
}
/** A line of a person's page: what it is and its value, with what a tap does at the end. */
const Fact = ({ label, icon, children }: { label: string; icon?: IconName; children: ComponentChildren }) => <li className="tm-m-fact"><span><span className="tm-quiet">{label}</span><br />{children}</span>{icon && <Icon name={icon} size={24} />}</li>;
/** A person's page: the portrait, Call and E-mail, then the properties. */
function PersonPage({ id }: { id: string }) {
  const p = person(id);
  return (
    <div className="tm-m-person">
      <div className="tm-m-hero"><Pic p={p} size={112} /><strong>{p.name}</strong><span className="tm-quiet">{p.pos} · {dept(p.dept).name}</span></div>
      <div className="tm-m-actions"><TouchButton variant="primary" icon={CALL} block>Call</TouchButton><TouchButton icon={MAILTO} block>E-mail</TouchButton></div>
      <ul className="tm-m-facts">
        {p.phone && <Fact label="Phone" icon={CALL}>{p.phone}</Fact>}
        {p.email && <Fact label="E-mail" icon={MAILTO}>{p.email}</Fact>}
        {p.agency && <Fact label="Agency" icon={p.agent ? CALL : undefined}>{p.agency}{p.agent && <><br />{p.agent}</>}</Fact>}
        {!!p.plays?.length && <Fact label="Plays" icon="chevron-right">{p.plays.map((c) => character(c).name).join(", ")}</Fact>}
        {!!p.blocked?.length && <Fact label="Not available">{p.blocked.map((x, i) => <span key={i}>{showPeriod(x)}{x.note && <span className="tm-quiet"> · {x.note}</span>}<br /></span>)}</Fact>}
      </ul>
    </div>
  );
}

/** The Team tab on the phone. */
export const list = ({ none }: { none?: boolean } = {}) => function TeamTab() {
  return <Screen header={<ScreenHeader title="Team" subtitle="Ruinenlust" actions={<HeaderAction icon="plus" label="New person" />} />} footer={tabs()}><People none={none} /></Screen>;
};
/** A person, one step in. */
export const sheet = (id: string) => function PersonScreen() {
  return <Screen header={<ScreenHeader title={person(id).name} subtitle="Person" onBack={() => {}} actions={<HeaderAction icon="edit" label="Edit" />} />} footer={tabs()}><PersonPage id={id} /></Screen>;
};
/** The tablet: the list and the person side by side, the tabs at the side. */
export function Tablet() {
  return (
    <div className="tm-m-tablet">
      {tabs(true)}
      <Screen className="tm-m-tablet__list" header={<ScreenHeader title="Team" subtitle="Ruinenlust" actions={<HeaderAction icon="plus" label="New person" />} />}><People selected="mara" /></Screen>
      <Screen header={<ScreenHeader title="Mara Lindqvist" subtitle="Person" actions={<HeaderAction icon="edit" label="Edit" />} />}><PersonPage id="mara" /></Screen>
    </div>
  );
}
