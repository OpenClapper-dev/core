// The docked Files panel of the board (#574, #568): the browser a window docks to choose files from. Built from the
// design system's rows, cards, chips, navigation and drag utilities; the data is the board's own. What it settles
// becomes the one browser component of `@openclapper/design`.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import {
  AppIcon, Badge, Button, Chip, EmptyState, FileCard, FileGrid, Highlight, Icon, List, ListRow, SearchInput, Segmented, SidebarNav, SplitView,
  clickSelect, cx, dragKind, dragThing, type IconName,
} from "@openclapper/design";
import { matchesSearch } from "@openclapper/model";
import { FILES, LOOK, PLACE, SET, count, labelOf, namesOf, ownOf, pic, slateOf, type F, type Kind } from "./data";

/** Files dragged out of the panel: their ids, collections already opened to their photos. */
export const PANEL_FILES = dragKind<string[]>("fp-files");

export type Filter = "all" | "here" | "set" | "place" | "recent" | "collections";

/** The variants the board compares, and the state a frame starts in. */
export interface PanelOpts {
  /** Large: the picture as wide as the panel under a border that can be dragged. Compact: a strip of fixed height. */
  preview?: "large" | "compact";
  filters?: "chips" | "side";
  view?: "list" | "cards";
  sel?: string[];
  query?: string;
  filter?: Filter;
  /** Collections opened in the list. */
  open?: string[];
}

/** What the window tells its panel. */
export interface PanelHost {
  files?: F[];
  /** The types the target takes, and how the panel says so under its list. */
  offer: Kind[];
  offerText: string;
  /** "In this shot": its label and what it holds now. */
  here: { label: string; ids: string[]; emptyTitle: string; emptyText: string };
  /** Where an added file goes, as the buttons say it: "the content", "the timeline". */
  where: string;
  /** How often a file is in the target already. */
  used: (id: string) => number;
  /** "In its set", "In its location": only where what is open has them (a shot, not a timeline). */
  chain: boolean;
  /** The target takes a file more than once (a timeline, a progression); the content takes it once. */
  again: boolean;
  add: (ids: string[]) => void;
  open: (f: F) => void;
}

const img = (f: F) => <img src={pic(f.scene)} alt="" draggable={false} />;

