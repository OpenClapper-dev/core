// The frames of the menus board that are not one plain window: windows without such a title bar, the keys, the
// proposed guideline, the label at the pointer of a drag, and the taskbar with pinned files apart.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { AppIcon, AppWindow, cx, DragCard, Icon, Kbd, Segmented, Taskbar, TaskbarButton, TaskbarClock, type IconName } from "@openclapper/design";
import { keyFor } from "@studio/shortcuts";
import { useParam } from "../../board";
import { Hosted, Win } from "./window";

const app = (glyph: IconName, color: number, size = 16) => <AppIcon kind="app" glyph={glyph} color={color} size={size} />;
const file = (glyph: IconName, color: number, size = 16) => <AppIcon kind="file" glyph={glyph} color={color} size={size} />;

/** A panel in a window of its own beside the window it belongs to: its title bar has no menus. */
export function DetachedPanel() {
  return (
    <div className="mn-desk-area">
      <Win app="timeline" detached={["files"]} open={["panels"]} style={{ left: 24, top: 24, width: 860, height: 560 }} />
      <AppWindow title="Files – First cut" icon={app("timeline", 6)} resizable={false} onClose={() => {}} style={{ left: 910, top: 90, width: 300, height: 420 }}>
        <div className="mn-fill">The docked Files panel, in a window of its own. Its commands are in the menus of “First cut”.</div>
      </AppWindow>
    </div>
  );
}

/** An extra OS window: a second piece of the desktop with a taskbar of its own. Its windows are windows as any. */
export function OsWindow() {
  return (
    <div className="mn-desk-area">
      <span className="mn-oslabel">OS window 2</span>
      <Win app="script" open={["format"]} style={{ left: 40, top: 44, width: 900, height: 520 }} />
      <Taskbar style={{ position: "absolute" }} pinned={[{ id: "files", title: "Files", icon: app("folder", 5, 20) }]} tasks={[{ id: "s", title: "Night ferry", icon: app("script", 14), state: "active" }]}>
        <TaskbarButton icon="window">OS window 2</TaskbarButton><TaskbarButton icon="search" label="Search" />
      </Taskbar>
    </div>
  );
}

/** A photo's framing inside the phone app. Sizes for a finger, as `embed.tsx` sets them. */
export const phone = (menuOpen?: string[]) => function Phone() {
  useLayoutEffect(() => { document.documentElement.dataset.touch = ""; return () => { delete document.documentElement.dataset.touch; }; }, []);
  return <Hosted app="photo" state={{ mode: "framing" }} ticked={["undo", "redo", "compare"]} menuOpen={menuOpen} />;
};

const KEYS: [keys: string, does: string][] = [
  ["Alt / F10", "The keyboard goes to the first menu, File; again: back to where it was. Alt counts when it is pressed and let go alone, so Alt + 1 stays the Script's"],
  ["← / →", "The menu before, the next one. With a menu open, that one opens"],
  ["↓ / ↵ / Space", "Open the menu, on its first entry"],
  ["↑ / ↓", "The entry before, the next one; around at the ends"],
  ["→", "Into a submenu, on its first entry. On an entry without one: the next menu"],
  ["←", "Out of a submenu, back to its entry. In a menu's own list: the menu before"],
  ["↵ / Space", "Do it. An entry with a check mark is set and the menu stays open"],
  ["Home / End", "The first entry, the last one"],
  ["A letter", "The next entry that starts with it"],
  ["Esc", "One step back: out of the submenu, then the menu closes, then the keyboard leaves the menus"],
];
/** The keys of the menus, and where the keys beside the entries come from. */
export function KeysDoc() {
  return (
    <div className="mn-doc">
      <h3>Keys of the menus</h3>
      <table><tbody>{KEYS.map(([keys, does]) => <tr key={keys}><th><Kbd keys={keys} /></th><td>{does}</td></tr>)}</tbody></table>
      <p>Two new entries of the shortcut table under “Windows”: <code>wm.menus</code> (F10) and, listed only, Alt alone. A key beside an entry is that entry's own key from the table, by <code>keyFor</code>: <Kbd keys={keyFor("tracks", "undo")} /> for Undo, <Kbd keys={keyFor("script", "checkpoint")} /> for Set a checkpoint. An entry without a key in the table shows none. On a touch screen no keys are shown.</p>
      <p>To try in Chrome: on Windows, Alt alone also goes to the browser's own menu button. The page takes the key (<code>preventDefault</code>); whether Chrome leaves it is seen only in the real browser, not on this board.</p>
    </div>
  );
}

