/**
 * A remote (#426): a remote control the owner builds from chosen controls of their devices, to have at hand beside
 * something else (a flow on the tablet: the camera's record, ISO and false colour while setting the exposure). A
 * file of the account home, like the devices it controls and a camera layout. It has panes; a pane is one device
 * with the controls picked from its catalogue model, in the owner's order. Made and edited in the Studio.
 */
import { registerDefaultFolder, registerFileType, registersHere, type FileType, type RunModule } from "@openclapper/model";
import { CCU_TYPE, type CameraTelemetry } from "./cameraControl.ts";
import { OUTPUT_ROWS, OUTPUTS, controlCommand, controlValue, outputBits, type Control, type Model } from "./catalogue.ts";
import type { FixtureLive, LightCommand } from "./lightProxy.ts";

/** The module itself, where Metro runs it (registry.ts of the model). */
declare const module: RunModule | undefined;
registersHere(typeof module === "undefined" ? undefined : module);

/** A camera's monitoring tools and overlays a remote can switch (the rows of the outputs table), by a stable id. */
export const REMOTE_TOOLS = [
  { id: "zebra", row: 0 }, { id: "focus-assist", row: 1 }, { id: "false-colour", row: 2 }, { id: "status", row: 3 }, { id: "guides", row: 4 },
].map((t) => ({ id: t.id, ...OUTPUT_ROWS[t.row] }));
export type RemoteToolId = "zebra" | "focus-assist" | "false-colour" | "status" | "guides";
export type RemoteOutputId = (typeof OUTPUTS)[number]["id"];

/**
 * One thing on a pane: a control of the device's model (its catalogue id), or one of a camera's monitoring tools as
 * a single switch for the outputs picked (the catalogue has them as a table, tool × output).
 */
export type RemoteItem = ({
  control: string;
  /** For a control that is a choice (#426): the options offered on the remote, by value (ISO 100 and 1250 of the camera's twenty). Absent: all. */
  only?: number[];
} | { tool: RemoteToolId; outputs: RemoteOutputId[] } | {
  /**
   * Switches that exclude each other, as one control (#426): one button each and Off; picking one switches the
   * others off (the camera's grid: thirds, cross or centre dot). Each a switch of the device or one of its tools.
   */
  pick: RemoteSwitch[];
  /** Its heading; absent: none. */
  label?: string;
  /** Its own id on the pane, once an off button names it. */
  id?: string;
} | {
  /**
   * A button that switches several things off at once (#426: "Clean feed" for focus assist, false colour, the status
   * overlay and the grid). Each a switch of the device or one of its tools, also ones that are on the pane themselves,
   * or a group of the pane as a whole (by its id: whatever the group holds then). Pressed again, what was on comes back.
   */
  off: RemoteOffMember[];
  label: string;
}) & {
  /** Half the pane's width (#426): two such in a row share it, so a pane takes less room. Absent: the whole width. */
  half?: true;
};
/** An on/off thing of a device: a control that is a switch, or a monitoring tool on the outputs picked. */
export type RemoteSwitch = { control: string } | { tool: RemoteToolId; outputs: RemoteOutputId[] };
/** What an off button switches off: a switch, or a group of its pane (all of the group's switches). */
export type RemoteOffMember = RemoteSwitch | { group: string };
export const REMOTE_PICK_MAX = 8, REMOTE_OFF_MAX = 20;
export interface RemotePane {
  id: string;
  /** The device it controls; null until one is picked. */
  device: string | null;
  /**
   * The catalogue model its controls are for, set with the device. It travels with an export, where the device's id
   * means nothing, so an import asks for a device of this model; absent on a pane that never had a device.
   */
  model?: string;
  /** Its heading; absent: the device's name. */
  title?: string;
  items: RemoteItem[];
}
export interface RemoteBody { panes: RemotePane[] }

