/**
 * The core's file types. Each build step adds the types it builds (docs/rewrite/10-conclusion.md);
 * a type that is not registered here yet cannot be saved.
 */
import { registerFileType, type Body, type FileType, type Ref } from "./files.ts";
import { TEXT_SIZE_MAX } from "./objects.ts";
import { presetError } from "./optics.ts";
import { emptySketch, sketchError } from "./sketch.ts";
import { boardError, emptyBoard, forgetFiles, PLACEABLE, remapBoard } from "./board.ts";
import { compositionError, emptyComposition, emptyTemplate, forgetInComposition, remapComposition, templateError } from "./composition.ts";
import { photoFramesError } from "./framing.ts";
import { filterError } from "./filters.ts";
import { emptyShot, placeError } from "./shot.ts";
import { CONTENT_FOLDER } from "./content.ts";
import { emptyTracks, forgetInTracks, remapTracks, tracksError } from "./tracks.ts";
import { BUILTIN_LAYOUTS, copyLayout, layoutError } from "./layout.ts";
import { BREAKDOWN_LABELS, BREAKDOWN_TYPES, ELEMENT_TYPES } from "./breakdown.ts";
import { emptyScript, forgetInScript, remapScript, scriptError, scriptRefs, type ScriptBody } from "./script.ts";
import { defaultPattern, definitionError, MAX_DIGITS } from "./properties.ts";
import { propertyGraphError } from "./propertyGraph.ts";
import { deviceKind } from "./extensions.ts";
import { crewListError } from "./crewList.ts";
import { personError } from "./people.ts";
import { emptyShotList, SHOT_ENTRIES, shotListError } from "./shotlist.ts";
import { registersHere, type RunModule } from "./registry.ts";

/** The module itself, where Metro runs it (registry.ts). */
declare const module: RunModule | undefined;
registersHere(typeof module === "undefined" ? undefined : module);

const noKeys = (body: Body, what: string): string | null => {
  const extra = Object.keys(body);
  return extra.length ? `a ${what} has no "${extra[0]}"` : null;
};

/** Contains any files, and nests. Its sorting is the browser's choice, so it stores nothing of its own. */
export const FOLDER: FileType = {
  type: "folder", label: "Folder", plural: "Folders", roots: ["project", "home"], holds: "any", version: 1,
  empty: () => ({}),
  check: (body) => noKeys(body, "folder"),
};

/** What a shortcut may open besides a file: an app of the catalogue, by its id (docs/rewrite/09-shells.md). */
const APP_ID = /^[a-z][a-z0-9-]{0,39}$/;

/**
 * A shortcut opens an app or a file that lives elsewhere; the Desktop folder shows them as icons.
 * It names an app in its body, or keeps one "target" reference: exactly one of the two.
 */
export const SHORTCUT: FileType = {
  type: "shortcut", label: "Shortcut", plural: "Shortcuts", roots: ["project", "home"], refs: ["target"], version: 1,
  empty: () => ({ app: null }),
  check(body, refs: readonly Ref[]) {
    for (const k of Object.keys(body)) if (k !== "app") return `a shortcut has no "${k}"`;
    const app = body.app ?? null;
    if (app !== null && (typeof app !== "string" || !APP_ID.test(app))) return "app must be an app id";
    if (refs.length > 1) return "a shortcut points at one file";
    if ((app === null) === (refs.length === 0)) return "a shortcut opens an app or points at a file, one of the two";
    return null;
  },
};

registerFileType(FOLDER);
registerFileType(SHORTCUT);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const oneOf = (v: unknown, list: readonly string[]) => typeof v === "string" && list.includes(v);
/** A light's parameters by the catalogue's control ids (the same list as ext-flows' LIGHT_PARAMS, which tests it). */
const LIGHT_PARAM_IDS = ["power", "intensity", "kelvin", "gm", "colour", "effect", "curve"] as const;
/** What a flow keyframe's panel can leave out besides the parameters (#426). */
const KEYFRAME_FIELD_IDS = ["at", "marginBefore", "marginAfter"] as const;
const idList = (v: unknown, ids: readonly string[]) => Array.isArray(v) && v.length <= ids.length && new Set(v).size === v.length && v.every((x) => oneOf(x, ids));

