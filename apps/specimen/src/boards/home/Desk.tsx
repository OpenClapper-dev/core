// The shell of a place (#748): the real desktop and taskbar of the design system, with the place's button, launcher,
// icons and windows. Home and a project are the same shell; what differs is what the place offers.
import type { ComponentChildren, JSX } from "preact";
import { useState } from "preact/hooks";
import { AppIcon, AppWindow, Desktop, FileTile, Highlight, Icon, SearchInput, Taskbar, TaskbarButton, TaskbarClock, Toast, cx, type IconName, type MenuItemData, type Task } from "@openclapper/design";
import { matchesSearch } from "@openclapper/model";
import { homeOf } from "../folders-tasks/data";
import { APPS, HOME_TOP, PROJECTS, app, type AppInfo, type Place } from "./data";
import { AppArt, DefFolder, FileArt, HomeMark, Over, OwnFolder, head, sep, useGlyph, useGlyphOf } from "./kit";

/** What a place offers in its launcher, group by group. */
export interface Offer { grant?: boolean; flows?: boolean }
export function offered(place: Place, { grant, flows }: Offer): { label: string; apps: AppInfo[]; from?: boolean }[] {
  const built = APPS.filter((a) => !a.later);
  if (place === "home") return [
    { label: "Apps", apps: built.filter((a) => a.where !== "project" && !a.grant) },
    ...(grant ? [{ label: "Hardware", apps: [app("remotes")] }] : []),
  ];
  return [
    { label: "Apps", apps: built.filter((a) => a.where !== "home" && !a.grant) },
    ...(flows && grant ? [{ label: "Extensions", apps: [app("flows")] }] : []),
    { label: "From your Home", from: true, apps: built.filter((a) => a.fromHome && (!a.grant || (grant && flows))) },
  ];
}

/** The launcher of a place: the design system's, with a group for what comes from Home (its own has "Apps" and "Extensions" only). */
export function PlaceLauncher({ place, className, style, ...offer }: { place: Place; className?: string; style?: JSX.CSSProperties } & Offer) {
  const [q, setQ] = useState("");
  return (
    <div role="dialog" aria-label="Launcher" className={cx("oc-launcher", className)} style={style}>
      <SearchInput value={q} onChange={setQ} placeholder="Search apps" />
      {offered(place, offer).map((s) => { const list = s.apps.filter((a) => matchesSearch(q, [a.name])); return list.length > 0 && <>
        <div className="oc-launcher__heading">{s.from ? <span className="hm-lhead"><HomeMark size={12} />{s.label}</span> : s.label}</div>
        <div className="oc-launcher__grid">{list.map((a) => <button key={a.id} type="button" className="oc-launcher__app"><AppArt a={a} from={s.from} /><span><Highlight text={a.name} query={q} /></span></button>)}</div>
      </>; })}
    </div>
  );
}

/** The menu of the taskbar's place button: Home, the projects one reaches, and the way to more. */
export function placeMenu(at: string, home: IconName, reach: string[] = PROJECTS.map((p) => p.id)): MenuItemData[] {
  const list = PROJECTS.filter((p) => reach.includes(p.id));
  return [
    { id: "home", label: "Home", icon: home, checked: at === "home" ? true : undefined },
    head("Projects"),
    ...(list.length ? list.map((p): MenuItemData => ({ id: p.id, label: p.name, icon: "reel", checked: p.id === at ? true : undefined })) : [{ id: "none", label: "No project yet", disabled: true } as MenuItemData]),
    sep,
    { id: "new", label: "New project…", icon: "plus" },
    { id: "all", label: "All projects…", icon: "settings" },
  ];
}

/** How a place is told from another: its button alone, a line on the taskbar too, or its name on the ground too. */
export type Cue = "button" | "tint" | "ground";
export interface Win { id: string; title: string; app: string; file?: string; active?: boolean; min?: boolean }
export interface DeskProps extends Offer {
  place: Place; project?: string; cue?: Cue;
  launcher?: boolean;
  /** The place menu is open; the ids of the projects one reaches. */
  menu?: string[] | true; menuCursor?: string;
  /** The windows in the taskbar. */
  wins?: Win[];
  icons?: "none" | "start" | "own";
  toast?: ComponentChildren; toastAction?: string;
  /** Another name on the account button's side: whom the frame is seen as. */
  as?: string;
  children?: ComponentChildren;
  className?: string;
}