/** The guideline as it would stand in docs/design.md, "Windows". */
export function Guideline() {
  return (
    <div className="mn-doc mn-doc--two">
      <h3>Menus (proposed for docs/design.md, “Windows”)</h3>
      <p>Every window has its menus in the title bar, after its slate and name. <strong>Everything a window can do is in a menu</strong>: every action, every way to show its content, every setting that belongs to this app alone. The bar, a panel's row and a right-click menu are shorter ways to the same commands, never the only one.</p>
      <table><tbody>
        <tr><th>File</th><td>The file as a whole: New, Import, Open, Rename, Duplicate, Download, Move to the recycle bin. <strong>Close window</strong> is always its last entry.</td></tr>
        <tr><th>Edit</th><td>Undo and Redo first. Then what is done to the content: cut, copy, paste, delete, select, Find, and how a click edits.</td></tr>
        <tr><th>View</th><td>How it is shown, never what is in the file: modes, zoom, what is drawn, <em>Stage</em>, <em>Paper</em>. <strong>Toolbar</strong> is its last entry. What is set here is kept with the account, per app.</td></tr>
        <tr><th>The app's own</th><td>At most two, named by a noun after what their commands act on: Clip, Frame, Format, Lights, Playback. Never after the app.</td></tr>
        <tr><th>Go</th><td>Moving through what is open: the next photo, the scene before, the folder above.</td></tr>
        <tr><th>Panels</th><td>Always last. One entry per panel with a check mark: shown or gone (no rail, no tab; its place is kept). Then <strong>Reset panels</strong>.</td></tr>
      </tbody></table>
      <ul>
        <li><strong>Always this order.</strong> A menu an app never fills is left out. One whose entries are all off right now stays, with them off, so the row does not jump.</li>
        <li><strong>An entry</strong> is named as a button would be (“Text”): a verb or a noun, “…” when a dialog asks for more. Its icon is its button's. Its key comes from the shortcut table.</li>
        <li><strong>Off, not gone</strong>, when it applies at other times (nothing selected, not editing). Gone only when it can never apply in this window.</li>
        <li><strong>A check mark</strong> stands where an icon would, so such an entry has no icon. Setting one keeps the menu open. One of several has the same check mark and closes the menu.</li>
        <li><strong>What deletes</strong> is the last of its group, in the danger colour.</li>
      </ul>
      <h4>When to nest</h4>
      <ul>
        <li>One list has about <strong>twelve entries</strong> at most. More are put behind a submenu named by a noun: New ›, Order ›, Element ›.</li>
        <li><strong>One of several</strong> with more than three choices is a submenu named after what is chosen: Stage › Source · Both · Master. Two or three stand in the list between separators.</li>
        <li><strong>Two steps in</strong> at most: New › Breakdown › Scene. A submenu never has a single entry.</li>
        <li>A submenu opens under the pointer after a moment and with →; it opens to the other side where the window ends.</li>
      </ul>
      <h4>The bar</h4>
      <ul>
        <li><strong>View › Toolbar</strong> lists what can be a button, under the menu it comes from. What is ticked stands in the bar, in the app's own order; left of the gap what edits, right of it how it is shown and the one main action.</li>
        <li>The search, the saved state and the lock are always there. Each app has its own first choice; the person's is kept with the account under the app's id, and <strong>Reset the toolbar</strong> brings the app's back.</li>
        <li>A bar with nothing in it is not drawn. A bar too full for its window wraps; there is no ⋯.</li>
        <li>A panel's own row (the transport of Tracks) is the panel's and is not chosen; its commands are in the menus too.</li>
      </ul>
      <h4>Where there is no such title bar</h4>
      <ul>
        <li><strong>A narrow window</strong>: the row folds into one menu button after the name, with the same menus one step in.</li>
        <li><strong>A detached panel's window</strong> has no menus: its commands are its window's.</li>
        <li><strong>An editor in the phone app</strong>: the menu button is the first thing in its bar; the menu shows one list at a time.</li>
      </ul>
    </div>
  );
}