/** Where a window's panels sit, as the design system's Dock keeps it: a place holds panels as tabs, or splits into places. */
const PANEL_ID = /^[a-z][a-zA-Z0-9-]{0,39}$/;
const isPanelId = (v: unknown) => typeof v === "string" && PANEL_ID.test(v);
const dockNode = (n: unknown, depth = 0): boolean => {
  if (!isRecord(n) || depth > 10) return false;
  const only = (keys: readonly string[]) => Object.keys(n).every((k) => keys.includes(k));
  if ("tabs" in n) {
    return only(["tabs", "active", "collapsed", "px"]) && Array.isArray(n.tabs) && n.tabs.length > 0 && n.tabs.length <= 20 && n.tabs.every(isPanelId)
      && (n.active === undefined || isPanelId(n.active)) && (n.collapsed === undefined || typeof n.collapsed === "boolean") && (n.px === undefined || Number.isFinite(n.px));
  }
  return only(["dir", "kids", "sizes"]) && oneOf(n.dir, ["row", "col"]) && Array.isArray(n.kids) && n.kids.length > 0 && n.kids.length <= 20 && n.kids.every((k) => dockNode(k, depth + 1))
    && (n.sizes === undefined || (Array.isArray(n.sizes) && n.sizes.length <= 20 && n.sizes.every((s) => Number.isFinite(s))));
};

/** How many of the stencils used last an account keeps (#553). */
export const STENCILS_KEPT = 10;

/** How the Studio's taskbar behaves (#735): what a person set, each by its name; what is not in it is the Studio's default. The phone has none. */
const TASKBAR_RULES: Record<string, (v: unknown) => boolean> = {
  names: (v) => oneOf(v, ["room", "always", "never"]),
  nameMin: (v) => v === 64 || v === 88 || v === 120,
  combine: (v) => oneOf(v, ["never", "full", "always"]),
  first: (v) => oneOf(v, ["used", "opened", "end"]),
  keepActive: (v) => typeof v === "boolean",
  activeName: (v) => typeof v === "boolean",
  pins: (v) => oneOf(v, ["last", "never"]),
  more: (v) => oneOf(v, ["end", "start"]),
  count: (v) => oneOf(v, ["corner", "text", "none"]),
  headings: (v) => typeof v === "boolean",
  hold: (v) => typeof v === "boolean",
  extraBar: (v) => typeof v === "boolean",
  extraWindows: (v) => oneOf(v, ["own", "main", "all"]),
  extraPins: (v) => typeof v === "boolean",
  desks: (v) => oneOf(v, ["this", "all"]),
};

/** A place of the Studio's desktops: a project by its id, or the account's own Home. */
const isPlace = (v: string) => v === "home" || UUID.test(v);

