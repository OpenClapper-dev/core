// Settings by scope (#748): today four scopes stand in one window opened inside a project. After: a project's Settings
// has the project's pages and a way to one's own; Home's has You, the workspaces and all projects. And access per
// project: a project's Members page beside its workspace's.
import type { ComponentChildren } from "preact";
import { AppFrame, Avatar, Badge, Button, FormField, Icon, Segmented, Select, SettingsGroup, SettingsLayout, Switch, Table, TextInput, type IconName } from "@openclapper/design";
import { ME, PEOPLE, PROJECTS, ROLE, ROLE_SAYS, WORKSPACE, type Person, type Role } from "./data";
import { Desk, DeskWindow } from "./Desk";
import { FromHome, Later, Page, useGlyph } from "./kit";

type Item = { id: string; label: string; icon: IconName };
type Sections = { label?: string; items: Item[] }[];
const YOU: Item[] = [{ id: "appearance", label: "Appearance", icon: "palette" }, { id: "taskbar", label: "Taskbar", icon: "taskbar" }, { id: "account", label: "Account", icon: "user" }, { id: "shortcuts", label: "Shortcuts", icon: "keyboard" }, { id: "about", label: "About", icon: "info" }];
const WS: Item[] = [{ id: "workspaces", label: "All workspaces", icon: "users" }, { id: "ws-n", label: WORKSPACE, icon: "users" }, { id: "ws-me", label: ME.name, icon: "user" }];
const PROJECT = (members: boolean, ext: boolean): Item[] => [{ id: "general", label: "General", icon: "reel" }, ...(members ? [{ id: "members", label: "Members", icon: "users" as const }] : []), { id: "properties", label: "Properties", icon: "tag" }, { id: "naming", label: "Naming patterns", icon: "edit" }, ...(ext ? [{ id: "extensions", label: "Extensions", icon: "extension" as const }] : []), { id: "customizations", label: "Customizations", icon: "sliders" }];
const TODAY: Sections = [{ label: "You", items: YOU }, { label: "Workspaces", items: WS }, { label: "This project", items: PROJECT(false, true) }, { label: "All projects", items: [{ id: "projects", label: "Projects", icon: "files" }] }];
const inProject = (ext: boolean, home: IconName): Sections => [{ label: "Ruinenlust", items: PROJECT(true, ext) }, { label: "Yours", items: [{ id: "yours", label: "Your settings", icon: home }] }];
const IN_HOME: Sections = [{ label: "You", items: YOU }, { label: "Workspaces", items: WS }, { label: "Projects", items: [{ id: "projects", label: "All projects", icon: "files" }] }];

/** A Settings window's inside: the real layout with the pages a scope has. */
function Settings({ name, sections, value, title, wide, chip, children }: { name: string; sections: Sections; value: string; title: string; wide?: boolean; chip?: boolean; children: ComponentChildren }) {
  return (
    <AppFrame slate={{ kind: "app", glyph: "settings", color: 0 }} name={name} lock={chip ? <FromHome /> : undefined} menus={[{ id: "view", label: "View", entries: [] }]}>
      <SettingsLayout sections={sections} value={value} title={title} wide={wide} onChange={() => {}}>{children}</SettingsLayout>
    </AppFrame>
  );
}
const Filled = ({ title, children }: { title: string; children: ComponentChildren }) => <div className="hm-fill"><DeskWindow title={title} at={{ left: 0, top: 0, right: 0, bottom: 0 }}>{children}</DeskWindow></div>;
const Appearance = () => (
  <>
    <SettingsGroup title="Theme"><FormField label="Colours"><span><Segmented label="Theme" value="light" options={[{ value: "auto", label: "As the system", icon: "desktop" }, { value: "light", label: "Light", icon: "sun" }, { value: "dark", label: "Dark", icon: "moon" }]} /></span></FormField></SettingsGroup>
    <SettingsGroup title="Desktop"><Switch checked onChange={() => {}}>Recycle bin on the desktop</Switch></SettingsGroup>
  </>
);
const General = () => (
  <SettingsGroup title="The project">
    <FormField label="Name"><TextInput value="Ruinenlust" /></FormField>
    <FormField label="Workspace"><span className="hm-name"><Icon name="users" />{WORKSPACE}</span></FormField>
  </SettingsGroup>
);

