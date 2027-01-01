import { BREAKDOWN_TYPES, defaultPattern, definitionsAmong, MAX_BULK, optionId, planStarters, propertyReader, shownAsAmong, sortFiles, STARTERS, starterDef, teamOf, type HeldValue, type PropertyDef, type PropertyReader, type PropertyValue, type Team, type TeamStarter } from "@openclapper/model";
import * as api from "./api";
import type { FileRec } from "./api";
import { inParts } from "./bulk";
import { create, fixedFolder, getRoot, loadFiles, loadRoot, rootOf, saveBody, saveFile, useRoot } from "./files";
import { saveInOrder } from "./saving";
import { placeRoot } from "./place";

/**
 * The project's property catalogue and naming patterns in the Studio (docs/features/properties.md):
 * read from the project's files (definitions and patterns are files in Settings, so the file store
 * already has them), and the changes the Project app and the properties panel make.
 */
export interface Definition { id: string; name: string; def: PropertyDef; file: FileRec }

/** File types a property can be attached to, in the order the catalogue offers them. */
export const PROPERTY_TYPES = ["shot", "photo", "collection", "sketch", "board", "set", "location", "person", "timeline", "shotlist", "script", ...BREAKDOWN_TYPES, "folder"];
/** File types a naming pattern exists for. */
export const NAMED_TYPES = ["shot", "photo", "collection", "folder", "sketch", "board", "set", "location", "person", "timeline", "script", ...BREAKDOWN_TYPES, "filter"];

const definitionsIn = (files: readonly FileRec[] | null): Definition[] => definitionsAmong(files ?? []);

const readers = new WeakMap<readonly FileRec[], PropertyReader<Definition>>();
const NONE: readonly FileRec[] = [];
/**
 * Reads the property values of a project's files, composed ones too: everything that shows, finds or orders by a value
 * asks it, never `f.values` (#621). One per state of the store's list, shared by every window: hand in the list itself,
 * a copy of it starts over.
 */
export function readerOf(files: readonly FileRec[] | null): PropertyReader<Definition> {
  const of = files ?? NONE;
  let r = readers.get(of);
  if (!r) readers.set(of, r = propertyReader(definitionsIn(of), of, shownAsAmong(of)));
  return r;
}

const teams = new WeakMap<readonly FileRec[], Team<FileRec>>();
/** The team of a project's files (`teamOf`): who is who, who plays whom, whom a file needs. One per state of the store's list, as the reader it asks. */
export function teamIn(files: readonly FileRec[] | null): Team<FileRec> {
  const of = files ?? NONE;
  let t = teams.get(of);
  if (!t) teams.set(of, t = teamOf(readerOf(of), of));
  return t;
}

/** The project's property that was made from a starter of the team, whatever it is called now. */
export const starterOf = (files: readonly FileRec[] | null, key: TeamStarter): Definition | undefined => starterDef(readerOf(files).defs as Definition[], key);

/** What a project's file is called by its reader; one of an account home, where nothing is shown as something else, by its name. */
const readerFor = (f: FileRec) => (f.project_id ? readerOf(getRoot(rootOf(f)).files) : null);
/**
 * What a file is called wherever it is shown (#609, docs/features/properties.md "Shown as"): every place that names a
 * file asks this, never `f.name`. The name is for naming the file, the title of its own window and sorting by name.
 */
export const labelOf = (f: FileRec): string => readerFor(f)?.label(f) ?? f.name;
/** The file's name where its label is something else, to show beside it. */
export const ownNameOf = (f: FileRec): string | null => readerFor(f)?.ownName(f) ?? null;
/** Files as a list by name has them: scenes in the script's order (their numbers), the rest by name. */
export const inNameOrder = (list: readonly FileRec[]): FileRec[] => sortFiles(list, (f) => readerFor(f)?.nameOrder(f) ?? f.name);
/** Label and name in one line, for a tooltip. */
export const labelTip = (f: FileRec): string => [labelOf(f), ownNameOf(f)].filter(Boolean).join(" · ");
/** What a search by name looks at: both. */
export const namesOf = (f: FileRec): string[] => [labelOf(f), f.name];

export function useCatalogue(projectId: string) {
  const root = useRoot(placeRoot(projectId));
  const defs = readerOf(root.files).defs as Definition[];
  const patterns = (root.files ?? []).filter((f) => f.type === "naming" && f.body);
  return { files: root.files, defs, patterns, loaded: root.files !== null };
}

const settingsOf = (files: readonly FileRec[] | null) => fixedFolder(files ?? [], "settings")?.id ?? null;

/** A new definition at the end of the catalogue. */
export async function createDefinition(projectId: string, files: readonly FileRec[] | null, name: string, def: Omit<PropertyDef, "order">, order?: number): Promise<string> {
  const id = crypto.randomUUID();
  const last = definitionsIn(files).reduce((m, d) => Math.max(m, d.def.order), -1);
  await create(placeRoot(projectId), "property", { id, name, container: settingsOf(files), body: { ...def, order: order ?? last + 1 } });
  return id;
}

