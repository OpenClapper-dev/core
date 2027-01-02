import type { ComponentType } from "preact";
import { TYPE_GLYPHS, type IconName, type Slate } from "@openclapper/design";
import { BREAKDOWN_TYPES, extensionDefs, extensionOpen, showCompositionParts } from "@openclapper/model";
import { isHome } from "../place";
import { getProjectId } from "../project";
import { toast } from "../hosts";
import { featuresOf } from "../user";
import * as wm from "../wm/wm";
import type { ResourceRef, Size, Win } from "../wm/wm";
import { BinApp } from "./BinApp";
import { FilesApp, filesFromRoute } from "./FilesApp";
import { PhotoApp } from "./PhotoApp";
import { SketchApp } from "./SketchApp";
import { BoardApp } from "./BoardApp";
import { CompositionApp, compositionFromRoute } from "./CompositionApp";
import { ScriptApp } from "./ScriptApp";
import { ShotApp } from "./ShotApp";
import { TimelineApp, timelineFromRoute } from "./TimelineApp";
import { LayoutsApp, layoutsFromRoute } from "./LayoutsApp";
import { DevicesApp } from "./DevicesApp";
import { PresetsApp } from "./PresetsApp";
import { SettingsApp } from "./SettingsApp";
import { ShotListApp } from "./ShotListApp";
import { TeamApp } from "./TeamApp";
import { TasksApp } from "./TasksApp";

/**
 * The Studio's app catalogue (docs/rewrite/09-shells.md): an app is a program that opens one or more
 * file types. The shell knows apps only through this registry; each build step adds the apps it builds.
 */
export interface OpenIntent { app: string; resource?: ResourceRef | null; title?: string; state?: unknown }

/** What every app component receives from the shell; nothing else crosses the window boundary. */
export interface AppProps {
  win: Win;
  focused: boolean;
  resource: ResourceRef | null;
  projectId: string;
  setTitle: (t: string) => void;
  /** What follows `#/<app>` in the address bar while this window has focus (a tab, a folder). */
  setRoute: (rest: string) => void;
  open: (intent: OpenIntent) => void;
  close: () => void;
}

export interface AppDef {
  id: string;
  name: string;
  /** That of the file type it opens (`TYPE_GLYPHS`), the same on the phone. */
  glyph: IconName;
  /** The clapstick colour of its icon: 0 light grey, 1 to 8 categorical, 9 green, 10 cyan, 11 violet, 12 dark grey, 13 yellow, 14 tan; every app its own (#426). */
  color: number;
  tier: "core" | "standard" | "extension";
  /** The extension that brings it: listed only while the project has it on; a window of it says it needs it. */
  extension?: string;
  /**
   * The places it is at work in (#748, docs/features/home.md): "project" plans a production; "home" is about what is the
   * account's (devices, layouts, remotes), so a project offers it too, under "From your Home"; "both" has files in both.
   */
  lives: "home" | "project" | "both";
  /** Offered in a project only, though it is the account's: at home another app does the same. */
  away?: boolean;
  /** Only opens its files, and is not offered itself: its files are found elsewhere (what a breakdown makes, in Files and in the script). */
  hidden?: boolean;
  /** One window for the whole app; other apps have one window per file. */
  singleton: boolean;
  /** Its one window comes to the desktop and the OS window one asks for it on (the task manager), where others take one to theirs. */
  follows?: boolean;
  /** Launching it without a file makes a new window each time (Files, #594); other apps have one start window. */
  multi?: boolean;
  /** The file types a double-click opens in this app. */
  opens?: readonly string[];
  defaultSize: Size;
  minSize: Size;
  component: ComponentType<AppProps>;
  /** A deep link's `#/<app>/<rest>` as a launch: what the app's own `setRoute` wrote. */
  fromRoute?: (rest: string) => Pick<OpenIntent, "resource" | "state">;
  /** Shown in the launcher's search and the command palette next to the name. */
  about?: string;
}

