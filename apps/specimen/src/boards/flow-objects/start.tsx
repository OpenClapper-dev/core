// The start screens of the flow-objects board (#616, #615) on the real `FileBrowser`, and two flow windows on a
// desktop with its taskbar (`Desktop`, `AppWindow`, `Taskbar` of the design system): which flow drives the lights.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { AppIcon, AppWindow, Button, Desktop, EmptyState, FileBrowser, FileGrid, Highlight, Icon, PropertyList, PropertyRow, PropertySection, SearchInput, Segmented, Taskbar, TaskbarClock, type DockLayout } from "@openclapper/design";
import { matchesSearch } from "@openclapper/model";
import { count, FLOWS, fmtLength, GARAGE, NIGHT, OBJECTS, usesOf } from "./data";
import { FlowWindow } from "./flow";
import { FLOW_SLATE, OBJECT_SLATE } from "./lanes";
import { ObjectPicture, StagePicture } from "./parts";

export interface StartOpts {
  /** What the screen lists: flows and flow objects as two kinds of one app (A), or one kind, each app its own (B). */
  lists: "both" | "flows" | "objects";
  /** The project has no flow objects, or nothing at all. */
  none?: "objects" | "all";
  sel?: string[]; view?: "cards" | "list";
}

const APP = { flows: { kind: "app", glyph: "bulb", color: 11 }, objects: { kind: "app", glyph: "light-fixture", color: 11 } } as const;

