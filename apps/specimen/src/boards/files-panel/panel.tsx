// The docked Files panel of the board (#574, #568), as decided: the Files browser itself, docked. A folder tree beside
// the list (or folded into the path line where the panel is narrow), a search and a Filter button with ready-made
// filters, saved filters and the rule builder, list or cards, and the selected file large at the bottom. Built from
// the design system's tree, rows, cards, popover and drag utilities; the data and the small rule model are the
// board's own (the Studio's FilterBuilder reaches the store). What it settles becomes the one browser component.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import {
  AppIcon, Badge, Breadcrumb, Button, Chip, EmptyState, FileCard, FileGrid, Highlight, Icon, List, ListRow, Popover, SearchInput, Segmented, Select, SplitView, TextInput, Tree,
  clickSelect, cx, dragKind, dragThing, type TreeNodeData,
} from "@openclapper/design";
import { matchesSearch } from "@openclapper/model";
import { PROJECT } from "../fixtures/project";
import { FILES, FOLDERS, LOOK, PLACE, SET, count, labelOf, namesOf, ownOf, pic, slateOf, type F, type Kind } from "./data";

/** Files dragged out of the panel: their ids, collections already opened to their photos. */
export const PANEL_FILES = dragKind<string[]>("fp-files");

type Field = "type" | "name" | "set" | "belongs" | "changed";
interface Rule { field: Field; op: string; value: string }
interface Group { match: "all" | "any"; rules: Rule[] }
/** The filter in force: a ready-made or saved one by its name, or rules of one's own. */
interface Active { name: string | null; group: Group }
export type Preset = "here" | "set" | "place" | "recent";

/** The state a frame starts in. */
export interface PanelOpts {
  /** The folder tree: beside the list, or folded into the path line (a narrow panel). */
  tree?: "beside" | "folded";
  view?: "list" | "cards";
  sel?: string[];
  query?: string;
  /** The folder shown; none: the project. */
  folder?: string;
  /** Collections opened in the list. */
  open?: string[];
  /** A ready-made filter in force, or two rules of one's own. */
  filter?: Preset | "rules";
  filterOpen?: boolean;
  /** The folded tree, opened from the path line. */
  treeOpen?: boolean;
}

/** What the window tells its panel. */
export interface PanelHost {
  files?: F[];
  /** The types the target takes, and how the panel says so under its list. */
  offer: Kind[];
  offerText: string;
  /** "In this shot": its label and what it holds now. */
  here: { label: string; ids: string[]; emptyTitle: string; emptyText: string };
  /** "In this set", "In this location": only where what is open has them (a shot, not a timeline). */
  chain: boolean;
  /** Where an added file goes, as the buttons say it: "the content", "the timeline". */
  where: string;
  /** How often a file is in the target already. */
  used: (id: string) => number;
  /** The target takes a file more than once (a timeline, a progression); the content takes it once. */
  again: boolean;
  add: (ids: string[]) => void;
  open: (f: F) => void;
}

const img = (f: F) => <img src={pic(f.scene)} alt="" draggable={false} />;
const rule = (field: Field, op: string, value: string): Rule => ({ field, op, value });
const one = (r: Rule): Group => ({ match: "all", rules: [r] });
const SAVED: Active[] = [
  { name: "Night pier, photos", group: { match: "all", rules: [rule("type", "is", "photo"), rule("set", "is", SET)] } },
  { name: "Canvases", group: one(rule("type", "is", "canvas")) },
];

