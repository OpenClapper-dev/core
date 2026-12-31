// The Hardware extension in the Studio's Devices app (docs/features/hardware.md, U6): a card per device with its
// first controls ready to use, a panel with everything its catalogue model exposes, table cells, the proxy pill and
// Add a device. Commands go to the phone that holds the connections, through the link's `hardware` channel.
import "./hardware.css";
import { useEffect, useState } from "preact/hooks";
import {
  Banner, BatteryBar, Button, ConnectionMark, DeviceBadge, DeviceCard, Dialog, DropdownMenu, EmptyState, Highlight, List, ListRow, PropertyList, PropertyRow, Select, Spinner, Switch, TextInput, cx, type IconName, type Tone,
  type Command, type CommandMenu,
} from "@openclapper/design";
import {
  CATALOGUE, PROVISION_STAGE_LABELS, TYPE_LABELS, controlGroups, formatValue, groupDevices, modelName, modelOf, reconnectScope, stateValue, CCU_PARAMS,
  type FixtureLive, type HardwareBody, type HardwareType, type Model, type ScannedDevice,
} from "@openclapper/ext-hardware";
import { ApiError, putFile, send, type FileRec } from "../../api";
import * as store from "../../files";
import { confirm, openDialog, toast, toastError } from "../../hosts";
import type { DeviceCells, DeviceFilter, DeviceSection } from "../../devices";
import { usePrefs } from "../../prefs";
import { ControlView, useHeld } from "./Controls";
import { openLightParams } from "./lightParams";
import { claim, command, isBusy, request, useHardware, type HardwareCtx } from "./link";

export const TYPE_LOOK: Record<HardwareType, { icon: IconName; color: number }> = { light: { icon: "light-fixture", color: 3 }, battery: { icon: "battery", color: 4 }, camera: { icon: "video", color: 1 }, transmitter: { icon: "antenna", color: 8 } };
export const bodyOf = (d: FileRec) => d.body as unknown as HardwareBody;
export const liveOf = (ctx: HardwareCtx, id: string): FixtureLive | undefined => ctx.state?.devices.find((x) => x.id === id);

/** How a device's connection reads, in colour. */
export function linkOf(d: FileRec, ctx: HardwareCtx): { tone: Tone; label: string } {
  const b = bodyOf(d), m = modelOf(b.model), l = liveOf(ctx, d.id);
  if (b.asleep) return { tone: "off", label: "Asleep · not connecting" };
  if (m?.transport === "wifi") return { tone: "off", label: "On the phone only" };
  if (!ctx.state) return { tone: "off", label: ctx.link.open ? "No proxy" : "Device link offline" };
  switch (l?.link) {
    case "ready": return { tone: "ok", label: "Connected" };
    case "silent": return { tone: "warn", label: "In the mesh, not answering (off?)" };
    case "waiting": return { tone: "warn", label: "Waiting to connect" };
    case "absent": return { tone: "off", label: "Not in range" };
    case "connecting": return { tone: "warn", label: "Connecting…" };
    case "retrying": return { tone: "warn", label: `Reconnecting (try ${l.attempt + 1})${l.error ? ` · ${l.error}` : ""}` };
    case "failed": return { tone: "danger", label: l.error ?? "Cannot connect" };
    default: return { tone: "off", label: "Not connected" };
  }
}
/** Its own charge, or that of the battery it runs on. */
function chargeOf(d: FileRec, all: FileRec[], ctx: HardwareCtx): { charge?: number; minutes?: number; from?: string; known: boolean } {
  const own = liveOf(ctx, d.id)?.telemetry;
  if (own?.battery !== undefined) return { charge: own.battery, minutes: own.minutesLeft, known: true };
  const m = modelOf(bodyOf(d).model);
  const bat = bodyOf(d).poweredBy ? all.find((x) => x.id === bodyOf(d).poweredBy) : undefined;
  if (bat) { const t = liveOf(ctx, bat.id)?.telemetry; return { charge: t?.battery, minutes: t?.minutesLeft, from: bat.name, known: true }; }
  return { known: !!m?.states.some((s) => s.id === "battery") };
}
const powerText = (d: FileRec, all: FileRec[]) => {
  const b = bodyOf(d), m = modelOf(b.model)!;
  if (m.powers) { const p = all.filter((x) => (x.body as { poweredBy?: unknown }).poweredBy === d.id); return p.length ? `Powers ${p.map((x) => x.name).join(", ")}` : "Powers nothing"; }
  if (m.takesBattery) return b.poweredBy ? `On ${all.find((x) => x.id === b.poweredBy)?.name ?? "a battery that is gone (socket)"}` : "On a socket";
  return m.states.some((s) => s.id === "battery") ? "Own battery" : "Own power";
};