const APPS: AppDef[] = [
  { id: "photo", lives: "both", name: "Photo", glyph: TYPE_GLYPHS.photo, color: 4, tier: "core", singleton: false, opens: ["photo"], defaultSize: { w: 1100, h: 760 }, minSize: { w: 480, h: 360 }, component: PhotoApp,
    fromRoute: (rest) => ({ resource: rest ? { type: "photo", id: rest } : null }), about: "One photo with its facts" },
  { id: "files", lives: "both", name: "Files", glyph: TYPE_GLYPHS.folder, color: 5, tier: "core", singleton: false, multi: true, opens: ["folder", "collection", "filter"], defaultSize: { w: 1040, h: 660 }, minSize: { w: 560, h: 360 }, component: FilesApp,
    fromRoute: filesFromRoute, about: "Every file here, in its folders" },
  { id: "shot", lives: "project", name: "Shot", glyph: TYPE_GLYPHS.shot, color: 1, tier: "core", singleton: false, opens: ["shot"], defaultSize: { w: 1280, h: 820 }, minSize: { w: 720, h: 480 }, component: ShotApp,
    fromRoute: (rest) => ({ resource: rest ? { type: "shot", id: rest } : null }), about: "A shot: its properties, content and progression" },
  { id: "set", lives: "project", name: "Set", glyph: TYPE_GLYPHS.set, color: 2, tier: "core", singleton: false, opens: ["set"], defaultSize: { w: 1100, h: 720 }, minSize: { w: 640, h: 420 }, component: ShotApp,
    fromRoute: (rest) => ({ resource: rest ? { type: "set", id: rest } : null }), about: "A set: the place in the story, with what describes it" },
  { id: "location", lives: "project", name: "Location", glyph: TYPE_GLYPHS.location, color: 3, tier: "core", singleton: false, opens: ["location"], defaultSize: { w: 1100, h: 720 }, minSize: { w: 640, h: 420 }, component: ShotApp,
    fromRoute: (rest) => ({ resource: rest ? { type: "location", id: rest } : null }), about: "A location: the real place, with what was gathered there" },
  { id: "team", lives: "project", name: "Team", glyph: TYPE_GLYPHS.person, color: 10, tier: "core", singleton: false, opens: ["person"], defaultSize: { w: 1180, h: 760 }, minSize: { w: 640, h: 420 }, component: TeamApp,
    fromRoute: (rest) => ({ resource: rest ? { type: "person", id: rest } : null }), about: "The crew and the cast: who does what, and how to reach them" },
  { id: "breakdown", lives: "project", hidden: true, name: "Breakdown", glyph: "files", color: 14, tier: "core", singleton: false, opens: BREAKDOWN_TYPES, defaultSize: { w: 1100, h: 720 }, minSize: { w: 560, h: 380 }, component: ShotApp,
    fromRoute: (rest) => { const [type, id] = rest.split("/"); return { resource: id ? { type, id } : null }; }, about: "A scene, a prop, a character: what is known of it, and its content" },
  { id: "timeline", lives: "project", name: "Timeline", glyph: TYPE_GLYPHS.timeline, color: 6, tier: "standard", singleton: false, opens: ["timeline"], defaultSize: { w: 1320, h: 840 }, minSize: { w: 760, h: 500 }, component: TimelineApp,
    fromRoute: timelineFromRoute, about: "Clips with hold times, played back" },
  { id: "layouts", lives: "home", name: "Camera layouts", glyph: TYPE_GLYPHS.layout, color: 10, tier: "core", singleton: true, opens: ["layout"], defaultSize: { w: 1280, h: 820 }, minSize: { w: 760, h: 520 }, component: LayoutsApp,
    fromRoute: layoutsFromRoute, about: "Which controls the phone's camera shows, and where" },
  { id: "devices", lives: "home", name: "Devices", glyph: TYPE_GLYPHS.device, color: 9, tier: "core", singleton: true, opens: ["device"], defaultSize: { w: 1040, h: 720 }, minSize: { w: 600, h: 400 }, component: DevicesApp, about: "Your phones and tablets: their tabs and camera layout" },
  { id: "sketch", lives: "both", name: "Sketch", glyph: TYPE_GLYPHS.sketch, color: 7, tier: "core", singleton: false, opens: ["sketch"], defaultSize: { w: 1280, h: 820 }, minSize: { w: 720, h: 480 }, component: SketchApp,
    fromRoute: (rest) => ({ resource: rest ? { type: "sketch", id: rest } : null }), about: "Draw on a paper or on a photo" },
  { id: "composition", lives: "both", name: "Compositions", glyph: TYPE_GLYPHS.composition, color: 7, tier: "core", singleton: false, opens: ["composition", "template"], defaultSize: { w: 1320, h: 840 }, minSize: { w: 720, h: 480 }, component: CompositionApp,
    fromRoute: compositionFromRoute, about: "Drawings made once and placed in many files, and templates several of them come from" },
  { id: "board", lives: "both", name: "Board", glyph: TYPE_GLYPHS.board, color: 13, tier: "core", singleton: false, opens: ["board"], defaultSize: { w: 1400, h: 860 }, minSize: { w: 720, h: 480 }, component: BoardApp,
    fromRoute: (rest) => ({ resource: rest ? { type: "board", id: rest } : null }), about: "Files laid out on an endless surface, with drawings between them" },
  { id: "script", lives: "both", name: "Script", glyph: TYPE_GLYPHS.script, color: 14, tier: "core", singleton: false, opens: ["script"], defaultSize: { w: 1400, h: 880 }, minSize: { w: 640, h: 420 }, component: ScriptApp,
    fromRoute: (rest) => ({ resource: rest ? { type: "script", id: rest } : null }), about: "Write a screenplay: scenes, action, dialogue" },
  { id: "presets", lives: "both", name: "Optics presets", glyph: TYPE_GLYPHS.preset, color: 8, tier: "standard", singleton: true, opens: ["preset"], defaultSize: { w: 1000, h: 640 }, minSize: { w: 560, h: 380 }, component: PresetsApp,
    fromRoute: (rest) => ({ resource: rest ? { type: "preset", id: rest } : null }), about: "Cameras with their lenses, for frames on photos" },
  { id: "shotlist", lives: "project", name: "Shot list", glyph: TYPE_GLYPHS.shotlist, color: 11, tier: "standard", singleton: false, opens: ["shotlist"], defaultSize: { w: 1360, h: 860 }, minSize: { w: 720, h: 480 }, component: ShotListApp,
    fromRoute: (rest) => ({ resource: rest ? { type: "shotlist", id: rest } : null }), about: "Shooting days: their shots in order, the light and the forecast" },
  { id: "bin", lives: "both", name: "Recycle bin", glyph: "trash", color: 12, tier: "core", singleton: true, defaultSize: { w: 900, h: 560 }, minSize: { w: 520, h: 320 }, component: BinApp, about: "What was deleted, for 30 days" },
  { id: "tasks", lives: "both", name: "Task manager", glyph: "activity", color: 12, tier: "core", singleton: true, follows: true, defaultSize: { w: 820, h: 640 }, minSize: { w: 340, h: 280 }, component: TasksApp, about: "Every window on every desktop: go to it, move it, close it" },
  { id: "settings", lives: "both", name: "Settings", glyph: TYPE_GLYPHS.settings, color: 0, tier: "core", singleton: true, opens: ["settings", "preferences", "property", "naming"], defaultSize: { w: 900, h: 640 }, minSize: { w: 480, h: 360 }, component: SettingsApp,
    fromRoute: (rest) => ({ state: { tab: rest } }), about: "In a project its own: name, members, properties, naming. At home yours: appearance, account, shortcuts, workspaces" },
  { id: "yours", lives: "home", away: true, name: "Your settings", glyph: TYPE_GLYPHS.settings, color: 0, tier: "core", singleton: true, defaultSize: { w: 900, h: 640 }, minSize: { w: 480, h: 360 }, component: SettingsApp,
    fromRoute: (rest) => ({ state: { tab: rest } }), about: "Appearance, account, shortcuts, workspaces, all projects" },
];
/** The window that shows settings of a scope from where one is: the account's from a project have one of their own. */
export const settingsFor = (scope: "home" | "project"): string => (scope === "home" && !isHome(getProjectId()) ? "yours" : "settings");
/** The pages of Settings that are the account's; the others are the project's. */
export const YOUR_PAGES: readonly string[] = ["appearance", "files", "taskbar", "account", "security", "shortcuts", "about", "workspaces", "projects"];
const yours = (tab: unknown) => typeof tab === "string" && (YOUR_PAGES.includes(tab) || tab.startsWith("ws:"));