/** What a person's preferences may hold; every key is optional, a missing one means the default. */
const PREFERENCE_RULES: Record<string, (v: unknown) => boolean> = {
  theme: (v) => oneOf(v, ["auto", "light", "dark"]),
  taskbarEdge: (v) => oneOf(v, ["bottom", "top", "left", "right"]),
  taskbarAlign: (v) => oneOf(v, ["start", "center"]),
  taskbar: (v) => isRecord(v) && Object.entries(v).every(([k, x]) => Object.hasOwn(TASKBAR_RULES, k) && TASKBAR_RULES[k](x)),
  binOnDesktop: (v) => typeof v === "boolean",
  // Taskbar items the person hides (#426); the launcher and the task view always stay.
  taskbarHide: (v) => Array.isArray(v) && v.length <= 6 && new Set(v).size === v.length && v.every((x) => oneOf(x, ["clock", "account", "theme", "search", "project", "windows"])),
  // How a collection's colour is drawn on its photos (docs/rewrite/ux-1-files.md).
  collectionMark: (v) => oneOf(v, ["bar", "barleft", "dot", "frame"]),
  // How the Studio draws a file with a picture (#578): in list rows, and on cards; "icon" is its type's icon only.
  rowArt: (v) => oneOf(v, ["picture", "icon"]),
  cardArt: (v) => oneOf(v, ["picture", "icon"]),
  // How large the type's mark is over a card's picture.
  cardMark: (v) => oneOf(v, ["s", "m", "l"]),
  // How the text a search found is marked (#592), in the Studio and on the phone.
  searchMark: (v) => oneOf(v, ["accent", "amber"]),
  // What is made at the top of a project in Files stays there, instead of going to its type's default folder (#746).
  newAtTop: (v) => typeof v === "boolean",
  // Where the Studio starts (#748): in the place used last, at Home, or it asks.
  startAt: (v) => oneOf(v, ["last", "home", "ask"]),
  // A project's Files shows the home's folders under the project's.
  homeInFiles: (v) => typeof v === "boolean",
  // The folder tree of Files also shows files with content folders, with those below them (#774).
  contentInTree: (v) => typeof v === "boolean",
  // Where a picture pasted on a board lies (#774): only on the board, in Photos, or in a folder Pasted there.
  pastedTo: (v) => oneOf(v, ["board", "photos", "pasted"]),
  // Folders and collections pinned to the side bar of Files, per place (#746).
  sidePins: (v) => isRecord(v) && Object.entries(v).every(([place, list]) => isPlace(place) && Array.isArray(list) && list.length <= 60 && list.every((id) => typeof id === "string" && UUID.test(id))),
  // The camera's lenses by the phone's own names (0.5×, 1×) or by focal length (docs/rewrite/ux-5-phone.md).
  lensNames: (v) => oneOf(v, ["phone", "focal"]),
  // Collection mode asks for a name when a collection starts, when it ends, or never.
  askCollectionName: (v) => oneOf(v, ["never", "start", "end"]),
  // The size of a drawing's text used last (#571), as a text keeps it: the next new one starts with it.
  textSize: (v) => typeof v === "number" && v >= 0.01 && v <= TEXT_SIZE_MAX,
  // The stencils used last in a drawing (#553), by name, the latest first.
  stencils: (v) => Array.isArray(v) && v.length <= STENCILS_KEPT && new Set(v).size === v.length && v.every((x) => typeof x === "string" && x.length > 0 && x.length <= 40),
  // A light's parameters hidden per catalogue model (#426): in flows and on device cards; nothing hidden by default.
  lightParamsHidden: (v) => isRecord(v) && Object.keys(v).length <= 50 && Object.entries(v).every(([model, list]) => /^[a-z0-9-]{1,40}$/.test(model) && idList(list, LIGHT_PARAM_IDS)),
  // What a flow keyframe's panel leaves out (#426), in the Studio and on the device: its time, margins, parameters.
  keyframeFieldsHidden: (v) => idList(v, [...KEYFRAME_FIELD_IDS, ...LIGHT_PARAM_IDS]),
  // How long a new clip of a progression or a timeline lasts (docs/features/timeline.md).
  clipHoldMs: (v) => typeof v === "number" && Number.isInteger(v) && v >= 100 && v <= 3_600_000,
  // The file browser's table per kind of list (#426): which columns show, in order, and their widths.
  columns: (v) => isRecord(v) && Object.keys(v).length <= 40 && Object.entries(v).every(([kind, c]) => /^[a-z-]{1,30}$/.test(kind) && isRecord(c)
    && (c.visible === undefined || (Array.isArray(c.visible) && c.visible.length <= 100 && c.visible.every((k) => typeof k === "string" && k.length <= 80)))
    && (c.widths === undefined || (isRecord(c.widths) && Object.keys(c.widths).length <= 100 && Object.entries(c.widths).every(([k, w]) => k.length <= 80 && Number.isInteger(w) && (w as number) >= 40 && (w as number) <= 1200)))),
  // Where the panels of an app's windows sit (#540), by the app's id, with a variant where a window has its own.
  panels: (v) => isRecord(v) && Object.keys(v).length <= 60 && Object.entries(v).every(([app, l]) => APP_ID.test(app) && isRecord(l)
    && Object.entries(l).every(([zone, n]) => (zone === "front" ? oneOf(n, ["left", "right"]) : zone === "hidden" ? Array.isArray(n) && n.length <= 40 && n.every((p) => typeof p === "string" && p.length <= 40) : oneOf(zone, ["left", "right", "top", "bottom"]) && (n === null || dockNode(n))))),
  // The buttons of the apps' bars (#709): by the app's id, what a person set or took away, by the command's id.
  toolbars: (v) => isRecord(v) && Object.keys(v).length <= 60 && Object.entries(v).every(([app, c]) => APP_ID.test(app) && isRecord(c) && Object.keys(c).length <= 200 && Object.entries(c).every(([id, on]) => /^[A-Za-z0-9._-]{1,60}$/.test(id) && typeof on === "boolean")),
  // How an app shows its content (#709), set in its View menu: by the app's id, then by the setting.
  views: (v) => isRecord(v) && Object.keys(v).length <= 60 && Object.entries(v).every(([app, s]) => APP_ID.test(app) && isRecord(s) && Object.keys(s).length <= 60
    && Object.entries(s).every(([k, x]) => /^[A-Za-z0-9._-]{1,40}$/.test(k) && (typeof x === "boolean" || (typeof x === "number" && Number.isFinite(x)) || (typeof x === "string" && x.length <= 80)))),
  // The taskbar's pins per place: apps by id, files by id.
  pins: (v) => isRecord(v) && Object.entries(v).every(([place, list]) => isPlace(place) && Array.isArray(list) && list.length <= 60
    && list.every((p) => isRecord(p) && Object.keys(p).length === 1 && (typeof p.app === "string" ? APP_ID.test(p.app) : typeof p.file === "string" && UUID.test(p.file)))),
  // Where each desktop icon sits, per place: a file's id (or "bin") to its cell of the icon grid.
  icons: (v) => isRecord(v) && Object.entries(v).every(([place, cells]) => isPlace(place) && isRecord(cells) && Object.keys(cells).length <= 500
    && Object.entries(cells).every(([id, c]) => (id === "bin" || UUID.test(id)) && isRecord(c) && Number.isInteger(c.c) && Number.isInteger(c.r) && (c.c as number) >= 0 && (c.r as number) >= 0 && (c.c as number) < 1000 && (c.r as number) < 1000)),
};

