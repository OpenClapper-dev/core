// The lists of the compositions board (#616) on the real `FileBrowser`: the Compositions app opened without a file (a
// row of compositions, a row of templates), both types among other files in Files, and three compositions of one
// template side by side.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { AppIcon, Button, Chip, Dialog, DropdownMenu, EmptyState, FileBrowser, FileGrid, Highlight, Icon, PropertyList, PropertyRow, PropertySection, SearchInput, Segmented, Select, TextInput, colorCss, type DockLayout, type IconName } from "@openclapper/design";
import { matchesSearch } from "@openclapper/model";
import { deviceName } from "../flow-objects/data";
import { COMPS, count, flat, heldBy, madeFrom, PAINTS, PLACES, resolve, SLATE, type Comp, type Comps } from "./data";
import { CompArt, CompName, CompPicture } from "./parts";

export interface StartOpts {
  view?: "cards" | "list"; sel?: string[];
  /** The project has no compositions and no templates; or compositions but no template. */
  none?: "all" | "templates";
  /** "New from template" is open. */
  asks?: boolean;
  flows?: boolean;
}

const placesOf = (id: string, all: Comps) => [...heldBy(id, all).map((c) => c.name), ...(PLACES[id] ?? [])];
/** What a composition's card says under its name: its template, else what it holds. */
function metaOf(c: Comp, all: Comps, flows: boolean): string {
  if (c.type === "template") return `${count(madeFrom(c.id, all).length, "composition")} made from it`;
  const lights = resolve(c, all).lights.length;
  return `${c.from ? `From “${all[c.from]?.name}”` : "Drawn here"}${flows && lights ? ` · ${count(lights, "light")}` : ""}`;
}

