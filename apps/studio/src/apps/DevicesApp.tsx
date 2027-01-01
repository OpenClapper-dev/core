// The Devices app (docs/features/camera-layouts.md, "Devices"; docs/features/hardware.md; docs/rewrite/ux-6-devices.md):
// the account's registered hardware. In the core that is its phones and tablets, which register themselves; an
// extension adds its kinds to the same registry (devices.ts: the Hardware extension's lights, batteries, cameras and
// transmitters) while the project has it on. Whatever is set on a phone or tablet can be set here: its tabs and its
// camera layout; "Take the settings of another device" copies both. Two views: cards across the full width with what a
// device exposes, ready to use, and a table. State shows in colour. Both group by kind, each group under a heading
// that folds, with Sleep all / Wake all; a tab puts one group in focus; the list narrows by name, connection and
// sleep (#520).
import "../layouts/layouts.css";
import { useEffect, useState } from "preact/hooks";
import {
  BAR_GAP, Badge, Button, Checkbox, Chip, ConnectionMark, DeviceBadge, DeviceCard, DropdownMenu, EmptyState, Highlight, Icon, SearchInput, Segmented, Select, Spinner, Table, TextInput, cx, moved, runEntry, useSort, type CommandMenu, type IconName, type MenuEntry,
} from "@openclapper/design";
import { BUILTIN_LAYOUTS, extensionDef, matchesSearch } from "@openclapper/model";
import type { FileRec } from "../api";
import { deviceViews, phoneTabs, type DeviceFilter, type DeviceSection, type DeviceView } from "../devices";
import * as store from "../files";
import { Frame } from "../Frame";
import { useAppView } from "../prefs";
import { usePending } from "../saving";
import { cardMenu, confirm, contextMenu, toast, toastError } from "../hosts";
import { sendLink, usePhoneLink } from "../phoneLink";
import { type AppProps, appSlate, extensionOn } from "./registry";

/** The core's apps a phone or tablet can show as tabs (its touch forms); Setup is always the last and not listed. */
const CORE_TABS: [string, string, IconName][] = [["camera", "Camera", "camera"], ["files", "Files", "folder"], ["media", "Media", "image"], ["shots", "Shots", "film-frame"], ["sets", "Sets", "home"], ["locations", "Locations", "location"], ["team", "Team", "crew-pass"], ["sketch", "Sketch", "brush"], ["board", "Board", "board"], ["shotlist", "Shot list", "list"]];
interface DeviceBody { kind: "phone" | "tablet"; make: string; model: string; lenses: { id: string; name: string; focal35: number | null }[]; screen: { portrait: { w: number; h: number } } | null; camera?: { portrait: { w: number; h: number }; landscape: { w: number; h: number } } | null; tabs: string[]; app: string; layout?: string }
/** Phones and tablets are one group with one colour, as each hardware type has one. */
const PHONE_COLOR = 6;
const isPhone = (f: FileRec) => { const k = (f.body as { kind?: unknown } | undefined)?.kind; return k === "phone" || k === "tablet"; };
// Which groups are folded is kept in this browser.
const remembered = <T,>(key: string, fallback: T): T => { try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; } };
const remember = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ } };
/** A group of the list with the view that draws its devices (none: the core's phones and tablets). */
type Section = DeviceSection & { view: { v: DeviceView; ctx: unknown } | null };