/**
 * A person's preferences (docs/rewrite/09-shells.md): one file in their account home, so theme,
 * taskbar, pins and the places of the desktop's icons follow the account to every browser. Window
 * layouts are not in it: they depend on the screen and stay with the browser.
 */
export const PREFERENCES: FileType = {
  type: "preferences", label: "Preferences", plural: "Preferences", roots: ["home"], version: 1,
  empty: () => ({}),
  check(body) {
    for (const [k, v] of Object.entries(body)) {
      const ok = PREFERENCE_RULES[k];
      if (!ok) return `preferences have no "${k}"`;
      if (!ok(v)) return `${k} is not valid`;
    }
    return null;
  },
};

registerFileType(PREFERENCES);

/** The keys of a stored preferences body this version knows: what a client writes back (a key that went is dropped). */
export function knownPreferences(body: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(body).filter(([k]) => k in PREFERENCE_RULES));
}

/** The settings pages and the root each lives in: one file per page (#426). */
export const SETTINGS_PAGES = { general: "project", properties: "project", naming: "project", extensions: "project", customizations: "project", appearance: "home", files: "home", taskbar: "home", account: "home", security: "home", shortcuts: "home" } as const;
export type SettingsPage = keyof typeof SETTINGS_PAGES;
/** Their names, as the server makes them. */
export const SETTINGS_PAGE_NAMES: Record<SettingsPage, string> = { general: "General", properties: "Properties", naming: "Naming patterns", extensions: "Extensions", customizations: "Customizations", appearance: "Appearance", files: "Files", taskbar: "Taskbar", account: "Account", security: "Security", shortcuts: "Shortcuts" };

/**
 * A settings page as a file (#426): one per tab, the project's (General, Properties, Naming patterns, Extensions,
 * Customizations) in its Settings folder, a person's (Appearance, Files, Taskbar, Account, Shortcuts) in their home's. The property
 * definitions and naming patterns stay files of their own in the Settings folder; the browser lists the pages only. It names its page; what the page sets
 * lives where it always did (the project, the preferences file, the account), so the file is how a
 * page is found, opened and pinned. Two keep something themselves, the one part of a page a client changes: Properties how the project's
 * graph is laid out (`graph`, propertyGraph.ts), General what the crew list shows (`crewList`, crewList.ts). Made by the server with the folder; never renamed or deleted.
 */
export const SETTINGS: FileType = {
  type: "settings", label: "Settings page", plural: "Settings pages", roots: ["project", "home"], onlyIn: "settings", made: "system", version: 1,
  empty: () => ({ page: "general" }),
  check(body) {
    for (const k of Object.keys(body)) if (k !== "page" && !(k === "graph" && body.page === "properties") && !(k === "crewList" && body.page === "general")) return `a settings page has no "${k}"`;
    if (typeof body.page !== "string" || !(body.page in SETTINGS_PAGES)) return "page is not a settings page";
    if (body.crewList !== undefined) return crewListError(body.crewList);
    return body.graph === undefined ? null : propertyGraphError(body.graph);
  },
};
registerFileType(SETTINGS);

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * A still image (docs/rewrite/01-media.md). It is made by uploading it (the photo routes), never
 * through the general file route, and what it stores about itself is read-only: the raw EXIF tags
 * of the original and a readout of the device and lens. Its other facts (sizes, time taken, angle
 * of view, the frame it was taken with) are columns of the photos table. What people add are its
 * frames (framing.ts): `frames`, and `takenHidden` when the frame it was taken with is not drawn.
 */