/** The values files have of a property, as the shared rules read them; `parent`: the property it depends on. */
export const heldValues = (files: readonly FileRec[] | null, id: string, parent?: string): (HeldValue & { name: string; type: string })[] =>
  (files ?? []).flatMap((f) => (f.values?.[id] === undefined ? [] : [{ id: f.id, name: f.name, type: f.type, value: f.values[id], ...(parent ? { parent: f.values[parent] } : {}) }]));

/**
 * Saves a definition's name and/or body, one save after the other; the server converts the values it has to a changed
 * body. `values`: the new ones of the files whose value does not convert (null clears it); one missing is refused (409).
 */
export async function saveDefinition(d: Definition, change: { name?: string; def?: PropertyDef; values?: Record<string, PropertyValue | null> }) {
  try { await saveFile(d.id, { ...(change.name !== undefined ? { name: change.name } : {}), ...(change.def ? { body: change.def } : {}), ...(change.values && Object.keys(change.values).length ? { values: change.values } : {}) }); }
  finally { await loadRoot({ project: d.file.project_id! }); }
}

/** Adds a property a view needs (a project starts without any), made like "New property" makes one. */
export const addStarter = (projectId: string, files: readonly FileRec[] | null, which: keyof typeof STARTERS) =>
  createDefinition(projectId, files, STARTERS[which].name, STARTERS[which].def);

/** Adds starters of the team to a file type (people.ts): each is made, or put on the type where another has it already. One after the other, since one can depend on the one before. */
export async function addStarters(projectId: string, files: readonly FileRec[] | null, type: string, keys: readonly TeamStarter[]): Promise<void> {
  const defs = definitionsIn(files), plan = planStarters(type, keys, defs, () => crypto.randomUUID()), last = defs.reduce((m, d) => Math.max(m, d.def.order), -1), root = placeRoot(projectId);
  try {
    for (const [i, m] of plan.make.entries()) await api.createFile(root, m.id, { type: "property", name: m.name, container: settingsOf(files), body: { ...m.def, order: last + 1 + i } });
    for (const a of plan.attach) await api.putFile(a.id, { body: a.def });
  } finally { await loadRoot(root); }
}

/** A new option for a choice: a free id and the next colour. */
export const newOption = (def: PropertyDef, label: string) => ({ id: optionId(label, (def.options ?? []).map((o) => o.id)), label, color: ((def.options?.length ?? 0) % 8) + 1 });

/** How a type's files are named: its naming file (the pattern, and the property they are shown as; none: their name), or the default. */
export function patternOf(patterns: readonly FileRec[], type: string): { file: FileRec | null; pattern: string; digits: number; shownAs?: string } {
  const f = [...patterns].filter((p) => p.body?.for === type).sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
  return f ? { file: f, pattern: String(f.body!.pattern), digits: Number(f.body!.digits), ...(typeof f.body!.shownAs === "string" ? { shownAs: f.body!.shownAs } : {}) } : { file: null, ...defaultPattern(type) };
}

/** Saves how a type's files are named (`shownAs` null: by their name): changes its file, or makes one in Settings. In line, so two quick changes do not make two. */
export const saveNaming = (projectId: string, type: string, change: { pattern?: string; digits?: number; shownAs?: string | null }) =>
  saveInOrder(`naming:${projectId}:${type}`, change, async (c) => {
    const files = getRoot(placeRoot(projectId)).files;
    const cur = patternOf((files ?? []).filter((f) => f.type === "naming" && f.body), type);
    const shownAs = c.shownAs === undefined ? cur.shownAs : c.shownAs;
    const body = { for: type, pattern: c.pattern ?? cur.pattern, digits: c.digits ?? cur.digits, ...(shownAs ? { shownAs } : {}) };
    if (cur.file) await saveBody(cur.file, body);
    else await create(placeRoot(projectId), "naming", { name: `Names of ${type}`, container: settingsOf(files), body });
  });

/**
 * Sets property values on one file or many; the store reads those files again (the project, when they are many). More
 * than one request takes go out in parts: one that is refused ends it, and the parts before it stay changed.
 */
export async function setValues(projectId: string, ids: string[], values: Record<string, unknown>) {
  // In line per property only: values that belong together (a choice and what depends on it) must not arrive as one.
  const line = `values:${ids.join()}:${Object.keys(values).join()}`;
  try { await saveInOrder(line, values, async (v): Promise<void> => { if (ids.length === 1) await api.putValues(ids[0], v); else for (const part of inParts(ids, MAX_BULK)) await api.setValuesOn(part, v); }); }
  finally { await loadFiles(placeRoot(projectId), ids); }
}