// ───────────────────────────── The label at the pointer ─────────────────────────────

interface Place { id: string; name: string; icon: ComponentChildren; says: (mod: "" | "ctrl" | "alt") => string | null; bar?: boolean }
const PLACES: Place[] = [
  { id: "harbour", name: "Harbour", icon: file("folder", 5, 32), says: (m) => (m === "ctrl" ? "Copy to Harbour" : m === "alt" ? "Link in Harbour" : "Move to Harbour") },
  { id: "desktop", name: "Desktop", icon: file("desktop", 0, 32), says: (m) => (m === "ctrl" ? "Copy to Desktop" : m === "alt" ? "Link on Desktop" : "Move to Desktop") },
  { id: "rooftops", name: "Rooftops (a collection)", icon: file("layers", 4, 32), says: () => "Add to Rooftops" },
  { id: "stage", name: "The stage of “First cut”", icon: file("timeline", 6, 32), says: () => "Place on the stage" },
  { id: "bin", name: "Recycle bin", icon: app("trash", 12, 32), says: () => "Move to the recycle bin" },
  { id: "own", name: "Settings (a fixed folder)", icon: file("settings", 0, 32), says: () => null },
  { id: "taskbar", name: "The taskbar", icon: <Icon name="pinned" />, says: () => "Pin to the taskbar", bar: true },
];
const NOT = "Not here";

/** What follows the pointer: the card of what is dragged, as today, and what a drop here does. `inside`: as a second line of the card. */
function Carry({ says, inside, style, still }: { says: string | null; inside: boolean; style?: { left: number; top: number }; still?: boolean }) {
  const label = <span className={cx("mn-says", !says && "is-no")}>{!says && <Icon name="ban" size={12} />}{says ?? NOT}</span>;
  const icon = file("image", 4);
  return (
    <div className={cx("mn-carry", inside && "mn-carry--in", still && "mn-carry--still")} style={style}>
      {inside ? <div className="oc-dragcard"><span className="mn-carry__what">{icon}<span>Pier, wide</span></span>{label}</div> : <><DragCard icon={icon} name="Pier, wide" />{label}</>}
    </div>
  );
}

/** Move the pointer over the places: the drag is on all the time here. Ctrl and Alt change what a drop does. */
export function DragLabel() {
  const [look, setLook] = useParam("label", "under"), inside = look === "in";
  const [at, setAt] = useState<{ left: number; top: number; over: string | null } | null>(null), [mod, setMod] = useState<"" | "ctrl" | "alt">("");
  const scene = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const view = scene.current?.ownerDocument.defaultView;
    const key = (e: KeyboardEvent) => { setMod(e.ctrlKey || e.metaKey ? "ctrl" : e.altKey ? "alt" : ""); if (e.key === "Alt") e.preventDefault(); };
    view?.addEventListener("keydown", key); view?.addEventListener("keyup", key);
    return () => { view?.removeEventListener("keydown", key); view?.removeEventListener("keyup", key); };
  }, []);
  const over = PLACES.find((p) => p.id === at?.over);
  return (
    <div className="mn-drag">
      <div ref={scene} className="mn-drag__scene" onPointerLeave={() => setAt(null)}
        onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt({ left: e.clientX - r.left, top: e.clientY - r.top, over: (e.target as HTMLElement).closest<HTMLElement>("[data-drop]")?.dataset.drop ?? null }); setMod(e.ctrlKey || e.metaKey ? "ctrl" : e.altKey ? "alt" : ""); }}>
        {PLACES.map((p) => <div key={p.id} data-drop={p.id} className={cx("mn-drop", p.bar && "mn-drop--bar", at?.over === p.id && (p.says(mod) ? "is-over" : "is-no"))}>{p.icon}{p.name}</div>)}
        {at && <Carry inside={inside} says={over ? over.says(mod) : null} style={{ left: at.left, top: at.top }} />}
      </div>
      <div className="mn-drag__side">
        <Segmented label="The label" value={look} onChange={setLook} options={[{ value: "under", label: "Under the card" }, { value: "in", label: "In the card" }]} />
        <p>Plain moves, <Kbd keys="Ctrl" /> copies, <Kbd keys="Alt" /> makes a link. Every label:</p>
        {["Move to Harbour", "Copy to Desktop", "Link on Desktop", "Add to Rooftops", "Place on the stage", "Pin to the taskbar", null].map((s) => <Carry key={s ?? "no"} still inside={inside} says={s} />)}
      </div>
    </div>
  );
}

