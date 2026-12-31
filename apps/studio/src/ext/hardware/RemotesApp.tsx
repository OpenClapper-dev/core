// The Remotes app (#426, docs/features/hardware.md "Remotes"): remotes are made here, a remote control built from
// chosen controls of the account's devices. A list, the remote's panes (a device and its controls each, in order),
// and the remote itself beside them, live: it works from here too. Saved a moment after each change.
import "./hardware.css";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { BAR_GAP, Button, Checkbox, Dialog, EmptyState, Icon, List, ListRow, Popover, SavedMark, Select, Spinner, TextArea, TextInput, cx, mayDrag, startDrag, useLift, type Command, type CommandMenu, type DockLayout, type DockPanel } from "@openclapper/design";
import {
  OUTPUTS, REMOTE_ITEMS_MAX, REMOTE_OFF_MAX, REMOTE_PANES_MAX, REMOTE_PICK_MAX, REMOTE_TOOLS, emptyRemote, formatRemoteFile, importChoices, mapPanes, modelName, paneWithDevice, parseRemoteFile, uniqueRemoteName, modelOf, remoteControls, remoteError, remoteHasTools, offSwitches, remoteSwitches, switchKey, switchLabel, toolLabel,
  type ImportDevice, type RemoteBody, type RemoteItem, type RemoteOutputId, type RemotePane, type RemoteSwitch, type RemoteToolId,
} from "@openclapper/ext-hardware";
import { appSlate } from "../../apps/registry";
import type { FileRec } from "../../api";
import type { AppProps } from "../../apps/registry";
import { fileSlate } from "../../fileKinds";
import * as store from "../../files";
import { fileCommands, Frame, useRowMenu, type FrameProps } from "../../Frame";
import { confirm, toast, toastError } from "../../hosts";
import { copyText, download } from "../../pages";
import { useNaming } from "../../naming";
import { usePanels } from "../../panels";
import { RemoteView } from "./RemoteView";
import { claim, useHardware } from "./link";
import { bodyOf } from "./view";

const SAVE_AFTER_MS = 500;
/** One arrangement for the window, whether there is a remote or not (then only the list shows). */
const PANELS: DockLayout = { left: { tabs: ["list"] }, right: { tabs: ["live"] } };
const ZONES = { left: 260, right: 340 };
const uid = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const isHardware = (f: FileRec) => f.type === "device" && !!modelOf((f.body as { model?: unknown } | undefined)?.model);

export function RemotesApp({ win, setTitle, setRoute }: AppProps) {
  const { files } = store.useRoot("home");
  const [cur, setCur] = useState<string | null>(() => win.resource?.id ?? null);
  const [importing, setImporting] = useState(false);
  const [panels, setPanels, resetPanels] = usePanels("remotes", PANELS);
  const remotes = (files ?? []).filter((f) => f.type === "remote").sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const file = remotes.find((r) => r.id === cur) ?? remotes[0] ?? null;
  useEffect(() => { setTitle(file ? `Remotes · ${file.name}` : "Remotes"); setRoute(file?.id ?? ""); }, [file?.id, file?.name]);
  // Here, not in the editor: that one is built anew for the remote a right-click selects.
  const rows = useRowMenu(), pane = useRef<HTMLDivElement>(null), naming = useNaming(pane, useMemo(() => store.byId(files ?? []), [files]), () => {});
  if (!files) return <div className="oc-app st-center"><Spinner /></div>;
  const devices = files.filter(isHardware).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const create = async () => {
    try { const made = await store.create("home", "remote", { name: `Remote ${remotes.length + 1}`, body: emptyRemote() as unknown as Record<string, unknown> }); setCur((made as FileRec).id); } catch (e) { toastError(e); }
  };
  // Import (#522): a new remote from an export, under a name of its own, each pane given a device of its model here.
  const imported = async (name: string, body: RemoteBody) => {
    try {
      const unique = uniqueRemoteName(name, remotes.map((x) => x.name));
      const made = await store.create("home", "remote", { name: unique, body: body as unknown as Record<string, unknown> });
      setCur((made as FileRec).id); setImporting(false);
      const open = body.panes.filter((p) => !p.device).length;
      toast(open ? `Imported as “${unique}”; ${open} ${open === 1 ? "pane has" : "panes have"} no device yet` : `Imported as “${unique}”`, { tone: open ? "warning" : "success" });
    } catch (e) { toastError(e); }
  };
  const list: DockPanel = {
    id: "list", title: "Remotes", icon: "device-remote",
    actions: (
      <div className="hw-row">
        <Button size="sm" variant="quiet" icon="plus" onClick={() => void create()}>New remote</Button>
        <Button size="sm" variant="quiet" icon="upload" title="A new remote from an exported one: pasted JSON or a file" onClick={() => setImporting(true)}>Import…</Button>
      </div>
    ),
    body: (
      <>
        <div ref={pane}><List>{remotes.map((r) => <ListRow key={r.id} icon="device-remote" selected={r.id === file?.id} data-file-id={r.id} onClick={() => setCur(r.id)} onContextMenu={(e) => rows.open(e, () => setCur(r.id))} meta={`${(r.body as unknown as RemoteBody).panes?.length ?? 0} pane${(r.body as unknown as RemoteBody).panes?.length === 1 ? "" : "s"}`}>{naming.edit(r) ?? r.name}</ListRow>)}</List></div>
        <p className="hw-note hw-remotes__about">Build a remote from your devices' controls. Open it on the tablet beside a flow.</p>
      </>
    ),
  };
  const adds: Command[] = [{ id: "new", label: "New remote", icon: "plus", run: () => void create() }, { id: "import", label: "Import a remote…", icon: "upload", run: () => setImporting(true) }];
  const dock = { layout: panels, onLayoutChange: setPanels, onReset: resetPanels };
  const count = `${remotes.length} remote${remotes.length === 1 ? "" : "s"}`;
  return (
    <>
      {file ? <Editor key={file.id} file={file} devices={devices} list={list} adds={adds} dock={dock} count={count} rows={{ ...rows, rename: () => naming.rename(file) }} onGone={() => setCur(null)} />
        : (
          <Frame app="remotes" menus={[{ id: "file", label: "File", entries: adds }]} slate={appSlate("remotes")} name="Remotes" dock={{ ...dock, zoneSizes: ZONES, panels: [list] }} status={count}>
            <div className="hw-remotes__none"><EmptyState icon="device-remote" title="No remote yet"><Button variant="primary" icon="plus" onClick={() => void create()}>New remote</Button></EmptyState></div>
          </Frame>
        )}
      {importing && <ImportDialog devices={devices} onImport={(n, b) => void imported(n, b)} onClose={() => setImporting(false)} />}
    </>
  );
}

