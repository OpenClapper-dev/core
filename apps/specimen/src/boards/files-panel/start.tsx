// An app's start screen on the board (#574, #573): the Shot app opened without a file. On the real `AppFrame`, with the
// design system's cards, table, naming in place, rectangle selection and property list; the shots are the board's own.
import type { ComponentChildren, JSX } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import {
  AppFrame, AppIcon, Button, EmptyState, FileCard, FileGrid, Highlight, Icon, NameEdit, PropertyList, PropertyRow, PropertySection, SearchInput, Segmented, Select, Table, TextInput,
  clickSelect, dockCollapse, useMarquee, type DockLayout,
} from "@openclapper/design";
import { matchesSearch } from "@openclapper/model";
import { ALL_SHOTS, SHOTS, appSlate, count, labelOf, namesOf, ownOf, pic, slateOf, type F } from "./data";

export interface StartOpts {
  view?: "cards" | "list";
  /** Where New and "Browse in Files" sit: in the toolbar's fixed places, or as the first and last card. */
  actions?: "toolbar" | "grid";
  /** The inspector: a pane that stays, or one that opens with a selection. */
  inspector?: "docked" | "onselect";
  empty?: boolean;
  sel?: string[];
  query?: string;
  /** The shot whose name is being edited. */
  naming?: string;
}

interface Shot extends F { intext: string; review: string }
const INTEXT = ["INT", "EXT"], REVIEW = ["To review", "Approved", "Dropped"];
const MIXED = { value: "", label: "Mixed", disabled: true };