export const REMOTE_PANES_MAX = 6, REMOTE_ITEMS_MAX = 40;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A switch's key on its pane (each is on a pane once, alone or in a group). */
export const switchKey = (sw: RemoteSwitch) => ("tool" in sw ? `t:${sw.tool}` : `c:${sw.control}`);
/** Null when it is a switch reference of the right shape. */
function switchError(v: unknown): string | null {
  if (!isRecord(v)) return "is a control or a tool";
  if (typeof v.control === "string") return Object.keys(v).length === 1 && /^[a-z0-9][a-z0-9-]{0,39}$/i.test(v.control) ? null : "is { control }";
  if (Object.keys(v).some((k) => k !== "tool" && k !== "outputs") || !REMOTE_TOOLS.some((t) => t.id === v.tool)) return "names a control or a tool";
  if (!Array.isArray(v.outputs) || !v.outputs.length || new Set(v.outputs).size !== v.outputs.length || v.outputs.some((o) => !OUTPUTS.some((x) => x.id === o))) return "lists its outputs, at least one, each once";
  return null;
}

/** Null when the body is a valid remote. A control is checked for its shape only: the device (and so its model) may change or go. */
export function remoteError(input: object): string | null {
  const b = input as Record<string, unknown>;
  for (const k of Object.keys(b)) if (k !== "panes") return `a remote has no "${k}"`;
  if (!Array.isArray(b.panes) || b.panes.length > REMOTE_PANES_MAX) return `panes is a list of at most ${REMOTE_PANES_MAX}`;
  const ids = new Set<string>();
  for (const [i, p] of b.panes.entries()) {
    const at = `panes[${i}]`;
    if (!isRecord(p) || Object.keys(p).some((k) => !["id", "device", "model", "title", "items"].includes(k))) return `${at} is { id, device, model?, title?, items }`;
    if (p.model !== undefined && (typeof p.model !== "string" || !/^[a-z0-9][a-z0-9-]{0,59}$/.test(p.model))) return `${at}.model is a catalogue model's id`;
    if (typeof p.id !== "string" || !ID.test(p.id) || ids.has(p.id)) return `${at}.id is 1 to 40 letters, digits, - or _, its own`;
    ids.add(p.id);
    if (p.device !== null && (typeof p.device !== "string" || !UUID.test(p.device))) return `${at}.device is a device's id or null`;
    if (p.title !== undefined && (typeof p.title !== "string" || !p.title.trim() || p.title.length > 60)) return `${at}.title is 1 to 60 characters`;
    if (!Array.isArray(p.items) || p.items.length > REMOTE_ITEMS_MAX) return `${at}.items is a list of at most ${REMOTE_ITEMS_MAX}`;
    const seen = new Set<string>(), groups = new Set<string>();
    for (const it of p.items) if (isRecord(it) && Array.isArray(it.pick) && typeof it.id === "string") { if (!ID.test(it.id) || groups.has(it.id)) return `${at}: a group's id is 1 to 40 letters, digits, - or _, its own`; groups.add(it.id); }
    for (const [j, it] of p.items.entries()) {
      const where = `${at}.items[${j}]`;
      if (!isRecord(it)) return `${where} is a control or a tool`;
      if (it.half !== undefined && it.half !== true) return `${where}.half is true or absent`;
      if (Array.isArray(it.off)) {
        if (Object.keys(it).some((k) => k !== "off" && k !== "label" && k !== "half")) return `${where} is { off, label }`;
        if (typeof it.label !== "string" || !it.label.trim() || it.label.length > 30) return `${where}.label is 1 to 30 characters`;
        if (!it.off.length || it.off.length > REMOTE_OFF_MAX) return `${where}.off lists 1 to ${REMOTE_OFF_MAX} switches`;
        const mine = new Set<string>();
        for (const [k, sw] of it.off.entries()) {
          if (isRecord(sw) && typeof sw.group === "string") {
            if (Object.keys(sw).length !== 1 || !groups.has(sw.group)) return `${where}.off[${k}] names a group of this pane`;
            if (mine.has(`g:${sw.group}`)) return `${where}.off[${k}]: once in a button`;
            mine.add(`g:${sw.group}`);
            continue;
          }
          const e = switchError(sw), key = e ? "" : switchKey(sw as RemoteSwitch);
          if (e) return `${where}.off[${k}] ${e}`;
          if (mine.has(key)) return `${where}.off[${k}]: once in a button`;
          mine.add(key);
        }
      } else if (Array.isArray(it.pick)) {
        if (Object.keys(it).some((k) => k !== "pick" && k !== "label" && k !== "half" && k !== "id")) return `${where} is { pick, label?, id? }`;
        if (it.label !== undefined && (typeof it.label !== "string" || !it.label.trim() || it.label.length > 30)) return `${where}.label is 1 to 30 characters`;
        if (!it.pick.length || it.pick.length > REMOTE_PICK_MAX) return `${where}.pick lists 1 to ${REMOTE_PICK_MAX} switches`;
        for (const [k, sw] of it.pick.entries()) {
          const e = switchError(sw), key = e ? "" : switchKey(sw as RemoteSwitch);
          if (e) return `${where}.pick[${k}] ${e}`;
          if (seen.has(key)) return `${where}.pick[${k}]: a control or tool is on a pane once`;
          seen.add(key);
        }
      } else if (typeof it.control === "string") {
        if (Object.keys(it).some((k) => k !== "control" && k !== "half" && k !== "only") || !/^[a-z0-9][a-z0-9-]{0,39}$/i.test(it.control)) return `${where}.control is a control's id`;
        if (it.only !== undefined && (!Array.isArray(it.only) || !it.only.length || it.only.length > 200 || new Set(it.only).size !== it.only.length || it.only.some((v) => typeof v !== "number" || !Number.isFinite(v)))) return `${where}.only lists option values, at least one, each once`;
        if (seen.has(`c:${it.control}`)) return `${where}: a control is on a pane once`;
        seen.add(`c:${it.control}`);
      } else {
        if (Object.keys(it).some((k) => k !== "tool" && k !== "outputs" && k !== "half") || !REMOTE_TOOLS.some((t) => t.id === it.tool)) return `${where}.tool is one of ${REMOTE_TOOLS.map((t) => t.id).join(", ")}`;
        if (!Array.isArray(it.outputs) || !it.outputs.length || new Set(it.outputs).size !== it.outputs.length || it.outputs.some((o) => !OUTPUTS.some((x) => x.id === o))) return `${where}.outputs lists ${OUTPUTS.map((o) => o.id).join(", ")}, at least one, each once`;
        if (seen.has(`t:${String(it.tool)}`)) return `${where}: a tool is on a pane once`;
        seen.add(`t:${String(it.tool)}`);
      }
    }
  }
  return null;
}

