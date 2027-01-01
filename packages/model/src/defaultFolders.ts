/**
 * The default folders of a project (#746, docs/features/files.md): one real folder per type of file one makes, where a new
 * file of it starts. They are fixed folders (`FIXED_FOLDERS`, files.ts): always there, under their name, at the top of the
 * project, found by their key, which is the type's. They bind nothing: any file goes in and out, and folders are made inside.
 * The Worker makes them with the project, or with the extension that brings the type; every client asks here where a file goes.
 */
import { BREAKDOWN_TYPES } from "./breakdown.ts";
import { fileType } from "./files.ts";

/** The key of the folder that holds one folder per type a script's breakdown makes: the only one that is no type's. */
export const BREAKDOWN_FOLDER = "breakdown";
/** The types with a folder at the top, in the order the apps have in the launcher, which is the folders' own. */
const TOP: string[] = ["photo", "shot", "set", "location", "sketch", "composition", "template", "board", "shotlist", "timeline", "script"];
/** Types an extension brings, and which one. */
const BROUGHT = new Map<string, string>();
/** Gives an extension's type a default folder: made when a project has the extension on, and kept when it is switched off. */
export function registerDefaultFolder(type: string, extension: string): void { BROUGHT.set(type, extension); }

export interface DefaultFolder { key: string; name: string; /** The key of the default folder it is in; null: the top of the project. */ in: string | null; /** Only with this extension. */ extension?: string }
/** Every default folder there can be, in their order; one that holds another comes before it. */
export function defaultFolders(): DefaultFolder[] {
  const of = (key: string, inside: string | null, extension?: string): DefaultFolder => ({ key, name: fileType(key)?.plural ?? key, in: inside, ...(extension ? { extension } : {}) });
  return [
    ...TOP.map((t) => of(t, null)), { key: BREAKDOWN_FOLDER, name: "Breakdown", in: null },
    ...BREAKDOWN_TYPES.map((t) => of(t, BREAKDOWN_FOLDER)), ...[...BROUGHT].map(([t, ext]) => of(t, null, ext)),
  ];
}

/** The key of the default folder a new file of a type starts in; null: it has none. A collection lies with its photos. */
export function defaultKeyOf(type: string): string | null {
  const t = type === "collection" ? "photo" : type;
  return TOP.includes(t) || BROUGHT.has(t) || (BREAKDOWN_TYPES as readonly string[]).includes(t) ? t : null;
}
/** Whether a fixed folder is a default one, not the Desktop or Settings. */
export const isDefaultFolder = (fixed: string | null | undefined): fixed is string => !!fixed && (fixed === BREAKDOWN_FOLDER || defaultKeyOf(fixed) === fixed);
/** Where a fixed folder stands among the others: the default ones in their order, then the Desktop and Settings. */
export function fixedRank(fixed: string): number {
  const at = defaultFolders().findIndex((d) => d.key === fixed);
  return at >= 0 ? at : fixed === "desktop" ? 1000 : fixed === "settings" ? 1001 : 999;
}

interface Placed { id: string; container: string | null; fixed: string | null }
/** The default folder of a type among a project's files; null where there is none: then a file of it starts at the top. */
export function defaultFolderOf<F extends Placed>(files: Iterable<F>, type: string): F | null {
  const key = defaultKeyOf(type);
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