/** An app opened without a file. */
function StartScreen(o: StartOpts) {
  const [q, setQ] = useState(""), [view, setView] = useState(o.view ?? "cards"), [sel, setSel] = useState<string[]>(o.sel ?? []), [cursor, setCursor] = useState<string | null>(o.sel?.[0] ?? null);
  const [folded, setFolded] = useState<string[]>([]), [said, setSaid] = useState("");
  const first: DockLayout = { right: { tabs: ["props"] } };
  const [layout, setLayout] = useState(first);
  const flows = o.lists === "objects" || o.none === "all" ? [] : FLOWS.filter((f) => matchesSearch(q, [f.name])), objects = o.lists === "flows" || o.none ? [] : OBJECTS.filter((x) => matchesSearch(q, [x.name]));
  const flowOf = (id: string) => FLOWS.find((f) => f.id === id), objectOf = (id: string) => OBJECTS.find((x) => x.id === id);
  const inFlow = (id: string) => OBJECTS.filter((x) => flowOf(id)!.doc.drawn.some((d) => d.file === x.id));
  const both = o.lists === "both";
  const sections = [
    ...(o.lists !== "objects" ? [{ id: "flows", ...(both ? { head: { label: "Flows", icon: "bulb" as const } } : {}), ids: flows.map((f) => f.id), folded: folded.includes("flows") }] : []),
    ...(o.lists !== "flows" ? [{ id: "objects", ...(both ? { head: { label: "Flow objects", icon: "light-fixture" as const } } : {}), ids: objects.map((x) => x.id), folded: folded.includes("objects") }] : []),
  ];
  const open = (id: string) => setSaid(`“${(flowOf(id) ?? objectOf(id))?.name}” opens in its own window`);
  const newFlow = <Button size="sm" variant="primary" icon="plus" onClick={() => setSaid("A new flow opens in its own window")}>New flow</Button>;
  const newObject = (variant: "primary" | "secondary") => <Button size="sm" variant={variant} icon="plus" onClick={() => setSaid("A new flow object opens in its own window")}>New flow object</Button>;
  const one = sel.length === 1 ? sel[0] : null, f = one ? flowOf(one) : undefined, ob = one ? objectOf(one) : undefined;
  const inspector = f ? (
    <div className="fob-insp">
      <div className="fob-insp__art"><StagePicture doc={f.doc} objects={OBJECTS} /></div>
      <strong className="fob-insp__name"><AppIcon {...FLOW_SLATE} size={20} />{f.name}</strong>
      <PropertyList><PropertySection title="Flow">
        <PropertyRow label="Length" value={fmtLength(f.durationMs)} />
        <PropertyRow label="Tracks" value={f.doc.tracks.length} />
        <PropertyRow label="Flow objects" value={inFlow(f.id).map((x) => x.name).join(", ") || "None"} />
      </PropertySection></PropertyList>
      <div className="fob-insp__acts"><Button size="sm" icon="external" onClick={() => open(f.id)}>Open</Button><Button size="sm" variant="quiet" icon="copy">Duplicate</Button></div>
    </div>
  ) : ob ? (
    <div className="fob-insp">
      <div className="fob-insp__art"><ObjectPicture o={ob} /></div>
      <strong className="fob-insp__name"><AppIcon {...OBJECT_SLATE} size={20} />{ob.name}</strong>
      <PropertyList>
        <PropertySection title="Flow object">
          <PropertyRow label="Lights" value={ob.lights.length ? `${ob.lights.length} · ${ob.lights.filter((l) => l.device).length} with a device` : "None"} />
          <PropertyRow label="Paper" value={`${ob.cols} × ${(ob.cols / ob.aspect).toFixed(1)} squares`} />
        </PropertySection>
        <PropertySection title="Used in">
          {usesOf(ob.id).map((u) => <PropertyRow key={u.flow.id} label={<span className="fob-of"><AppIcon {...FLOW_SLATE} size={16} />{u.flow.name}</span>} value={`${u.driven} of ${count(u.tracks, "light")} driven`} />)}
          {!usesOf(ob.id).length && <p className="fl-note fob-pad">In no flow yet.</p>}
        </PropertySection>
      </PropertyList>
      <div className="fob-insp__acts"><Button size="sm" icon="external" onClick={() => open(ob.id)}>Open</Button><Button size="sm" variant="quiet" icon="copy">Duplicate</Button></div>
    </div>
  ) : <EmptyState icon="info" title="Nothing selected" />;
  const card = (id: string) => {
    const fl = flowOf(id), x = objectOf(id);
    return fl ? { name: fl.name, query: q, meta: `${fmtLength(fl.durationMs)} · ${count(fl.doc.tracks.length, "track")}`, art: <StagePicture doc={fl.doc} objects={OBJECTS} />, picture: true, badge: <AppIcon {...FLOW_SLATE} size={28} /> }
      : { name: x!.name, query: q, meta: `${count(x!.lights.length, "light")} · ${usesOf(id).length ? `in ${count(usesOf(id).length, "flow")}` : "in no flow"}`, art: <ObjectPicture o={x!} />, picture: true, badge: <AppIcon {...OBJECT_SLATE} size={28} /> };
  };
  const noObjects = <EmptyState icon="light-fixture" title="No flow objects yet" action={newObject("secondary")}>A drawn thing that carries lights, a car or a room: made once, used in any flow.</EmptyState>;
  // With flows but no flow objects, the second kind still has its place: its heading over what belongs there.
  const other = both && o.none === "objects" ? (c: (id: string) => ComponentChildren) => <>
    <section className="oc-browser__group"><span className="oc-browser__fold"><span className="oc-browser__head"><Icon name="bulb" /><strong>Flows</strong><span className="oc-browser__count">{flows.length}</span></span></span><FileGrid>{flows.map((x) => c(x.id))}</FileGrid></section>
    <section className="oc-browser__group"><span className="oc-browser__fold"><span className="oc-browser__head"><Icon name="light-fixture" /><strong>Flow objects</strong><span className="oc-browser__count">0</span></span></span><div className="fob-noobj">{noObjects}</div></section>
  </> : undefined;
  return (
    <div className="fob-win">
      <FileBrowser frame={{ kind: "window", slate: o.lists === "objects" ? APP.objects : APP.flows, name: o.lists === "objects" ? "Flow objects" : "Flows", action: o.lists === "objects" ? newObject("primary") : newFlow, dock: { layout, onLayoutChange: setLayout, onReset: () => setLayout(first) }, panels: { inspector: { id: "props" } } }}
        tools={<>
          <SearchInput size="sm" className="fob-search" placeholder={o.lists === "objects" ? "Search flow objects" : both ? "Search flows and flow objects" : "Search flows"} value={q} onChange={setQ} />
          {both && newObject("secondary")}
          <Button size="sm" variant="quiet" icon="folder-open" onClick={() => setSaid("Files opens, narrowed to these")}>Browse in Files</Button>
        </>}
        views={<Segmented label="Shown as" value={view} onChange={(v) => setView(v as "cards" | "list")} options={[{ value: "cards", icon: "grid", title: "Cards" }, { value: "list", icon: "list", title: "List" }]} />}
        inspector={inspector}
        status={<>{o.lists !== "objects" && count(flows.length, "flow")}{both && " · "}{o.lists !== "flows" && count(objects.length, "flow object")}{sel.length > 0 && <> · {sel.length} selected</>}{said && <> · {said}</>}</>}
        view={view} sections={sections} onFold={both ? (id) => setFolded((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id])) : undefined} other={view === "cards" ? other : undefined}
        list={{ columns: [{ key: "name", label: "Name" }, { key: "what", label: "Holds", width: 220 }, { key: "used", label: "With", width: 240 }] }}
        row={(id) => {
          const fl = flowOf(id), x = objectOf(id);
          return fl ? { name: <span className="fob-of"><AppIcon {...FLOW_SLATE} size={24} /><strong><Highlight text={fl.name} query={q} /></strong></span>, what: `${fmtLength(fl.durationMs)} · ${count(fl.doc.tracks.length, "track")}`, used: inFlow(id).map((y) => y.name).join(", ") }
            : { name: <span className="fob-of"><AppIcon {...OBJECT_SLATE} size={24} /><strong><Highlight text={x!.name} query={q} /></strong></span>, what: count(x!.lights.length, "light"), used: usesOf(id).map((u) => u.flow.name).join(", ") };
        }}
        card={card}
        empty={q ? <EmptyState icon="search" title="Nothing matches" action={<Button size="sm" onClick={() => setQ("")}>Clear the search</Button>} />
          : o.lists === "objects" ? noObjects : <EmptyState icon="bulb" title="No flow yet" action={newFlow}>A timed programme for lights and cameras, played from here or from the tablet.</EmptyState>}
        selected={sel} onSelect={setSel} cursor={cursor} onCursor={setCursor} onOpen={open} />
    </div>
  );
}
export const startScreen = (o: StartOpts) => () => <StartScreen {...o} />;

