// The feature gate per account (#748): Flows, Remotes and the hardware are granted to an account in the admin plane.
// Here: the admin's side, what each place offers with and without the grant, and what a member without it sees of a
// project that has Flows on.
import { Badge, Button, Dialog, EnvMarker, FormField, Icon, Segmented, Switch, Table, TextInput } from "@openclapper/design";
import { ME, PEOPLE } from "./data";
import { DeskWindow, PlaceLauncher } from "./Desk";
import { FilesBody } from "./Files";
import { FlowBody } from "./Hardware";
import { Page, Variant } from "./kit";

const GRANT = "Flows and hardware";
/** The admin board's Accounts, with the grant as a column and in the account's dialog. */
export function Admin() {
  return (
    <div className="hm-adm">
      <header><span className="hm-adm__brand"><Icon name="slate" size={20} />OpenClapper admin<EnvMarker env="staging" /></span><Segmented label="Page" value="board" options={[{ value: "board", label: "Board", icon: "grid" }, { value: "monitoring", label: "Monitoring", icon: "histogram" }, { value: "audit", label: "Audit", icon: "history" }]} /></header>
      <section>
        <h2><Icon name="users" />Accounts · {PEOPLE.length}</h2>
        <Table columns={[{ key: "who", label: "Account" }, { key: "status", label: "Status", width: 90 }, { key: "features", label: "Features", width: 200 }, { key: "ws", label: "Workspaces", numeric: true, width: 110 }, { key: "act", label: "", width: 300 }]}
          rows={PEOPLE.map((p) => ({
            id: p.id, who: <span className="hm-name"><strong>{p.name}</strong><span className="hm-quiet">{p.email}</span></span>, status: "Active", ws: p.id === "priya" ? 1 : 2,
            features: p.id === "ida" ? <Badge icon="extension">{GRANT}</Badge> : <span className="hm-quiet">None</span>,
            act: <span className="hm-adm__act"><Button size="sm" variant="quiet" icon="edit">Edit</Button><Button size="sm" variant="quiet" icon="lock">Password</Button><Button size="sm" variant="quiet" icon="ban">Block</Button></span>,
          }))} />
      </section>
      <Dialog title={`Edit ${ME.email}`} onClose={() => {}} footer={<><Button>Cancel</Button><Button variant="primary" icon="check">Save</Button></>}>
        <div className="hm-adm__dialog">
          <FormField label="Email"><TextInput value={ME.email} /></FormField>
          <FormField label="Name"><TextInput value={ME.name} /></FormField>
          <FormField label="Features" hint="They can switch on Hardware and Flows in projects they make, and see lights, cameras and remotes in their Home. Accounts without it see none of this, also in those projects.">
            <Switch checked onChange={() => {}}>{GRANT}</Switch>
          </FormField>
        </div>
      </Dialog>
    </div>
  );
}
/** One grant or three. */
export function Grants() {
  return (
    <Page>
      <div className="hm-variants" style={{ gridTemplateColumns: "1fr 1fr" }}>
        <Variant pick title="One grant" says="Flows needs Hardware, and remotes are part of Hardware: the three come and go together. One switch cannot be set to something that does not work.">
          <Switch checked onChange={() => {}}>{GRANT}</Switch>
        </Variant>
        <Variant title="Three grants" says="Remotes without Flows, or hardware without remotes, for a tester who should see only part. The admin must know that Flows alone does nothing.">
          <div className="hm-stack"><Switch checked onChange={() => {}}>Hardware</Switch><Switch checked onChange={() => {}}>Remotes</Switch><Switch checked onChange={() => {}}>Flows</Switch></div>
        </Variant>
      </div>
      <h4>Where the grant is asked</h4>
      <table>
        <thead><tr><th /><th>With the grant</th><th>Without</th></tr></thead>
        <tbody>
          <tr><th>Home</th><td>Remotes; Devices lists lights, cameras and batteries too and pairs them</td><td>Devices lists phones and tablets. No Remotes</td></tr>
          <tr><th>A project's Settings › Extensions</th><td>The page, with Hardware and Flows. Whoever made the project switches them</td><td>No such page</td></tr>
          <tr><th>A project with Flows on</th><td>The Flows app, the folder Flows and its files, lights on compositions, Remotes and the hardware from Home</td><td>None of these. Everything else of the project as always</td></tr>
          <tr><th>The phone and tablet</th><td>Flows, Hardware and Remotes can be tabs</td><td>They are not offered as tabs</td></tr>
        </tbody>
      </table>
      <p>Taking the grant away deletes nothing: flows, remotes and paired lights are kept and show again with it, as with an extension that is switched off.</p>
    </Page>
  );
}

/** What each place offers, with and without the grant. */
export function Offers() {
  const one = (title: string, place: "home" | "project", grant: boolean) => <div><h4>{title}</h4><PlaceLauncher place={place} grant={grant} flows className="hm-static" /></div>;
  return (
    <Page>
      <div className="hm-offers">
        {one("Home · with the grant", "home", true)}{one("Home · without", "home", false)}
        {one("A project with Flows on · with the grant", "project", true)}{one("The same project · a member without", "project", false)}
      </div>
    </Page>
  );
}

/** The same project seen by the granted account and by a member without the grant: the flows are not there for them. */
export function Member() {
  const half = (who: string, grant: boolean) => (
    <div className="hm-fill hm-col">
      <div className="hm-as"><Icon name="user" />Seen as <strong>{who}</strong><Badge icon={grant ? "extension" : "ban"}>{grant ? GRANT : "No grant"}</Badge></div>
      <div className="hm-col__win"><DeskWindow title="Files" at={{ left: 0, top: 0, right: 0, bottom: 0 }}><FilesBody place="project" grant={grant} flows /></DeskWindow></div>
    </div>
  );
  return <div className="hm-halves hm-halves--gap">{half(ME.name, true)}{half("Anna Keller", false)}</div>;
}
/** The other answer: the flows are listed and open to look at. */
export function MemberLooks() {
  return (
    <div className="hm-fill">
      <DeskWindow title="Flows" at={{ left: 0, top: 0, right: 0, bottom: 0 }}><FlowBody lock={<Badge icon="lock">Look only: needs the grant</Badge>} /></DeskWindow>
    </div>
  );
}