export const emptyRemote = (): RemoteBody => ({ panes: [] });
export const REMOTE: FileType = {
  type: "remote", extension: "hardware", label: "Remote", plural: "Remotes", roots: ["home"], version: 1,
  empty: () => emptyRemote() as unknown as Record<string, unknown>,
  check: (body) => remoteError(body),
};
registerFileType(REMOTE);
registerDefaultFolder(REMOTE.type, "hardware", "home");

/** What a pane can take from a model: its controls (not the outputs table, which comes as tools), and for a camera with one the tools. */
export const remoteControls = (m: Model) => m.controls.filter((c) => c.kind !== "outputs");
export const remoteHasTools = (m: Model) => m.controls.some((c) => c.kind === "outputs");
/**
 * A control as a remote's item shows it: a choice keeps only the options picked for it (the value it has now shows
 * as it does anywhere, also when it is not one of them); a few options are buttons, more a list.
 */
export function remoteControl(c: Control, it: Extract<RemoteItem, { control: string }>): Control {
  if (c.kind !== "choice" || !it.only) return c;
  const options = c.options.filter((o) => it.only!.includes(o.value));
  return options.length ? { ...c, options, display: options.length <= 4 ? "segmented" : "select" } : c;
}
/**
 * The tools a remote has for several choices of outputs of one device (false colour for the LCD on one pane, for HDMI
 * on another): only these need their outputs in their label (#709), any other is told by its name.
 */