/** The Compositions app opened without a file. */
function StartScreen(o: StartOpts) {
  const flows = o.flows ?? true, all: Comps = o.none === "all" ? {} : o.none === "templates" ? Object.fromEntries(Object.values(COMPS).filter((c) => c.type !== "template" && !c.from).map((c) => [c.id, c])) : COMPS;
  const [q, setQ] = useState(""), [view, setView] = useState(o.view ?? "cards"), [sel, setSel] = useState<string[]>(o.sel ?? []), [cursor, setCursor] = useState<string | null>(o.sel?.[0] ?? null);
  const [folded, setFolded] = useState<string[]>([]), [said, setSaid] = useState(""), [asks, setAsks] = useState(!!o.asks), [from, setFrom] = useState("car"), [name, setName] = useState("Car 4");
  const first: DockLayout = { right: { tabs: ["props"] } };
  const [layout, setLayout] = useState(first);
  const listed = Object.values(all).filter((c) => matchesSearch(q, [c.name, c.from ? all[c.from]?.name ?? "" : ""]));
  const comps = listed.filter((c) => c.type === "composition"), tpls = listed.filter((c) => c.type === "template"), templates = Object.values(all).filter((c) => c.type === "template");
  const open = (id: string) => setSaid(`“${all[id]?.name}” opens in its own window`);
  const newComp = (variant: "primary" | "secondary") => <Button size="sm" variant={variant} icon="plus" onClick={() => setSaid("A new composition opens in its own window")}>New composition</Button>;
  const newTpl = <Button size="sm" variant="secondary" icon="plus" onClick={() => setSaid("A new template opens in its own window")}>New template</Button>;
  const one = sel.length === 1 ? all[sel[0]] : undefined;
  const inspector = one ? (
    <div className="fob-insp">
      <div className="fob-insp__art"><CompPicture id={one.id} all={all} lights={flows} /></div>
      <strong className="fob-insp__name"><AppIcon {...SLATE[one.type]} size={20} />{one.name}</strong>
      <PropertyList>
        <PropertySection title={one.type === "template" ? "Template" : "Composition"}>
          {one.from && <PropertyRow label="Template"><CompName id={one.from} all={all} /></PropertyRow>}
          {flows && <PropertyRow label="Lights" value={resolve(one, all).lights.length ? (one.type === "template" ? String(one.lights.length) : `${resolve(one, all).lights.length} · ${resolve(one, all).lights.filter((l) => l.device).length} with a device`) : "None"} />}
          {one.type === "template" && <PropertyRow label="Exposed" value={(one.exposed ?? []).filter((e) => e.kind !== "device").map((e) => e.name).join(", ") || "Nothing"} />}
        </PropertySection>
        {one.type === "template" ? (
          <PropertySection title="Made from it">
            {madeFrom(one.id, all).map((c) => <PropertyRow key={c.id} label={<CompName id={c.id} all={all} />} value={count(placesOf(c.id, all).length, "place")} />)}
            {!madeFrom(one.id, all).length && <p className="fl-note fob-pad">No composition yet.</p>}
          </PropertySection>
        ) : (
          <PropertySection title="Placed in">
            {placesOf(one.id, all).map((n) => <PropertyRow key={n} label={n} />)}
            {!placesOf(one.id, all).length && <p className="fl-note fob-pad">Nowhere yet.</p>}
          </PropertySection>
        )}
      </PropertyList>
      <div className="fob-insp__acts">
        <Button size="sm" icon="external" onClick={() => open(one.id)}>Open</Button>
        {one.type === "template" ? <Button size="sm" icon="plus" onClick={() => { setFrom(one.id); setAsks(true); }}>New from this template…</Button> : one.from && <Button size="sm" variant="quiet" icon="copy" onClick={() => open(one.from!)}>Open the template</Button>}
        <Button size="sm" variant="quiet" icon="copy">Duplicate</Button>
      </div>
    </div>
  ) : <EmptyState icon="info" title="Nothing selected" />;
  const head = (label: string, icon: IconName, n: number) => <span className="oc-browser__fold"><span className="oc-browser__head"><Icon name={icon} /><strong>{label}</strong><span className="oc-browser__count">{n}</span></span></span>;
  // A row that is still empty keeps its place: its heading over what belongs there.
  const other = !q && o.none === "templates" ? (c: (id: string) => ComponentChildren) => <>
    <section className="oc-browser__group">{head("Compositions", "puzzle", comps.length)}<FileGrid>{comps.map((x) => c(x.id))}</FileGrid></section>
    <section className="oc-browser__group">{head("Templates", "copy", 0)}<div className="fob-noobj"><EmptyState icon="copy" title="No templates yet" action={newTpl}>A drawing that several compositions are made from: three cars from one car, each with its number, its colour and its devices.</EmptyState></div></section>
  </> : undefined;
  return (
    <div className="fob-win">
      <FileBrowser frame={{ kind: "window", slate: SLATE.app, name: "Compositions", action: newComp("primary"), dock: { layout, onLayoutChange: setLayout, onReset: () => setLayout(first) }, panels: { inspector: { id: "props" } } }}
        tools={<>
          <SearchInput size="sm" className="fob-search" placeholder="Search compositions and templates" value={q} onChange={setQ} />
          {newTpl}
          {templates.length > 0 && <DropdownMenu size="sm" variant="secondary" icon="copy" label="New from template" items={templates.map((t) => ({ id: t.id, label: t.name, icon: "copy" as const }))} onSelect={(id: string) => { setFrom(id); setAsks(true); }} />}
          <Button size="sm" variant="quiet" icon="folder-open" onClick={() => setSaid("Files opens, narrowed to these")}>Browse in Files</Button>
        </>}
        views={<Segmented label="Shown as" value={view} onChange={(v) => setView(v as "cards" | "list")} options={[{ value: "cards", icon: "grid", title: "Cards" }, { value: "list", icon: "list", title: "List" }]} />}
        inspector={inspector}
        status={<>{count(comps.length, "composition")} · {count(tpls.length, "template")}{sel.length > 0 && <> · {sel.length} selected</>}{said && <> · {said}</>}</>}
        view={view} onFold={(id) => setFolded((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]))} other={view === "cards" ? other : undefined}
        sections={[{ id: "comps", head: { label: "Compositions", icon: "puzzle" as const }, ids: comps.map((c) => c.id), folded: folded.includes("comps") }, { id: "tpls", head: { label: "Templates", icon: "copy" as const }, ids: tpls.map((c) => c.id), folded: folded.includes("tpls") }]}
        list={{ columns: [{ key: "name", label: "Name" }, { key: "from", label: "Template", width: 180 }, { key: "holds", label: "Holds", width: 200 }, { key: "used", label: "Placed in", width: 260 }] }}
        row={(id) => {
          const c = all[id], r = resolve(c, all);
          return {
            name: <span className="fob-of"><AppIcon {...SLATE[c.type]} size={24} /><strong><Highlight text={c.name} query={q} /></strong></span>,
            from: c.from ? <CompName id={c.from} all={all} /> : "",
            holds: c.type === "template" ? `${count(madeFrom(id, all).length, "composition")} made from it` : `${count(flat(id, all)?.objects.length ?? 0, "drawing")}${flows && r.lights.length ? ` · ${count(r.lights.length, "light")}` : ""}`,
            used: c.type === "template" ? "" : placesOf(id, all).join(", "),
          };
        }}
        card={(id) => ({ name: all[id].name, query: q, meta: metaOf(all[id], all, flows), art: <CompPicture id={id} all={all} lights={flows} />, picture: true, badge: <AppIcon {...SLATE[all[id].type]} size={28} /> })}
        empty={q ? <EmptyState icon="search" title="Nothing matches" action={<Button size="sm" onClick={() => setQ("")}>Clear the search</Button>} />
          : <EmptyState icon="puzzle" title="No compositions yet" action={newComp("secondary")}>A drawing made once and placed in sketches, boards and other compositions: a floor plan, a car, a set.</EmptyState>}
        selected={sel} onSelect={setSel} cursor={cursor} onCursor={setCursor} onOpen={open} />
      {asks && all[from] && (
        <Dialog title="New from template" onClose={() => setAsks(false)} footer={<><Button variant="quiet" onClick={() => setAsks(false)}>Cancel</Button><Button variant="primary" disabled={!name.trim()} onClick={() => { setAsks(false); setSaid(`“${name.trim()}” opens in its own window`); }}>Create</Button></>}>
          <div className="fob-dlg cmp-from">
            <div className="cmp-from__art"><CompPicture id={from} all={all} lights={flows} /></div>
            <label className="hw-ctl"><small>Template</small><Select value={from} onChange={setFrom} options={templates.map((t) => ({ value: t.id, label: t.name }))} /></label>
            <label className="hw-ctl"><small>Name</small><TextInput value={name} maxLength={120} onInput={(e) => setName(e.currentTarget.value)} /></label>
            <p className="fl-note">It follows the template’s drawing and sets {(all[from].exposed ?? []).filter((e) => e.kind !== "device").map((e) => e.name).join(", ") || "nothing"}{flows && all[from].lights.length > 0 ? ` and the devices of its ${count(all[from].lights.length, "light")}` : ""}.</p>
          </div>
        </Dialog>
      )}
    </div>
  );
}
export const startScreen = (o: StartOpts = {}) => () => <StartScreen {...o} />;