/** Today: four scopes in one window, opened from inside a project. */
export function Before() { return <Filled title="Settings"><Settings name="Settings · Appearance" sections={TODAY} value="appearance" title="Appearance"><Appearance /></Settings></Filled>; }
/** In a project: the project's pages, and the way to one's own. */
export function InProject() {
  const { home } = useGlyph();
  return <Filled title="Settings"><Settings name="Settings · Ruinenlust" sections={inProject(true, home)} value="general" title="Ruinenlust"><General /></Settings></Filled>;
}
/** In Home: You, the workspaces, and what "All projects" held. */
export function InHome() {
  return (
    <Filled title="Settings">
      <Settings name="Settings · All projects" sections={IN_HOME} value="projects" title="All projects" wide>
        <div className="hm-widepage"><div className="hm-bar"><Button variant="primary" icon="plus">New project</Button></div>
        <Table columns={[{ key: "name", label: "Project" }, { key: "ws", label: "Workspace", width: 170 }, { key: "role", label: "Your role", width: 110 }, { key: "files", label: "Files", numeric: true, width: 70 }, { key: "go", label: "", width: 90 }]}
          rows={PROJECTS.map((p) => ({ id: p.id, name: <span className="hm-name"><Icon name="reel" />{p.name}</span>, ws: p.ws, role: "Owner", files: p.files, go: <Button size="sm" variant="quiet">Open</Button> }))} /></div>
      </Settings>
    </Filled>
  );
}
/** "Your settings" from a project: Home's Settings as a window of the project's desktop, marked as the account's. */
export function Yours() {
  return (
    <Desk place="project" grant flows wins={[{ id: "s", title: "Settings", app: "settings" }, { id: "y", title: "Your settings", app: "settings", file: "settings", active: true }]}>
      <DeskWindow title="Settings" focused={false} at={{ left: 24, top: 20, width: 640, height: 420 }}><SettingsIn /></DeskWindow>
      <DeskWindow title="Your settings" at={{ left: 300, top: 110, right: 24, bottom: 20 }}><Settings name="Your settings · Appearance" chip sections={IN_HOME} value="appearance" title="Appearance"><Appearance /></Settings></DeskWindow>
    </Desk>
  );
}
function SettingsIn() { const { home } = useGlyph(); return <Settings name="Settings · Ruinenlust" sections={inProject(true, home)} value="yours" title="Ruinenlust"><General /></Settings>; }

/** The project's Extensions page: for the granted account that made the project, for a granted account that did not, and for anybody else (no page). */
export const extensions = (as: "creator" | "granted" | "other") => function Extensions() {
  const { home } = useGlyph();
  if (as === "other") return <Filled title="Settings"><Settings name="Settings · Ruinenlust" sections={inProject(false, home)} value="general" title="Ruinenlust"><General /></Settings></Filled>;
  const off = as === "granted";
  return (
    <Filled title="Settings">
      <Settings name="Settings · Extensions" sections={inProject(true, home)} value="extensions" title="Extensions">
        {off && <p className="hm-says"><Icon name="lock" />Ida Marek made this project and switches these.</p>}
        <SettingsGroup>
          <div className="hm-ext"><span><strong>Hardware</strong><br /><span className="hm-quiet">Lights, cameras and batteries as devices; remotes; the phone as proxy.</span></span><Switch checked disabled={off} onChange={() => {}} aria-label="Hardware" /></div>
          <div className="hm-ext"><span><strong>Flows</strong> <Badge>Needs Hardware</Badge><br /><span className="hm-quiet">Timed programmes for lights and cameras. Members without the grant do not see them.</span></span><Switch checked disabled={off} onChange={() => {}} aria-label="Flows" /></div>
        </SettingsGroup>
      </Settings>
    </Filled>
  );
};

