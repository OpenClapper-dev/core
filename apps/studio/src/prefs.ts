import { useEffect, useState } from "preact/hooks";
import { TASKBAR_RULE, type BarChoice, type DockLayout, type TaskbarRule } from "@openclapper/design";
import { hadPreferences, isOlderAnswer, knownPreferences, sameContent, TEXT_SIZE, withUnsaved, type HadPreferences } from "@openclapper/model";
import { get, putFile, type FileRec } from "./api";
import { watch } from "./files";
import { saveInOrder } from "./saving";
import { main } from "./pages";
import type { BarRule } from "./wm/barWindows";
import { getTheme, onTheme, setTheme, type Theme } from "./theme";

/**
 * Personal preferences (docs/rewrite/09-shells.md): what follows the account, not the browser. They
 * are one file of the type `preferences` in the person's account home; this module is the only
 * place that knows. A copy is kept in the browser per account, so the desktop draws at once and
 * what was changed without a connection is not lost: it is saved when the server answers again.
 * The account's file stays in step while the Studio is open (#709): the home's socket says when it changed, on a phone or
 * in another browser, and a save reads it first, so it writes only the keys changed here over the others as they are now.
 */
export type Edge = "bottom" | "top" | "left" | "right";

/** What a taskbar pin opens: an app, or a file by its id. */
export type Pin = { app: string } | { file: string };

export interface Prefs {
  theme: Theme;
  taskbarEdge: Edge;
  taskbarAlign: "start" | "center";
  /** How the taskbar behaves (#735): only what the person set; the rest is `TASKBAR_DEFAULTS`. */
  taskbar: Partial<TaskbarPrefs>;
  /** The taskbar's pins per project, in order. A project without an entry gets the default pins. */
  pins: Record<string, Pin[]>;
  /** Where each desktop icon sits, per project: a file's id (or "bin") to its cell of the icon grid. */
  icons: Record<string, Record<string, { c: number; r: number }>>;
  /** What is made at the top of a project in Files stays there; off: it goes to its type's default folder (#746). */
  newAtTop: boolean;
  /** Folders and collections pinned to the side bar of Files, per project, in order. */
  sidePins: Record<string, string[]>;
  /** Where the Studio starts (#748): in the place used last, at Home, or it asks. */
  startAt: "last" | "home" | "ask";
  /** A project's Files shows the home's folders under the project's. */
  homeInFiles: boolean;
  /** The folder tree of Files also shows files whose content has folders, with those below them (#774). */
  contentInTree: boolean;
  /** Where a picture pasted on a board, or dropped on it from outside, lies (#774): only on the board, in Photos, or in the folder Pasted in Photos. */
  pastedTo: "board" | "photos" | "pasted";
  /** The recycle bin has an icon on the desktop. */
  binOnDesktop: boolean;
  /** Taskbar items hidden (#426); the launcher and the task view always stay. */
  taskbarHide: TaskbarItem[];
  /** How a collection's colour is drawn on its photos and its tile: a bar below or to the left, a dot, or a frame. */
  collectionMark: "bar" | "barleft" | "dot" | "frame";
  /** A file with a picture (#578, fileArt.tsx): in list rows on its type's slate, on cards with the type's mark; or its type's icon only. */
  rowArt: "picture" | "icon";
  cardArt: "picture" | "icon";
  /** How large the type's mark is over a card's picture. */
  cardMark: "s" | "m" | "l";
  /** How the text a search found is marked (#592, the design system's Highlight): the accent's tint, or amber. */
  searchMark: "accent" | "amber";
  /** How long a clip added to a timeline holds, unless the timeline has a value of its own. */
  clipHoldMs: number;
  /** The size of the text used last in a drawing (#571), as a text keeps it: the next new one starts with it. */
  textSize: number;
  /** The stencils used last in a drawing (#553), by name, the latest first. */
  stencils: string[];
  /** The file browser's table per kind of list (folders, Photos, Shots, …): which columns show, in which order and how wide (#426). */
  columns: Record<string, ColumnSetup>;
  /** Where the panels of an app's windows sit, by the app's id (panels.ts); an app without an entry has its own arrangement. */
  panels: Record<string, DockLayout>;
  /** The buttons of an app's bar a person set or took away, by the app's id (Frame.tsx); the others are as the app has them. */
  toolbars: Record<string, BarChoice>;
  /** How an app shows its content, set in its View menu (`useAppView`): by the app's id, then by the setting. What every app shows alike is a preference of its own above. */
  views: Record<string, Record<string, ViewValue>>;
  /** A light's parameters hidden per catalogue model (#426): in flows and on device cards, here and on the phone. */
  lightParamsHidden: Record<string, string[]>;
  /** What every flow keyframe's panel leaves out (#426): its time, margins, parameters. */
  keyframeFieldsHidden: string[];
}
/** What the taskbar does with its windows (Settings › Taskbar): the design system's rule, and what the Studio adds. */
export interface TaskbarPrefs extends TaskbarRule, BarRule {
  /** A file held over a window's button brings that window forward; over "»" it opens the list. */
  hold: boolean;
  /** The pins stand on an extra OS window's taskbar, too. */
  extraPins: boolean;
}
export const TASKBAR_DEFAULTS: TaskbarPrefs = { ...TASKBAR_RULE, hold: true, extraBar: true, extraWindows: "own", extraPins: true, desks: "this" };
export const taskbarOf = (p: Prefs): TaskbarPrefs => ({ ...TASKBAR_DEFAULTS, ...p.taskbar });
export const setTaskbar = (change: Partial<TaskbarPrefs>) => setPrefs({ taskbar: { ...prefs.taskbar, ...change } });
export type ViewValue = string | number | boolean;
export type TaskbarItem = "clock" | "account" | "theme" | "search" | "project" | "windows";
export interface ColumnSetup { visible?: string[]; widths?: Record<string, number>; /** Every column's key in the user's order (#426); absent: the default order. */ order?: string[] }