/** Two flows open at once: one drives the lights, marked in its window and on its task. */
export function TwoWindows({ plays = false }: { plays?: boolean }) {
  const [driver, setDriver] = useState<"night" | "garage">("night"), [front, setFront] = useState<"night" | "garage">("garage");
  const names = { night: NIGHT.name, garage: GARAGE.name }, other = (id: "night" | "garage") => names[id === "night" ? "garage" : "night"];
  const task = (id: "night" | "garage") => ({ id, title: names[id], state: front === id ? ("active" as const) : ("running" as const), icon: <span className="fob-task"><AppIcon {...FLOW_SLATE} size={24} />{driver === id && <i className="fob-task__on" aria-label="Drives the lights" />}</span> });
  const win = (id: "night" | "garage", style: { left: number; top: number; width: number; height: number }) => (
    <AppWindow title={names[id]} icon={<span className="fob-task"><AppIcon {...FLOW_SLATE} size={16} />{driver === id && <i className="fob-task__on" />}</span>} focused={front === id} resizable={false} onFocus={() => setFront(id)} onMinimize={() => {}} onMaximize={() => {}} onClose={() => {}} style={{ ...style, zIndex: front === id ? 2 : 1 }}>
      <FlowWindow flow={id} left={null} slim stageH={250} driving={driver === id ? "this" : "other"} other={other(id)} onDrive={() => setDriver(id)} plays={plays && id === "night"} playing={plays && driver !== id} />
    </AppWindow>
  );
  return (
    <Desktop className="fob-desk" taskbar={<Taskbar style={{ position: "absolute" }} tasks={[task("night"), task("garage")]} onTask={(id) => setFront(id as "night" | "garage")}><TaskbarClock>21:14</TaskbarClock></Taskbar>}>
      {win("night", { left: 16, top: 16, width: 900, height: 840 })}
      {win("garage", { left: 932, top: 16, width: 852, height: 840 })}
    </Desktop>
  );
}
