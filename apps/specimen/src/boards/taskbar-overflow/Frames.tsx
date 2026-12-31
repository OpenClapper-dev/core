// The frames of the taskbar's part: one bar on a desk, bars under each other to compare, the live one with its
// switches, the states and the keys.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Button, Checkbox, cx, Icon, Kbd, Segmented } from "@openclapper/design";
import { Bar, RULE, useWindows, type BarProps, type Force, type Rule } from "./Bar";
import { G, Slate } from "./glyphs";

export interface Init extends Omit<BarProps, "state"> {
  /** How many windows are open. */
  n: number;
  /** The active one, and those used before it (the most recent first), counted from 0 in the bar's order. */
  active?: number; recent?: number[];
  force?: Force;
}

function One({ n, active, recent, ...bar }: Init) {
  const state = useWindows(n, active, recent);
  return <Bar state={state} {...bar} />;
}

/** One bar at the foot (or the side) of a desk that fills the frame. */
export const desk = (init: Init) => function Desk() { return <div className="tb-desk"><One {...init} /></div>; };


export interface Strip extends Init { says: string; note?: string; width?: number; tall?: boolean }
/** Bars under each other, each with what it shows; a width narrower than the frame stands at its left. */
export const strips = (list: Strip[], title?: string) => function Strips() {
  return (
    <div className="tb-page">
      {title && <h3>{title}</h3>}
      <div className="tb-strips">
        {list.map(({ says, note, width, tall, ...init }) => (
          <div key={says}>
            <p className="tb-cap">{says}{note && <small>{note}</small>}</p>
            <div className={cx("tb-strip", tall && "tb-strip--tall")} style={{ width }}><One {...init} /></div>
          </div>
        ))}
      </div>
    </div>
  );
};