export const DEFAULT_PREFS: Prefs = { panels: {}, toolbars: {}, views: {}, lightParamsHidden: {}, keyframeFieldsHidden: [], columns: {}, taskbarHide: [], taskbar: {}, theme: "auto", taskbarEdge: "bottom", taskbarAlign: "start", pins: {}, icons: {}, newAtTop: false, startAt: "last", homeInFiles: false, contentInTree: false, pastedTo: "board", sidePins: {}, binOnDesktop: true, collectionMark: "bar", rowArt: "picture", cardArt: "picture", cardMark: "m", searchMark: "accent", clipHoldMs: 2000, textSize: TEXT_SIZE, stencils: [] };
export type PrefsState = "local" | "loading" | "saved" | "saving" | "unsaved";

let prefs: Prefs = { ...DEFAULT_PREFS, theme: getTheme() };
let userId: string | null = null;
let fileId: string | null = null;
/** Which answer of the server is here, and the keys changed since that are not saved. */
let had: HadPreferences | null = null;
const unsaved = new Set<string>();
let unwatch: (() => void) | null = null;
let state: PrefsState = "local";
/** A page inside the phone app (embed.tsx) shows that device's theme: the account's is neither shown nor changed there. */
let hosted = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const loaded = new Set<() => void>();
/** Told when someone's preferences arrive at sign-in (this browser's copy, then the account's), not when one is changed here or elsewhere later. */
export const onPrefsLoaded = (cb: () => void): (() => void) => { loaded.add(cb); return () => { loaded.delete(cb); }; };
const notify = () => { for (const cb of listeners) cb(); };
const cacheKey = () => `prefs.${userId ?? "none"}`;

function cache() { try { localStorage.setItem(cacheKey(), JSON.stringify({ fileId, prefs, unsaved: [...unsaved] })); } catch { /* private mode: kept for this session */ } }
interface Cached { fileId: string | null; prefs: Partial<Prefs>; unsaved?: string[] }
function readCache(): Cached | null {
  try { const raw = localStorage.getItem(cacheKey()); return raw ? (JSON.parse(raw) as Cached) : null; } catch { return null; }
}
function show(next: Prefs) {
  prefs = next;
  if (!hosted && getTheme() !== prefs.theme) setTheme(prefs.theme);
  notify();
}

/** The account's file. One per account; were two made at once (two browsers, first sign-in), the older one counts. */
async function fetchOwn(): Promise<FileRec | null> {
  const { files } = await get<{ files: FileRec[] }>("/api/files?home=1&type=preferences&body=1");
  return [...files].sort((a, b) => a.created_at.localeCompare(b.created_at))[0] ?? null;
}
/** Takes the server's answer, unless a newer one is here: every key but those changed here and not saved. */
function take(file: FileRec) {
  if (isOlderAnswer(file, had)) return;
  fileId = file.id; had = hadPreferences(file);
  const next = withUnsaved({ ...DEFAULT_PREFS, ...(file.body as Partial<Prefs>) }, prefs, unsaved);
  if (!sameContent(next, prefs)) show(next);
  cache();
}

