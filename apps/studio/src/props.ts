import { defaultPattern, optionId, STARTERS, valueText, type HeldValue, type PropertyDef, type PropertyValue } from "@openclapper/model";
import * as api from "./api";
import type { FileRec } from "./api";
import { create, fixedFolder, getRoot, loadFiles, loadRoot, saveBody, saveFile, useRoot } from "./files";
import { saveInOrder } from "./saving";

/**
 * The project's property catalogue and naming patterns in the Studio (docs/features/properties.md):
 * read from the project's files (definitions and patterns are files in Settings, so the file store
 * already has them), and the changes the Project app and the properties panel make.
 */
export interface Definition { id: string; name: string; def: PropertyDef; file: FileRec }

/** File types a property can be attached to, in the order the catalogue offers them. */
export const PROPERTY_TYPES = ["shot", "photo", "collection", "canvas", "set", "location", "timeline", "folder"];
/** File types a naming pattern exists for. */
export const NAMED_TYPES = ["shot", "photo", "collection", "folder", "canvas", "set", "location", "timeline", "filter"];

export const definitionsIn = (files: readonly FileRec[] | null): Definition[] =>
  (files ?? []).filter((f) => f.type === "property" && f.body).map((f) => ({ id: f.id, name: f.name, def: f.body as unknown as PropertyDef, file: f }))
    .sort((a, b) => a.def.order - b.def.order || a.name.localeCompare(b.name));

/** The property values of a file as text, as every search over values sees them; `map` names the files referred to. */
export const propertyTexts = (f: FileRec, defs: readonly Definition[], map: ReadonlyMap<string, FileRec>): { id: string; label: string; text: string }[] =>
  defs.filter((d) => f.values?.[d.id] !== undefined).map((d) => ({ id: d.id, label: d.name, text: valueText(d.def, f.values![d.id], (id) => map.get(id)?.name) }));

export function useCatalogue(projectId: string) {
  const root = useRoot({ project: projectId });
  const defs = definitionsIn(root.files);
  const patterns = (root.files ?? []).filter((f) => f.type === "naming" && f.body);
  return { files: root.files, defs, patterns, loaded: root.files !== null };
}

const settingsOf = (files: readonly FileRec[] | null) => fixedFolder(files ?? [], "settings")?.id ?? null;

/** A new definition at the end of the catalogue. */
export async function createDefinition(projectId: string, files: readonly FileRec[] | null, name: string, def: Omit<PropertyDef, "order">, order?: number): Promise<string> {
  const id = crypto.randomUUID();
  const last = definitionsIn(files).reduce((m, d) => Math.max(m, d.def.order), -1);
  await create({ project: projectId }, "property", { id, name, container: settingsOf(files), body: { ...def, order: order ?? last + 1 } });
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

/** A new option for a choice: a free id and the next colour. */
export const newOption = (def: PropertyDef, label: string) => ({ id: optionId(label, (def.options ?? []).map((o) => o.id)), label, color: ((def.options?.length ?? 0) % 8) + 1 });

/** The naming pattern of a type: its file, or the default. */
export function patternOf(patterns: readonly FileRec[], type: string): { file: FileRec | null; pattern: string; digits: number } {
  const f = [...patterns].filter((p) => p.body?.for === type).sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
  return f ? { file: f, pattern: String(f.body!.pattern), digits: Number(f.body!.digits) } : { file: null, ...defaultPattern(type) };
}

/** Saves a type's pattern: changes its file, or makes one in Settings. In line, so two quick changes do not make two. */
export const savePattern = (projectId: string, type: string, pattern: string, digits: number) =>
  saveInOrder(`naming:${projectId}:${type}`, { pattern, digits }, async (c) => {
    const files = getRoot({ project: projectId }).files;
    const cur = patternOf((files ?? []).filter((f) => f.type === "naming" && f.body), type);
    const body = { for: type, ...c };
    if (cur.file) await saveBody(cur.file, body);
    else await create({ project: projectId }, "naming", { name: `Names of ${type}`, container: settingsOf(files), body });
  });

/** Sets property values on one file or many; the store reads those files again (the project, when they are many). */
export async function setValues(projectId: string, ids: string[], values: Record<string, unknown>) {
  // In line per property only: values that belong together (a choice and what depends on it) must not arrive as one.
  const line = `values:${ids.join()}:${Object.keys(values).join()}`;
  try { await saveInOrder(line, values, (v): Promise<unknown> => (ids.length === 1 ? api.putValues(ids[0], v) : api.setValuesOn(ids, v))); }
  finally { await loadFiles({ project: projectId }, ids); }
}