/** The panel's two parts for a `DockPanel`: the row of its own controls and its body. */
export function useFilesPanel(opts: PanelOpts, host: PanelHost): { actions: ComponentChildren; body: ComponentChildren } {
  const all = host.files ?? FILES;
  const [query, setQuery] = useState(opts.query ?? "");
  const [filter, setFilter] = useState<Filter>(opts.filter ?? "all");
  const [view, setView] = useState(opts.view ?? "list");
  const [sel, setSel] = useState<string[]>(opts.sel ?? []);
  const [anchor, setAnchor] = useState<string | null>(opts.sel?.[0] ?? null);
  const [open, setOpen] = useState<string[]>(opts.open ?? []);
  const preview = opts.preview ?? "large", side = opts.filters === "side";

  const byId = new Map(all.map((f) => [f.id, f]));
  const kids = (c: F) => all.filter((f) => f.in === c.id);
  const offered = all.filter((f) => host.offer.includes(f.type));
  /** Collections stand for their photos. */
  const expand = (ids: readonly string[]) => [...new Set(ids.flatMap((id) => { const f = byId.get(id); return !f ? [] : f.type === "collection" ? kids(f).map((k) => k.id) : [id]; }))];
  /** What a press of plus or a drop would put in: everything, or what is not there yet. */
  const fresh = (ids: readonly string[]) => expand(ids).filter((id) => host.again || !host.used(id));
  const usedOf = (f: F) => (f.type === "collection" ? (kids(f).length > 0 && kids(f).every((k) => host.used(k.id)) ? 1 : 0) : host.used(f.id));

  const FILTERS: { id: Filter; label: string; icon: IconName; tip?: string; test: (f: F) => boolean }[] = [
    { id: "all", label: "All", icon: "files", test: (f) => !f.in },
    { id: "here", label: host.here.label, icon: "slate", test: (f) => host.here.ids.includes(f.id) },
    ...(host.chain ? [
      { id: "set" as const, label: "In its set", icon: "home" as const, tip: `Set: ${SET}`, test: (f: F) => f.set === SET && f.type !== "collection" },
      { id: "place" as const, label: "In its location", icon: "location" as const, tip: `Location: ${PLACE}`, test: (f: F) => f.place === PLACE && f.type !== "collection" },
    ] : []),
    { id: "recent", label: "Recent", icon: "history", test: (f) => f.type !== "collection" && f.age <= 6 },
    { id: "collections", label: "Collections", icon: "layers", test: (f) => f.type === "collection" },
  ];
  const now = FILTERS.find((x) => x.id === filter)!;
  // A search looks through everything the filter holds, also inside collections.
  const list = offered
    .filter((f) => ((query && filter === "all") || now.test(f)) && matchesSearch(query, namesOf(f)))
    .sort((a, b) => (filter === "recent" ? a.age - b.age : 0));
  const flat = list.flatMap((f) => (view === "list" && f.type === "collection" && open.includes(f.id) && !query ? [f, ...kids(f)] : [f]));
  const order = flat.map((f) => f.id);

  const click = (f: F, e: MouseEvent) => { setSel(clickSelect(order, sel, anchor, f.id, e)); if (!e.shiftKey) setAnchor(f.id); };
  const drag = (f: F) => (e: PointerEvent) => dragThing(e, () => {
    const ids = sel.includes(f.id) && sel.length > 1 ? sel : [f.id], into = fresh(ids);
    if (!into.length) return null;
    const one = ids.length === 1 ? byId.get(ids[0])! : null;
    if (one && one.type !== "collection") return PANEL_FILES.of(into, { icon: <AppIcon {...slateOf(one)} size={20} />, name: labelOf(one) });
    return PANEL_FILES.of(into, { icon: <AppIcon kind="file" glyph="image" color={4} size={20} />, name: one ? `${count(into.length, "photo")} of ${labelOf(one)}` : count(into.length, "file"), count: into.length });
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
  const plus = (f: F) => (usedOf(f) && !host.again ? null
    : <Button size="sm" variant="quiet" icon="plus" label={addLabel(f)} title={addLabel(f)} data-nodrag onPointerDown={(e) => e.stopPropagation()} onDblClick={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); host.add(fresh([f.id])); }} />);

  const actions = (
    <>
      <SearchInput size="sm" className="fp-search" placeholder="Search files" value={query} onChange={setQuery} />
      <Segmented label="Files as" value={view} onChange={(v) => setView(v as "list" | "cards")} options={[{ value: "list", icon: "list", title: "List" }, { value: "cards", icon: "grid", title: "Cards" }]} />
    </>
  );

  const empty = filter === "here" && !query
    ? <EmptyState icon="slate" title={host.here.emptyTitle} action={<Button size="sm" onClick={() => setFilter("all")}>Show all files</Button>}>{host.here.emptyText}</EmptyState>
    : <EmptyState icon="search" title="Nothing matches" action={query ? <Button size="sm" onClick={() => setQuery("")}>Clear the search</Button> : undefined} />;

  const rows = (
    <List className="fp-rows" aria-multiselectable="true">
      {flat.map((f) => {
        const coll = f.type === "collection", on = open.includes(f.id), kid = !!f.in && view === "list" && !query && filter === "all";
        return (
          <ListRow key={f.id} size="lg" className={cx("fp-row", kid && "fp-row--kid")} selected={sel.includes(f.id)} data-file-id={f.id}
            leading={<AppIcon {...slateOf(f)} size={24} picture={img(f)} />}
            trailing={<>
              {coll && !query && <Button size="sm" variant="quiet" data-nodrag iconAfter={on ? "chevron-up" : "chevron-down"} aria-expanded={on} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); setOpen(on ? open.filter((x) => x !== f.id) : [...open, f.id]); }}>{count(kids(f).length, "photo")}</Button>}
              {mark(f)}{plus(f)}
            </>}
            onPointerDown={drag(f)} onClick={(e) => click(f, e)} onDblClick={() => host.open(f)}>
            <span className="fp-name"><Highlight text={labelOf(f)} query={query} />{!coll && <small>{f.type === "canvas" ? "Canvas" : ownOf(f) ? <Highlight text={ownOf(f)!} query={query} /> : f.in && !kid ? labelOf(byId.get(f.in)!) : ""}</small>}</span>
          </ListRow>
        );
      })}
    </List>
  );
  const cards = (
    <FileGrid className="fp-cards">
      {list.map((f) => {
        const coll = f.type === "collection", its = kids(f);
        return (
          <FileCard key={f.id} data-file-id={f.id} name={labelOf(f)} own={ownOf(f)} query={query} meta={metaOf(f)} art={img(f)} picture selected={sel.includes(f.id)}
            stack={coll ? { srcs: its.map((k) => pic(k.scene)), count: its.length } : undefined} tint={f.tint}
            badge={<>{f.type !== "photo" && !coll && <AppIcon {...slateOf(f)} size={20} />}{mark(f)}<span className="fp-cardadd">{plus(f)}</span></>}
            onPointerDown={drag(f)} onClick={(e) => click(f, e)} onDblClick={() => host.open(f)} />
        );
      })}
    </FileGrid>
  );
  const listing = (
    <div className="fp-listing">
      <div className="fp-scroll" onClick={(e) => { if (e.target === e.currentTarget) setSel([]); }}>{!list.length ? empty : view === "list" ? rows : cards}</div>
      <p className="fp-foot">{count(list.length, "file")} · {host.offerText}</p>
    </div>
  );
  const chosen = sel.map((id) => byId.get(id)).filter((f): f is F => !!f);
  const shown = chosen.length > 0 && <Preview files={chosen} kids={kids} compact={preview === "compact"} host={host} into={fresh(sel)} usedOf={usedOf} />;

  const chips = (
    <div className="fp-chips" role="group" aria-label="Quick filters">
      {FILTERS.map((x) => <Chip key={x.id} selected={filter === x.id} title={x.tip} onToggle={() => setFilter(filter === x.id ? "all" : x.id)}>{x.label}</Chip>)}
    </div>
  );
  const nav = (
    <SidebarNav className="fp-side" value={filter} onChange={(id) => setFilter(id as Filter)}
      sections={[
        { items: [{ id: "all", label: "All", icon: "files", count: offered.filter(FILTERS[0].test).length }] },
        { label: "Belongs to", items: FILTERS.filter((x) => ["here", "set", "place"].includes(x.id)).map((x) => ({ id: x.id, label: x.id === "here" ? host.here.label.replace(/^In t/, "T") : x.id === "set" ? SET : PLACE, icon: x.icon, count: offered.filter(x.test).length })) },
        { label: "Quick access", items: FILTERS.filter((x) => ["recent", "collections"].includes(x.id)).map((x) => ({ id: x.id, label: x.label, icon: x.icon, count: offered.filter(x.test).length })) },
      ]} />
  );
  const top = <div className={cx("fp-top", side && "fp-top--side")}>{side ? nav : chips}{listing}</div>;
  const body = (
    <div className="fp-panel">
      {shown && preview === "large"
        ? <SplitView className="fp-split" orientation="vertical" defaultSize={330} min={120} max={520}>{top}{shown}</SplitView>
        : <>{top}{shown}</>}
    </div>
  );
  return { actions, body };
}