export function useContext(_files: FileRec[]) {
  // While the Devices app is open, every light answers its controls (#426): no light is passive meanwhile.
  useEffect(() => { claim("devices", { hand: true }); return () => claim("devices", null); }, []);
  return useHardware();
}

/**
 * Passive mode on a light (#426): Keep on holds it on while nothing else does (no flow Live, no Devices app or
 * Hardware tab open); a line says when it is kept at 0 now.
 */
function KeepOn({ d, live }: { d: FileRec; live: FixtureLive | undefined }) {
  const b = bodyOf(d), m = modelOf(b.model);
  if (m?.type !== "light" || b.asleep) return null;
  const set = async (on: boolean) => {
    try { await store.changeBody(d, ({ keepOn: _was, ...x }) => (on ? { ...x, keepOn: true } : x)); request({ type: "sync" }); } catch (e) { toastError(e); }
  };
  return (
    <div className="hw-keep">
      <Switch checked={!!b.keepOn} onChange={(on: boolean) => void set(on)}>Keep on</Switch>
      <small className="hw-note">{live?.hold === "flowOff" ? "Kept at 0 % by a flow set to Passive." : b.keepOn ? "Stays on when nothing drives it." : "Goes to 0 % when nothing drives it (passive)."}</small>
    </div>
  );
}

/**
 * Reconnect one device (#519), on the phone that holds the connections: what it takes along (a mesh light: its whole
 * network) is in the label. Null while no device holds them, asleep, or without a Bluetooth link.
 */
function reconnectOf(d: FileRec, all: FileRec[], ctx: HardwareCtx): { label: string; run: () => void } | null {
  const b = bodyOf(d);
  const scope = ctx.state && !b.asleep ? reconnectScope({ id: d.id, body: b }, all.map((x) => ({ id: x.id, body: bodyOf(x) }))) : null;
  if (!scope) return null;
  return { label: scope.label, run: () => { request({ type: "reconnect", device: d.id }); toast(scope.devices.length > 1 ? `Reconnecting the mesh: ${scope.devices.length} lights` : `Reconnecting ${d.name}`, { tone: "info" }); } };
}

export function cells(d: FileRec, all: FileRec[], ctx: HardwareCtx): DeviceCells {
  const m = modelOf(bodyOf(d).model)!;
  const l = linkOf(d, ctx), ch = chargeOf(d, all, ctx);
  const re = reconnectOf(d, all, ctx);
  return {
    type: <span className="dev-type"><DeviceBadge icon={TYPE_LOOK[m.type].icon} color={TYPE_LOOK[m.type].color} size={16} />{TYPE_LABELS[m.type].label}</span>,
    model: modelName(m), link: <span className="hw-link"><ConnectionMark tone={l.tone} label={l.label} />{re && <Button size="sm" variant="quiet" icon="refresh" label={re.label} title={re.label} onClick={re.run} />}</span>, battery: ch.known ? <BatteryBar charge={ch.charge} minutes={ch.minutes} /> : "", power: powerText(d, all),
  };
}