export function DevicesApp({ setTitle }: AppProps) {
  const { files } = store.useRoot("home");
  const link = usePhoneLink();
  const [view, setView] = useAppView<string>("devices", "view", "cards");
  // The groups folded away, kept in this browser.
  const [folded, setFoldedState] = useState<string[]>(() => remembered("devices.folded", []));
  const fold = (key: string) => setFoldedState((f) => { const next = f.includes(key) ? f.filter((x) => x !== key) : [...f, key]; remember("devices.folded", next); return next; });
  const [asked, setFilter] = useState<DeviceFilter>({});
  const [busy, setBusy] = useState<string | null>(null);
  // The row of the table that was clicked, and the device whose panel is open.
  const [sel, setSel] = useState<string | null>(null), [opened, setOpened] = useState<string | null>(null);
  useEffect(() => { setTitle("Devices"); }, []);
  const all = (files ?? []).filter((f) => f.type === "device").sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
  // Every registered view's hook runs on every render, in the same order (the registry is fixed at start).
  const ctxs = deviceViews().map((v) => v.useContext(all));
  if (!files) return <div className="oc-app st-center"><Spinner /></div>;
  const layouts = files.filter((f) => f.type === "layout");
  const phones = all.filter(isPhone);
  const shown = deviceViews().map((v, i) => ({ v, ctx: ctxs[i], on: extensionOn(v.extension), devices: all.filter((d) => v.kinds.includes(String((d.body as { kind?: unknown }).kind))) }));
  const hidden = shown.filter((x) => !x.on && x.devices.length);
  const devices = [...phones, ...shown.filter((x) => x.on).flatMap((x) => x.devices)];
  const connected = (d: FileRec) => link.phones.some((p) => p.id === d.id);
  const viewOf = (d: FileRec) => shown.find((x) => x.on && x.devices.includes(d));
  // The tabs: every group there is, whatever the filter; a group in focus that is gone (its last device removed) is All.
  const tabs = [
    ...(phones.length ? [{ key: "phones", label: "Phones and tablets", icon: "mobile" as IconName, color: PHONE_COLOR }] : []),
    ...shown.filter((x) => x.on).flatMap((x) => x.v.arrange(x.devices, all, x.ctx, {}).map((g) => ({ key: g.key, label: g.label, ...g.look }))),
  ];
  const filter: DeviceFilter = tabs.some((t) => t.key === asked.group) ? asked : { ...asked, group: undefined };
  // The phones and tablets pass the filter here (they never sleep); each extension's view groups and filters its own.
  const phonesShown = phones.filter((d) => matchesSearch(filter.query ?? "", [d.name]) && (!filter.link || (filter.link === "connected") === connected(d)) && filter.sleep !== "asleep" && (!filter.group || filter.group === "phones"));
  const sections: Section[] = [
    { key: "phones", label: "Phones and tablets", devices: phonesShown, asleep: 0, view: null },
    ...shown.filter((x) => x.on).flatMap((x) => x.v.arrange(x.devices, all, x.ctx, filter).map((g) => ({ ...g, view: { v: x.v, ctx: x.ctx } }))),
  ].filter((g) => g.devices.length);
  const passed = new Set(sections.flatMap((g) => g.devices.map((d) => d.id)));
  const visible = devices.filter((d) => passed.has(d.id));
  const filtering = !!filter.query?.trim() || !!filter.link || !!filter.sleep || !!filter.group;
  // Folding is for the whole list; a group in focus is open.
  const isFolded = (g: Section) => !filter.group && folded.includes(g.key);
  const pick = <K extends "link" | "sleep">(k: K, v: DeviceFilter[K]) => setFilter((f) => ({ ...f, [k]: f[k] === v ? undefined : v }));
  const sleepAll = async (g: Section, asleep: boolean) => {
    setBusy(g.key);
    try { await g.view?.v.setAsleep?.(g.devices, asleep); } finally { setBusy(null); }
  };
  const head = (g: Section) => (
    <>
      <span className="dev-group__name">{g.label}</span><Badge>{g.devices.length}</Badge>
      {g.asleep > 0 && <small className="dev-group__meta">{g.asleep === g.devices.length ? "all asleep" : `${g.asleep} asleep`}</small>}
      <span style={{ flex: 1 }} />
      {g.view?.v.setAsleep && g.asleep < g.devices.length && <Button size="sm" variant="quiet" icon="moon" disabled={busy === g.key} title={`Every device of this group stops connecting until woken`} onClick={() => void sleepAll(g, true)}>Sleep all</Button>}
      {g.view?.v.setAsleep && g.asleep > 0 && <Button size="sm" variant="quiet" icon="sun" disabled={busy === g.key} onClick={() => void sleepAll(g, false)}>Wake all</Button>}
    </>
  );
  const rowOf = (d: FileRec) => {
    const x = viewOf(d);
    const name = <Highlight text={d.name} query={filter.query ?? ""} />;
    if (x) return { id: d.id, name, ...x.v.cells(d, all, x.ctx) };
    const b = d.body as unknown as DeviceBody;
    return {
      id: d.id, name, type: <span className="dev-type"><DeviceBadge icon={b.kind === "tablet" ? "tablet" : "mobile"} color={PHONE_COLOR} size={16} />{b.kind === "tablet" ? "Tablet" : "Phone"}</span>, model: `${b.make} ${b.model}`,
      link: <ConnectionMark tone={connected(d) ? "ok" : "off"} label={connected(d) ? "Connected" : "Registered"} />, battery: "", power: layoutName(b.layout, layouts),
    };
  };
  const cardOf = (d: FileRec) => {
    if (isPhone(d)) return <PhoneCard key={d.id} d={d} devices={phones} layouts={layouts} connected={connected(d)} />;
    const x = viewOf(d);
    if (!x) return null;
    const C = x.v.Card;
    return <C key={d.id} d={d} all={all} ctx={x.ctx} query={filter.query} onOpen={() => setOpened(d.id)} />;
  };
  /** A row's context menu: what the device's card has under ⋯. */
  const rowMenu = (id: string, e: MouseEvent) => {
    const d = all.find((f) => f.id === id)!, x = viewOf(d);
    setSel(id);
    contextMenu(e, x ? x.v.menu(d, all, x.ctx, () => setOpened(id)) : phoneMenu(d, connected(d)));
  };
  const openedAt = all.find((d) => d.id === opened), openedIn = openedAt && viewOf(openedAt), Opened = openedIn?.v.Panel;
  const columns = [{ key: "name", label: "Name" }, { key: "type", label: "Type", width: 150 }, { key: "model", label: "Model" }, { key: "link", label: "Connection", width: 190 }, { key: "battery", label: "Battery", width: 140 }, { key: "power", label: "Power or layout" }];
  const adds = shown.flatMap((x) => (x.on && x.v.commands ? [x.v.commands(all, x.ctx)] : [])), link_ = filter.link ?? "all", sleep = filter.sleep ?? "all";
  const groups = <Segmented label="Show" value={filter.group ?? "all"} onChange={(v) => setFilter((f) => ({ ...f, group: v === "all" ? undefined : v }))}
    options={[{ value: "all", label: "All" }, ...tabs.map((t) => ({ value: t.key, label: t.label, art: t.icon && t.color != null && <DeviceBadge icon={t.icon} color={t.color} size={16} /> }))]} />;
  const chips = (
    <span className="st-inline">
      <Chip selected={filter.link === "connected"} onToggle={() => pick("link", "connected")}>Connected</Chip><Chip selected={filter.link === "not"} onToggle={() => pick("link", "not")}>Not connected</Chip>
      <Chip selected={filter.sleep === "awake"} onToggle={() => pick("sleep", "awake")}>Awake</Chip><Chip selected={filter.sleep === "asleep"} onToggle={() => pick("sleep", "asleep")}>Asleep</Chip>
    </span>
  );
  const menus: CommandMenu[] = [
    { id: "file", label: "File", entries: adds.flatMap((x) => x.file) },
    { id: "view", label: "View", entries: [
      { id: "view", label: "View", inline: true, value: view, pick: setView, options: [{ value: "cards", icon: "grid", label: "Cards" }, { value: "table", icon: "list", label: "Table" }] }, "-",
      tabs.length > 1 && { id: "group", label: "Show", value: filter.group ?? "all", pick: (g) => setFilter((f) => ({ ...f, group: g === "all" ? undefined : g })), options: [{ value: "all", label: "All" }, ...tabs.map((t) => ({ value: t.key, label: t.label }))], button: { draw: () => groups } },
      { id: "filters", label: "Only", disabled: !devices.length, button: { draw: () => chips }, items: [
        { id: "only-link", label: "Connection", inline: true, value: link_, pick: (x) => setFilter((f) => ({ ...f, link: x === "all" ? undefined : (x as DeviceFilter["link"]) })), options: [{ value: "all", label: "Connected or not" }, { value: "connected", label: "Connected" }, { value: "not", label: "Not connected" }] }, "-",
        { id: "only-sleep", label: "Sleep", inline: true, value: sleep, pick: (x) => setFilter((f) => ({ ...f, sleep: x === "all" ? undefined : (x as DeviceFilter["sleep"]) })), options: [{ value: "all", label: "Awake or asleep" }, { value: "awake", label: "Awake" }, { value: "asleep", label: "Asleep" }] },
      ] },
      { id: "clear", label: "Clear the search and filters", icon: "close", disabled: !filtering, run: () => setFilter({}) },
      ...(adds.some((x) => x.view?.length) ? ["-" as const, ...adds.flatMap((x) => x.view ?? [])] : []),
    ] },
    ...adds.map((x) => x.menu),
  ];
  return (
    <Frame app="devices" slate={appSlate("devices")} name="Devices" menus={menus} bar={["group", "filters", BAR_GAP, "view", ...adds.flatMap((x) => x.bar)]}
      search={devices.length > 0 ? <SearchInput size="sm" value={filter.query ?? ""} onChange={(q) => setFilter((f) => ({ ...f, query: q }))} placeholder="Names" style={{ width: 190 }} /> : undefined}
      status={<>{filtering ? `${visible.length} of ${devices.length} devices` : `${devices.length} device${devices.length === 1 ? "" : "s"}`} · <span title="The device link: which of your phones and tablets have the app open now">{!link.open ? "device link offline" : `${link.phones.length || "no"} phone${link.phones.length === 1 ? "" : "s"} or tablet${link.phones.length === 1 ? "" : "s"} connected now`}</span></>}>
      <div className="dev-body">
        {hidden.length > 0 && <p className="dev-hidden">{hidden.map((x) => `${x.devices.length} device${x.devices.length === 1 ? "" : "s"} need${x.devices.length === 1 ? "s" : ""} the ${extensionDef(x.v.extension)?.name ?? x.v.extension} extension, which this project has off.`).join(" ")}</p>}
        {!devices.length ? <EmptyState icon="mobile" title="No devices yet">Sign in to the app on a phone or tablet and it appears here.</EmptyState>
          : !visible.length ? <EmptyState icon="search" title="No device matches" action={<Button size="sm" variant="secondary" icon="close" onClick={() => setFilter({})}>Clear the filters</Button>}>{filtering ? "" : "Nothing to show."}</EmptyState>
          : view === "table" ? <Table selected={sel ? [sel] : []} onSelect={([id]) => setSel(id)} rowProps={(id) => ({ onContextMenu: (e: MouseEvent) => rowMenu(id, e) })} columns={columns} groups={sections.map((g) => ({ id: g.key, head: head(g), rows: g.devices.map(rowOf), collapsed: isFolded(g), onToggle: filter.group ? undefined : () => fold(g.key) }))} />
          : sections.map((g) => (
            <section key={g.key} className={cx("dev-group", isFolded(g) && "is-folded")}>
              <header className={cx("dev-group__head", !filter.group && "is-foldable")} onClick={filter.group ? undefined : (e) => { if (!(e.target as Element).closest("button") || (e.target as Element).closest(".dev-group__fold")) fold(g.key); }}>
                {!filter.group && <button type="button" className="dev-group__fold" aria-expanded={!isFolded(g)} aria-label={isFolded(g) ? "Unfold the group" : "Fold the group"}><Icon name={isFolded(g) ? "chevron-right" : "chevron-down"} size={14} /></button>}
                {head(g)}
              </header>
              {!isFolded(g) && <div className="dev-cards">{g.devices.map(cardOf)}</div>}
            </section>
          ))}
        {Opened && <Opened d={openedAt!} all={all} ctx={openedIn!.ctx} onClose={() => setOpened(null)} />}
      </div>
    </Frame>
  );
}