/** The panel's two parts for a `DockPanel`: the row of its own controls and its body. */
export function useFilesPanel(opts: PanelOpts, host: PanelHost): { actions: ComponentChildren; body: ComponentChildren } {
  const all = host.files ?? [...FOLDERS, ...FILES];
  const presets: { id: Preset; label: string; sub?: string; icon: "slate" | "home" | "location" | "history" | "timeline"; group: Group }[] = [
    { id: "here", label: host.here.label, icon: host.chain ? "slate" : "timeline", group: one(rule("belongs", "is", "here")) },
    ...(host.chain ? [
      { id: "set" as const, label: "In this set", sub: SET, icon: "home" as const, group: one(rule("belongs", "is", "set")) },
      { id: "place" as const, label: "In this location", sub: PLACE, icon: "location" as const, group: one(rule("belongs", "is", "place")) },
    ] : []),
    { id: "recent", label: "Recent", sub: "Changed in the last 24 hours", icon: "history", group: one(rule("changed", "within", "24")) },
  ];
  const first = (): Active | null => {
    if (opts.filter === "rules") return { name: null, group: { match: "all", rules: [rule("type", "is", "photo"), rule("belongs", "is", "set")] } };
    const p = presets.find((x) => x.id === opts.filter);
    return p ? { name: p.label, group: p.group } : null;
  };
  const [query, setQuery] = useState(opts.query ?? "");
  const [filter, setFilter] = useState<Active | null>(first);
  const [menu, setMenu] = useState(!!opts.filterOpen);
  const [treeMenu, setTreeMenu] = useState(!!opts.treeOpen);
  const [cur, setCur] = useState<string | null>(opts.folder ?? null);
  const [view, setView] = useState(opts.view ?? "list");
  const [sel, setSel] = useState<string[]>(opts.sel ?? []);
  const [anchor, setAnchor] = useState<string | null>(opts.sel?.[0] ?? null);
  const [open, setOpen] = useState<string[]>(opts.open ?? []);
  const folded = opts.tree === "folded";

  const byId = new Map(all.map((f) => [f.id, f]));
  const kids = (c: F) => all.filter((f) => f.in === c.id);
  const folderOf = (f: F) => (f.in ? byId.get(f.in)?.folder : f.folder) ?? null;
  /** The folders a file lies in, the nearest first. */
  const chain = (f: F) => { const up: string[] = []; for (let d = folderOf(f); d; d = byId.get(d)?.folder ?? null) up.push(d); return up; };
  const below = (f: F, folder: string | null) => !folder || chain(f).includes(folder);
  const offered = all.filter((f) => host.offer.includes(f.type));
  /** A folder is shown while something the target takes lies in it. */
  const folders = all.filter((d) => d.type === "folder" && offered.some((f) => below(f, d.id)));
  /** Collections stand for their photos. */
  const expand = (ids: readonly string[]) => [...new Set(ids.flatMap((id) => { const f = byId.get(id); return !f || f.type === "folder" ? [] : f.type === "collection" ? kids(f).map((k) => k.id) : [id]; }))];
  /** What a press of plus or a drop would put in: everything, or what is not there yet. */
  const fresh = (ids: readonly string[]) => expand(ids).filter((id) => host.again || !host.used(id));
  const usedOf = (f: F) => (f.type === "collection" ? (kids(f).length > 0 && kids(f).every((k) => host.used(k.id)) ? 1 : 0) : host.used(f.id));

  const FIELDS: { id: Field; label: string; ops: [string, string][]; options?: [string, string][] }[] = [
    { id: "type", label: "Type", ops: [["is", "is"], ["is_not", "is not"]], options: host.offer.map((k) => [k, LOOK[k].label]) },
    { id: "name", label: "Name", ops: [["contains", "contains"], ["not_contains", "does not contain"]] },
    { id: "set", label: "Set", ops: [["is", "is"], ["is_not", "is not"]], options: [SET, "Warehouse", "Quay", "Harbour office"].map((s) => [s, s]) },
    { id: "belongs", label: "Belongs to", ops: [["is", "is"], ["is_not", "is not"]], options: [["here", host.here.label.replace(/^In t/, "T")], ...(host.chain ? [["set", `Set: ${SET}`], ["place", `Location: ${PLACE}`]] as [string, string][] : [])] },
    { id: "changed", label: "Changed", ops: [["within", "in the last"]], options: [["24", "24 hours"], ["168", "7 days"]] },
  ];
  const test = (r: Rule, f: F): boolean => {
    const is = r.field === "type" ? f.type === r.value
      : r.field === "name" ? !!r.value && matchesSearch(r.value, namesOf(f))
      : r.field === "set" ? f.set === r.value
      // Follows the chain: a set's files are those of the shots that play there, a location's those of its sets.
      : r.field === "belongs" ? (r.value === "here" ? host.here.ids.includes(f.id) : r.value === "set" ? f.set === SET : f.place === PLACE)
      : f.age <= Number(r.value);
    return r.op === "is_not" || r.op === "not_contains" ? !is : is;
  };
  const passes = (f: F) => !filter || !filter.group.rules.length || (filter.group.match === "all" ? filter.group.rules.every((r) => test(r, f)) : filter.group.rules.some((r) => test(r, f)));

  // A search or a filter looks through everything below the folder, also inside collections; without one the folder shows what lies in it.
  const deep = !!query || !!filter;
  const list: F[] = deep
    ? offered.filter((f) => below(f, cur) && (f.type !== "collection" || (!filter && !!query)) && passes(f) && matchesSearch(query, namesOf(f)))
    : [...folders.filter((d) => (d.folder ?? null) === cur), ...offered.filter((f) => !f.in && (f.folder ?? null) === cur)];
  const flat = list.flatMap((f) => (view === "list" && f.type === "collection" && open.includes(f.id) && !deep ? [f, ...kids(f)] : [f]));
  const order = flat.map((f) => f.id);
  const files = list.filter((f) => f.type !== "folder").length, dirs = list.length - files;

  const go = (folder: string | null) => { setCur(folder); setSel([]); setTreeMenu(false); };
  const click = (f: F, e: MouseEvent) => { setSel(clickSelect(order, sel, anchor, f.id, e)); if (!e.shiftKey) setAnchor(f.id); };
  const enter = (f: F) => (f.type === "folder" ? go(f.id) : host.open(f));
  const drag = (f: F) => (e: PointerEvent) => dragThing(e, () => {
    const ids = sel.includes(f.id) && sel.length > 1 ? sel : [f.id], into = fresh(ids);
    if (!into.length) return null;
    const single = ids.length === 1 ? byId.get(ids[0])! : null;
    if (single && single.type !== "collection") return PANEL_FILES.of(into, { icon: <AppIcon {...slateOf(single)} size={20} />, name: labelOf(single) });
    return PANEL_FILES.of(into, { icon: <AppIcon kind="file" glyph="image" color={4} size={20} />, name: single ? `${count(into.length, "photo")} of ${labelOf(single)}` : count(into.length, "file"), count: into.length });
  });
  const metaOf = (f: F) => (f.type === "collection" ? count(kids(f).length, "photo") : f.type === "canvas" ? `Canvas · ${f.size}` : LOOK[f.type].label);
  const addLabel = (f: F) => (f.type === "collection" ? `Add the ${count(kids(f).length, "photo")} of ${labelOf(f)} to ${host.where}` : `Add ${labelOf(f)} to ${host.where}`);
  const mark = (f: F) => {
    const n = usedOf(f);
    if (!n) return null;
    return host.again
      ? <Badge count title={`${n} × in ${host.where}`}>{n}×</Badge>
      : <span className="fp-used" role="img" aria-label={`In ${host.where}`} title={`In ${host.where}`}><Icon name="check" size={12} /></span>;
  };
  const plus = (f: F) => (f.type === "folder" || (usedOf(f) && !host.again) ? null
    : <Button size="sm" variant="quiet" icon="plus" label={addLabel(f)} title={addLabel(f)} data-nodrag onPointerDown={(e) => e.stopPropagation()} onDblClick={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); host.add(fresh([f.id])); }} />);

  // The Filter menu: ready-made filters, the saved ones, then the rules.
  const group = filter?.group ?? { match: "all" as const, rules: [] };
  const setGroup = (g: Group) => setFilter(g.rules.length ? { name: null, group: g } : null);
  const setRule = (i: number, r: Rule) => setGroup({ ...group, rules: group.rules.map((x, j) => (j === i ? r : x)) });
  const pick = (a: Active) => { setFilter(a); setMenu(false); setSel([]); };
  const builder = (
    <div className="fp-fgroup">
      <div className="fp-fgroup__head">
        <span>Match</span>
        <Segmented label="Match" value={group.match} onChange={(m) => setGroup({ ...group, match: m as "all" | "any" })} options={[{ value: "all", label: "all" }, { value: "any", label: "any" }]} />
        <span>of these rules</span>
      </div>
      {!group.rules.length && <span className="fp-fnote">No rules: every file matches.</span>}
      {group.rules.map((r, i) => {
        const f = FIELDS.find((x) => x.id === r.field)!;
        return (
          <div key={i} className="fp-frule">
            <Select size="sm" aria-label="Field" value={r.field} onChange={(id) => { const nf = FIELDS.find((x) => x.id === id)!; setRule(i, rule(nf.id, nf.ops[0][0], nf.options?.[0][0] ?? "")); }} options={FIELDS.map((x) => ({ value: x.id, label: x.label }))} />
            <Select size="sm" aria-label="Operator" value={r.op} onChange={(op) => setRule(i, { ...r, op })} options={f.ops.map(([value, label]) => ({ value, label }))} />
            {f.options
              ? <Select size="sm" aria-label="Value" value={r.value} onChange={(value) => setRule(i, { ...r, value })} options={f.options.map(([value, label]) => ({ value, label }))} />
              : <TextInput size="sm" aria-label="Value" placeholder="Text" style={{ width: 130 }} value={r.value} onInput={(e) => setRule(i, { ...r, value: e.currentTarget.value })} />}
            <span className="fp-grow" />
            <Button size="sm" variant="quiet" icon="close" label="Delete rule" onClick={() => setGroup({ ...group, rules: group.rules.filter((_, j) => j !== i) })} />
          </div>
        );
      })}
      <div className="fp-fgroup__foot">
        <Button size="sm" icon="plus" onClick={() => setGroup({ ...group, rules: [...group.rules, rule("type", "is", host.offer[0])] })}>Rule</Button>
        <span className="fp-grow" />
        {filter && <Button size="sm" variant="quiet" onClick={() => setFilter(null)}>Clear</Button>}
        {filter && !filter.name && <Button size="sm" variant="quiet" icon="save">Save as a filter</Button>}
        <Button size="sm" variant="quiet" onClick={() => setMenu(false)}>Close</Button>
      </div>
    </div>
  );
  const ready = (a: Active, icon: "slate" | "home" | "location" | "history" | "timeline" | "filter", sub?: string) => (
    <ListRow key={a.name} size="lg" icon={icon} selected={filter?.name === a.name} meta={sub} onClick={() => pick(a)}>{a.name}</ListRow>
  );
  const filterMenu = (
    // Not the design system's Popover: that one closes when a rule's own menu (a Select) is used inside it.
    <div className="fp-fmenu" role="dialog" aria-label="Filter" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setMenu(false); } }}>
      <List>{presets.map((p) => ready({ name: p.label, group: p.group }, p.icon, p.sub))}</List>
      <div className="fp-fmenu__label">Saved filters</div>
      <List>{SAVED.map((s) => ready(s, "filter", count(s.group.rules.length, "rule")))}</List>
      <div className="fp-fmenu__label">Rules</div>
      {builder}
    </div>
  );
  const actions = (
    <>
      <SearchInput size="sm" className="fp-search" placeholder={cur ? `Search in ${byId.get(cur)!.name}` : "Search files"} value={query} onChange={setQuery} />
      <Button size="sm" icon="filter" selected={menu || !!filter} aria-expanded={menu} onClick={() => setMenu(!menu)}>Filter</Button>
      {filter && <Chip icon="filter" onRemove={() => setFilter(null)}>{filter.name ?? count(filter.group.rules.length, "rule")}</Chip>}
      <Segmented label="Files as" value={view} onChange={(v) => setView(v as "list" | "cards")} options={[{ value: "list", icon: "list", title: "List" }, { value: "cards", icon: "grid", title: "Cards" }]} />
    </>
  );

  const node = (d: F): TreeNodeData => ({ id: d.id, label: d.name, icon: "folder", children: folders.filter((x) => x.folder === d.id).map(node) });
  const path = cur ? [...chain({ ...byId.get(cur)!, folder: cur, in: undefined })].reverse() : [];
  const tree = (
    <Tree className="fp-tree" selected={cur ?? "root"} onSelect={(id) => go(id === "root" ? null : id)} defaultExpanded={["root", "d-scout"]} expanded={["root", ...path]}
      nodes={[{ id: "root", label: PROJECT.name, icon: "slate", children: folders.filter((d) => !d.folder).map(node) }]} />
  );
  const crumbs = (
    <div className="fp-path">
      {folded && <Popover open={treeMenu} onOpenChange={setTreeMenu} maxWidth={260} trigger={<Button size="sm" variant="quiet" icon="sidebar" label="Folders" title="Folders" selected={treeMenu} />}><div className="fp-treemenu">{tree}</div></Popover>}
      <Breadcrumb items={[{ id: "root", label: PROJECT.name }, ...path.map((id) => ({ id, label: byId.get(id)!.name }))]} onNavigate={(id) => go(id === "root" ? null : id)} />
    </div>
  );

  const empty = filter?.group.rules.length === 1 && filter.group.rules[0].field === "belongs" && filter.group.rules[0].value === "here" && !host.here.ids.length && !query
    ? <EmptyState icon="slate" title={host.here.emptyTitle} action={<Button size="sm" onClick={() => setFilter(null)}>Show all files</Button>}>{host.here.emptyText}</EmptyState>
    : deep
      ? <EmptyState icon="search" title="Nothing matches" action={<Button size="sm" onClick={() => { setQuery(""); setFilter(null); }}>Show all files</Button>} />
      : <EmptyState icon="folder" title="Nothing in this folder" />;

  const rows = (
    <List className="fp-rows" aria-multiselectable="true">
      {flat.map((f) => {
        const coll = f.type === "collection", dir = f.type === "folder", on = open.includes(f.id), kid = !!f.in && view === "list" && !deep;
        const where = deep && folderOf(f) && folderOf(f) !== cur ? byId.get(folderOf(f)!)!.name : "";
        return (
          <ListRow key={f.id} size="lg" className={cx("fp-row", kid && "fp-row--kid")} selected={sel.includes(f.id)} data-file-id={f.id}
            leading={<AppIcon {...slateOf(f)} size={24} picture={dir ? undefined : img(f)} />}
            trailing={<>
              {coll && !deep && <Button size="sm" variant="quiet" data-nodrag iconAfter={on ? "chevron-up" : "chevron-down"} aria-expanded={on} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); setOpen(on ? open.filter((x) => x !== f.id) : [...open, f.id]); }}>{count(kids(f).length, "photo")}</Button>}
              {mark(f)}{plus(f)}{dir && <Icon name="chevron-right" size={12} />}
            </>}
            onPointerDown={dir ? undefined : drag(f)} onClick={(e) => click(f, e)} onDblClick={() => enter(f)}>
            <span className="fp-name"><Highlight text={labelOf(f)} query={query} />{!coll && !dir && <small>{ownOf(f) && <Highlight text={ownOf(f)!} query={query} />}{[ownOf(f) ? " " : "", f.type === "canvas" ? "Canvas" : "", where].filter(Boolean).join(" · ").replace(/^ · /, "")}</small>}</span>
          </ListRow>
        );
      })}
    </List>
  );
  const cards = (
    <FileGrid className="fp-cards">
      {list.map((f) => {
        const coll = f.type === "collection", dir = f.type === "folder", its = kids(f);
        return (
          <FileCard key={f.id} data-file-id={f.id} name={labelOf(f)} own={ownOf(f)} query={query} meta={dir ? "Folder" : metaOf(f)} art={dir ? <AppIcon {...slateOf(f)} size={48} /> : img(f)} picture={!dir} selected={sel.includes(f.id)}
            stack={coll ? { srcs: its.map((k) => pic(k.scene)), count: its.length } : undefined} tint={f.tint}
            badge={dir ? undefined : <>{f.type !== "photo" && !coll && <AppIcon {...slateOf(f)} size={20} />}{mark(f)}<span className="fp-cardadd">{plus(f)}</span></>}
            onPointerDown={dir ? undefined : drag(f)} onClick={(e) => click(f, e)} onDblClick={() => enter(f)} />
        );
      })}
    </FileGrid>
  );
  const listing = (
    <div className="fp-listing" onKeyDown={(e) => { if (e.key === "a" && (e.ctrlKey || e.metaKey) && !(e.target as Element).closest("input")) { e.preventDefault(); setSel(flat.filter((f) => f.type !== "folder").map((f) => f.id)); } }}>
      {crumbs}
      <div className="fp-scroll" onClick={(e) => { if (e.target === e.currentTarget) setSel([]); }}>{!list.length ? empty : view === "list" ? rows : cards}</div>
      <p className="fp-foot">{dirs > 0 && `${count(dirs, "folder")}, `}{count(files, "file")}{deep && cur ? ` in ${byId.get(cur)!.name} and below` : ""} · {host.offerText}</p>
    </div>
  );
  const chosen = sel.map((id) => byId.get(id)).filter((f): f is F => !!f && f.type !== "folder");
  const shown = chosen.length > 0 && <Preview files={chosen} kids={kids} wide={!folded} host={host} into={fresh(sel)} usedOf={usedOf} />;
  const top = <div className="fp-top">{!folded && <div className="fp-treecol">{tree}</div>}{listing}</div>;
  const body = (
    <div className="fp-panel">
      {menu && filterMenu}
      {shown ? <SplitView className="fp-split" orientation="vertical" defaultSize={folded ? 330 : 400} min={140} max={560}>{top}{shown}</SplitView> : top}
    </div>
  );
  return { actions, body };
}

