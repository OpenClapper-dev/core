/**
 * The default folders of a project and of an account's home (#746, #748, docs/features/files.md): one real folder per type of
 * file one makes there, where a new file of it starts. They are fixed folders (`FIXED_FOLDERS`, files.ts): always there, under
 * their name, at the top of their root, found by their key, which is the type's. They bind nothing: any file goes in and out,
 * and folders are made inside. The Worker makes them with the root, or with the extension that brings the type; every client
 * asks here where a file goes.
 */
import { BREAKDOWN_TYPES } from "./breakdown.ts";
import { fileType, type RootKind } from "./files.ts";

/** The key of the folder that holds one folder per type a script's breakdown makes: the only one that is no type's. */
export const BREAKDOWN_FOLDER = "breakdown";
/** The types with a folder at the top, in the order the apps have in the launcher, which is the folders' own. */
const TOP: string[] = ["photo", "shot", "set", "location", "person", "sketch", "composition", "template", "stage", "board", "shotlist", "timeline", "script"];
/**
 * The same of a home: what one makes there without a production. Presets and camera layouts have one too, since at home they
 * are what one keeps, not a setting beside a project's files. Devices have none: they register themselves, and Devices lists them.
 */
const HOME: string[] = ["photo", "sketch", "composition", "template", "board", "script", "preset", "layout"];
/** A folder that is called something else than its files: a project's people are its team (#743). */
const NAMES: Record<string, string> = { person: "Team" };
/** Types an extension brings: which one, and the root they live in. */
const BROUGHT = new Map<string, { extension: string; root: RootKind }>();
/** Gives an extension's type a default folder: in a project made when it has the extension on and kept when it is switched off, at home made for who has the extension's feature. */
export function registerDefaultFolder(type: string, extension: string, root: RootKind = "project"): void { BROUGHT.set(type, { extension, root }); }

export interface DefaultFolder { key: string; name: string; /** The key of the default folder it is in; null: the top of the project. */ in: string | null; /** Only with this extension. */ extension?: string }
/** Every default folder there can be in a kind of root, in their order; one that holds another comes before it. */
export function defaultFolders(root: RootKind = "project"): DefaultFolder[] {
  const of = (key: string, inside: string | null, extension?: string): DefaultFolder => ({ key, name: NAMES[key] ?? fileType(key)?.plural ?? key, in: inside, ...(extension ? { extension } : {}) });
  const brought = [...BROUGHT].filter(([, b]) => b.root === root).map(([t, b]) => of(t, null, b.extension));
  if (root === "home") return [...HOME.map((t) => of(t, null)), ...brought];
  return [
    ...TOP.map((t) => of(t, null)), { key: BREAKDOWN_FOLDER, name: "Breakdown", in: null },
    ...BREAKDOWN_TYPES.map((t) => of(t, BREAKDOWN_FOLDER)), ...brought,
  ];
}

/** The key of the default folder a new file of a type starts in; null: it has none there. A collection lies with its photos. */
export function defaultKeyOf(type: string, root: RootKind = "project"): string | null {
  const t = type === "collection" ? "photo" : type;
  return BROUGHT.get(t)?.root === root || (root === "home" ? HOME.includes(t) : TOP.includes(t) || (BREAKDOWN_TYPES as readonly string[]).includes(t)) ? t : null;
}
/** The same in whichever root has one: for who has the files and needs only to find it among them. */
const anyKeyOf = (type: string) => defaultKeyOf(type) ?? defaultKeyOf(type, "home");
/** Whether a fixed folder is a default one, not the Desktop or Settings. */
export const isDefaultFolder = (fixed: string | null | undefined): fixed is string => !!fixed && (fixed === BREAKDOWN_FOLDER || anyKeyOf(fixed) === fixed);
/** Where a fixed folder stands among the others: the default ones in their order, then the Desktop and Settings. */
export function fixedRank(fixed: string): number {
  const at = [...defaultFolders(), ...defaultFolders("home")].findIndex((d) => d.key === fixed);
  return at >= 0 ? at : fixed === "desktop" ? 1000 : fixed === "settings" ? 1001 : 999;
}

interface Placed { id: string; container: string | null; fixed: string | null }
/** The default folder of a type among a root's files; null where there is none: then a file of it starts at the top. */
export function defaultFolderOf<F extends Placed>(files: Iterable<F>, type: string): F | null {
  const key = anyKeyOf(type);
  if (key) for (const f of files) if (f.fixed === key) return f;
  return null;
}
/** The default folder a place lies in, itself included; null: in none (the top, the Desktop, a folder of one's own outside them). */
export function defaultFolderAt<F extends Placed>(files: ReadonlyMap<string, F>, container: string | null): F | null {
  for (let c = container ? files.get(container) : undefined, n = 0; c && n < 64; c = c.container ? files.get(c.container) : undefined, n++) if (isDefaultFolder(c.fixed)) return c;
  return null;
}
/**
 * Where a file made from another one goes (a sketch on a photo, a template of a composition): beside it in a folder of one's
 * own or on the Desktop; where the other lies in a default folder or at the top, into the default folder of its own type.
 */
export function placeBeside<F extends Placed>(files: ReadonlyMap<string, F>, container: string | null, type: string): string | null {
  return container && files.has(container) && !defaultFolderAt(files, container) ? container : defaultFolderOf(files.values(), type)?.id ?? null;
}