let active: readonly string[] = [];
/** The extensions the current project has on; the shell sets it when the project or its switches change. */
export function setActiveExtensions(list: readonly string[]) { active = list; showCompositionParts(list); }
/** At home nobody switches one: those are on that the account has the feature for. */
export const homeExtensions = (features: readonly string[]): string[] => extensionDefs().map((e) => e.id).filter((e) => extensionOpen(e, features));
export const extensionOn = (id: string | undefined): boolean => !id || active.includes(id);
export const activeExtensions = (): readonly string[] => active;
/** Adds an app an extension brings (from the client's extensions.ts). */
export function registerApp(def: AppDef) {
  const i = APPS.findIndex((a) => a.id === def.id);
  if (i >= 0) APPS[i] = def; else APPS.push(def);
}

/** Whether the account has an app at all: one of an extension behind a feature only who was given that. */
const given = (a: Pick<AppDef, "extension">): boolean => !a.extension || extensionOpen(a.extension, featuresOf());
/** Whether an app has a window in the place one is in: one at work there, or one of the account's seen from a project. */
export const worksHere = (a: Pick<AppDef, "lives" | "away" | "extension">): boolean => given(a) && (isHome(getProjectId()) ? a.lives !== "project" && !a.away : true);
/** Whether it shows what is the account's while one is in a project: its window and its icon say so. */
export const fromHome = (id: string): boolean => !isHome(getProjectId()) && appDef(id)?.lives === "home";
/** The apps of the place one is in: the core's and those of the extensions it has on. */
export const apps = (): readonly AppDef[] => APPS.filter((a) => !a.hidden && extensionOn(a.extension) && worksHere(a) && !fromHome(a.id));
/** What a project offers of the account's own. */
export const homeApps = (): readonly AppDef[] => APPS.filter((a) => extensionOn(a.extension) && fromHome(a.id));
/** Both: whatever can be opened here. */
export const offered = (): readonly AppDef[] => [...apps(), ...homeApps()];
export const appDef = (id: string): AppDef | undefined => APPS.find((a) => a.id === id);
/** An app's icon: striped (docs/design.md, "Icons"). */
export const appSlate = (id: string): Slate => { const d = appDef(id); return { kind: "app", glyph: d?.glyph ?? "window", color: d?.color ?? 0 }; };
/** The app registered for a file type, if any. */
export const appFor = (fileType: string): AppDef | undefined => APPS.find((a) => a.opens?.includes(fileType) && extensionOn(a.extension)) ?? APPS.find((a) => a.opens?.includes(fileType));

/** Open an app window with the registry's defaults; the one place wm.open is fed app metadata. */
export function launch(asked: OpenIntent): string | null {
  // A link to a page of Settings opens the window its scope has here.
  const tab = (asked.state as { tab?: unknown } | undefined)?.tab, intent = (asked.app === "settings" || asked.app === "yours") && tab ? { ...asked, app: settingsFor(yours(tab) ? "home" : "project") } : asked.app === "yours" ? { ...asked, app: settingsFor("home") } : asked;
  const d = appDef(intent.app);
  if (!d || !given(d)) return null;
  if (!worksHere(d)) { toast(`${d.name} belongs to a project`, { tone: "info" }); return null; }
  const there = d.follows && wm.getAllWindows().find((w) => w.app === d.id && !w.panel);
  if (there) { wm.bringTo(there.id); return there.id; }
  return wm.open({ app: d.id, resource: intent.resource ?? null, title: intent.title ?? d.name, singleton: d.singleton, multi: d.multi, size: d.defaultSize, minSize: d.minSize, state: intent.state });
}