/** A device across the width: who it is, its connection and battery, its first controls; Open shows everything. */
export function Card({ d, all, ctx, query }: { d: FileRec; all: FileRec[]; ctx: HardwareCtx; query?: string }) {
  const b = bodyOf(d), m = modelOf(b.model)!;
  const [open, setOpen] = useState(false);
  const l = liveOf(ctx, d.id), link = linkOf(d, ctx), ch = chargeOf(d, all, ctx);
  const held = useHeld();
  // What the account hides of this model (#426, View › Light parameters…).
  const hidden = usePrefs().lightParamsHidden?.[m.id];
  const first = controlGroups(m, "everywhere", hidden)[0];
  const quick = first?.controls.filter((c) => c.kind !== "outputs" && c.kind !== "effect").slice(0, m.type === "camera" ? 2 : 5) ?? [];
  const ready = l?.link === "ready" && !isBusy(d.id);
  return (
    <>
      <DeviceCard icon={TYPE_LOOK[m.type].icon} color={TYPE_LOOK[m.type].color} name={<Highlight text={d.name} query={query ?? ""} />} sub={modelName(m)} off={b.asleep || (!ready && m.transport !== "wifi")} onOpen={() => setOpen(true)}
        connection={<ConnectionMark tone={link.tone} label={link.label} />} battery={ch.known ? <BatteryBar charge={ch.charge} minutes={ch.minutes} label={ch.from ? `Battery ${ch.from}` : "Charge"} /> : undefined}
        actions={<DeviceMenu d={d} all={all} ctx={ctx} onOpen={() => setOpen(true)} />}>
        {quick.map((c) => <ControlView key={c.id} m={m} c={c} live={l} held={held} disabled={!ready} send={(cmd) => command(d.id, cmd)} />)}
        {isBusy(d.id) && <span className="hw-note">A flow drives it now</span>}
        <KeepOn d={d} live={l} />
        {m.type === "camera" && l?.telemetry?.camera?.timecode && <span className="hw-tc">{l.telemetry.camera.timecode}</span>}
        {m.feeds.length > 0 && <span className="hw-note">{m.feeds.map((f) => `${f.label}: on the phone only`).join(" · ")}</span>}
        {m.type === "battery" && <span className="hw-note">{powerText(d, all)}</span>}
        {(m.takesBattery || m.powers) && m.type !== "battery" && <span className="hw-note">{powerText(d, all)}</span>}
      </DeviceCard>
      {open && <Panel d={d} all={all} ctx={ctx} onClose={() => setOpen(false)} />}
    </>
  );
}

function DeviceMenu({ d, all, ctx, onOpen }: { d: FileRec; all: FileRec[]; ctx: HardwareCtx; onOpen: () => void }) {
  const b = bodyOf(d);
  const re = reconnectOf(d, all, ctx);
  return (
    <DropdownMenu size="sm" variant="quiet" icon="more" align="end"
      items={[{ id: "open", label: "Open", icon: "external" }, ...(re ? [{ id: "reconnect", label: re.label, icon: "refresh" as const }] : []), { id: "sleep", label: b.asleep ? "Wake" : "Sleep", icon: b.asleep ? "sun" : "moon" }, { separator: true }, { id: "remove", label: "Delete…", icon: "trash", danger: true }]}
      onSelect={(x) => { if (x === "open") onOpen(); else if (x === "reconnect") re?.run(); else if (x === "sleep") void sleep(d, ctx); else void remove(d); }} />
  );
}

/** The list by kind, filtered (#520, `groupDevices`): connected is what the connection mark calls Connected. */
export const arrange = (devices: FileRec[], _all: FileRec[], ctx: HardwareCtx, filter: DeviceFilter): DeviceSection[] => groupDevices(devices, (d) => linkOf(d, ctx).tone === "ok", filter).map((g) => { const m = modelOf(bodyOf(g.devices[0]).model); return { ...g, look: m && TYPE_LOOK[m.type] }; });