export const PHOTO: FileType = {
  type: "photo", label: "Photo", plural: "Photos", roots: ["project", "home"], version: 1, made: "upload",
  empty: () => ({ exif: {}, readout: {} }),
  check(body) {
    for (const k of Object.keys(body)) if (!["exif", "readout", "frames", "takenHidden"].includes(k)) return `a photo has no "${k}"`;
    if (!isRecord(body.exif)) return "exif must be an object";
    for (const v of Object.values(body.exif)) if (!(typeof v === "string" || typeof v === "number" || (Array.isArray(v) && v.every((x) => typeof x === "number")))) return "exif values are text, numbers or lists of numbers";
    if (!isRecord(body.readout)) return "readout must be an object";
    for (const [k, v] of Object.entries(body.readout)) if (!["make", "model", "lens"].includes(k) || typeof v !== "string" || v.length > 120) return "readout holds make, model and lens as text";
    if (body.takenHidden !== undefined && typeof body.takenHidden !== "boolean") return "takenHidden is yes or no";
    return body.frames === undefined ? null : photoFramesError(body.frames);
  },
};

/**
 * Photos that belong together (docs/rewrite/i1-interjection.md): contains only photos and does not
 * nest. It has a colour (one of the eight categorical ones, or any colour as #rrggbb), given at
 * random when it is made, and an order for the media library: by time taken, or set by hand.
 */
export const COLLECTION: FileType = {
  type: "collection", label: "Collection", plural: "Collections", roots: ["project", "home"], holds: ["photo"], version: 1,
  empty: () => ({ color: 1, order: "time" }),
  check(body) {
    for (const k of Object.keys(body)) if (!["color", "order", "manual"].includes(k)) return `a collection has no "${k}"`;
    const c = body.color;
    if (!((typeof c === "number" && Number.isInteger(c) && c >= 1 && c <= 8) || (typeof c === "string" && HEX.test(c)))) return "color must be 1 to 8, or a colour as #rrggbb";
    if (body.order !== "time" && body.order !== "manual") return "order must be time or manual";
    if (body.manual !== undefined && !(Array.isArray(body.manual) && body.manual.length <= 5000 && body.manual.every((x) => typeof x === "string" && UUID.test(x)))) return "manual must be a list of photo ids";
    return null;
  },
};

registerFileType(PHOTO);
registerFileType(COLLECTION);

const KINDS = ["phone", "tablet"] as const;
const short = (v: unknown, max = 120) => typeof v === "string" && v.length <= max;
const size = (v: unknown) => isRecord(v) && Number.isInteger(v.w) && Number.isInteger(v.h) && (v.w as number) > 0 && (v.h as number) > 0 && (v.w as number) < 20000 && (v.h as number) < 20000;

/** One of a device's real lenses as its camera reports it (docs/rewrite/03-capture.md). */
export interface DeviceLens {
  /** The camera's own id for the lens. */
  id: string;
  /** The phone's own name for it (0.5×, 1×, 5×); the app shows it or the focal length, as the person prefers. */
  name: string;
  /** The 35 mm-equivalent focal length the camera reports; null when it reports none (no optics frame on that lens). */
  focal35: number | null;
  /** The zoom factor of the logical camera at which this lens takes over, where the camera reports one. */
  zoom: number | null;
  /** Switched off on the device (#426): a lens a driver reports that is not there; no app offers it. */
  off?: boolean;
}

/**
 * A registered piece of hardware (docs/rewrite/03-capture.md): in the core a phone or tablet running
 * the app. It registers itself (the device route), tied to a fingerprint of the hardware, and keeps
 * what it reports current: model, real lenses, screen. Which apps are its tabs is the person's
 * choice, from the phone or the Studio. It lives in the account home and is made only by
 * registering; its body can be changed (its tabs).
 */