export function splitTools(panes: readonly RemotePane[], device: string | null): ReadonlySet<RemoteToolId> {
  const seen = new Map<RemoteToolId, Set<string>>();
  for (const p of panes) {
    if (!device || p.device !== device) continue;
    for (const sw of p.items.flatMap((it): (RemoteItem | RemoteSwitch)[] => ("pick" in it ? it.pick : "off" in it ? [] : [it]))) {
      if ("tool" in sw) seen.set(sw.tool, (seen.get(sw.tool) ?? new Set()).add([...sw.outputs].sort().join()));
    }
  }
  return new Set([...seen].filter(([, outputs]) => outputs.size > 1).map(([tool]) => tool));
}
/**
 * A tool's label: "False colour · HDMI", or without outputs when it switches them all. On a remote in use (`split`,
 * from `splitTools`) the outputs are named only where the remote has the tool for others too.
 */
export function toolLabel(it: Extract<RemoteItem, { tool: string }>, split?: ReadonlySet<RemoteToolId>): string {
  const t = REMOTE_TOOLS.find((x) => x.id === it.tool)!;
  return it.outputs.length === OUTPUTS.length || (split && !split.has(it.tool)) ? t.label : `${t.label} · ${it.outputs.map((o) => OUTPUTS.find((x) => x.id === o)!.label).join(" + ")}`;
}
/** A tool's switch: on when it is on every output picked; unknown (the camera does not report these) until set from here. */
export function toolValue(live: FixtureLive | undefined, it: Extract<RemoteItem, { tool: string }>): boolean | undefined {
  const t = REMOTE_TOOLS.find((x) => x.id === it.tool)!;
  const bits = it.outputs.map((o) => outputBits(live, t.key, OUTPUTS.find((x) => x.id === o)!.bit));
  return bits.some((b) => b === undefined) ? undefined : bits.every((b) => (b! & t.bit) !== 0);
}
/** The commands that switch a tool on or off on each output picked (one per output; the other tools of the output keep their state). */
export function toolCommands(live: FixtureLive | undefined, it: Extract<RemoteItem, { tool: string }>, on: boolean): LightCommand[] {
  const t = REMOTE_TOOLS.find((x) => x.id === it.tool)!;
  return it.outputs.map((o) => {
    const out = OUTPUTS.find((x) => x.id === o)!, was = outputBits(live, t.key, out.bit) ?? 0, bits = on ? was | t.bit : was & ~t.bit;
    return { op: "ccu", message: { category: t.key === "4.1" ? 4 : 3, parameter: t.key === "4.1" ? 1 : 0, type: CCU_TYPE.int16, operation: 0, data: [bits, out.bit] } } as LightCommand;
  });
}

/* ---------- A pane given another device (#522). ---------- */

/** Whether a model offers a switch (a switch control, or a tool on a camera that has the outputs table). */
const offersSwitch = (m: Model, sw: RemoteSwitch) => ("tool" in sw ? remoteHasTools(m) : remoteSwitches(m).some((c) => c.id === sw.control));

/**
 * The items a model can take, in their order: a control it has, a tool where it has the outputs table, a group or an
 * off button with the switches it has (gone when none is left). A model of the same kind keeps them all.
 */
export function fitItems(items: readonly RemoteItem[], m: Model): RemoteItem[] {
  const out: RemoteItem[] = [];
  for (const it of items) {
    if ("control" in it) { if (remoteControls(m).some((c) => c.id === it.control)) out.push(it); }
    else if ("tool" in it) { if (remoteHasTools(m)) out.push(it); }
    else if ("pick" in it) { const pick = it.pick.filter((sw) => offersSwitch(m, sw)); if (pick.length) out.push({ ...it, pick }); }
    else out.push(it);
  }
  // An off button keeps what is left of its own switches and the groups that stayed.
  const groups = new Set(out.flatMap((it) => ("pick" in it && it.id ? [it.id] : [])));
  return out.flatMap((it): RemoteItem[] => {
    if (!("off" in it)) return [it];
    const off = it.off.filter((x) => ("group" in x ? groups.has(x.group) : offersSwitch(m, x)));
    return off.length ? [{ ...it, off }] : [];
  });
}