const PROJECT_ICONS: [string, string][] = [["Day 1", "folder"], ["Ruinenlust, draft 3", "script"], ["12A · Courtyard, wide", "shot"]];
const HOME_ICONS: [string, string][] = [["Ideas", "folder"], ["Harbour, draft 2", "script"], ["Mood: fog and sodium light", "board"]];

/** A desktop of a place, filling its frame. Its windows are the children (`AppWindow`, placed by their `style`). */
export function Desk({ place, project = "Ruinenlust", cue = "button", launcher, menu, menuCursor, wins = [], icons = "own", toast, toastAction, as, children, className, ...offer }: DeskProps) {
  const { home } = useGlyph(), glyph = useGlyphOf();
  const name = place === "home" ? "Home" : project, at = place === "home" ? "home" : PROJECTS.find((p) => p.name === project)?.id ?? "ruin";
  const pins = ["files", "settings"].map((id) => ({ id, title: app(id).name, icon: <AppIcon kind="app" glyph={app(id).glyph} color={app(id).color} size={20} />, state: wins.some((w) => w.app === id && !w.file && w.active) ? "active" as const : wins.some((w) => w.app === id && !w.file) ? "running" as const : undefined }));
  const tasks: Task[] = wins.filter((w) => w.file || !["files", "settings"].includes(w.app)).map((w) => ({
    id: w.id, title: w.title, app: w.app, appName: app(w.app).name, state: w.active ? "active" : w.min ? "minimized" : "running",
    icon: <AppIcon kind={w.file ? "file" : "app"} glyph={glyph(app(w.app).glyph, w.app)} color={app(w.app).color} size={20} />,
  }));
  const shortcut = place === "home" ? HOME_TOP.find((x) => x.type === "script")! : homeOf("shot")!;
  return (
    <div className={cx("hm-desk", `hm-desk--${place}`, cue !== "button" && `hm-desk--${cue}`, className)}>
      <Desktop style={{ position: "absolute", inset: 0 }}
        icons={icons === "none" ? undefined : <>
          <FileTile name="Recycle bin" kind="bin" />
          {icons === "own" && (place === "home" ? HOME_ICONS : PROJECT_ICONS).map(([n, type]) => <FileTile key={n} name={n} icon={type === "folder" ? <OwnFolder size={36} /> : <FileArt type={type} size={36} />} />)}
          {icons === "own" && <FileTile name={shortcut.name} shortcut icon={<DefFolder def={shortcut} size={36} />} />}
        </>}
        taskbar={
          <Taskbar pinned={pins} tasks={tasks} launcherOpen={launcher}
            leading={<>
              <TaskbarButton className={cx("oc-task", "hm-place", menu && "is-active")} icon={place === "home" ? home : "reel"} label={`Switch place · ${name}`} aria-haspopup="menu" aria-expanded={!!menu}>{name}</TaskbarButton>
              <TaskbarButton icon="task-view" label="Task view" />
            </>}>
            <TaskbarButton icon="search" label="Search" />
            <TaskbarButton icon="sun" label="Theme" />
            <TaskbarButton icon="user" label={`Account · ${as ?? "Ida Marek"}`} />
            <TaskbarClock>14:32</TaskbarClock>
          </Taskbar>
        }
        overlay={<>
          {launcher && <PlaceLauncher place={place} className="hm-launcher" {...offer} />}
          {menu && <Over x={48} bottom={44} items={placeMenu(at, home, menu === true ? undefined : menu)} cursor={menuCursor} />}
          {toast && <div className="hm-toast"><Toast tone="success" action={toastAction ? { label: toastAction } : undefined} onDismiss={() => {}}>{toast}</Toast></div>}
        </>}>
        {cue === "ground" && <div className="hm-ground"><Icon name={place === "home" ? home : "reel"} size={96} stroke={1} /><span>{name}</span></div>}
        {children}
      </Desktop>
    </div>
  );
}

/** A window on a desk, placed by its edges. */
export function DeskWindow({ title, at, focused = true, children }: { title: string; at: { left?: number; top?: number; right?: number; bottom?: number; width?: number; height?: number }; focused?: boolean; children: ComponentChildren }) {
  return <AppWindow title={title} focused={focused} resizable={false} onClose={() => {}} onMinimize={() => {}} onMaximize={() => {}} style={{ ...at, minWidth: 0 }}>{children}</AppWindow>;
}
