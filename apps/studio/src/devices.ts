// Registration points of the Devices app (docs/rewrite/08-extensions.md, "Devices: one word, one registry"). The
// core draws phones and tablets; an extension that brings device kinds registers how its devices show (a card,
// table cells, toolbar parts) and which of its apps a phone can show as a tab. Nothing here imports an extension.
import type { ComponentChildren, ComponentType } from "preact";
import type { Command, CommandMenu, IconName, MenuEntry } from "@openclapper/design";
import type { FileRec } from "./api";

/** What a table row shows of a device. */
export interface DeviceCells { type: ComponentChildren; model: string; link: ComponentChildren; battery: ComponentChildren; power: ComponentChildren }

/** What the Devices app's list is narrowed to (#520); an absent part lets everything through. */
export interface DeviceFilter { query?: string; link?: "connected" | "not"; sleep?: "awake" | "asleep"; /** The one group in focus (its key); absent: all. */ group?: string }
/** A group of the list (#520): its heading, its devices, how many of them sleep. */
export interface DeviceSection { key: string; label: string; devices: FileRec[]; asleep: number; /** Its device type's badge; none for a group of no one type. */ look?: { icon: IconName; color: number } }

export interface DeviceView<Ctx = unknown> {
  /** The extension that brings these kinds; its devices show only while the project has it on. */
  extension: string;
  kinds: readonly string[];
  /** Called once per render of the Devices app, always (a hook): the live state the parts below read. */
  useContext(files: FileRec[]): Ctx;
  /** `query`: the search on the name, to mark in the card's name. */
  Card: ComponentType<{ d: FileRec; all: FileRec[]; ctx: Ctx; query?: string; onOpen: () => void }>;
  /** Everything a device exposes, opened from its card or its menu. */
  Panel: ComponentType<{ d: FileRec; all: FileRec[]; ctx: Ctx; onClose: () => void }>;
  /** What can be done with a device: its card's ⋯, and the right-click on its card or row. */
  menu(d: FileRec, all: FileRec[], ctx: Ctx, onOpen: () => void): MenuEntry[];
  cells(d: FileRec, all: FileRec[], ctx: Ctx): DeviceCells;
  /** Its devices as the list shows them (#520): those that pass the filter, by group, in the order the groups go. */
  arrange(devices: FileRec[], all: FileRec[], ctx: Ctx, filter: DeviceFilter): DeviceSection[];
  /** Puts devices to sleep or wakes them: Sleep all / Wake all on a group's heading (#520). */
  setAsleep?(devices: FileRec[], asleep: boolean): Promise<void>;
  /** What the window can do with its devices: more for File (Add a device) and for View (what shows of them), and a menu of its own (the connections). `bar`: which of it are buttons from the start. */
  commands?(files: FileRec[], ctx: Ctx): { file: Command[]; view?: Command[]; menu: CommandMenu; bar: string[] };
}

const views: DeviceView[] = [];
export function registerDeviceView<Ctx>(v: DeviceView<Ctx>) { views.push(v as DeviceView); }
export const deviceViews = (): readonly DeviceView[] => views;

/** Apps a phone or tablet can show as tabs, beyond the core's (an extension's touch forms). */
const tabs: { id: string; label: string; icon: IconName; extension: string }[] = [];
export function registerPhoneTab(t: (typeof tabs)[number]) { tabs.push(t); }
export const phoneTabs = () => tabs;