/** Sleep or wake a whole group (#520): those not yet so, saved together, then the proxy reads its list again once. */
export async function setAsleep(devices: FileRec[], asleep: boolean) {
  const todo = devices.filter((d) => !!bodyOf(d).asleep !== asleep);
  if (!todo.length) return;
  const done = await Promise.allSettled(todo.map((d) => putFile(d.id, { body: { ...d.body, asleep } })));
  await store.loadRoot("home");
  request({ type: "sync" });
  const failed = done.filter((x): x is PromiseRejectedResult => x.status === "rejected");
  const ok = todo.length - failed.length;
  if (ok) toast(`${ok} device${ok === 1 ? "" : "s"} ${asleep ? "asleep" : "woken"}`, { tone: "info" });
  if (failed.length) toastError(failed[0].reason);
}

async function sleep(d: FileRec, _ctx: HardwareCtx) {
  const b = bodyOf(d);
  try { await store.changeBody(d, (x) => ({ ...x, asleep: !b.asleep })); request({ type: "sync" }); toast(b.asleep ? `${d.name} woken` : `${d.name} asleep`, { tone: "info" }); } catch (e) { toastError(e); }
}
async function remove(d: FileRec) {
  const m = modelOf(bodyOf(d).model)!;
  if (!(await confirm({ danger: true, title: `Delete “${d.name}”?`, message: m.transport === "mesh" && bodyOf(d).mesh ? "It goes to the recycle bin. The light keeps your network keys until it is reset on the light itself." : "It goes to the recycle bin.", confirmLabel: "Delete" }))) return;
  try { await store.bin("home", [d.id]); request({ type: "sync" }); } catch (e) { toastError(e); }
}