/** A pane given a device of model `m` (null: none): it keeps the items the model can take; `dropped`: how many it could not. */
export function paneWithDevice(p: RemotePane, device: string | null, m: Model | undefined): { pane: RemotePane; dropped: number } {
  if (!device || !m) return { pane: { ...p, device: null }, dropped: 0 };
  const items = fitItems(p.items, m);
  return { pane: { ...p, device, model: m.id, items }, dropped: p.items.length - items.length };
}

/* ---------- A group of switches that exclude each other (#426). ---------- */

/** The switches a pane can group from a model: its switch controls. (Its tools come with their outputs.) */
export const remoteSwitches = (m: Model) => remoteControls(m).filter((c) => c.kind === "switch");
/** A switch's label in a group; `split` as for `toolLabel`. */
export function switchLabel(m: Model, sw: RemoteSwitch, split?: ReadonlySet<RemoteToolId>): string {
  return "tool" in sw ? toolLabel(sw, split) : m.controls.find((c) => c.id === sw.control)?.label ?? sw.control;
}
/** Whether a switch is on (undefined: a tool not set from here yet). */
function switchOn(m: Model, live: FixtureLive | undefined, sw: RemoteSwitch): boolean | undefined {
  if ("tool" in sw) return toolValue(live, sw);
  const c = m.controls.find((x) => x.id === sw.control);
  return c ? !!controlValue(m, c, live) : false;
}
/** The switches an off button stands for on its pane: its own, and those of the groups it names (as they are now), each once. */
export function offSwitches(pane: Pick<RemotePane, "items">, off: readonly RemoteOffMember[]): RemoteSwitch[] {
  const out = new Map<string, RemoteSwitch>();
  for (const x of off) {
    const list = "group" in x ? (pane.items.find((it): it is Extract<RemoteItem, { pick: RemoteSwitch[] }> => "pick" in it && it.id === x.group)?.pick ?? []) : [x];
    for (const sw of list) out.set(switchKey(sw), sw);
  }
  return [...out.values()];
}
/** Those of some switches that are on now (a tool not set from here yet counts as off): what an off button brings back. */
export const switchesOn = (m: Model, live: FixtureLive | undefined, list: readonly RemoteSwitch[]): RemoteSwitch[] => list.filter((sw) => switchOn(m, live, sw) === true);
/** The messages of an off button: every one of its switches off (bits of one parameter as one message). */
export const offCommands = (m: Model, live: FixtureLive | undefined, off: readonly RemoteSwitch[]): LightCommand[] => setSwitches(m, live, off.map((sw) => [sw, false]));
/** The messages that switch these on again (an off button pressed a second time). */
export const onCommands = (m: Model, live: FixtureLive | undefined, on: readonly RemoteSwitch[]): LightCommand[] => setSwitches(m, live, on.map((sw) => [sw, true]));
/** Which of a group is on: its place in the group, -1 for none (Off). The first one on counts when several are. */
export const pickValue = (m: Model, live: FixtureLive | undefined, pick: readonly RemoteSwitch[]): number => pick.findIndex((sw) => switchOn(m, live, sw) === true);

/** A message taken into the state it will lead to, so the next one of the same parameter builds on it. */
function after(live: FixtureLive | undefined, cmd: LightCommand): FixtureLive | undefined {
  if (cmd.op !== "ccu" || !Array.isArray(cmd.message.data)) return live;
  const key = `${cmd.message.category}.${cmd.message.parameter}`, data = cmd.message.data as number[];
  const cam = (live?.telemetry?.camera ?? { params: {} }) as CameraTelemetry;
  const next = key === "4.1" || key === "3.0"
    ? { ...cam, outputs: { ...cam.outputs, [key]: { ...cam.outputs?.[key], [data[1]]: data[0] } } }
    : { ...cam, params: { ...cam.params, [key]: data } };
  return { ...(live as FixtureLive), telemetry: { ...live?.telemetry, camera: next } as FixtureLive["telemetry"] };
}
/**
 * The messages that leave exactly one of a group on (`index`), or none (-1): the others off first, then the one
 * picked. Switches that are bits of one parameter (the grid's) end up as one message with the final bits.
 */