/* ---- Access per project ---- */
const inWs = (p: Person) => p.ws !== undefined;
const roleHere = (p: Person): Role | "none" => p.here ?? p.ws!;
const optionsFor = (p: Person) => [
  ...(inWs(p) ? [{ value: "ws", label: `As in ${WORKSPACE} · ${ROLE[p.ws!]}` }] : []),
  ...(Object.keys(ROLE_SAYS) as (keyof typeof ROLE_SAYS)[]).map((r) => ({ value: r, label: ROLE_SAYS[r] })),
  ...(inWs(p) ? [{ value: "none", label: "No access to this project" }] : []),
];
const Who = ({ p }: { p: Person }) => <span className="hm-who"><Avatar name={p.name} size="sm" /><span><strong>{p.name}</strong>{p.id === "ida" && <span className="hm-quiet"> (you)</span>}<br /><span className="hm-quiet">{p.email}</span></span></span>;
function MemberRow({ p }: { p: Person }) {
  const fixed = p.ws === "owner" || p.ws === "admin";
  return (
    <div className="hm-member">
      <Who p={p} />
      <span className="hm-member__how">{p.here === undefined ? null : p.here === "none" ? null : inWs(p) ? <Badge icon={ROLE[p.here] === "Viewer" ? "arrow-down" : "arrow-up"}>{p.ws === "viewer" ? "Raised" : "Narrowed"} here</Badge> : <Badge icon="reel">This project only</Badge>}</span>
      {fixed ? <span className="hm-member__fixed">{ROLE[p.ws!]} of {WORKSPACE}</span> : <Select size="sm" aria-label={`Role of ${p.name} in this project`} style={{ width: 250 }} value={p.here ?? "ws"} options={optionsFor(p)} />}
      {!inWs(p) ? <Button size="sm" variant="quiet" icon="close" label={`Remove ${p.name} from this project`} /> : <span className="hm-member__gap" />}
    </div>
  );
}
/** A project's Members page: everyone of its workspace with the role they have here, and who was added to this project alone. */
export function ProjectMembers() {
  const { home } = useGlyph();
  const group = (title: string, list: Person[]) => list.length > 0 && <SettingsGroup title={`${title} · ${list.length}`}>{list.map((p) => <MemberRow key={p.id} p={p} />)}</SettingsGroup>;
  return (
    <Filled title="Settings">
      <Settings name="Settings · Members" sections={inProject(true, home)} value="members" title="Members" wide><div className="hm-widepage">
        <p className="hm-says"><Icon name="users" />Everyone of {WORKSPACE} reaches this project with their role there. Here a role is narrowed or raised for this project alone, and someone from outside is added to it.</p>
        {group(`From ${WORKSPACE}`, PEOPLE.filter((p) => inWs(p) && roleHere(p) !== "none"))}
        {group("This project only", PEOPLE.filter((p) => !inWs(p)))}
        {group("Without access to this project", PEOPLE.filter((p) => roleHere(p) === "none"))}
        <SettingsGroup title="Add someone to this project">
          <div className="hm-add"><TextInput size="sm" type="email" placeholder="Email of an existing account" style={{ flex: "1 1 220px" }} /><Select size="sm" aria-label="Role in this project" value="editor" style={{ width: 250 }} options={optionsFor({ id: "", name: "", email: "", reach: 0 })} /><Button size="sm" icon="plus">Add</Button></div>
          <p className="hm-quiet hm-small">They reach this project and nothing else of {WORKSPACE}.</p>
        </SettingsGroup></div>
      </Settings>
    </Filled>
  );
}
const differs = (p: Person) => (p.here === undefined ? null : p.here === "none" ? "No access to Ruinenlust and 2 more" : `${ROLE[p.here]} in Ruinenlust`);
/** The workspace's Members page beside it: the default role, and where a project says otherwise. */
export function WorkspaceMembers() {
  const members = PEOPLE.filter(inWs), outside = PEOPLE.filter((p) => !inWs(p));
  return (
    <Filled title="Settings">
      <Settings name={`Settings · ${WORKSPACE}`} sections={IN_HOME} value="ws-n" title={WORKSPACE} wide><div className="hm-widepage">
        <p className="hm-says"><Icon name="users" />The people of {WORKSPACE} and their role in every project of it, unless a project says otherwise.</p>
        <SettingsGroup title={`Members · ${members.length}`}>
          {members.map((p) => (
            <div key={p.id} className="hm-member">
              <Who p={p} />
              <span className="hm-member__how">{differs(p) ? <Badge icon="reel">{differs(p)}</Badge> : <span className="hm-quiet">All 5 projects</span>}</span>
              {p.ws === "owner" ? <span className="hm-member__fixed">Owner</span> : <Select size="sm" aria-label={`Role of ${p.name}`} style={{ width: 250 }} value={p.ws!} options={(Object.keys(ROLE_SAYS) as (keyof typeof ROLE_SAYS)[]).map((r) => ({ value: r, label: ROLE_SAYS[r] }))} />}
              {p.ws === "owner" ? <span className="hm-member__gap" /> : <Button size="sm" variant="quiet" icon="close" label={`Remove ${p.name}`} />}
            </div>
          ))}
        </SettingsGroup>
        <SettingsGroup title={`In single projects · ${outside.length}`}>
          {outside.map((p) => <div key={p.id} className="hm-member"><Who p={p} /><span className="hm-member__how"><Badge icon="reel">Ruinenlust · {ROLE[p.here as Role]}</Badge></span><span className="hm-member__fixed">Not a member</span><Button size="sm" variant="quiet">Open the project's members</Button></div>)}
        </SettingsGroup>
        <SettingsGroup title="Add a member">
          <div className="hm-add"><TextInput size="sm" type="email" placeholder="Email of an existing account" style={{ flex: "1 1 220px" }} /><Select size="sm" aria-label="Role for the new member" value="editor" style={{ width: 250 }} options={(Object.keys(ROLE_SAYS) as (keyof typeof ROLE_SAYS)[]).map((r) => ({ value: r, label: ROLE_SAYS[r] }))} /><Button size="sm" icon="plus">Add</Button></div>
        </SettingsGroup></div>
      </Settings>
    </Filled>
  );
}

/** The rules of access in one table, and how the Team list of #743 meets them later. */
export function AccessRules() {
  return (
    <Page>
      <h3>Who reaches a project, and as what</h3>
      <table>
        <thead><tr><th>Someone who is</th><th>Reaches</th><th>As</th><th>Set where</th></tr></thead>
        <tbody>
          <tr><th>Owner or admin of the workspace</th><td>Every project of it</td><td>Owner, admin. Not narrowed by a project: they manage its members</td><td>Workspace › Members</td></tr>
          <tr><th>Editor or viewer of the workspace</th><td>Every project of it, unless a project says “No access”</td><td>Their role there, or the one a project gives them</td><td>Workspace › Members; a project's Members for that project</td></tr>
          <tr><th>Added to one project</th><td>That project only</td><td>Viewer, editor or admin of that project</td><td>The project's Members</td></tr>
          <tr><th>Anybody else</th><td>Nothing: the project answers as if it did not exist</td><td /><td /></tr>
        </tbody>
      </table>
      <h4>Words</h4>
      <p>The four roles of today, with the words of today: <strong>Viewer · looks only</strong>, <strong>Editor · changes content</strong>, <strong>Admin · also manages members</strong>, <strong>Owner</strong> (of a workspace; a project has none of its own). A project's admin manages that project's editors and viewers. <strong>Remove</strong> takes someone out of a project or a workspace; “No access to this project” is a role one can set back.</p>
      <h4>With the Team list <Later>Later, #743</Later></h4>
      <div className="hm-team">
        <span className="hm-who"><Avatar name="Anna Keller" size="sm" /><span><strong>Anna Keller</strong><br /><span className="hm-quiet">Gaffer · Lighting</span></span></span>
        <span className="hm-quiet">anna@nordlicht.example</span>
        <Badge icon="user">Has an account</Badge>
        <Button size="sm" icon="lock">Give Anna access…</Button>
      </div>
      <p>A team member with an account gets access from the Team list: the button opens the same role choice and writes the same entry as the Members page. Someone without an account stays a contact.</p>
    </Page>
  );
}
