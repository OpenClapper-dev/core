// A person (#743): the file's window and its Properties panel. Group, Department and Position are three choices, each
// depending on the one before (`dependsOn`); phone and e-mail are field types of their own; Plays refers to characters.
import { useState } from "preact/hooks";
import { AppFrame, Avatar, Badge, Button, FileCard, FileGrid, Link, PropertyList, PropertyRow, PropertySection, Select, TextInput, type CommandMenu, type DockLayout } from "@openclapper/design";
import { GROUPS, JOBS, character, dept, groupOf, person, portrait, type Group } from "./data";
import { PeriodsRead, Strip } from "./Periods";
import { CALL, FileArt, MAILTO, Ref, TEAM, TEAM_COLOR, TeamIcon, Win } from "./kit";

const tel = (n: string) => `tel:${n.replace(/\s/g, "")}`;
/** A phone number or an address as the Studio shows it: a link the system opens with what it has for it. */
export const Contact = ({ kind, value }: { kind: "phone" | "email"; value: string }) => <Link href={kind === "phone" ? tel(value) : `mailto:${value}`}>{value}</Link>;
/** The same while it can be edited: the field, and the button that calls or writes. */
function ContactField({ kind, value, label }: { kind: "phone" | "email"; value: string; label: string }) {
  const [v, setV] = useState(value);
  return <span className="tm-contact"><TextInput size="sm" type={kind === "phone" ? "tel" : "email"} aria-label={label} value={v} onCommit={setV} /><Button size="sm" variant="quiet" icon={kind === "phone" ? CALL : MAILTO} label={kind === "phone" ? `Call ${v}` : `Write to ${v}`} title={kind === "phone" ? "Call" : "Write an e-mail"} /></span>;
}

/** The Properties of a person. `edit`: with the controls; else as it reads. */
export function PersonProps({ id, edit = true, head = true }: { id: string; edit?: boolean; head?: boolean }) {
  const p = person(id);
  const [group, setGroup] = useState<Group>(groupOf(p)), [d, setD] = useState(p.dept), [pos, setPos] = useState(p.pos);
  const depts = JOBS.filter((x) => x.group === group);
  const pickGroup = (g: string) => { const first = JOBS.find((x) => x.group === g)!; setGroup(g as Group); setD(first.id); setPos(first.positions[0]); };
  const pickDept = (v: string) => { setD(v); setPos(dept(v).positions[0]); };
  return (
    <PropertyList>
      {head && <div className="tm-phead">
        {p.hue === undefined ? <TeamIcon kind="file" size={56} /> : <img className="tm-phead__pic" src={portrait(p.hue)} alt="" />}
        <span><strong>{p.name}</strong><br /><span className="tm-quiet">{pos} · {dept(d).name}</span></span>
      </div>}
      <PropertySection title="Team" icon={TEAM}>
        {edit ? <>
          <PropertyRow label="Group"><Select size="sm" aria-label="Group" value={group} onChange={pickGroup} options={(Object.keys(GROUPS) as Group[]).map((g) => ({ value: g, label: GROUPS[g] }))} /></PropertyRow>
          <PropertyRow label="Department"><Select size="sm" aria-label="Department" value={d} onChange={pickDept} options={depts.map((x) => ({ value: x.id, label: x.name }))} /></PropertyRow>
          <PropertyRow label="Position"><Select size="sm" aria-label="Position" value={pos} onChange={setPos} options={dept(d).positions.map((x) => ({ value: x, label: x }))} /></PropertyRow>
        </> : <>
          <PropertyRow label="Group" value={GROUPS[group]} /><PropertyRow label="Department" value={dept(d).name} /><PropertyRow label="Position" value={pos} />
        </>}
      </PropertySection>
      <PropertySection title="Contact" icon={CALL}>
        {p.phone && <PropertyRow label="Phone">{edit ? <ContactField kind="phone" value={p.phone} label="Phone" /> : <Contact kind="phone" value={p.phone} />}</PropertyRow>}
        {p.email && <PropertyRow label="E-mail">{edit ? <ContactField kind="email" value={p.email} label="E-mail" /> : <Contact kind="email" value={p.email} />}</PropertyRow>}
        {p.agency && <PropertyRow label="Agency">{edit ? <TextInput size="sm" aria-label="Agency" value={p.agency} /> : p.agency}</PropertyRow>}
        {p.agent && <PropertyRow label="Agency's phone">{edit ? <ContactField kind="phone" value={p.agent} label="Agency's phone" /> : <Contact kind="phone" value={p.agent} />}</PropertyRow>}
      </PropertySection>
      {group !== "crew" && <PropertySection title="Cast" icon="character">
        <div className="tm-block"><span className="tm-label">Plays</span>
          <span className="tm-refs">
            {(p.plays ?? []).map((c) => <Ref key={c} icon={<FileArt type="character" size={16} />} says={`${character(c).scenes} scenes`} onRemove={edit}>{character(c).name}</Ref>)}
            {!p.plays?.length && !edit && <span className="tm-quiet">Nobody yet</span>}
            {edit && <Button size="sm" variant="quiet" icon="plus">Add a character</Button>}
          </span>
        </div>
      </PropertySection>}
      <PropertySection title="Availability" icon="calendar">
        <div className="tm-block"><span className="tm-label">Not available</span><PeriodsRead value={p.blocked ?? []} />{edit && <span><Button size="sm" variant="quiet" icon="edit">Edit the periods</Button></span>}</div>
        {!!p.blocked?.length && <div className="tm-block"><Strip value={p.blocked} from="2027-03-15" weeks={3} /></div>}
      </PropertySection>
      <PropertySection title="Account" icon="user">
        {p.account ? <div className="tm-block">
          <span className="tm-account"><Avatar name={p.name} size="sm" /><span><strong>{p.name}</strong><br /><span className="tm-quiet">{p.account}</span></span><Badge icon="link">Linked</Badge></span>
          <span className="tm-quiet">The link grants nothing. Access is set in <Link href="#" onClick={(e: Event) => e.preventDefault()}>Settings › Members</Link>.</span>
        </div> : <div className="tm-block"><span className="tm-quiet">Not linked to an account.</span>{edit && <span><Button size="sm" variant="quiet" icon="link">Link to an account…</Button></span>}</div>}
      </PropertySection>
    </PropertyList>
  );
}