const layoutName = (id: string | undefined, layouts: FileRec[]) => (id === "camera" || id === "viewfinder" ? BUILTIN_LAYOUTS[id].name : layouts.find((l) => l.id === id)?.name ?? (id ? "A layout that is gone (Viewfinder)" : "Viewfinder"));

async function removePhone(d: FileRec) {
  if (!(await confirm({ danger: true, title: `Delete “${d.name}”?`, message: "It goes to the recycle bin. When the app runs on it again, it registers again with its tabs and layout as they were.", confirmLabel: "Delete" }))) return;
  try { await store.bin("home", [d.id]); } catch (e) { toastError(e); }
}
/** What can be done with a phone or tablet: the card's ⋯, and the right-click on its card or its row in the table. */
const phoneMenu = (d: FileRec, connected: boolean): MenuEntry[] => [
  { id: "readout", label: "Read out again", icon: "refresh", disabled: !connected, run: () => sendLink({ ch: "link", type: "readout" }) }, { separator: true },
  { id: "remove", label: "Delete…", icon: "trash", danger: true, run: () => void removePhone(d) },
];

/** A phone or tablet: what it reported, its tabs and its camera layout. */
function PhoneCard({ d, devices, layouts, connected }: { d: FileRec; devices: FileRec[]; layouts: FileRec[]; connected: boolean }) {
  const [b, edit] = usePending(d.body as unknown as DeviceBody);
  const save = (change: Partial<DeviceBody>) => void edit((x) => ({ ...x, ...change }), (body) => store.saveBody(d, body as unknown as Record<string, unknown>).catch(toastError));
  const offered: [string, string, IconName][] = [...CORE_TABS, ...phoneTabs().filter((t) => extensionOn(t.extension)).map((t): [string, string, IconName] => [t.id, t.label, t.icon])];
  const tabs = b.tabs.filter((t) => t !== "setup");
  // Tabs of an extension the project has off stay in the choice, unseen.
  const kept = tabs.filter((t) => !offered.some(([id]) => id === t) && !CORE_TABS.some(([id]) => id === t));
  const shownTabs = tabs.filter((t) => !kept.includes(t));
  const setTabs = (t: string[]) => save({ tabs: [...t, ...kept, "setup"] });
  // The tabs in the phone's order, dragged into another (Alt + ↑/↓ on the grip does the same by keyboard).
  const sort = useSort("y", (from, to) => setTabs(moved(shownTabs, from, to)));
  const labelOf = (t: string) => offered.find(([id]) => id === t)?.[1] ?? t;
  const others = devices.filter((x) => x.id !== d.id);
  const take = (from: FileRec) => { const fb = from.body as unknown as DeviceBody; save({ tabs: fb.tabs, layout: fb.layout ?? "viewfinder" }); toast(`“${d.name}” has the tabs and camera layout of “${from.name}” now`, { tone: "info" }); };
  const menu = phoneMenu(d, connected);
  return (
    <DeviceCard onContextMenu={(e) => cardMenu(e, menu)} icon={b.kind === "tablet" ? "tablet" : "mobile"} color={PHONE_COLOR}
      name={<TextInput size="sm" value={d.name} required aria-label="Name" maxLength={120} onCommit={(to) => store.rename(d, to).catch(toastError)} />}
      sub={`${b.kind === "tablet" ? "Tablet" : "Phone"} · ${b.make} ${b.model} · app ${b.app || "?"}`}
      connection={<ConnectionMark tone={connected ? "ok" : "off"} label={connected ? "Connected" : "Registered"} />}
      actions={<DropdownMenu size="sm" variant="quiet" icon="more" align="end" items={menu} onSelect={(id) => runEntry(menu, id)} />}>
      <div className="dev-part">
        <h4>What it reported</h4>
        <p className="dev-fact">Screen {b.screen ? `${b.screen.portrait.w} × ${b.screen.portrait.h}` : "unknown"}{b.camera ? ` · camera area ${b.camera.portrait.w} × ${b.camera.portrait.h}` : ""}</p>
        <p className="dev-fact">{b.lenses.length ? b.lenses.map((l) => `${l.name}${l.focal35 ? ` (${l.focal35} mm)` : " (no focal length)"}${(l as { off?: boolean }).off ? ", switched off" : ""}`).join(", ") : "No lenses reported yet"}</p>
      </div>
      <div className="dev-part">
        <h4>Tabs</h4>
        <ul className="dev-tabs">
          {shownTabs.map((t, i) => (
            <li key={t} data-sort className="is-sortable" style={sort.style(i)} onPointerDown={sort.start(i)}><Checkbox checked onChange={() => setTabs(shownTabs.filter((x) => x !== t))}>{labelOf(t)}</Checkbox><span style={{ flex: 1 }} />
              <button type="button" className="dev-tabs__grip" aria-label={`Move ${labelOf(t)}: drag, or Alt with the up and down arrows`} title="Drag to move" onKeyDown={sort.keys(i)}><Icon name="grip" size={14} /></button></li>
          ))}
          {sort.ghost((i) => <div className="dev-tabs__ghost"><Checkbox checked onChange={() => {}}>{labelOf(shownTabs[i])}</Checkbox><span style={{ flex: 1 }} /><Icon name="grip" size={14} /></div>)}
          {offered.filter(([id]) => !shownTabs.includes(id)).map(([id, label]) => <li key={id} className="is-off"><Checkbox checked={false} onChange={() => setTabs([...shownTabs, id])}>{label}</Checkbox></li>)}
          <li className="is-fixed"><Icon name="settings" size={14} />Settings, always last</li>
        </ul>
      </div>
      <div className="dev-part">
        <h4>Camera layout</h4>
        <Select size="sm" value={b.layout ?? "viewfinder"} onChange={(v) => save({ layout: v })} options={[{ value: "camera", label: "Camera (built in)" }, { value: "viewfinder", label: "Viewfinder (built in)" }, ...layouts.map((l) => ({ value: l.id, label: l.name }))]} />
        {others.length > 0 && (
          <div className="dev-take">
            <h4>Take the settings of another device</h4>
            <DropdownMenu size="sm" variant="secondary" icon="copy" label="Its tabs and layout from…" items={others.map((o) => ({ id: o.id, label: o.name }))} onSelect={(id) => take(others.find((o) => o.id === id)!)} />
          </div>
        )}
      </div>
    </DeviceCard>
  );
}