/** `closing`: the page is going away, so the save goes out at once, without reading first. */
async function save(closing = false) {
  if (!userId) return;
  const mine = userId;
  state = "saving"; notify();
  try {
    if (!closing) {
      const file = await fetchOwn();
      if (userId !== mine) return;
      if (file) take(file);
    }
    fileId ??= crypto.randomUUID();
    const id = fileId, sent = prefs;
    const file = await saveInOrder(`file:${id}:`, { body: knownPreferences(sent as unknown as Record<string, unknown>) }, (c) => putFile(id, { type: "preferences", home: true, name: "Preferences", ...c }));
    if (userId !== mine) return;
    if (!isOlderAnswer(file, had)) had = hadPreferences(file);
    // Changed again meanwhile: that is still to be saved, also when the page closes now.
    for (const k of [...unsaved]) if (prefs[k as keyof Prefs] === sent[k as keyof Prefs]) unsaved.delete(k);
    state = unsaved.size ? "unsaved" : "saved";
    cache();
  } catch { if (userId === mine) state = "unsaved"; }
  notify();
}

/** The home's socket says what changed: the preferences are read again when they may be among it, and what waited for a connection is saved. */
async function heard(files: string[] | null) {
  if (!userId || (files && fileId && !files.includes(fileId))) return;
  const mine = userId;
  if (state === "unsaved") { clearTimeout(timer); void save(); return; }
  try { const file = await fetchOwn(); if (file && userId === mine) take(file); } catch { /* said again when the socket is back */ }
}

/**
 * Called when someone is signed in: their preferences from this browser's copy at once, then from
 * their account. The account wins, except for what was changed here and could not be saved yet. `inApp`: for a page in
 * the phone app, which keeps the theme it was opened with.
 */
export async function loadPrefs(id: string, inApp = false): Promise<void> {
  unwatch?.(); unwatch = null;
  userId = id; hosted = inApp; had = null;
  const cached = readCache();
  fileId = cached?.fileId ?? null;
  unsaved.clear();
  for (const k of cached?.unsaved ?? []) unsaved.add(k);
  state = "loading";
  show({ ...DEFAULT_PREFS, theme: hosted ? DEFAULT_PREFS.theme : getTheme(), ...cached?.prefs });
  for (const cb of loaded) cb();
  try {
    const file = await fetchOwn();
    if (userId !== id) return;
    if (file) { take(file); for (const cb of loaded) cb(); }
    if (file && !unsaved.size) state = "saved";
    else { if (!file) fileId = null; await save(); }
  } catch { if (userId === id) state = "unsaved"; }
  notify();
  // An editor in the phone app is open for a short while, over an app that follows the preferences itself.
  if (userId === id && !hosted) unwatch ??= watch("home", (files) => void heard(files));
}

/** Nobody is signed in any more: back to the defaults, keeping the theme this browser shows. */
export function forgetPrefs() {
  clearTimeout(timer);
  unwatch?.(); unwatch = null;
  userId = null; fileId = null; had = null; state = "local";
  unsaved.clear();
  prefs = { ...DEFAULT_PREFS, theme: getTheme() };
  notify();
}

export const getPrefs = () => prefs;
export function setPrefs(change: Partial<Prefs>) {
  prefs = { ...prefs, ...change };
  if (change.theme && getTheme() !== change.theme) setTheme(change.theme);
  if (userId) { for (const k of Object.keys(change)) unsaved.add(k); cache(); state = "unsaved"; clearTimeout(timer); timer = setTimeout(() => void save(), 600); }
  notify();
}
// The theme has switches of its own (the taskbar, the palette); whatever sets it, it is a preference.
onTheme((t) => { if (!hosted && prefs.theme !== t) setPrefs({ theme: t }); });
// A change made just before the page closes is sent on its way.
main?.addEventListener("pagehide", () => { if (state === "unsaved") { clearTimeout(timer); void save(true); } });

export function usePrefs(): Prefs {
  const [, tick] = useState(0);
  useEffect(() => { const cb = () => tick((n) => n + 1); listeners.add(cb); cb(); return () => { listeners.delete(cb); }; }, []);
  return prefs;
}
/** One setting of an app's View menu, kept with the account; `first` is what it is until it is set. Every open window of the app follows it. */
type Wide<T> = T extends boolean ? boolean : T;
export function useAppView<T extends ViewValue>(app: string, key: string, first: T): [Wide<T>, (v: Wide<T>) => void] {
  const kept = usePrefs().views[app]?.[key], set = (v: Wide<T>) => { const { views } = getPrefs(); setPrefs({ views: { ...views, [app]: { ...views[app], [key]: v } } }); };
  return [(typeof kept === typeof first ? kept : first) as Wide<T>, set];
}
/** Whether the preferences are with the account right now, for Settings to say so. */
export function usePrefsState(): PrefsState {
  usePrefs();
  return state;
}

export const samePin = (a: Pin, b: Pin) => ("app" in a ? "app" in b && a.app === b.app : "file" in b && a.file === b.file);