/** What is selected, at the bottom of the panel: the picture, what it is called, a few facts, and what one does with it. */
function Preview({ files, kids, compact, host, into, usedOf }: { files: F[]; kids: (c: F) => F[]; compact: boolean; host: PanelHost; into: string[]; usedOf: (f: F) => number }) {
  const one = files.length === 1 ? files[0] : null, coll = one?.type === "collection" ? one : null;
  const pictures = one && !coll ? [one] : coll ? kids(coll) : files.flatMap((f) => (f.type === "collection" ? kids(f) : [f]));
  const title = one ? labelOf(one) : `${files.length} files selected`;
  const there = one ? usedOf(one) : 0;
  const facts: [string, string][] = coll
    ? [["Type", "Collection"], ["Holds", count(pictures.length, "photo")], ["Taken", "10 Nov, 21:04 to 21:15"]]
    : one
      ? [["Type", LOOK[one.type].label], ...(one.taken ? [["Taken", one.taken] as [string, string]] : [["Changed", one.changed] as [string, string]]), ...(one.size ? [["Size", one.size] as [string, string]] : []), ...(one.set ? [["Set", one.set] as [string, string]] : [])]
      : [["Holds", `${count(files.filter((f) => f.type !== "collection").length, "file")}${files.some((f) => f.type === "collection") ? `, ${count(files.filter((f) => f.type === "collection").length, "collection")}` : ""}`], ["Goes in as", count(into.length, "item")]];
  const addText = !into.length ? null : one && !coll ? `Add to ${host.where}` : coll ? `Add its ${count(into.length, "photo")}` : `Add ${count(into.length, "item")}`;
  const state = there > 0 && (host.again
    ? <Badge icon="check">{there} × in {host.where}</Badge>
    : <Badge tone="success" icon="check">In {host.where}</Badge>);
  const acts = (
    <div className="fp-prev__acts">
      {addText && <Button size="sm" variant="primary" icon="plus" label={compact ? addText : undefined} title={compact ? addText : undefined} onClick={() => host.add(into)}>{compact ? undefined : addText}</Button>}
      {one && <Button size="sm" variant="quiet" icon="external" label={compact ? "Open" : undefined} title={compact ? "Open" : undefined} onClick={() => host.open(one)}>{compact ? undefined : "Open"}</Button>}
    </div>
  );
  const art = (
    <div className={cx("fp-prev__art", pictures.length > 1 && "is-many")} style={{ "--fp-n": Math.min(pictures.length, 4) }}>
      {pictures.slice(0, 4).map((p) => <img key={p.id} src={pic(p.scene)} alt="" draggable={false} />)}
      {pictures.length > 4 && <span className="fp-prev__more">+{pictures.length - 4}</span>}
    </div>
  );
  if (compact) return (
    <section className="fp-prev fp-prev--compact" aria-label="Selected">
      {art}
      <div className="fp-prev__text"><strong title={title}>{title}</strong><span>{facts.slice(0, 2).map(([, v]) => v).join(" · ")}</span>{state}</div>
      {acts}
    </section>
  );
  return (
    <section className="fp-prev" aria-label="Selected">
      {art}
      <div className="fp-prev__text"><strong title={title}>{title}</strong>{one && ownOf(one) && <span>{ownOf(one)}</span>}{state}</div>
      <dl className="fp-prev__facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {acts}
    </section>
  );
}