export function pickCommands(m: Model, live: FixtureLive | undefined, pick: readonly RemoteSwitch[], index: number): LightCommand[] {
  return setSwitches(m, live, [...pick.flatMap((sw, i): [RemoteSwitch, boolean][] => (i === index ? [] : [[sw, false]])), ...(index >= 0 && pick[index] ? [[pick[index], true] as [RemoteSwitch, boolean]] : [])]);
}
/** The messages that set these switches, in order, each building on the ones before: one message per parameter in the end. */
function setSwitches(m: Model, live: FixtureLive | undefined, changes: readonly (readonly [RemoteSwitch, boolean])[]): LightCommand[] {
  const out = new Map<string, LightCommand>();
  let state = live;
  const send = (cmds: (LightCommand | null)[]) => {
    for (const c of cmds) {
      if (!c) continue;
      const key = c.op === "ccu" ? `${c.message.category}.${c.message.parameter}${c.message.category === 4 && c.message.parameter === 1 || c.message.category === 3 && c.message.parameter === 0 ? `@${(c.message.data as number[])[1]}` : ""}` : `${c.op}:${out.size}`;
      // The last message of a parameter carries what the earlier ones set: one is enough.
      out.delete(key); out.set(key, c);
      state = after(state, c);
    }
  };
  const set = (sw: RemoteSwitch, on: boolean) => {
    if ("tool" in sw) { send(toolCommands(state, sw, on)); return; }
    const c = m.controls.find((x) => x.id === sw.control);
    if (c) send([controlCommand(m, c, on, state)]);
  };
  for (const [sw, on] of changes) set(sw, on);
  return [...out.values()];
}

/**
 * Several remotes in one view (#603: the Remotes tab of a phone or tablet): how many at once, and how they share the
 * room: beside each other, one under the other, or two to a row.
 */
export const REMOTES_AT_ONCE = 4;
export type RemotesArrangement = "side" | "stack" | "grid";
/**
 * The rows a view of several remotes has, each the ids beside each other in it. Side by side and stacked, every remote
 * is alone (the view lays those out across or down); the grid pairs them, so a third has the whole width of its row.
 */
export function remoteRows(ids: readonly string[], arrange: RemotesArrangement): string[][] {
  const shown = ids.slice(0, REMOTES_AT_ONCE);
  if (arrange !== "grid") return shown.map((id) => [id]);
  const rows: string[][] = [];
  for (let i = 0; i < shown.length; i += 2) rows.push(shown.slice(i, i + 2));
  return rows;
}

/** The least share a remote keeps of the room it shares with its neighbours (#607): dragging never closes one. */
export const REMOTE_SHARE_MIN = 0.12;

/**
 * The shares of the room for `keys` (#607), summing to 1: what the device kept for each, a key without one (a remote
 * just added) the mean of those kept, so it gets an average share; normalised, so one taken off gives its room back.
 */
export function remoteShares(keys: readonly string[], kept: Readonly<Record<string, number>>): number[] {
  const valid = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
  const present = keys.map((k) => kept[k]).filter(valid);
  const mean = present.length ? present.reduce((a, b) => a + b, 0) / present.length : 1;
  const raw = keys.map((k) => (valid(kept[k]) ? kept[k] : mean));
  const sum = raw.reduce((a, b) => a + b, 0);
  return raw.map((v) => v / sum);
}

/**
 * The shares after the border behind item `border` moved by `by` (a fraction of the whole room, positive towards the
 * end): only its two neighbours trade room, neither going under `min` (or under its share when that is already less),
 * so the others and the sum stay as they were. Computed from the shares at the drag's start, not step by step.
 */
export function dragShares(shares: readonly number[], border: number, by: number, min = REMOTE_SHARE_MIN): number[] {
  const out = [...shares];
  if (border < 0 || border + 1 >= shares.length || !Number.isFinite(by)) return out;
  const a = shares[border], b = shares[border + 1], both = a + b;
  const next = Math.min(both - Math.min(min, b), Math.max(Math.min(min, a), a + by));
  out[border] = next;
  out[border + 1] = both - next;
  return out;
}