export const DEVICE: FileType = {
  type: "device", label: "Device", plural: "Devices", roots: ["home"], version: 1, made: "register",
  empty: () => ({ kind: "phone", make: "", model: "", lenses: [], screen: null, camera: null, tabs: [], app: "", layout: "viewfinder" }),
  check(body) {
    // A kind an extension brings (a light, a battery…) has rules of its own; the core checks phones and tablets.
    const ext = deviceKind(body.kind);
    if (ext) return ext.check(body);
    for (const k of Object.keys(body)) if (!["kind", "make", "model", "lenses", "screen", "camera", "tabs", "app", "layout"].includes(k)) return `a device has no "${k}"`;
    if (!(KINDS as readonly unknown[]).includes(body.kind)) return "kind must be phone, tablet or a kind an extension brings";
    if (!short(body.make) || !short(body.model) || !short(body.app, 60)) return "make, model and app are text";
    if (!Array.isArray(body.lenses) || body.lenses.length > 16) return "lenses must be a list of at most 16";
    for (const l of body.lenses) {
      if (!isRecord(l) || !short(l.id, 60) || !short(l.name, 20)) return "a lens has an id and a name";
      if (!(l.focal35 === null || (typeof l.focal35 === "number" && l.focal35 > 0 && l.focal35 < 2000))) return "a lens's focal35 is a positive number or null";
      if (!(l.zoom === null || (typeof l.zoom === "number" && l.zoom > 0 && l.zoom < 1000))) return "a lens's zoom is a positive number or null";
      if (l.off !== undefined && typeof l.off !== "boolean") return "a lens's off is true or false";
    }
    if (!(body.screen === null || (isRecord(body.screen) && size(body.screen.portrait) && size(body.screen.landscape)))) return "screen holds portrait and landscape sizes";
    if (!Array.isArray(body.tabs) || body.tabs.length > 20 || !body.tabs.every((t) => typeof t === "string" && APP_ID.test(t))) return "tabs must be a list of app ids";
    // The camera's area per orientation (bars and picture, without the tab bar): the layout editor previews at it.
    if (!(body.camera === undefined || body.camera === null || (isRecord(body.camera) && size(body.camera.portrait) && size(body.camera.landscape)))) return "camera holds portrait and landscape sizes";
    // The camera layout in use: a built-in one or a layout file of the account home.
    if (!(body.layout === undefined || body.layout === "camera" || body.layout === "viewfinder" || (typeof body.layout === "string" && UUID.test(body.layout)))) return "layout is camera, viewfinder or a layout's id";
    return null;
  },
};

registerFileType(DEVICE);

/**
 * A camera layout (03-capture.md, ux-6-devices.md): bars of controls per orientation, a look and options. A
 * file of the account home, like the devices it is designed for; the built-in Camera and Viewfinder are not files.
 */
export const LAYOUT: FileType = {
  type: "layout", label: "Camera layout", plural: "Camera layouts", roots: ["home"], version: 1,
  empty: () => copyLayout(BUILTIN_LAYOUTS.viewfinder.body) as unknown as Body,
  check: (body) => layoutError(body),
};
registerFileType(LAYOUT);

/**
 * A property definition (docs/rewrite/07-organisation.md, "Properties in detail"): one entry of the
 * project's catalogue, a file in the Settings folder. Its name is the property's name; its values on
 * files are rows of `property_values` (properties.ts has the rules).
 */
export const PROPERTY: FileType = {
  type: "property", label: "Property", plural: "Properties", roots: ["project"], onlyIn: "settings", version: 1,
  empty: () => ({ field: "text", attached: [], order: 0 }),
  check: (body) => definitionError(body),
};

/**
 * How the files of one type are named (04-shots.md, "Names"): for new ones a pattern with tokens and the digits of its
 * counter; for all, the property they are shown as instead of their name (`shownAs`, #609; none: the name). A file in Settings, one per file type.
 */
export const NAMING: FileType = {
  type: "naming", label: "Naming pattern", plural: "Naming patterns", roots: ["project"], onlyIn: "settings", version: 1,
  empty: () => ({ for: "shot", ...defaultPattern("shot") }),
  check(body) {
    for (const k of Object.keys(body)) if (!["for", "pattern", "digits", "shownAs"].includes(k)) return `a naming pattern has no "${k}"`;
    if (typeof body.for !== "string" || !/^[a-z][a-z0-9-]{0,39}$/.test(body.for)) return "for names a file type";
    if (typeof body.pattern !== "string" || body.pattern.length > 80) return "pattern is a text of at most 80 characters";
    if (!Number.isInteger(body.digits) || (body.digits as number) < 1 || (body.digits as number) > MAX_DIGITS) return `digits is 1 to ${MAX_DIGITS}`;
    if (body.shownAs !== undefined && (typeof body.shownAs !== "string" || !UUID.test(body.shownAs))) return "shownAs names a property by its id";
    return null;
  },
};

/** A saved query over the project's files (filters.ts); opening it lists what matches now. */
export const FILTER: FileType = {
  type: "filter", label: "Filter", plural: "Filters", roots: ["project", "home"], version: 1,
  empty: () => ({ match: "all", rules: [] }),
  check: (body) => filterError(body),
};

/**
 * A shot (04-shots.md): an intent, a file with properties and a content list ("content" references, in
 * order). Its progressions are files of their own inside it (#426 feedback 4).
 * Version 2: the body went from {} to { progression }. Version 3: back to {}: a progression is a file,
 * so an older body has nothing left to keep.
 */
export const SHOT: FileType = {
  type: "shot", label: "Shot", plural: "Shots", roots: ["project"], refs: ["content"], version: 3, lockable: true,
  empty: () => emptyShot() as unknown as Body,
  check: (body, refs) => placeError("shot", body, refs),
  upgrade: () => ({}),
};