const MENUS: CommandMenu[] = [
  { id: "file", label: "File", entries: [{ id: "rename", label: "Rename", icon: "edit" }, { id: "copy", label: "Copy to a project…", icon: "copy" }, "-", { id: "print", label: "Print the crew list…", icon: "printer" }] },
  { id: "edit", label: "Edit", entries: [{ id: "add", label: "Add photos…", icon: "plus", button: { text: "Add photos" } }] },
  { id: "view", label: "View", entries: [] },
];
const PANELS: DockLayout = { right: { tabs: ["info"] } };
/** A person's own window: what the file holds in the middle (its photos; the first is the portrait), Properties beside it. */
export const personWindow = (id: string) => function PersonWindow() {
  const p = person(id), [layout, setLayout] = useState(PANELS);
  const photos = p.hue === undefined ? [] : [["Portrait", p.hue], ["Costume fitting, coat", p.hue + 24], ["Costume fitting, dress", p.hue - 24], ["Make-up test", p.hue + 50]] as [string, number][];
  return (
    <Win title={p.name}>
      <AppFrame slate={{ kind: "file", glyph: TEAM, color: TEAM_COLOR }} name={p.name} menus={MENUS} toolbar={{ first: ["add"], choice: {}, onChange: () => {} }}
        status={<>{photos.length} photos</>}
        dock={{ layout, onLayoutChange: setLayout, onReset: () => setLayout(PANELS), zoneSizes: { right: 380 }, panels: [{ id: "info", title: "Properties", icon: "info", body: <PersonProps id={id} /> }] }}>
        <div className="tm-content">
          <h4>Content</h4>
          <FileGrid>{photos.map(([name, hue], i) => <FileCard key={name} name={name} meta={i === 0 ? "Portrait" : "Photo"} picture art={<img src={portrait(hue)} alt="" />} selected={i === 0} />)}</FileGrid>
        </div>
      </AppFrame>
    </Win>
  );
};

/** A crew member's Properties alone, as they read for a viewer. */
export const reading = (id: string) => function Reading() { return <div className="tm-panel"><PersonProps id={id} edit={false} /></div>; };
