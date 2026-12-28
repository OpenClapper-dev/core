// What a script's scenes and names stand for in the project (docs/features/script.md, "What the script is linked to"): read
// from what the last breakdown settled and from the tags linked by hand, never from the text itself.
import { useEffect, useMemo, useState } from "preact/hooks";
import { definitionsAmong, isBreakdownType, knownCharacters, mentionsOf, nameKey, namesIn, sceneMarks, systemDef, type Mention, type Name, type NameType, type ProjectFile, type SceneMark, type ScriptElement } from "@openclapper/model";
import * as api from "../api";
import type { Breakdown, FileRec } from "../api";
import * as store from "../files";
import { toastError } from "../hosts";
import { labelOf } from "../props";

/** The script's last breakdown, read again when there is another (whoever made or undid it). Undefined until it is read. */
export function useBreakdown(f: FileRec): Breakdown | null | undefined {
  const [b, setB] = useState<Breakdown | null | undefined>(undefined);
  useEffect(() => {
    let on = true;
    if (!f.breakdown) { setB(null); return; }
    api.fetchBreakdown(f.id).then((x) => { if (on) setB(x); }, toastError);
    return () => { on = false; };
  }, [f.id, f.breakdown]);
  return b;
}

export interface Links {
  files: readonly FileRec[]; map: ReadonlyMap<string, FileRec>;
  /** Whether the script was broken down: before that nothing is new. */
  broken: boolean;
  /** Everything the script names. */
  names: Name[];
  /** Where the action names a known character without a tag. */
  mentions: Mention[]; marks: ReadonlyMap<string, SceneMark>;
  /** The file words stand for: the one a tag was linked to by hand, else the one a breakdown gave them. */
  fileOf: (type: NameType, text: string, linked?: string | null) => FileRec | null;
  sceneFile: (heading: string) => FileRec | null;
}
export function useLinks(els: readonly ScriptElement[], files: readonly FileRec[], b: Breakdown | null | undefined): Links {
  const map = useMemo(() => store.byId(files), [files]);
  return useMemo(() => {
    const state = b?.state ?? null, live = (id: string) => map.has(id), names = namesIn(els, live);
    // Also what the script called a character before its file was renamed.
    const called = Object.entries(state?.names ?? {}).flatMap(([key, l]) => (key.startsWith("character:") && !l.gone && live(l.file) ? [{ name: l.name }] : []));
    return {
      files, map, broken: !!state, names, mentions: mentionsOf(els, knownCharacters(names, [...files.filter((f) => f.type === "character" && !f.internal_of).map((f) => ({ name: f.name, label: labelOf(f) })), ...called])), marks: sceneMarks(els, state, live, names),
      fileOf: (type, text, linked) => map.get(linked ?? "") ?? map.get(state?.names[nameKey(type, text)]?.file ?? "") ?? null,
      sceneFile: (id) => { const l = state?.scenes[id]; return l && !l.gone ? map.get(l.file) ?? null : null; },
    };
  }, [els, map, b]);
}

/** The project's files as the comparison reads them, and how many shots name each scene. */
export function projectFiles(files: readonly FileRec[], bin: readonly FileRec[]): { files: ProjectFile[]; shots: Map<string, number> } {
  const defs = definitionsAmong(files), keys = new Map(defs.flatMap((d) => (d.def.system ? [[d.id, d.def.system] as const] : []))), ofShot = systemDef(defs, "shot.scene")?.id, shots = new Map<string, number>();
  const as = (f: FileRec, binned: boolean): ProjectFile[] => {
    if (f.type === "shot" && ofShot && !binned) for (const s of (f.values?.[ofShot] as string[] | undefined) ?? []) shots.set(s, (shots.get(s) ?? 0) + 1);
    if (!isBreakdownType(f.type) && f.type !== "set" && f.type !== "folder") return [];
    const label = binned ? f.name : labelOf(f);
    return [{ id: f.id, type: f.type, name: f.name, ...(label !== f.name ? { label } : {}), ...(binned ? { binned } : {}), ...(f.type === "scene" ? { values: Object.fromEntries(Object.entries(f.values ?? {}).flatMap(([k, v]) => { const key = keys.get(k); return key ? [[key, v]] : []; })) } : {}) }];
  };
  return { files: [...files.flatMap((f) => as(f, false)), ...bin.flatMap((f) => as(f, true))], shots };
}