// ───────────────────────────── Pinned files in the taskbar ─────────────────────────────

type Cue = "arrow" | "link" | "tray";
const FILES: [id: string, title: string, glyph: IconName, color: number][] = [["f1", "First cut", "timeline", 6], ["f2", "Harbour", "folder", 5], ["f3", "Night ferry", "script", 14]];
function Bar({ cue }: { cue: Cue }) {
  const pin = (glyph: IconName, color: number, i: number) => (
    <span className={cx("mn-pin", i === 0 && "mn-pin--first", i === FILES.length - 1 && "mn-pin--last", cue === "tray" && "mn-pin--tray")}>
      {file(glyph, color, 20)}
      {cue === "arrow" && <i className="mn-pin__cue"><Icon name="shortcut" size={8} stroke={3} /></i>}
      {cue === "link" && <i className="mn-pin__cue mn-pin__cue--round"><Icon name="link" size={8} stroke={3} /></i>}
    </span>
  );
  return (
    <Taskbar leading={<TaskbarButton icon="task-view" label="Task view" />}
      pinned={[{ id: "a1", title: "Files", icon: app("folder", 5, 20), state: "running" }, { id: "a2", title: "Photo", icon: app("image", 4, 20) }, { id: "a3", title: "Timeline", icon: app("timeline", 6, 20), state: "active" }, ...FILES.map(([id, title, glyph, color], i) => ({ id, title, icon: pin(glyph, color, i) }))]}
      tasks={[{ id: "w1", title: "First cut", icon: app("timeline", 6), state: "active" }, { id: "w2", title: "Harbour", icon: app("folder", 5), state: "running" }]}>
      <TaskbarButton icon="search" label="Search" /><TaskbarClock>14:32</TaskbarClock>
    </Taskbar>
  );
}
/** Launcher, the pinned apps, then the pinned files in a group of their own, then the windows. */
export function Taskbars() {
  return (
    <div className="mn-bars">
      <div><p><strong>A · The desktop's shortcut arrow</strong> at the slate's lower left: a pin is a link to the file, as a shortcut on the desktop is.</p><Bar cue="arrow" /></div>
      <div><p><strong>B · A link mark</strong> in a round badge at the lower right.</p><Bar cue="link" /></div>
      <div><p><strong>C · No mark</strong>: the files stand on a ground of their own; plain slates already say “a file”.</p><Bar cue="tray" /></div>
      <div><p><strong>Today</strong>: apps and files in one group, told apart only by the stripes.</p>
        <Taskbar leading={<TaskbarButton icon="task-view" label="Task view" />} pinned={[{ id: "a1", title: "Files", icon: app("folder", 5, 20), state: "running" }, { id: "f1", title: "First cut", icon: file("timeline", 6, 20) }, { id: "a2", title: "Photo", icon: app("image", 4, 20) }, { id: "f2", title: "Harbour", icon: file("folder", 5, 20) }, { id: "a3", title: "Timeline", icon: app("timeline", 6, 20), state: "active" }, { id: "f3", title: "Night ferry", icon: file("script", 14, 20) }]}
          tasks={[{ id: "w1", title: "First cut", icon: app("timeline", 6), state: "active" }, { id: "w2", title: "Harbour", icon: app("folder", 5), state: "running" }]}><TaskbarButton icon="search" label="Search" /><TaskbarClock>14:32</TaskbarClock></Taskbar>
      </div>
    </div>
  );
}