export function Start(o: StartOpts) {
  const [shots, setShots] = useState<Shot[]>(() => (o.empty ? [] : SHOTS.map((s, i) => ({ ...s, intext: i === 3 || i === 4 || i === 6 ? "INT" : "EXT", review: i < 2 ? "Approved" : "To review" }))));
  const [q, setQ] = useState(o.query ?? "");
  const [view, setView] = useState(o.view ?? "cards");
  const [sel, setSel] = useState<string[]>(o.sel ?? []);
  const [anchor, setAnchor] = useState<string | null>(o.sel?.[0] ?? null);
  const [naming, setNaming] = useState<string | null>(o.naming ?? null);
  const [said, setSaid] = useState("");
  const onSelect = o.inspector === "onselect";
  const start: DockLayout = { right: { tabs: ["props"], collapsed: onSelect && !o.sel?.length } };
  const [layout, setLayout] = useState(start);
  // The pane that opens with a selection and folds without one.
  const any = sel.length > 0;
  useEffect(() => { if (onSelect) setLayout((l) => dockCollapse(l, "props", !any)); }, [any]);

  const list = shots.filter((s) => s.id === naming || matchesSearch(q, namesOf(s))).sort((a, b) => a.age - b.age);
  const order = list.map((s) => s.id);
  const chosen = shots.filter((s) => sel.includes(s.id));
  const pane = useRef<HTMLDivElement>(null);
  const marquee = useMarquee({ items: "[data-file-id]", attr: "data-file-id", selected: sel, onSelect: setSel });

  const open = (s: F) => setSaid(`“${labelOf(s)}” opens in this window`);
  const rename = (id: string, name: string) => setShots((all) => all.map((s) => (s.id === id ? { ...s, name } : s)));
  const set = (key: "intext" | "review", value: string) => setShots((all) => all.map((s) => (sel.includes(s.id) ? { ...s, [key]: value } : s)));
  const bin = () => {
    if (!sel.length) return;
    setShots((all) => all.filter((s) => !sel.includes(s.id)));
    setSaid(`${count(sel.length, "shot")} moved to the recycle bin`); setSel([]);
  };
  const create = () => {
    const n = shots.length + 1, id = `s-new-${n}`;
    setShots((all) => [{ id, type: "shot", name: `Shot ${String(n).padStart(3, "0")}`, scene: n + 4, changed: "12 Nov", age: 0, intext: "EXT", review: "To review" }, ...all]);
    setSel([id]); setAnchor(id); setNaming(id);
  };
  const browse = () => setSaid("Files opens, narrowed to shots");
  const click = (s: F, e: MouseEvent) => { setSel(clickSelect(order, sel, anchor, s.id, e)); if (!e.shiftKey) setAnchor(s.id); };
  const keys = (e: KeyboardEvent) => {
    if (naming || (e.target as Element).closest("input, textarea")) return;
    const first = chosen[0];
    if (e.key === "Enter" && first) open(first);
    else if (e.key === "F2" && first) { e.preventDefault(); setSel([first.id]); setNaming(first.id); }
    else if (e.key === "Delete") bin();
    else if (e.key === "a" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); setSel(order); }
    else if (e.key === "Escape") setSel([]);
  };
  const editor = (s: Shot) => (naming === s.id ? <NameEdit name={s.name} onSave={(n) => rename(s.id, n)} onDone={() => { setNaming(null); pane.current?.querySelector<HTMLElement>(`[data-file-id="${s.id}"]`)?.focus(); }} /> : undefined);

  const newButton = <Button size="sm" variant="primary" icon="plus" onClick={create}>New shot</Button>;
  const cards = (
    <FileGrid>
      {o.actions === "grid" && <button type="button" className="fp-ghost" onClick={create}><Icon name="plus" size={20} /><span>New shot</span></button>}
      {list.map((s) => (
        <FileCard key={s.id} data-file-id={s.id} name={labelOf(s)} own={ownOf(s)} query={q} meta={s.changed} art={<img src={pic(s.scene)} alt="" draggable={false} />} picture
          badge={<AppIcon {...slateOf(s)} size={28} />} selected={sel.includes(s.id)} nameEdit={editor(s)} onClick={(e) => click(s, e)} onOpen={() => open(s)} />
      ))}
      {o.actions === "grid" && <button type="button" className="fp-ghost" onClick={browse}><Icon name="folder-open" size={20} /><span>Browse in Files</span><small>All {ALL_SHOTS} shots</small></button>}
    </FileGrid>
  );
  const table = (
    <Table selectable selected={sel} onSelect={setSel} cursor={anchor ?? undefined} onCursor={setAnchor} onOpen={(id) => { const s = shots.find((x) => x.id === id); if (s) open(s); }}
      rowProps={(id) => ({ "data-file-id": id }) as JSX.HTMLAttributes<HTMLTableRowElement>}
      columns={[{ key: "name", label: "Name" }, { key: "set", label: "Set", width: 180 }, { key: "review", label: "Review", width: 120 }, { key: "changed", label: "Changed", width: 110 }]}
      rows={list.map((s) => ({
        id: s.id,
        name: <span className="fp-cell"><AppIcon {...slateOf(s)} size={24} picture={<img src={pic(s.scene)} alt="" draggable={false} />} />{editor(s) ?? <><Highlight text={labelOf(s)} query={q} />{ownOf(s) && <small><Highlight text={ownOf(s)!} query={q} /></small>}</>}</span>,
        set: s.set ?? "", review: s.review, changed: s.changed,
      }))} />
  );
  const none = !shots.length
    ? <EmptyState icon="slate" title="No shots yet" action={newButton}>A shot gathers the photos and canvases of one camera setup.</EmptyState>
    : <EmptyState icon="search" title="Nothing matches" action={<Button size="sm" onClick={() => setQ("")}>Clear the search</Button>} />;

  const shared = (key: "intext" | "review") => { const v = new Set(chosen.map((s) => s[key])); return v.size === 1 ? [...v][0] : ""; };
  const choice = (key: "intext" | "review", options: string[]) => <Select size="sm" value={shared(key)} onChange={(v) => set(key, v)} options={[...(shared(key) ? [] : [MIXED]), ...options.map((x) => ({ value: x, label: x }))]} />;
  const one = chosen.length === 1 ? chosen[0] : null;
  let inspector: ComponentChildren;
  if (!chosen.length) inspector = <EmptyState icon="info" title="Nothing selected">Select a shot to see its properties.</EmptyState>;
  else inspector = (
    <div className="fp-insp">
      {one
        ? <><div className="fp-insp__art"><img src={pic(one.scene)} alt="" /></div><TextInput key={one.id} size="sm" aria-label="Name" value={one.name} required onCommit={(n: string) => rename(one.id, n)} /></>
        : <div className="fp-insp__many"><span className="fp-pile">{chosen.slice(0, 3).map((s) => <img key={s.id} src={pic(s.scene)} alt="" />)}</span><strong>{count(chosen.length, "shot")} selected</strong><span>A change here goes to all of them.</span></div>}
      <PropertyList>
        <PropertySection title="Properties">
          {one && <PropertyRow label="Shown as" value={labelOf(one)} />}
          <PropertyRow label="Set" value={new Set(chosen.map((s) => s.set)).size === 1 ? chosen[0].set ?? "None" : "Mixed"} />
          <PropertyRow label="INT / EXT">{choice("intext", INTEXT)}</PropertyRow>
          <PropertyRow label="Review">{choice("review", REVIEW)}</PropertyRow>
        </PropertySection>
        {one && <PropertySection title="Dates">
          <PropertyRow label="Created" value="9 Nov 2026, 14:20" />
          <PropertyRow label="Changed" value={`${one.changed} 2026`} />
          <PropertyRow label="Opened" value={one.age < 24 ? `${one.age} h ago` : `${Math.round(one.age / 24)} d ago`} />
        </PropertySection>}
      </PropertyList>
      <div className="fp-insp__acts">
        {one && <Button size="sm" icon="external" onClick={() => open(one)}>Open</Button>}
        {one && <Button size="sm" variant="quiet" icon="edit" onClick={() => setNaming(one.id)}>Rename</Button>}
        <Button size="sm" variant="quiet" icon="trash" onClick={bin}>{one ? "Move to the recycle bin" : `Move ${count(chosen.length, "shot")} to the recycle bin`}</Button>
      </div>
    </div>
  );

  return (
    <div className="fp-win">
      <AppFrame slate={appSlate("shot")} name="Shots"
        tools={<><SearchInput size="sm" className="fp-search" placeholder="Search shots" value={q} onChange={setQ} />{o.actions !== "grid" && <Button size="sm" variant="quiet" icon="folder-open" onClick={browse}>Browse in Files</Button>}</>}
        views={<Segmented label="Shots as" value={view} onChange={(v) => setView(v as "cards" | "list")} options={[{ value: "cards", icon: "grid", title: "Cards" }, { value: "list", icon: "list", title: "List" }]} />}
        action={o.actions !== "grid" || view === "list" ? newButton : undefined}
        dock={{ panels: [{ id: "props", title: "Properties", icon: "info", body: inspector }], layout, onLayoutChange: setLayout, zoneSizes: { right: 300 }, onReset: () => setLayout(start) }}
        status={<>{shots.length ? `${list.length} of ${ALL_SHOTS} shots, opened or changed last` : "No shots"}{sel.length > 0 && <> · {sel.length} selected</>}{said && <> · {said}</>}</>}>
        <div ref={pane} className="fp-start" onPointerDown={marquee.onPointerDown} onKeyDown={keys}>
          {!list.length ? none : view === "cards" ? cards : table}
          {marquee.band}
        </div>
      </AppFrame>
    </div>
  );
}

/** A frame's component for a start screen with these options. */
export const start = (o: StartOpts = {}) => () => <Start {...o} />;