const WIDTHS = ["1920", "1440", "1024", "720"];
/** The frame to try it in: windows are added and closed, the desk's right edge is dragged, and every open point has its switch. */
export function Live() {
  const state = useWindows(12, 3), deskEl = useRef<HTMLDivElement>(null);
  const [rule, setRule] = useState<Rule>(RULE), [width, setWidth] = useState(0), [files, setFiles] = useState(2);
  const set = <K extends keyof Rule>(k: K, v: Rule[K]) => setRule((r) => ({ ...r, [k]: v }));
  useEffect(() => {
    const el = deskEl.current!, seen = new (el.ownerDocument.defaultView!.ResizeObserver)(() => setWidth(Math.round(el.getBoundingClientRect().width)));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  const seg = <K extends keyof Rule>(label: string, k: K, options: [Rule[K] & string, string][]) => (
    <span className="tb-live__tool">{label}<Segmented label={label} value={String(rule[k])} onChange={(v) => set(k, v as Rule[K])} options={options.map(([value, text]) => ({ value, label: text }))} /></span>
  );
  return (
    <div className="tb-live">
      <div className="tb-live__tools">
        <span className="tb-live__tool">Windows
          <Button size="sm" icon="minus" label="Close the last window" onClick={state.remove} disabled={!state.wins.length} />
          <output>{state.wins.length}</output>
          <Button size="sm" icon="plus" label="Open a window" onClick={state.add} />
          <Button size="sm" onClick={() => { for (let i = 0; i < 5; i++) state.add(); }}>+ 5</Button>
        </span>
        <span className="tb-live__tool">Width
          <Segmented label="Width" value={WIDTHS.includes(String(width)) ? String(width) : ""} onChange={(v) => { deskEl.current!.style.width = `${v}px`; }} options={WIDTHS.map((w) => ({ value: w, label: w }))} />
          <output>{width} px</output>
        </span>
        <span className="tb-live__tool">Pinned files
          <Segmented label="Pinned files" value={String(files)} onChange={(v) => setFiles(Number(v))} options={["0", "2", "5"].map((v) => ({ value: v, label: v }))} />
        </span>
        {seg("Into the list first", "order", [["lru", "Least recently used"], ["oldest", "Opened first"], ["end", "From the end"]])}
        {seg("Windows of one app", "group", [["none", "Each for itself"], ["list", "Headings in the list"], ["bar", "One button"]])}
        {seg("Pins", "pins", [["fold", "Into the list last"], ["stay", "Never"]])}
        {seg("»", "more", [["end", "Last"], ["start", "First"]])}
        {seg("Count", "count", [["corner", "In the corner"], ["text", "Beside"], ["none", "None"]])}
        <span className="tb-live__tool">Narrowest name
          <Segmented label="Narrowest name" value={String(rule.min)} onChange={(v) => set("min", Number(v))} options={["64", "88", "120"].map((v) => ({ value: v, label: `${v} px` }))} />
        </span>
        <Checkbox checked={rule.keepActive} onChange={(v) => set("keepActive", v)}>The active window stays in the bar</Checkbox>
        <Checkbox checked={rule.activeName} onChange={(v) => set("activeName", v)}>It keeps its name among icons</Checkbox>
      </div>
      <div className="tb-live__ground">
        <div ref={deskEl} className="tb-live__desk" style={{ width: 1440 }}>
          <p className="tb-live__hint">Drag the blue edge (its grip is at the lower right corner) or pick a width. Click a window's button to go there, the middle button closes it, drag one to another place. “»” opens the list: ↑ ↓, ↵, Del, Esc, or type a name.</p>
          <Bar state={state} rule={rule} files={files} />
        </div>
      </div>
    </div>
  );
}

const KEYS: [keys: string, does: string][] = [
  ["Tab", "Along the bar: the launcher, the task view, the pins, the windows, “»”, then the right-hand group"],
  ["↵ / Space / ↑", "On “»”: opens the list, the focus goes into it"],
  ["↑ / ↓ / Home / End", "Through the rows"],
  ["A letter", "The next window whose name starts so; typed quickly, several letters"],
  ["↵ / Space", "Goes to the window and closes the list: the window's button is then in the bar"],
  ["Del", "Closes the window; the list stays open, the next row takes its place"],
  ["Shift + F10 / the menu key", "The window's menu, as on its button (Move to, Minimise, Close, Pin app to taskbar)"],
  ["Esc / Tab", "Closes the list; the focus is back on “»”"],
];
/** What the list does, by pointer and by key. */
export function ListDoc() {
  return (
    <div className="tb-page">
      <h3>The list behind “»”</h3>
      <table><tbody>
        <tr><th>A row</th><td>The window's slate, its name, the app (left out where the name says it), “Minimised”. The active window, where it may be in the list, is bold with the accent bar.</td></tr>
        <tr><th>Click</th><td>Goes to the window; the list closes.</td></tr>
        <tr><th>Middle click, or the ✕ of the row under the pointer</th><td>Closes the window; the list stays open. A window with unsaved work asks, as its own ✕ does.</td></tr>
        <tr><th>Right-click</th><td>The window's menu.</td></tr>
        {KEYS.map(([keys, does]) => <tr key={keys}><th>{keys.split(" / ").map((k) => <Kbd key={k} keys={k} />)}</th><td>{does}</td></tr>)}
      </tbody></table>
      <p>The rows are the windows of this desktop in this OS window, in the bar's order: what the bar would show with more room. Windows of other desktops are in the task view, as today, so a row names no desktop. Search (Ctrl + K) finds every window by name, as today.</p>
    </div>
  );
}

function State({ says, list, children }: { says: string; list?: boolean; children: ComponentChildren }) {
  return <div className="tb-state"><div className={cx("tb-state__on", list && "tb-state__on--list")}>{children}</div><small>{says}</small></div>;
}
const row = (title: string, appName: string, more?: { cls?: string; x?: string }) => (
  <div className={cx("tb-row", more?.cls)}><Slate kind="file" glyph="slate" color={1} size={20} /><span className="tb-row__name">{title}</span><span className="tb-row__app">{appName}</span><button type="button" tabIndex={-1} className={cx("tb-row__x", more?.x)} aria-label="Close"><Icon name="close" size={12} /></button></div>
);
function StatesIn() {
  const more = (cls: string, n = 18) => <button type="button" className={cx("oc-task oc-task--icon", cls)} aria-label="18 more windows"><G name="more-x" /><span className="oc-task__count">{n}</span></button>;
  const task = (cls: string, named: boolean) => <button type="button" className={cx("oc-task", !named && "oc-task--icon", cls)}><Slate kind="file" glyph="tracks" color={6} size={20} />{named && <span className="oc-task__label">First cut</span>}</button>;
  return (
    <div className="tb-page">
      <h4>“»”</h4>
      <div className="tb-states">
        <State says="At rest">{more("")}</State>
        <State says="Pointed at">{more("is-hover")}</State>
        <State says="Pressed">{more("is-pressed")}</State>
        <State says="Keyboard focus">{more("is-focus")}</State>
        <State says="The list is open">{more("is-active")}</State>
        <State says="Open, pointed at">{more("is-active is-hover")}</State>
        <State says="Count beside">{<button type="button" className="oc-task"><G name="more-x" /><span className="oc-task__label">18</span></button>}</State>
        <State says="At the side">{<button type="button" className="oc-task oc-task--icon"><G name="more-y" /><span className="oc-task__count">9</span></button>}</State>
      </div>
      <h4>A window's button as an icon</h4>
      <div className="tb-states">
        <State says="Open">{task("is-running", false)}</State>
        <State says="Minimised">{task("is-minimized", false)}</State>
        <State says="Active">{task("is-active", false)}</State>
        <State says="Pointed at: its name">{<span style={{ position: "relative", display: "inline-flex" }}>{task("is-running is-hover", false)}<span className="tb-tip">First cut</span></span>}</State>
        <State says="Keyboard focus">{task("is-running is-focus", false)}</State>
        <State says="With a narrow name">{<span style={{ display: "inline-flex", width: 88 }}>{task("is-running", true)}</span>}</State>
      </div>
      <h4>A row of the list</h4>
      <div className="tb-states" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))" }}>
        <State list says="At rest">{row("12A · Courtyard, wide", "Shot")}</State>
        <State list says="Pointed at: ✕ appears">{row("12A · Courtyard, wide", "Shot", { cls: "is-hover" })}</State>
        <State list says="Keyboard: the row the keys act on">{row("12A · Courtyard, wide", "Shot", { cls: "is-cursor" })}</State>
        <State list says="✕ pointed at">{row("12A · Courtyard, wide", "Shot", { cls: "is-hover", x: "is-hover" })}</State>
        <State list says="The active window (only if it may be in the list)">{row("12A · Courtyard, wide", "Shot", { cls: "is-active" })}</State>
        <State list says="A drag rests on it: its window comes forward">{row("12A · Courtyard, wide", "Shot", { cls: "is-rest" })}</State>
      </div>
    </div>
  );
}
/** Every state of the new parts, in Sun and in Set. */
export function States() {
  return <div className="tb-halves"><div className="tb-half" data-theme="light"><StatesIn /></div><div className="tb-half" data-theme="dark"><StatesIn /></div></div>;
}