const importDevice = (f: FileRec): ImportDevice => ({ id: f.id, name: f.name, model: String(bodyOf(f).model) });

/** Export (#522): the remote as JSON, each pane with its device's model: downloaded as a file or copied. */
async function exportRemote(name: string, body: RemoteBody, devices: FileRec[], how: "file" | "copy") {
  const text = formatRemoteFile(name, body, (id) => { const d = devices.find((x) => x.id === id); return d ? String(bodyOf(d).model) : undefined; });
  if (how === "copy") {
    try { await copyText(text); toast(`“${name}” copied as JSON`, { tone: "success" }); } catch (e) { toastError(e); }
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  download(url, `${name.replace(/[\\/:*?"<>|]+/g, "-")}.json`);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Import (#522): the export pasted or read from a file, then each pane given a device of this account of the model it
 * was made for (only those are offered; one picked where it is the same device or the only one of its model). A pane
 * may stay without one: its controls wait for a device of that model.
 */
function ImportDialog({ devices, onImport, onClose }: { devices: FileRec[]; onImport: (name: string, body: RemoteBody) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [read, setRead] = useState<{ name: string; body: RemoteBody } | null>(null);
  const [picked, setPicked] = useState<Record<string, string | null>>({});
  const all = devices.map(importDevice);
  const take = (t: string) => {
    const r = parseRemoteFile(t);
    if (!r.ok) { setError(r.error); return; }
    setError(null); setRead({ name: r.name, body: r.body });
    setPicked(Object.fromEntries(importChoices(r.body, all).map((c) => [c.pane, c.picked])));
  };
  const choices = read ? importChoices(read.body, all) : [];
  return (
    <Dialog fixed className="hw-import" title={read ? `Import “${read.name}”` : "Import a remote"} onClose={onClose}
      footer={read
        ? <><Button size="sm" variant="quiet" onClick={() => setRead(null)}>Back</Button><span style={{ flex: 1 }} /><Button size="sm" variant="primary" icon="check" onClick={() => onImport(read.name, mapPanes(read.body, picked, all))}>Import</Button></>
        : <><label className="oc-btn oc-btn--secondary oc-btn--sm">From a file…<input type="file" accept="application/json,.json,text/plain" hidden onChange={(e) => { const t = e.currentTarget, f = t.files?.[0]; t.value = ""; if (f) void f.text().then(take); }} /></label><span style={{ flex: 1 }} /><Button size="sm" variant="primary" disabled={!text.trim()} onClick={() => take(text)}>Next</Button></>}>
      {!read ? (
        <>
          <p className="hw-note">Paste a remote exported as JSON (⋯, Export: copy as JSON), or take it from a file.</p>
          <TextArea rows={10} value={text} placeholder='{ "format": "openclapper-remote", … }' aria-label="The exported remote" invalid={!!error} onInput={(e) => { setText(e.currentTarget.value); setError(null); }} />
          {error && <p className="hw-note hw-note--error">Not a remote this app can read: {error}</p>}
        </>
      ) : (
        <>
          <p className="hw-note">Give each pane a device of the model it was made for. A pane can stay without one.</p>
          <ul className="hw-import__panes">
            {read.body.panes.map((p, i) => {
              const c = choices[i], m = c.model ? modelOf(c.model) : undefined;
              return (
                <li key={p.id}>
                  <span><strong>{p.title ?? `Pane ${i + 1}`}</strong><small>{m ? modelName(m) : c.model ? `A model this app does not know (${c.model})` : "Any device"} · {p.items.length} control{p.items.length === 1 ? "" : "s"}</small></span>
                  <Select size="sm" aria-label={`Device for ${p.title ?? `pane ${i + 1}`}`} value={picked[p.id] ?? ""} onChange={(v: string) => setPicked((x) => ({ ...x, [p.id]: v || null }))}
                    options={[{ value: "", label: c.options.length ? "None yet" : m ? `You have no ${modelName(m)}` : "None yet" }, ...c.options.map((d) => ({ value: d.id, label: d.name }))]} />
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Dialog>
  );
}

/** What the window hands the open remote for its frame: the arrangement (kept above, so it outlives the switch to another remote) and the list. */
interface EditorProps { file: FileRec; /** New and Import, first in File. */ adds: Command[]; devices: FileRec[]; list: DockPanel; dock: { layout: DockLayout; onLayoutChange: (l: DockLayout) => void; onReset: () => void }; count: string; /** The menu of the list's rows: what this window's File menu offers. */ rows: FrameProps["rows"]; onGone: () => void }

function Editor({ file, adds, devices, list, dock, count, rows, onGone }: EditorProps) {
  const [body, setBody] = useState<RemoteBody>(() => ({ panes: [], ...(file.body as unknown as Partial<RemoteBody>) }));
  const [status, setStatus] = useState<"saved" | "waiting">("saved");
  const latest = useRef(body);
  latest.current = body;
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ctx = useHardware();
  const save = async () => {
    pending.current = null;
    if (remoteError(latest.current)) return;
    try { await store.saveFile(file.id, { body: latest.current }); setStatus("saved"); void store.loadFiles("home", [file.id]); } catch (e) { toastError(e); }
  };
  useEffect(() => () => { if (pending.current) { clearTimeout(pending.current); void save(); } }, []);
  const change = (next: RemoteBody) => {
    latest.current = next; setBody(next); setStatus("waiting");
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(() => void save(), SAVE_AFTER_MS);
  };
  // Open here, the devices on it are held by hand (passive mode): they answer the controls beside the editor.
  const onIt = body.panes.flatMap((p) => (p.device ? [p.device] : [])).join(",");
  useEffect(() => { claim("remotes", onIt ? { hands: onIt.split(",") } : null); return () => claim("remotes", null); }, [onIt]);

  const remove = async () => {
    if (!(await confirm({ title: `Delete “${file.name}”?`, message: "It goes to the recycle bin.", confirmLabel: "Delete", danger: true }))) return;
    try { await store.bin("home", [file.id]); onGone(); } catch (e) { toastError(e); }
  };
  /** A pane after a change: an off button drops a group that is gone, and goes when nothing is left on it. */
  const tidy = (p: RemotePane): RemotePane => {
    const ids = new Set(p.items.flatMap((x) => ("pick" in x && x.id ? [x.id] : [])));
    return { ...p, items: p.items.flatMap((x): RemoteItem[] => { if (!("off" in x)) return [x]; const off = x.off.filter((y) => !("group" in y) || ids.has(y.group)); return off.length ? [{ ...x, off }] : []; }) };
  };
  const patch = (id: string, fn: (p: RemotePane) => RemotePane) => change({ panes: latest.current.panes.map((p) => (p.id === id ? tidy(fn(p)) : p)) });
  // A control dragged by its grip (#426): the editor lays a pane out as the remote does, so where it is dropped is how
  // it will sit. On the left or right half of another: the two share that row. On a row's top or bottom edge: a row
  // of its own, there.
  type Drop = { kind: "side"; target: number; side: "left" | "right" } | { kind: "row"; at: number; mark: number; edge: "top" | "bottom" };
  const [drag, setDrag] = useState<{ pane: string; from: number; drop: Drop | null } | null>(null);
  // Not `useSort`: where a control is dropped also says how wide it is (half of a row, or a row). It shares the lifted item and the rules.
  const lift = useLift();
  /** The rows a pane's items make: two halves in a row share one, anything else has its own. */
  const rowsOf = (items: RemoteItem[]) => { const out: number[][] = []; for (let i = 0; i < items.length; i++) { if (items[i].half && items[i + 1]?.half) { out.push([i, i + 1]); i++; } else out.push([i]); } return out; };
  const grab = (pane: string, from: number) => (e: PointerEvent) => {
    const item = (e.currentTarget as HTMLElement).closest<HTMLElement>(".hw-ritem")!, cells = [...item.parentElement!.querySelectorAll<HTMLElement>(":scope > .hw-ritem")];
    const items = latest.current.panes.find((x) => x.id === pane)?.items ?? [], rows = rowsOf(items), press = { x: e.clientX, y: e.clientY };
    let drop: Drop | null = null;
    const move = (m: PointerEvent) => {
      lift.move(m);
      const boxes = cells.map((el) => el.getBoundingClientRect());
      let k = boxes.findIndex((b) => m.clientX >= b.left && m.clientX <= b.right && m.clientY >= b.top && m.clientY <= b.bottom);
      // Below the last one: at the end, a row of its own.
      if (k < 0 && boxes.length && m.clientY > boxes[boxes.length - 1].bottom) { drop = { kind: "row", at: items.length, mark: items.length - 1, edge: "bottom" }; setDrag({ pane, from, drop }); return; }
      if (k < 0 || k === from) { drop = null; setDrag({ pane, from, drop }); return; }
      const b = boxes[k], y = (m.clientY - b.top) / b.height, row = rows.find((r) => r.includes(k))!;
      drop = y < 0.25 ? { kind: "row", at: row[0], mark: k, edge: "top" } : y > 0.75 ? { kind: "row", at: row[row.length - 1] + 1, mark: k, edge: "bottom" }
        : { kind: "side", target: k, side: m.clientX < b.left + b.width / 2 ? "left" : "right" };
      setDrag({ pane, from, drop });
    };
    const put = () => {
      const d = drop;
      if (!d) return;
      patch(pane, (x) => {
        const list = [...x.items], [it] = list.splice(from, 1);
        const { half: _was, ...whole } = it;
        if (d.kind === "row") { list.splice(d.at > from ? d.at - 1 : d.at, 0, whole as RemoteItem); return { ...x, items: list }; }
        // Beside the target: both take half the width.
        const t = d.target > from ? d.target - 1 : d.target;
        list[t] = { ...list[t], half: true };
        list.splice(d.side === "left" ? t : t + 1, 0, { ...whole, half: true } as RemoteItem);
        return { ...x, items: list };
      });
    };
    if (mayDrag(e)) startDrag(e, { start: () => { lift.lift(item, press); }, move, drop: put, end: () => { lift.land(); setDrag(null); } });
  };
  // Another device for a pane (#522): the controls its model can take stay; what it cannot is named before it goes.
  const pickDevice = async (p: RemotePane, id: string | null) => {
    const dev = devices.find((x) => x.id === id), m = dev ? modelOf(bodyOf(dev).model) : undefined;
    const { pane, dropped } = paneWithDevice(p, id, m);
    if (dropped && !(await confirm({ title: `${dropped} control${dropped === 1 ? "" : "s"} ${dropped === 1 ? "goes" : "go"}`, message: dropped === p.items.length ? `${dev!.name} (${modelName(m!)}) has none of this pane's controls: the pane starts empty.` : `${dev!.name} (${modelName(m!)}) does not have ${dropped === 1 ? "one" : dropped} of this pane's controls; the others stay.`, confirmLabel: "Change the device" }))) return;
    change({ panes: latest.current.panes.map((x) => (x.id === p.id ? pane : x)) });
  };
  const controls = body.panes.reduce((n, p) => n + p.items.length, 0);
  const move = <T,>(list: T[], i: number, d: -1 | 1): T[] => { const j = i + d; if (j < 0 || j >= list.length) return list; const n = [...list]; [n[i], n[j]] = [n[j], n[i]]; return n; };

  const menus: CommandMenu[] = [
    { id: "file", label: "File", entries: [
      ...adds, { id: "export", label: "Export", row: true, items: [
        { id: "export-copy", label: "Copy as JSON", icon: "copy", run: () => void exportRemote(file.name, latest.current, devices, "copy") },
        { id: "export-file", label: "Download as a file", icon: "download", run: () => void exportRemote(file.name, latest.current, devices, "file") },
      ] },
      ...fileCommands({ bin: () => void remove() }),
    ] },
    { id: "edit", label: "Edit", entries: [{ id: "add-pane", label: "Add a pane", icon: "plus", disabled: body.panes.length >= REMOTE_PANES_MAX, button: { text: true }, run: () => change({ panes: [...body.panes, { id: uid(), device: null, items: [] }] }) }] },
  ];
  return (
    <Frame app="remotes" slate={fileSlate(file)} name={file.name} onRename={(to) => store.rename(file, to)} menus={menus} rows={rows} bar={[BAR_GAP, "add-pane"]}
      saved={<SavedMark state={status === "waiting" ? "changed" : "saved"} />}
      dock={{ ...dock, zoneSizes: ZONES, panels: [list, { id: "live", title: "The remote, live", icon: "eye", body: (
        <div className="hw-remotes__live">
          <RemoteView body={body} devices={devices} ctx={ctx} />
          {!ctx.state && <p className="hw-note">No proxy: the controls answer once a phone or tablet is the proxy (Devices, or Hardware on the phone).</p>}
        </div>
      ) }] }}
      status={<>{count} · here: {body.panes.length} pane{body.panes.length === 1 ? "" : "s"}, {controls} control{controls === 1 ? "" : "s"}</>}>
      <div className="hw-remotes__panes">
        {!body.panes.length && <EmptyState icon="device-remote" title="No panes yet">A pane is one device with the controls you pick for it. Add one, then pick its device.</EmptyState>}
        {body.panes.map((p, pi) => {
          const d = devices.find((x) => x.id === p.device), m = d ? modelOf(bodyOf(d).model) : undefined;
          // What is on the pane already, alone or in a group: each control and tool once.
          const keyOf = (it: RemoteItem, i: number) => ("off" in it ? `o:${i}` : "pick" in it ? `g:${switchKey(it.pick[0])}` : switchKey(it));
          const onPane = new Set(p.items.flatMap((x) => ("off" in x ? [] : "pick" in x ? x.pick.map(switchKey) : [switchKey(x)])));
          const full = p.items.length >= REMOTE_ITEMS_MAX;
          const controls = m ? remoteControls(m).filter((c) => !onPane.has(`c:${c.id}`)) : [];
          const tools = m && remoteHasTools(m) ? REMOTE_TOOLS.filter((t) => !onPane.has(`t:${t.id}`)) : [];
          // The switches a group can take (#426): those not on the pane yet, and those on it alone (they move in).
          const alone = new Set(p.items.flatMap((x) => ("pick" in x || "off" in x ? [] : [switchKey(x)])));
          // Every switch of the device, for an off button (#426): a tool with the outputs it has on this pane.
          const toolOn = (id: string) => p.items.flatMap((x) => ("pick" in x ? x.pick : "off" in x ? [] : [x])).find((x): x is Extract<RemoteSwitch, { tool: string }> => "tool" in x && x.tool === id);
          const allSwitches: { key: string; label: string; sw: RemoteSwitch }[] = m ? [
            ...remoteSwitches(m).map((c) => ({ key: `c:${c.id}`, label: `${c.group} · ${c.label}`, sw: { control: c.id } })),
            ...(remoteHasTools(m) ? REMOTE_TOOLS.map((t) => ({ key: `t:${t.id}`, label: `Monitoring · ${t.label}`, sw: { tool: t.id as RemoteToolId, outputs: toolOn(t.id)?.outputs ?? OUTPUTS.map((o) => o.id) } })) : []),
          ] : [];
          const switches: { key: string; label: string; sw: RemoteSwitch }[] = m ? [
            ...remoteSwitches(m).filter((c) => !onPane.has(`c:${c.id}`) || alone.has(`c:${c.id}`)).map((c) => ({ key: `c:${c.id}`, label: `${c.group} · ${c.label}`, sw: { control: c.id } })),
            ...(remoteHasTools(m) ? REMOTE_TOOLS.filter((t) => !onPane.has(`t:${t.id}`) || alone.has(`t:${t.id}`)).map((t) => {
              const was = p.items.find((x) => "tool" in x && x.tool === t.id) as Extract<RemoteItem, { tool: string }> | undefined;
              return { key: `t:${t.id}`, label: `Monitoring · ${t.label}`, sw: { tool: t.id as RemoteToolId, outputs: was?.outputs ?? OUTPUTS.map((o) => o.id) } };
            }) : []),
          ] : [];
          /** A switch into a group (a new one, or the group at `into`); one on the pane alone moves in. */
          const group = (key: string, into: number | null) => {
            const sw = switches.find((x) => x.key === key)?.sw;
            if (!sw) return;
            patch(p.id, (x) => {
              const target = into === null ? null : x.items[into];
              const items = x.items.map((y) => (y === target && "pick" in y ? { ...y, pick: [...y.pick, sw] } : y)).filter((y) => "pick" in y || "off" in y || switchKey(y) !== key);
              return { ...x, items: into === null ? [...items, { pick: [sw] }] : items };
            });
          };
          return (
            <section key={p.id} className="hw-rpane hw-rpane--edit">
              <header>
                <Select size="sm" aria-label="Device" value={p.device ?? ""} onChange={(v: string) => void pickDevice(p, v || null)}
                  options={[{ value: "", label: "Pick a device…" }, ...devices.map((x) => ({ value: x.id, label: `${x.name} · ${modelName(modelOf(bodyOf(x).model)!)}` }))]} />
                <TextInput size="sm" aria-label="Pane heading" placeholder={d?.name ?? "Heading"} maxLength={60} value={p.title ?? ""} onInput={(e) => { const t = e.currentTarget.value; patch(p.id, ({ title: _was, ...x }) => (t.trim() ? { ...x, title: t } : x)); }} />
                <Button size="sm" variant="quiet" icon="arrow-up" label="Pane earlier" disabled={pi === 0} onClick={() => change({ panes: move(body.panes, pi, -1) })} />
                <Button size="sm" variant="quiet" icon="arrow-down" label="Pane later" disabled={pi === body.panes.length - 1} onClick={() => change({ panes: move(body.panes, pi, 1) })} />
                <Button size="sm" variant="quiet" icon="trash" label="Delete the pane" onClick={() => change({ panes: body.panes.filter((x) => x.id !== p.id) })} />
              </header>
              {p.device && !d && <p className="hw-note">Its device is gone: pick another; the controls it can take stay.</p>}
              {!p.device && p.model && p.items.length > 0 && <p className="hw-note">Made for {modelOf(p.model) ? modelName(modelOf(p.model)!) : p.model}: pick a device; the controls it can take stay.</p>}
              {/* Laid out as the remote lays them out: a control the whole width, or two halves sharing a row. */}
              <div className="hw-rgrid hw-rgrid--edit">
                {p.items.map((it, i) => {
                  const c = "control" in it ? m && remoteControls(m).find((x) => x.id === it.control) : null;
                  const dr = drag?.pane === p.id ? drag : null, dp = dr?.drop;
                  return (
                    <div key={keyOf(it, i)} className={cx("hw-ritem", it.half && "is-half", dr?.from === i && "is-dragged",
                      dp?.kind === "side" && dp.target === i && `is-drop-${dp.side}`, dp?.kind === "row" && dp.mark === i && `is-drop-${dp.edge}`)}>
                      <span className="hw-ritem__grip" title="Drag: onto the left or right half of another to share its row, onto a row's top or bottom edge for a row of its own" onPointerDown={grab(p.id, i)}><Icon name="grip" size={14} /></span>
                      {"off" in it ? (
                        <span className="hw-ritem__name hw-rpick">
                          <TextInput size="sm" aria-label="Button label" placeholder="Label" maxLength={30} value={it.label} style={{ width: 120 }}
                            onInput={(e) => { const t = e.currentTarget.value; patch(p.id, (x) => ({ ...x, items: x.items.map((y, k) => (k === i && "off" in y ? { ...y, label: t.trim() ? t : "Off" } : y)) })); }} />
                          <small>switches off</small>
                          {it.off.map((sw, k) => {
                            const g = "group" in sw ? p.items.find((x): x is Extract<RemoteItem, { pick: RemoteSwitch[] }> => "pick" in x && x.id === sw.group) : null;
                            return (
                              <span key={"group" in sw ? `g:${sw.group}` : switchKey(sw)} className={cx("hw-rpick__one", g && "is-group")} title={g && m ? `The group: ${g.pick.map((x) => switchLabel(m, x)).join(", ")}` : undefined}>
                                {"group" in sw ? <><Icon name="layers" size={12} />{g?.label ?? (g && m ? g.pick.map((x) => switchLabel(m, x)).join(" / ") : "Group")}</> : m ? switchLabel(m, sw) : switchKey(sw)}
                                <button type="button" aria-label="Remove from the button" title="Remove from the button" onClick={() => patch(p.id, (x) => ({ ...x, items: x.items.flatMap((y, j) => (j !== i || !("off" in y) ? [y] : y.off.length === 1 ? [] : [{ ...y, off: y.off.filter((_, q) => q !== k) }])) }))}><Icon name="close" size={10} /></button>
                              </span>
                            );
                          })}
                          {(() => {
                            // The pane's groups first (each as a whole), then the switches not on the button yet, alone or through a group.
                            const named = new Set(it.off.flatMap((y) => ("group" in y ? [y.group] : [])));
                            const covered = new Set(offSwitches(p, it.off).map(switchKey));
                            const groupsLeft = p.items.flatMap((x, gi) => ("pick" in x && !(x.id && named.has(x.id)) ? [{ gi, label: x.label ?? (m ? x.pick.map((y) => switchLabel(m, y)).join(" / ") : "Group") }] : []));
                            const left = allSwitches.filter((x) => !covered.has(x.key));
                            const add = (v: string) => {
                              if (v.startsWith("group:")) {
                                const gi = Number(v.slice(6));
                                // The group gets its id when it is first named.
                                patch(p.id, (x) => { const g = x.items[gi]; if (!g || !("pick" in g)) return x; const id = g.id ?? uid(); return { ...x, items: x.items.map((y, k) => (k === gi ? { ...g, id } : k === i && "off" in y ? { ...y, off: [...y.off.filter((z) => "group" in z || !g.pick.some((q) => switchKey(q) === switchKey(z))), { group: id }] } : y)) }; });
                                return;
                              }
                              const sw = left.find((x) => x.key === v)?.sw;
                              if (sw) patch(p.id, (x) => ({ ...x, items: x.items.map((y, k) => (k === i && "off" in y ? { ...y, off: [...y.off, sw] } : y)) }));
                            };
                            return (
                              <Select size="sm" aria-label="Add to the button" value="" disabled={it.off.length >= REMOTE_OFF_MAX || (!left.length && !groupsLeft.length)} onChange={(v: string) => { if (v) add(v); }}
                                options={[{ value: "", label: "Add…" }, ...groupsLeft.map((x) => ({ value: `group:${x.gi}`, label: `Group · ${x.label}` })), ...left.map((x) => ({ value: x.key, label: x.label }))]} />
                            );
                          })()}
                        </span>
                      ) : "pick" in it ? (
                        <span className="hw-ritem__name hw-rpick">
                          <TextInput size="sm" aria-label="Group heading" placeholder="Heading" maxLength={30} value={it.label ?? ""} style={{ width: 110 }}
                            onInput={(e) => { const t = e.currentTarget.value; patch(p.id, (x) => ({ ...x, items: x.items.map((y, k) => { if (k !== i || !("pick" in y)) return y; const { label: _was, ...rest } = y; return t.trim() ? { ...rest, label: t } : rest; }) })); }} />
                          <span className="hw-rpick__one">Off</span>
                          {it.pick.map((sw, k) => (
                            <span key={switchKey(sw)} className="hw-rpick__one">{m ? switchLabel(m, sw) : switchKey(sw)}
                              <button type="button" aria-label="Remove from the group" title="Remove from the group" onClick={() => patch(p.id, (x) => ({ ...x, items: x.items.flatMap((y, j) => (j !== i || !("pick" in y) ? [y] : y.pick.length === 1 ? [] : [{ ...y, pick: y.pick.filter((_, q) => q !== k) }])) }))}><Icon name="close" size={10} /></button>
                            </span>
                          ))}
                          <Select size="sm" aria-label="Add a switch to the group" value="" disabled={it.pick.length >= REMOTE_PICK_MAX || !switches.length} onChange={(v: string) => { if (v) group(v, i); }}
                            options={[{ value: "", label: "Add…" }, ...switches.map((x) => ({ value: x.key, label: x.label }))]} />
                        </span>
                      ) : <span className="hw-ritem__name">{"tool" in it ? REMOTE_TOOLS.find((t) => t.id === it.tool)!.label : c ? <>{c.label}<small>{c.group}</small></> : <em>{it.control} (not on this device)</em>}</span>}
                      {"tool" in it && OUTPUTS.map((o) => (
                        <Checkbox key={o.id} checked={it.outputs.includes(o.id)} disabled={it.outputs.length === 1 && it.outputs.includes(o.id)}
                          onChange={() => patch(p.id, (x) => ({ ...x, items: x.items.map((y, k) => (k === i && "tool" in y ? { ...y, outputs: (y.outputs.includes(o.id) ? y.outputs.filter((z) => z !== o.id) : OUTPUTS.map((z) => z.id).filter((z) => z === o.id || y.outputs.includes(z))) as RemoteOutputId[] } : y)) }))}>{o.label}</Checkbox>
                      ))}
                      {/* A choice (#426): which of its options the remote offers; all by default. */}
                      {"control" in it && c?.kind === "choice" && (() => {
                        const all = c.options.map((o) => o.value), on = it.only ?? all;
                        const setOnly = (next: number[]) => patch(p.id, (x) => ({ ...x, items: x.items.map((y, k) => { if (k !== i || !("control" in y)) return y; const { only: _was, ...rest } = y; return next.length === all.length ? rest : { ...rest, only: next }; }) }));
                        return (
                          <Popover align="end" trigger={<Button size="sm" variant={it.only ? "secondary" : "quiet"} iconAfter="chevron-down" title="Which of its options the remote offers">{it.only ? `${on.length} of ${all.length}` : "All options"}</Button>}>
                            <div className="hw-ronly">
                              <div className="hw-row"><Button size="sm" variant="quiet" disabled={!it.only} onClick={() => setOnly(all)}>All</Button><Button size="sm" variant="quiet" disabled={on.length === 1} title="Leaves one selected: then select the ones you want" onClick={() => setOnly([on[0]])}>Clear</Button><small className="hw-note">Up to four show as buttons.</small></div>
                              {c.options.map((o) => <Checkbox key={o.value} checked={on.includes(o.value)} disabled={on.length === 1 && on.includes(o.value)} onChange={() => setOnly(all.filter((v) => (v === o.value ? !on.includes(v) : on.includes(v))))}>{o.label}</Checkbox>)}
                            </div>
                          </Popover>
                        );
                      })()}
                      <Button size="sm" variant={it.half ? "secondary" : "quiet"} selected={!!it.half} title={it.half ? "Half the width. Click for the whole width" : "The whole width. Click for half"} onClick={() => patch(p.id, (x) => ({ ...x, items: x.items.map((y, k) => { if (k !== i) return y; const { half: _was, ...rest } = y; return (y.half ? rest : { ...rest, half: true }) as RemoteItem; }) }))}>½</Button>
                      <Button size="sm" variant="quiet" icon="close" label="Remove from the pane" onClick={() => patch(p.id, (x) => ({ ...x, items: x.items.filter((_, k) => k !== i) }))} />
                    </div>
                  );
                })}
                {drag?.pane === p.id && lift.ghost(() => {
                  const it = p.items[drag.from], c = it && "control" in it && m ? remoteControls(m).find((x) => x.id === it.control) : null;
                  return it && <div className="hw-ritem"><span className="hw-ritem__grip"><Icon name="grip" size={14} /></span><span className="hw-ritem__name">{"off" in it ? it.label : "pick" in it ? it.label ?? (m ? it.pick.map((x) => switchLabel(m, x)).join(" / ") : "Group") : "tool" in it ? toolLabel(it) : c?.label ?? it.control}</span></div>;
                }, !drag.drop ? null : drag.drop.kind === "side" ? "Put beside it" : "Move here")}
              </div>
              {m && (
                <div className="hw-row">
                  <Select size="sm" aria-label="Add a control" value="" disabled={full || !controls.length} onChange={(v: string) => { if (v) patch(p.id, (x) => ({ ...x, items: [...x.items, { control: v }] })); }}
                    options={[{ value: "", label: controls.length ? "Add a control…" : "Every control is on it" }, ...controls.map((c) => ({ value: c.id, label: `${c.group} · ${c.label}` }))]} />
                  <Select size="sm" aria-label="Add a group of switches" value="" disabled={full || !switches.length} title="Switches that exclude each other, as one control: one button each and Off" onChange={(v: string) => { if (v) group(v, null); }}
                    options={[{ value: "", label: switches.length ? "Add a group of switches…" : "No switch to group" }, ...switches.map((x) => ({ value: x.key, label: x.label }))]} />
                  <Select size="sm" aria-label="Add an off button" value="" disabled={full || !allSwitches.length} title="A button that switches several things off at once, like a clean feed; pressed again, what was on comes back"
                    onChange={(v: string) => {
                      if (v.startsWith("group:")) { const gi = Number(v.slice(6)); patch(p.id, (x) => { const g = x.items[gi]; if (!g || !("pick" in g)) return x; const id = g.id ?? uid(); return { ...x, items: [...x.items.map((y, k) => (k === gi ? { ...g, id } : y)), { off: [{ group: id }], label: "All off" }] }; }); return; }
                      const sw = allSwitches.find((x) => x.key === v)?.sw; if (sw) patch(p.id, (x) => ({ ...x, items: [...x.items, { off: [sw], label: "All off" }] }));
                    }}
                    options={[{ value: "", label: allSwitches.length ? "Add an off button…" : "Nothing to switch off" },
                      ...p.items.flatMap((x, gi) => ("pick" in x ? [{ value: `group:${gi}`, label: `Group · ${x.label ?? x.pick.map((y) => switchLabel(m, y)).join(" / ")}` }] : [])),
                      ...allSwitches.map((x) => ({ value: x.key, label: x.label }))]} />
                  {remoteHasTools(m) && <Select size="sm" aria-label="Add a monitoring tool" value="" disabled={full || !tools.length} onChange={(v: string) => { if (v) patch(p.id, (x) => ({ ...x, items: [...x.items, { tool: v as RemoteToolId, outputs: OUTPUTS.map((o) => o.id) }] })); }}
                    options={[{ value: "", label: tools.length ? "Add a monitoring tool…" : "Every tool is on it" }, ...tools.map((t) => ({ value: t.id, label: t.label }))]} />}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </Frame>
  );
}