/**
 * A progression (tracks.ts, #611): one shot over time, a stage with tracks of photos, sketches and drawn objects. An
 * internal file of that shot, listed in its content and edited under its shot's lock (the Worker checks the parent's lock
 * for it). Its "clip" references are the files it shows.
 */
export const PROGRESSION: FileType = {
  type: "progression", label: "Progression", plural: "Progressions", roots: ["project"], refs: ["clip"], version: 1, insideOf: ["shot"], rendered: true,
  refTargets: { clip: ["photo", "sketch", "composition"] },
  empty: () => emptyTracks() as unknown as Body,
  check: (body, refs) => tracksError("progression", body, refs),
  remap: (body, ids) => remapTracks(body, ids),
  forget: (body, gone) => forgetInTracks(body, gone),
};

/** A set (09a-places.md): the place in the story where a scene plays (Motiv). Properties and a content list. */
export const SET: FileType = {
  type: "set", label: "Set", plural: "Sets", roots: ["project"], refs: ["content"], version: 1,
  empty: () => ({}),
  check: (body, refs) => placeError("set", body, refs),
};

/** A location (09a-places.md): the real place where it is filmed (Drehort). Properties (address, position) and a content list. */
export const LOCATION: FileType = {
  type: "location", label: "Location", plural: "Locations", roots: ["project"], refs: ["content"], version: 1,
  empty: () => ({}),
  check: (body, refs) => placeError("location", body, refs),
};

/**
 * A person of the production (#743, people.ts): crew, cast or extra is a property, not a type. Properties (department, position,
 * phone), a content list whose first photo is the portrait, and the account it may be linked to. Only in a project: there is no address book.
 */
export const PERSON: FileType = {
  type: "person", label: "Person", plural: "People", roots: ["project"], refs: ["content"], version: 1,
  empty: () => ({}),
  check: (body, refs) => personError(body) ?? placeError("person", {}, refs),
};

registerFileType(PROPERTY);
registerFileType(NAMING);
registerFileType(FILTER);
registerFileType(SHOT);
registerFileType(PROGRESSION);
registerFileType(SET);
registerFileType(LOCATION);
registerFileType(PERSON);

/**
 * A sketch (docs/features/sketch.md): a drawing on a fixed paper, or on one photo (the "base" reference), with
 * compositions placed in it. One editor at a time.
 */
export const SKETCH: FileType = {
  type: "sketch", label: "Sketch", plural: "Sketches", roots: ["project", "home"], refs: ["base", "placed"], version: 1, lockable: true, rendered: true,
  refTargets: { placed: ["composition"] },
  empty: () => emptySketch() as unknown as Body,
  check: (body, refs) => sketchError(body, refs),
  remap: (body, ids) => remapBoard(body, ids),
  forget: (body, gone) => forgetFiles(body, gone),
};

/**
 * A composition (composition.ts, #616): a drawing without a paper, placed in sketches, boards, stages and other compositions
 * ("placed" references), or an instance of a template (its "target" reference) that sets only what the template exposes.
 */
export const COMPOSITION: FileType = {
  type: "composition", label: "Composition", plural: "Compositions", roots: ["project", "home"], refs: ["placed", "target"], version: 1, lockable: true, rendered: true,
  refTargets: { placed: ["composition"], target: ["template"] },
  empty: () => emptyComposition() as unknown as Body,
  check: (body, refs) => compositionError(body, refs),
  remap: (body, ids) => remapComposition(body, ids),
  forget: (body, gone) => forgetInComposition(body, gone),
};
/** A template (composition.ts, #616): drawn like a composition, it says what each of its instances sets itself. It is not placed: its instances are. */
export const TEMPLATE: FileType = {
  type: "template", label: "Template", plural: "Templates", roots: ["project", "home"], refs: ["placed"], version: 1, lockable: true, rendered: true,
  refTargets: { placed: ["composition"] },
  empty: () => emptyTemplate() as unknown as Body,
  check: (body, refs) => templateError(body, refs),
  remap: (body, ids) => remapComposition(body, ids),
  forget: (body, gone) => forgetInComposition(body, gone),
};

/**
 * A board (docs/features/board.md): an endless surface that organises files, each placed by its picture ("placed"
 * references), with everything one can draw, and areas that stand for a file ("target" references, #590). A board is not placed on a board, so none can end up showing itself.
 */