/** What is selected, at the bottom of the panel: the picture, what it is called, a few facts, and what one does with it. */
function Preview({ files, kids, wide, host, into, usedOf }: { files: F[]; kids: (c: F) => F[]; wide: boolean; host: PanelHost; into: string[]; usedOf: (f: F) => number }) {
  const one = files.length === 1 ? files[0] : null, coll = one?.type === "collection" ? one : null;
  const pictures = one && !coll ? [one] : coll ? kids(coll) : files.flatMap((f) => (f.type === "collection" ? kids(f) : [f]));
  const title = one ? labelOf(one) : `${files.length} files selected`;
  const there = one ? usedOf(one) : 0;
  const fact = (k: string, v?: string): [string, string][] => (v ? [[k, v]] : []);
  const facts: [string, string][] = coll
    ? [["Type", "Collection"], ["Holds", count(pictures.length, "photo")], ["Changed", coll.changed]]
    : one
      ? [["Type", LOOK[one.type].label], ...fact(one.taken ? "Taken" : "Changed", one.taken ?? one.changed), ...fact("Size", one.size), ...fact("Set", one.set)]
      : [["Holds", `${count(files.filter((f) => f.type !== "collection").length, "file")}${files.some((f) => f.type === "collection") ? `, ${count(files.filter((f) => f.type === "collection").length, "collection")}` : ""}`], ["Goes in as", count(into.length, "item")]];
  const addText = !into.length ? null : one && !coll ? `Add to ${host.where}` : coll ? `Add its ${count(into.length, "photo")}` : `Add ${count(into.length, "item")}`;
  const state = there > 0 && (host.again
    ? <Badge icon="check">{there} × in {host.where}</Badge>
    : <Badge tone="success" icon="check">In {host.where}</Badge>);
  return (
    <section className={cx("fp-prev", wide && "fp-prev--wide")} aria-label="Selected">
      <div className={cx("fp-prev__art", pictures.length > 1 && "is-many")} style={{ "--fp-n": Math.min(pictures.length, 4) }}>
        {pictures.slice(0, 4).map((p) => <img key={p.id} src={pic(p.scene)} alt="" draggable={false} />)}
        {pictures.length > 4 && <span className="fp-prev__more">+{pictures.length - 4}</span>}
      </div>
      <div className="fp-prev__about">
        <div className="fp-prev__text"><strong title={title}>{title}</strong>{one && ownOf(one) && <span>{ownOf(one)}</span>}{state}</div>
        <dl className="fp-prev__facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <div className="fp-prev__acts">
          {addText && <Button size="sm" variant="primary" icon="plus" onClick={() => host.add(into)}>{addText}</Button>}
          {one && <Button size="sm" variant="quiet" icon="external" onClick={() => host.open(one)}>Open</Button>}
        </div>
      </div>
    </section>
  );
}
