import type { ComponentChildren } from "preact";
import { Checkbox, FormField, Segmented, SettingsGroup, Switch } from "@openclapper/design";
import { setPrefs, setTaskbar, taskbarOf, usePrefs, type Edge, type TaskbarItem, type TaskbarPrefs } from "../prefs";

/** Taskbar items one can hide (#426), in the order they sit. */
const ITEMS: [TaskbarItem, string][] = [["project", "Switch project"], ["windows", "OS windows"], ["search", "Search"], ["theme", "Theme"], ["account", "Account"], ["clock", "Clock"]];

/** Settings › Taskbar (#735): where the bar stands, what is on it, and what it does with more windows than room. Every default is `TASKBAR_RULE`'s, derived from Windows 11. */
export function TaskbarPage({ note }: { note: ComponentChildren }) {
  const prefs = usePrefs(), bar = taskbarOf(prefs);
  const pick = <K extends keyof TaskbarPrefs>(label: string, k: K, options: [TaskbarPrefs[K] & string, string][], hint?: string) => (
    <FormField label={label} hint={hint}><span><Segmented label={label} value={bar[k] as string} onChange={(v) => setTaskbar({ [k]: v } as Partial<TaskbarPrefs>)} options={options.map(([value, text]) => ({ value, label: text }))} /></span></FormField>
  );
  const flag = (label: string, k: "keepActive" | "activeName" | "hold" | "extraBar" | "extraPins", disabled?: boolean) => <Switch checked={bar[k]} disabled={disabled} onChange={(v) => setTaskbar({ [k]: v })}>{label}</Switch>;
  const hidden = prefs.taskbarHide;
  return (
    <>
      <SettingsGroup title="Place">
        <FormField label="Position"><span><Segmented label="Taskbar position" value={prefs.taskbarEdge} onChange={(v) => setPrefs({ taskbarEdge: v as Edge })} options={[{ value: "bottom", label: "Bottom" }, { value: "top", label: "Top" }, { value: "left", label: "Left" }, { value: "right", label: "Right" }]} /></span></FormField>
        <FormField label="Apps and windows" hint="Along a side bar, the start is its top."><span><Segmented label="Taskbar alignment" value={prefs.taskbarAlign} onChange={(v) => setPrefs({ taskbarAlign: v as "start" | "center" })} options={[{ value: "start", label: "At the start" }, { value: "center", label: "Centred" }]} /></span></FormField>
        <FormField label="Shown" hint="The launcher and the task view always stay."><span className="st-checks">{ITEMS.map(([id, label]) => <Checkbox key={id} checked={!hidden.includes(id)} onChange={() => setPrefs({ taskbarHide: hidden.includes(id) ? hidden.filter((x) => x !== id) : [...hidden, id] })}>{label}</Checkbox>)}</span></FormField>
      </SettingsGroup>
      <SettingsGroup title="Window buttons">
        {pick("Names", "names", [["room", "Until the bar is full"], ["always", "Always"], ["never", "Never"]], "A bar at the side shows icons only.")}
        <FormField label="Narrowest name"><span><Segmented label="Narrowest name" disabled={bar.names === "never"} value={String(bar.nameMin)} onChange={(v) => setTaskbar({ nameMin: Number(v) as TaskbarPrefs["nameMin"] })} options={[64, 88, 120].map((n) => ({ value: String(n), label: `${n} px` }))} /></span></FormField>
        {pick("Windows of one app", "combine", [["never", "Each for itself"], ["full", "Combined when the bar is full"], ["always", "Always combined"]])}
        {flag("The active window keeps its name among icons", "activeName")}
      </SettingsGroup>
      <SettingsGroup title="When the bar is full">
        {pick("Into the list first", "first", [["used", "Least recently used"], ["opened", "Opened first"], ["end", "From the bar's end"]])}
        {flag("The active window always has a button", "keepActive")}
        {pick("Pinned apps and files", "pins", [["last", "Give way last"], ["never", "Never give way"]])}
        {pick("“»” stands", "more", [["end", "After the last window"], ["start", "Before the first"]])}
        {pick("Its count", "count", [["corner", "In the corner"], ["text", "As text"], ["none", "None"]])}
        <FormField label="The list"><span><Segmented label="The list" value={bar.headings ? "apps" : "bar"} onChange={(v) => setTaskbar({ headings: v === "apps" })} options={[{ value: "bar", label: "In the bar's order" }, { value: "apps", label: "Headings per app" }]} /></span></FormField>
      </SettingsGroup>
      <SettingsGroup title="Dragging">
        {flag("A file held over a button brings its window forward, over “»” it opens the list", "hold")}
      </SettingsGroup>
      <SettingsGroup title="Desktops and extra OS windows">
        {pick("Windows on the taskbar", "desks", [["this", "Of this desktop only"], ["all", "Of all desktops"]])}
        {flag("An extra OS window has a taskbar of its own", "extraBar")}
        {pick("A window of an extra OS window has its button", "extraWindows", [["own", "Where the window is"], ["main", "On the main taskbar too"], ["all", "On every taskbar"]], bar.extraBar ? undefined : "Without a taskbar there, its windows are on the main one.")}
        {flag("Pinned apps and files there, too", "extraPins", !bar.extraBar)}
      </SettingsGroup>
      {note}
    </>
  );
}