/** Three compositions of one template: what each sets, under its drawing. */
export function Three() {
  const all = COMPS, t = all.car;
  return (
    <div className="cmp-three">
      {madeFrom("car", all).map((c) => {
        const r = resolve(c, all);
        return (
          <section key={c.id}>
            <h4><AppIcon {...SLATE.composition} size={20} />{c.name}<small>From “{t.name}”</small></h4>
            <div className="cmp-three__art"><CompArt id={c.id} all={all} /></div>
            <PropertyList>
              <PropertySection title="Set here">
                {(t.exposed ?? []).filter((e) => e.kind !== "device").map((e) => {
                  const set = c.set?.[e.id] !== undefined, v = set ? c.set![e.id] : e.default;
                  return <PropertyRow key={e.id} label={e.name}><span className={set ? "cmp-chip" : "cmp-chip is-default"}>{e.kind === "colour" && <i style={{ background: colorCss(v as number) }} />}{e.kind === "colour" ? PAINTS.find((p) => p.value === v)?.label : e.kind === "shown" ? (v === false ? "Hidden" : "Shown") : e.kind === "nested" ? all[String(v)]?.name : String(v)}{!set && <small>the template’s</small>}</span></PropertyRow>;
                })}
              </PropertySection>
              <PropertySection title="Devices">
                {r.lights.map((l) => <PropertyRow key={l.id} label={<span className="fob-dot" style={{ "--track-c": `var(--cat-${l.color + 1})` }}>{l.name}</span>}>{l.device ? deviceName(l.device) : <span className="cmp-chip is-warn"><Icon name="warning" size={14} />No device</span>}</PropertyRow>)}
              </PropertySection>
            </PropertyList>
          </section>
        );
      })}
    </div>
  );
}