export const BOARD: FileType = {
  type: "board", label: "Board", plural: "Boards", roots: ["project", "home"], refs: ["placed", "target"], version: 1, lockable: true, rendered: true,
  refTargets: { placed: PLACEABLE },
  empty: () => emptyBoard() as unknown as Body,
  check: (body, refs) => boardError(body, refs),
  remap: (body, ids) => remapBoard(body, ids),
  forget: (body, gone) => forgetFiles(body, gone),
};

/**
 * An optics preset (docs/rewrite/02-optics.md): a named camera with its lenses. What shapes the
 * picture never changes; lenses are added, and removed only where no frame uses them (the Worker
 * checks that against the frames of the project).
 */
export const PRESET: FileType = {
  type: "preset", label: "Optics preset", plural: "Optics presets", roots: ["project", "home"], version: 1,
  empty: () => ({ format: [36, 24], formatName: "Full frame (135)", multiplier: 1, squeeze: 1, delivery: null, lenses: { kind: "primes", primes: [24, 35, 50, 85] }, archived: false }),
  check: (body) => presetError(body),
};

/**
 * A timeline (tracks.ts, #611): the same stage and tracks for the project, where a clip can also be a whole shot, which
 * plays one of its progressions (a "target" reference where the clip names one). Edited by one person at a time.
 */
export const TIMELINE: FileType = {
  type: "timeline", label: "Timeline", plural: "Timelines", roots: ["project"], refs: ["clip", "target"], version: 1, lockable: true, rendered: true,
  refTargets: { clip: ["photo", "sketch", "composition", "shot"], target: ["progression"] },
  empty: () => emptyTracks() as unknown as Body,
  check: (body, refs) => tracksError("timeline", body, refs),
  remap: (body, ids) => remapTracks(body, ids),
  forget: (body, gone) => forgetInTracks(body, gone),
};

registerFileType(SKETCH);
registerFileType(COMPOSITION);
registerFileType(TEMPLATE);
registerFileType(BOARD);
registerFileType(TIMELINE);
registerFileType(PRESET);

/**
 * A script (docs/features/script.md, #619): a screenplay as a list of elements. Edited by one person at a time; saved as it
 * is written, with checkpoints to go back to. Its "target" references are the files its tags are linked to.
 */
export const SCRIPT: FileType = {
  type: "script", label: "Script", plural: "Scripts", roots: ["project", "home"], refs: ["target"], version: 1, lockable: true,
  refTargets: { target: ELEMENT_TYPES },
  checkpoints: { refs: (body) => scriptRefs(body as unknown as ScriptBody) },
  empty: () => emptyScript() as unknown as Body,
  check: (body, refs) => scriptError(body, refs),
  remap: (body, ids) => remapScript(body, ids),
  forget: (body, gone) => forgetInScript(body, gone),
};
registerFileType(SCRIPT);

/** What a script's breakdown makes (breakdown.ts): a scene, a character, a prop and so on, with properties and a content list (#774). */
export const BREAKDOWN_FILE_TYPES: readonly FileType[] = BREAKDOWN_TYPES.map((type) => ({
  type, label: BREAKDOWN_LABELS[type][0], plural: BREAKDOWN_LABELS[type][1], roots: ["project"], refs: ["content"], version: 1,
  empty: () => ({}),
  check: (body, refs) => placeError(BREAKDOWN_LABELS[type][0].toLowerCase(), body, refs),
}));
BREAKDOWN_FILE_TYPES.forEach(registerFileType);

/**
 * A folder in the content of a file (content.ts, #774): it belongs to that file, or to another folder of its content, and
 * holds links in an order of its own. Not one of the project's folders: it holds no files, so nothing is moved into it.
 */
export const CONTENT_FOLDER_TYPE: FileType = {
  type: CONTENT_FOLDER, label: "Content folder", plural: "Content folders", roots: ["project"], refs: ["content"], version: 1,
  insideOf: ["shot", "set", "location", "person", ...BREAKDOWN_TYPES, CONTENT_FOLDER],
  empty: () => ({}),
  check: (body, refs) => placeError("content folder", body, refs),
};
registerFileType(CONTENT_FOLDER_TYPE);

/**
 * A shot list, one shooting day (shotlist.ts): its date, note, crew call and blocks in the body, its shots in shooting
 * order as "item" references (data: their entry values), its location as one "target" reference.
 */
export const SHOTLIST: FileType = {
  type: "shotlist", label: "Shot list", plural: "Shot lists", roots: ["project"], refs: ["item", "target"], version: 1,
  refTargets: { item: ["shot"], target: ["location"] }, entries: SHOT_ENTRIES,
  empty: () => emptyShotList() as unknown as Body,
  check: (body, refs) => shotListError(body, refs),
};
registerFileType(SHOTLIST);
