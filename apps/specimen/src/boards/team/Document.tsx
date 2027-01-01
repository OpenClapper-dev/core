// The crew list as a document (#743, German "Stabliste"): what File › Print the crew list… shows before it prints or
// saves a PDF. The options at the left are what is configurable; the pages follow them.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { Button, Checkbox, FormField, Segmented, Select, SettingsGroup, TextInput } from "@openclapper/design";
import { showDate } from "@openclapper/model";
import { JOBS, PEOPLE, character, groupOf, type Group, type Person } from "./data";
import { Face } from "./kit";

type Col = "pos" | "name" | "phone" | "email" | "agency";
const COLS: Record<Col, string> = { pos: "Position", name: "Name", phone: "Phone", email: "E-mail", agency: "Agency" };
interface Options { groups: Group[]; cols: Col[]; faces: boolean; title: string }
const START: Options = { groups: ["crew", "cast"], cols: ["pos", "name", "phone", "email"], faces: false, title: "Crew list" };

const cell = (p: Person, c: Col, faces: boolean) => (c === "name" ? <span className="tm-doc__name">{faces && <Face p={p} size="sm" />}{p.name}</span> : c === "pos" ? p.pos : c === "agency" ? p.agency ?? "" : p[c] ?? "");
/** One page, always on paper: white in both themes, as it prints. */
function Sheet({ o, page, of, children }: { o: Options; page: number; of: number; children: ComponentChildren }) {
  return (
    <article className="tm-doc" data-theme="light">
      <header><span><strong>Ruinenlust</strong><br />{o.title}</span><span>Nordlicht Film<br />As of {showDate("2027-03-10")}</span></header>
      {children}
      <footer><span>Confidential: for the team of this production only.</span><span>Page {page} of {of}</span></footer>
    </article>
  );
}
/** The crew, department by department. */
function CrewPage({ o, of }: { o: Options; of: number }) {
  const cols = o.cols.filter((c) => c !== "agency");
  return (
    <Sheet o={o} page={1} of={of}>
      <table>
        <thead><tr>{cols.map((c) => <th key={c}>{COLS[c]}</th>)}</tr></thead>
        {JOBS.filter((d) => d.group === "crew").map((d) => { const list = PEOPLE.filter((p) => p.dept === d.id); return list.length > 0 && (
          <tbody key={d.id}><tr className="tm-doc__dept"><th colSpan={cols.length}>{d.name}</th></tr>{list.map((p) => <tr key={p.id}>{cols.map((c) => <td key={c}>{cell(p, c, o.faces)}</td>)}</tr>)}</tbody>
        ); })}
      </table>
    </Sheet>
  );
}
/** The cast with its roles, and the extras when they are asked for. */
function CastPage({ o, page, of }: { o: Options; page: number; of: number }) {
  const rows = (g: Group) => PEOPLE.filter((p) => groupOf(p) === g).map((p) => (
    <tr key={p.id}><td>{p.plays?.map((c) => character(c).name).join(", ") || p.pos}</td><td>{cell(p, "name", o.faces)}</td>{o.cols.includes("phone") && <td>{p.phone}</td>}{o.cols.includes("email") && <td>{p.email}</td>}<td>{p.agency}{p.agent && <><br />{p.agent}</>}</td></tr>
  ));
  return (
    <Sheet o={o} page={page} of={of}>
      <table>
        <thead><tr><th>Role</th><th>Name</th>{o.cols.includes("phone") && <th>Phone</th>}{o.cols.includes("email") && <th>E-mail</th>}<th>Agency</th></tr></thead>
        {o.groups.includes("cast") && <tbody><tr className="tm-doc__dept"><th colSpan={5}>Cast</th></tr>{rows("cast")}</tbody>}
        {o.groups.includes("extra") && <tbody><tr className="tm-doc__dept"><th colSpan={5}>Extras</th></tr>{rows("extra")}</tbody>}
      </table>
    </Sheet>
  );
}

/** The print dialog as a page: its options, and the first page as they make it. */
export function Printing() {
  const [o, setO] = useState(START);
  const flip = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
  const crew = o.groups.includes("crew"), more = o.groups.includes("cast") || o.groups.includes("extra"), pages = Number(crew) + Number(more);
  return (
    <div className="tm-print">
      <aside>
        <h3>Print the crew list</h3>
        <SettingsGroup title="Who">
          <Checkbox checked={crew} onChange={() => setO({ ...o, groups: flip(o.groups, "crew") })}>Crew, by department</Checkbox>
          <Checkbox checked={o.groups.includes("cast")} onChange={() => setO({ ...o, groups: flip(o.groups, "cast") })}>Cast, with the roles</Checkbox>
          <Checkbox checked={o.groups.includes("extra")} onChange={() => setO({ ...o, groups: flip(o.groups, "extra") })}>Extras</Checkbox>
        </SettingsGroup>
        <SettingsGroup title="Columns">
          {(Object.keys(COLS) as Col[]).map((c) => <Checkbox key={c} checked={o.cols.includes(c)} disabled={c === "name"} onChange={() => setO({ ...o, cols: (Object.keys(COLS) as Col[]).filter((k) => flip(o.cols, c).includes(k)) })}>{COLS[c]}</Checkbox>)}
          <Checkbox checked={o.faces} onChange={(faces) => setO({ ...o, faces })}>Portraits</Checkbox>
        </SettingsGroup>
        <SettingsGroup title="Page">
          <FormField label="Title"><TextInput value={o.title} onCommit={(title) => setO({ ...o, title })} /></FormField>
          <FormField label="Paper"><span><Segmented label="Paper" value="a4" options={[{ value: "a4", label: "A4" }, { value: "letter", label: "Letter" }]} /></span></FormField>
          <FormField label="Order"><Select value="dept" options={[{ value: "dept", label: "By department" }, { value: "name", label: "By name" }]} /></FormField>
        </SettingsGroup>
        <div className="tm-print__go"><Button variant="primary" icon="printer">Print</Button><Button icon="download">Save as PDF</Button></div>
        <p className="tm-quiet">{pages} {pages === 1 ? "page" : "pages"}. These choices are kept for the project.</p>
      </aside>
      <div className="tm-print__pages">{crew ? <CrewPage o={o} of={pages} /> : more ? <CastPage o={o} page={1} of={pages} /> : <p className="tm-quiet">Nobody to list: select Crew, Cast or Extras.</p>}</div>
    </div>
  );
}
/** The cast list: the second page of the default, here with the extras. */
export function CastSheet() { return <div className="tm-print tm-print--page"><div className="tm-print__pages"><CastPage o={{ ...START, groups: ["crew", "cast", "extra"] }} page={2} of={2} /></div></div>; }