// ── Files ──────────────────────────────────────────────────────────────────────────────────────────────────────────
interface Listed { id: string; name: string; type: string; slate: { kind: "file"; glyph: IconName; color: number }; from?: string }
const OTHERS: Listed[] = [
  { id: "f-board", name: "Pier 4, references", type: "Board", slate: { kind: "file", glyph: "board", color: 13 } },
  { id: "f-sketch", name: "Arrival, blocking", type: "Sketch", slate: { kind: "file", glyph: "brush", color: 7 } },
  { id: "f-flow", name: "Night drive", type: "Flow", slate: { kind: "file", glyph: "bulb", color: 11 } },
  { id: "f-shot", name: "Shot 012 · arrival", type: "Shot", slate: { kind: "file", glyph: "slate", color: 1 } },
];
export interface FilesOpts { /** Narrowed to the compositions made from this template. */ from?: string; view?: "cards" | "list" }

/** Files with both types among the project's other files, and the filter that narrows to what is made from one template. */
function FilesWindow(o: FilesOpts) {
  const all = COMPS, [from, setFrom] = useState<string | null>(o.from ?? null), [q, setQ] = useState(""), [view, setView] = useState(o.view ?? "list"), [sel, setSel] = useState<string[]>([]), [cursor, setCursor] = useState<string | null>(null);
  const files: Listed[] = [...OTHERS, ...Object.values(all).map((c) => ({ id: c.id, name: c.name, type: c.type === "template" ? "Template" : "Composition", slate: SLATE[c.type], from: c.from }))];
  const listed = files.filter((f) => (!from || f.from === from) && matchesSearch(q, [f.name, f.type])), byId = (id: string) => files.find((f) => f.id === id)!;
  const first: DockLayout = { right: { tabs: ["props"], collapsed: true } };
  const [layout, setLayout] = useState(first);
  const templates = Object.values(all).filter((c) => c.type === "template");
  return (
    <div className="fob-win">
      <FileBrowser frame={{ kind: "window", slate: { kind: "app", glyph: "folder", color: 5 }, name: "Files", dock: { layout, onLayoutChange: setLayout, onReset: () => setLayout(first) }, panels: { inspector: { id: "props" } } }}
        tools={<>
          <SearchInput size="sm" className="fob-search" placeholder="Search this folder" value={q} onChange={setQ} />
          {from ? <Chip icon="copy" onRemove={() => setFrom(null)}>Made from “{all[from].name}”</Chip>
            : <DropdownMenu size="sm" variant="quiet" icon="filter" label="Made from a template" items={templates.map((t) => ({ id: t.id, label: t.name, icon: "copy" as const }))} onSelect={(id: string) => setFrom(id)} />}
        </>}
        views={<Segmented label="Shown as" value={view} onChange={(v) => setView(v as "cards" | "list")} options={[{ value: "cards", icon: "grid", title: "Cards" }, { value: "list", icon: "list", title: "List" }]} />}
        path={{ items: [{ id: "project", label: "Harbour film" }, { id: "set", label: "Pier 4" }] }}
        inspector={<EmptyState icon="info" title="Nothing selected" />} status={<>{count(listed.length, "file")}{from && <> · made from “{all[from].name}”</>}{sel.length > 0 && <> · {sel.length} selected</>}</>}
        view={view} sections={[{ id: "all", ids: listed.map((f) => f.id) }]}
        list={{ columns: [{ key: "name", label: "Name" }, { key: "type", label: "Type", width: 160 }, { key: "from", label: "Template", width: 180 }, { key: "used", label: "Placed in", width: 280 }] }}
        row={(id) => { const f = byId(id), c = all[id]; return { name: <span className="fob-of"><AppIcon {...f.slate} size={24} /><strong><Highlight text={f.name} query={q} /></strong></span>, type: f.type, from: f.from ? <CompName id={f.from} all={all} /> : "", used: c && c.type !== "template" ? placesOf(id, all).join(", ") : "" }; }}
        card={(id) => { const f = byId(id), c = all[id]; return { name: f.name, query: q, meta: c ? metaOf(c, all, true) : f.type, art: c ? <CompPicture id={id} all={all} /> : <div className="cmp-pic"><Icon name={f.slate.glyph} size={32} /></div>, picture: !!c, badge: <AppIcon {...f.slate} size={28} /> }; }}
        empty={<EmptyState icon="search" title="Nothing matches" />}
        selected={sel} onSelect={setSel} cursor={cursor} onCursor={setCursor} onOpen={() => {}} />
    </div>
  );
}
export const filesWindow = (o: FilesOpts = {}) => () => <FilesWindow {...o} />;