/** Everything a device exposes, its readings, pairing, power, sleep, name. */
function Panel({ d, all, ctx, onClose }: { d: FileRec; all: FileRec[]; ctx: HardwareCtx; onClose: () => void }) {
  const b = bodyOf(d), m = modelOf(b.model)!;
  const l = liveOf(ctx, d.id), link = linkOf(d, ctx);
  const ready = l?.link === "ready" && !isBusy(d.id);
  const held = useHeld();
  const groups = controlGroups(m, "everywhere", usePrefs().lightParamsHidden?.[m.id]);
  const [shut, setShut] = useState(() => new Set(groups.filter((g) => g.folded).map((g) => g.group)));
  const prov = ctx.provision?.device === d.id ? ctx.provision : null;
  const re = reconnectOf(d, all, ctx);
  const batteries = all.filter((x) => modelOf(bodyOf(x).model)?.powers);
  const rename = (to: string) => store.rename(d, to).then(() => request({ type: "sync" }), toastError);
  const power = async (battery: string | null) => {
    try { await send("PUT", `/api/hardware/devices/${d.id}/power`, { battery }); await store.loadRoot("home"); request({ type: "sync" }); } catch (e) { toastError(e); }
  };
  const cam = l?.telemetry?.camera;
  const params = Object.entries(cam?.params ?? {}).sort(([a], [x]) => a.localeCompare(x, undefined, { numeric: true }));
  return (
    <Dialog fixed className="hw-panel" title={<span className="hw-panel__title"><DeviceBadge icon={TYPE_LOOK[m.type].icon} color={TYPE_LOOK[m.type].color} size={20} />{d.name}<small>{modelName(m)}</small></span>} onClose={onClose}>
      <div className="hw-panel__state"><ConnectionMark tone={link.tone} label={link.label} />{cam?.timecode && <span className="hw-tc">{cam.timecode}</span>}{cam?.protocolVersion && <small>protocol {cam.protocolVersion}</small>}
        {re && <Button size="sm" variant="secondary" icon="refresh" disabled={prov?.phase === "running"} title={b.mesh ? "The lights of one mesh network share one connection: all of them reconnect, nothing else. Their groups are kept." : "Drops this device's connection and connects again; the others stay"} onClick={re.run}>{re.label}</Button>}</div>
      {m.type === "camera" && !ready && <p className="st-note">First connection: the camera shows a 6-digit PIN in its Bluetooth menu; type it into the pairing dialog on the proxy. Bluetooth must be on in the camera's Setup menu.</p>}
      {m.feeds.length > 0 && <Banner tone="info" title={`${m.feeds.map((f) => f.label).join(", ")}: on the phone only`}>It comes over the transmitter's own Wi-Fi, which only the phone joins. Open it in Hardware on the phone.</Banner>}

      {m.transport === "mesh" && (
        <section className="hw-group">
          <h4>Pairing</h4>
          {prov && <Banner tone={prov.phase === "error" ? "danger" : prov.phase === "done" ? "success" : "info"} title={prov.phase === "error" ? prov.error ?? "Pairing failed" : prov.phase === "done" ? "Paired" : prov.stage ? PROVISION_STAGE_LABELS[prov.stage] : "Starting…"} />}
          {!b.mesh && <p className="st-note">Not paired with your network yet. Remove the light from Sidus Link first, or reset it.</p>}
          <div className="hw-row">
            <Button size="sm" variant={b.mesh ? "secondary" : "primary"} icon="bluetooth" disabled={!ctx.state || prov?.phase === "running"} onClick={() => request({ type: "provision", device: d.id })}>{b.mesh ? "Run setup again" : "Pair with OpenClapper"}</Button>
            {b.mesh && <Button size="sm" variant="secondary" icon="refresh" disabled={!ctx.state || prov?.phase === "running"} onClick={() => request({ type: "provision", device: d.id, fresh: true })}>Pair again (after a reset)</Button>}
          </div>
        </section>
      )}

      {groups.map((g) => (
        <section key={g.group} className={cx("hw-group", shut.has(g.group) && "is-shut")}>
          <h4><button type="button" onClick={() => setShut((s) => { const n = new Set(s); if (n.has(g.group)) n.delete(g.group); else n.add(g.group); return n; })} aria-expanded={!shut.has(g.group)}>{g.group}</button></h4>
          {!shut.has(g.group) && <div className="hw-ctls">{g.controls.map((c) => <ControlView key={c.id} m={m} c={c} live={l} held={held} disabled={!ready} send={(cmd) => command(d.id, cmd)} />)}</div>}
        </section>
      ))}

      {m.states.length > 0 && (
        <section className="hw-group"><h4>Reported</h4>
          <PropertyList>{m.states.map((s) => <PropertyRow key={s.id} label={s.label}>{formatValue(s.format, stateValue(s, l))}</PropertyRow>)}</PropertyList>
        </section>
      )}
      {m.type === "camera" && (
        <>
          <section className="hw-group is-shut-able"><h4>{`Reported by the camera (${params.length})`}</h4>
            {params.length ? <dl className="hw-facts">{params.map(([k, v]) => <><dt key={`${k}-k`} title={k}>{CCU_PARAMS[k]?.name ?? `Undocumented ${k}`}</dt><dd key={`${k}-v`}>{typeof v === "string" ? v : v.map((x) => (Number.isInteger(x) ? String(x) : x.toFixed(2))).join(", ")}</dd></>)}</dl> : <p className="st-note">Nothing yet: the camera reports its settings after pairing.</p>}
          </section>
          <section className="hw-group"><h4>Incoming log</h4><pre className="hw-log">{(cam?.log ?? []).join("\n") || "—"}</pre></section>
        </>
      )}

      <section className="hw-group">
        <h4>Power</h4>
        {m.takesBattery ? (
          <Select size="sm" aria-label="Runs on" value={b.poweredBy ?? ""} onChange={(v: string) => void power(v || null)}
            options={[{ value: "", label: "A socket" }, ...batteries.map((x) => { const other = all.find((y) => y.id !== d.id && (y.body as { poweredBy?: unknown }).poweredBy === x.id); return { value: x.id, label: other ? `${x.name} (now on ${other.name})` : x.name }; })]} />
        ) : <p className="st-note">{powerText(d, all)}</p>}
      </section>

      <section className="hw-group">
        <h4>Device</h4>
        <div className="hw-row">
          <TextInput size="sm" value={d.name} required aria-label="Name" maxLength={120} onCommit={rename} />
          <Button size="sm" variant="secondary" icon={b.asleep ? "sun" : "moon"} onClick={() => void sleep(d, ctx)}>{b.asleep ? "Wake" : "Sleep"}</Button>
          <Button size="sm" variant="danger" icon="trash" onClick={() => void remove(d).then(onClose)}>Delete…</Button>
        </div>
        <p className="st-note">An asleep device gets no connection attempts until it is woken. {m.pairing}</p>
      </section>
    </Dialog>
  );
}

/** The toolbar's parts: which phone holds the connections, Reconnect all, Add a device. */
/** The commands of the Devices window: Add a device, what shows of a light, and the menu Connections. */
export function commands(files: FileRec[], ctx: HardwareCtx): { file: Command[]; view: Command[]; menu: CommandMenu; bar: string[] } {
  const s = ctx.state, phones = ctx.link.phones.filter((x): x is { id: string; name: string } => !!x.id);
  const pick = (v: string) => { request({ type: "proxy.ask", phone: v || null }); toast(v ? "Asked the device to be the proxy" : "Asked the proxy to switch off", { tone: "info" }); };
  // Which device holds the connections (#426): one, picked from the connected phones and tablets; it takes them, the other lets go.
  const picker = (
    <span className={cx("lay-pick", s ? "is-preview" : ctx.link.phones.length ? "is-connected" : "is-none")} title="The proxy: the phone or tablet that holds the Bluetooth connections. Pick another to hand them over; the app has to be open there."><i />
      <Select size="sm" aria-label="Proxy" value={s?.phone.id ?? ""} onChange={pick}
        options={[{ value: "", label: s ? "Switch the proxy off" : ctx.link.phones.length ? "No proxy · pick a device" : "No proxy · no device connected" },
          ...phones.map((x) => ({ value: x.id, label: `${x.id === s?.phone.id ? "Proxy:" : "Switch to"} ${x.name || "a device"}` }))]} />
    </span>
  );
  return {
    file: [{ id: "add-device", label: "Add a device…", icon: "plus", button: { text: true }, run: () => openDialog((close) => <AddDevice files={files} onClose={close} />) }],
    view: [{ id: "light-parameters", label: "Light parameters…", icon: "sliders", run: () => openLightParams(files.map((f) => String(bodyOf(f).model))) }],
    menu: { id: "connections", label: "Connections", entries: [
      { id: "proxy", label: "Proxy", disabled: !s && !phones.length, value: s?.phone.id ?? "", pick, options: [{ value: "", label: "None" }, ...phones.map((x) => ({ value: x.id, label: x.name || "A device" }))], button: { draw: () => picker } },
      { id: "reconnect", label: "Reconnect all", icon: "refresh", disabled: !s, button: { text: true }, run: () => { request({ type: "reconnect" }); toast("Reconnecting, one device at a time", { tone: "info" }); } },
    ] },
    bar: ["proxy", "add-device"],
  };
}

/** Add a device (U6): the proxy phone scans; the list shows what it found beside the catalogue; pick, confirm the model, name it. */
function AddDevice({ onClose }: { files: FileRec[]; onClose: () => void }) {
  const ctx = useHardware();
  const [picked, setPicked] = useState<ScannedDevice | null>(null);
  const [model, setModel] = useState<Model | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const proxy = !!ctx.state;
  useEffect(() => { if (proxy) request({ type: "scan", on: true }); return () => request({ type: "scan", on: false }); }, [proxy]);
  const scan = ctx.scan;
  const save = async () => {
    if (!model) return;
    setBusy(true);
    try {
      const id = crypto.randomUUID();
      await send("POST", "/api/hardware/devices", { id, model: model.id, address: model.transport === "wifi" ? null : picked?.address, ...(name.trim() ? { name: name.trim() } : {}) });
      await store.loadRoot("home");
      request({ type: "sync" });
      if (model.transport === "mesh") setTimeout(() => request({ type: "provision", device: id }), 500);
      toast(model.transport === "mesh" ? "Added; the phone pairs it now" : "Added", { tone: "info" });
      onClose();
    } catch (e) { toastError(e instanceof ApiError ? e : e); } finally { setBusy(false); }
  };
  return (
    <Dialog fixed className="hw-add" title={model ? modelName(model) : picked ? (picked.name ?? picked.address) : "Add a device"} onClose={onClose}
      footer={model ? <><Button variant="quiet" onClick={() => setModel(null)}>Back</Button><Button variant="primary" icon="plus" disabled={busy} onClick={() => void save()}>{model.transport === "mesh" ? "Add and pair" : "Add"}</Button></> : picked ? <Button variant="quiet" onClick={() => setPicked(null)}>Back</Button> : undefined}>
      {model ? (
        <>
          <label className="hw-ctl"><small>Name</small><TextInput value={name} placeholder={modelName(model)} maxLength={120} onInput={(e) => setName(e.currentTarget.value)} /></label>
          <p className="st-note">{model.pairing}</p>
        </>
      ) : picked ? (
        <List className="hw-add__models">
          {[...picked.kinds.map((k) => modelOf(k)).filter((x): x is Model => !!x), ...CATALOGUE.filter((x) => x.transport !== "wifi" && !picked.kinds.includes(x.id))].map((x, i) => (
            <ListRow key={x.id} leading={<DeviceBadge icon={TYPE_LOOK[x.type].icon} color={TYPE_LOOK[x.type].color} size={20} />} meta={i < picked.kinds.length ? "Likely" : TYPE_LABELS[x.type].label} onClick={() => setModel(x)}>{modelName(x)}</ListRow>
          ))}
        </List>
      ) : (
        <div className="hw-add__cols">
          <section>
            <h4>{proxy ? (scan?.phase === "scanning" ? "Found nearby · scanning…" : "Found nearby") : "Found nearby"}</h4>
            {!proxy && <Banner tone="info" title="No proxy">A phone or tablet does the scanning: open Hardware on it and switch its proxy on.</Banner>}
            {scan?.phase === "error" && <Banner tone="danger" title={scan.message ?? "Scan failed"} />}
            {proxy && !scan?.found.length && (scan?.phase === "scanning" ? <Spinner /> : <EmptyState icon="bluetooth" title="Nothing found">Switch the light or camera on and keep it close to the phone.</EmptyState>)}
            <List>{scan?.found.map((f) => (
              <ListRow key={f.address} leading={<DeviceBadge icon={f.kinds.length ? TYPE_LOOK[modelOf(f.kinds[0])!.type].icon : "bluetooth"} color={f.kinds.length ? TYPE_LOOK[modelOf(f.kinds[0])!.type].color : 0} size={20} />}
                meta={[f.kinds.length ? `Likely ${modelName(modelOf(f.kinds[0])!)}` : null, f.address, f.rssi !== null ? `${f.rssi} dBm` : null].filter(Boolean).join(" · ")} onClick={() => setPicked(f)}>{f.name ?? f.address}</ListRow>
            ))}</List>
            {proxy && <Button size="sm" variant="quiet" icon="refresh" disabled={scan?.phase === "scanning"} onClick={() => request({ type: "scan", on: true })}>Scan again</Button>}
          </section>
          <section>
            <h4>Supported hardware</h4>
            <List>{CATALOGUE.map((x) => (
              <ListRow key={x.id} leading={<DeviceBadge icon={TYPE_LOOK[x.type].icon} color={TYPE_LOOK[x.type].color} size={20} />}
                meta={x.transport === "wifi" ? "Add without a scan · picture on the phone only" : `${TYPE_LABELS[x.type].label} · ${x.transport === "mesh" ? "Bluetooth Mesh" : "Bluetooth"}`}
                onClick={x.transport === "wifi" ? () => setModel(x) : undefined}>{modelName(x)}</ListRow>
            ))}</List>
          </section>
        </div>
      )}
    </Dialog>
  );
}
