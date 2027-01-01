// The Team app (#743) on the real file browser: the project's people as a list grouped by department, as cards with
// portraits, and as lanes by department. No folders at its side: it is a start screen like the Shot app's.
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { BAR_GAP, Button, EmptyState, FileBrowser, Highlight, SearchInput, Segmented, type BrowserSection, type CommandMenu, type DockLayout } from "@openclapper/design";
import { matchesSearch } from "@openclapper/model";
import { GROUPS_MANY, JOBS, PEOPLE, character, dept, groupOf, person, portrait, type Group } from "./data";
import { Contact, PersonProps } from "./Person";
import { PersonIcon, TEAM, TEAM_COLOR, TeamIcon, Win } from "./kit";

type View = "list" | "cards" | "lanes";
const PANELS: DockLayout = { right: { tabs: ["info"] } };
const role = (id: string) => { const p = person(id); return p.plays?.length ? `${p.pos} · ${p.plays.map((c) => character(c).name).join(", ")}` : p.pos; };

export interface TeamProps { view?: View; group?: "all" | Group; sel?: string[]; none?: boolean; q?: string }
/** The Team app, filling a frame. `none`: a project nobody was added to yet. */
export const team = ({ view: view0 = "list", group: group0 = "all", sel = [], none, q: q0 = "" }: TeamProps = {}) => function Team() {
  const [view, setView] = useState<View>(view0), [group, setGroup] = useState<string>(group0), [q, setQ] = useState(q0), [layout, setLayout] = useState(PANELS);
  const [selected, onSelect] = useState(sel), [cursor, onCursor] = useState<string | null>(sel[0] ?? null), [folded, setFolded] = useState<string[]>([]);
  const all = none ? [] : PEOPLE, shown = all.filter((p) => (group === "all" || groupOf(p) === group) && matchesSearch(q, [p.name, p.pos, dept(p.dept).name]));
  const sections: BrowserSection[] = JOBS.map((d) => ({ id: d.id, head: { label: d.name }, ids: shown.filter((p) => p.dept === d.id).map((p) => p.id), folded: folded.includes(d.id) })).filter((s) => s.ids.length);
  const count = (g: Group) => all.filter((p) => groupOf(p) === g).length;
  const menus: CommandMenu[] = [
    { id: "file", label: "File", entries: [
      { id: "new", label: "New person", icon: "plus", button: { text: true, primary: true } },
      { id: "cast", label: "New people from the characters…", icon: "character" },
      "-", { id: "print", label: "Print the crew list…", icon: "printer", button: { text: "Crew list" } },
    ] },
    { id: "view", label: "View", entries: [
      { id: "view", label: "Shown as", value: view, pick: (v: string) => setView(v as View), options: [{ value: "list", label: "List", icon: "list" }, { value: "cards", label: "Cards", icon: "grid" }, { value: "lanes", label: "Lanes by a property", icon: "columns" }] },
      { id: "group", label: "Group", value: group, pick: setGroup, button: false, options: [{ value: "all", label: "Everyone" }, { value: "crew", label: "Crew" }, { value: "cast", label: "Cast" }, { value: "extra", label: "Extras" }] },
    ] },
  ];
  const lanes = (card: (id: string) => JSX.Element) => (
    <div className="tm-lanes">{sections.map((s) => (
      <section key={s.id} className="tm-lane"><header><strong>{s.head!.label}</strong><span className="tm-quiet">{s.ids.length}</span></header><div className="tm-lane__cards">{s.ids.map(card)}</div></section>
    ))}</div>
  );
  return (
    <Win title="Team">
      <FileBrowser
        frame={{ kind: "window", slate: { kind: "app", glyph: TEAM, color: TEAM_COLOR }, name: "Team", menus, toolbar: { first: ["new", "print", BAR_GAP, "view"], choice: {}, onChange: () => {} },
          search: <span className="tm-tools"><Segmented label="Group" value={group} onChange={setGroup} options={[{ value: "all", label: "Everyone" }, ...(["crew", "cast", "extra"] as const).map((g) => ({ value: g, label: `${GROUPS_MANY[g]} ${count(g)}` }))]} /><SearchInput size="sm" value={q} onChange={setQ} placeholder="Names, positions" style={{ width: 170 }} /></span>,
          dock: { layout, onLayoutChange: setLayout, onReset: () => setLayout(PANELS) }, panels: { inspector: { id: "info" } } }}
        inspector={selected.length === 1 ? <PersonProps key={selected[0]} id={selected[0]} /> : <EmptyState icon={TEAM} title={selected.length ? `${selected.length} people selected` : "Nobody selected"} />}
        status={<>{shown.length} {shown.length === 1 ? "person" : "people"}{!none && <> · {count("crew")} crew, {count("cast")} cast, {count("extra")} extras</>}{selected.length > 0 && <> · <strong>{selected.length} selected</strong></>}</>}
        view={view === "cards" ? "cards" : "list"} sections={sections} onFold={(id) => setFolded((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]))}
        other={view === "lanes" && sections.length ? lanes : undefined}
        empty={none
          ? <EmptyState icon={TEAM} title="Nobody in the team yet" action={<Button variant="primary" icon="plus">New person</Button>}>The crew and the cast of this project, each a file with a position and how to reach them.</EmptyState>
          : <EmptyState icon="search" title="Nobody found" action={<Button onClick={() => { setQ(""); setGroup("all"); }}>Show everyone</Button>}>No name, position or department matches.</EmptyState>}
        list={{ columns: [{ key: "name", label: "Name" }, { key: "pos", label: "Position", width: 190 }, { key: "phone", label: "Phone", width: 136 }, { key: "email", label: "E-mail", width: 200 }, { key: "out", label: "Not available", width: 120 }] }}
        row={(id) => { const p = person(id); return {
          name: <span className="tm-name"><PersonIcon p={p} /><Highlight text={p.name} query={q} /></span>, pos: <Highlight text={role(id)} query={q} />,
          phone: p.phone && <Contact kind="phone" value={p.phone} />, email: p.email && <Contact kind="email" value={p.email} />,
          out: p.blocked?.length ? (p.blocked.length === 1 ? "1 period" : `${p.blocked.length} periods`) : "",
        }; }}
        card={(id) => { const p = person(id); return { name: p.name, query: q, meta: role(id), className: "tm-card", ...(p.hue === undefined ? { art: <TeamIcon kind="file" size={48} /> } : { picture: true, art: <img className="tm-cardpic" src={portrait(p.hue)} alt="" />, badge: <TeamIcon kind="file" size={20} /> }) }; }}
        selected={selected} onSelect={onSelect} cursor={cursor} onCursor={onCursor} onOpen={() => {}} />
    </Win>
  );
};

/** The default folder "Team" as Files lists it among the others. */
export const FolderRow = () => <span className="tm-name"><TeamIcon kind="folder" size={20} />Team</span>;
