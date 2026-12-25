import { useMemo } from "preact/hooks";
import { AppIcon, CommandPalette, type PaletteItem } from "@openclapper/design";
import type { FileRec } from "../api";
import { appDef, apps, appSlate, launch } from "../apps/registry";
import * as store from "../files";
import { useFileArt } from "../fileArt";
import { kindOf } from "../fileKinds";
import * as ops from "../fileOps";
import { definitionsIn, propertyTexts } from "../props";
import * as wm from "./wm";

/** Results per group: the newest files first, so an empty query shows the recent ones. */
const LIMIT = 40;

/**
 * The desktop's search (⌘K, #426): every file of the project and of the account home, by name and
 * property values, with its picture and where it is; the apps; the open windows. Search only: no
 * actions and no project switching (the taskbar has those). What matched is marked; a property that did is shown.
 */
export function Search({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const project = store.useRoot({ project: projectId });
  const home = store.useRoot("home");
  const windows = wm.useWindows();
  const files = project.files ?? [];
  const homeFiles = home.files ?? [];
  const both = useMemo(() => [...files, ...homeFiles], [project.files, home.files]);
  const byId = useMemo(() => store.byId(both), [both]);
  const art = useFileArt(both, byId);
  const defs = useMemo(() => definitionsIn(project.files), [project.files]);

  const where = (f: FileRec, inHome: boolean) => {
    const path = store.pathOf(inHome ? homeFiles : files, f.container).map((x) => x.name);
    return `${kindOf(f.type).label} · ${[inHome ? "Home" : "Project", ...path].join(" › ")}`;
  };
  const fileItem = (f: FileRec, inHome: boolean): PaletteItem => {
    return { id: `file-${f.id}`, group: "Files", label: f.name, meta: where(f, inHome), values: propertyTexts(f, defs, byId), art: art.icon(f, 24) };
  };
  const items: PaletteItem[] = useMemo(() => {
    const listed = (list: FileRec[]) => list.filter((f) => !f.internal_of && !f.fixed && !["preferences", "property", "naming"].includes(f.type)).sort((a, b) => (b.updated_at ?? b.created_at).localeCompare(a.updated_at ?? a.created_at));
    return [
      ...windows.map((w): PaletteItem => { const d = appDef(w.app); return { id: `win-${w.id}`, group: "Open windows", label: w.title, meta: d?.name, art: <AppIcon {...appSlate(w.app)} size={24} /> }; }),
      ...apps().map((a): PaletteItem => ({ id: `app-${a.id}`, group: "Apps", label: a.name, meta: a.about, art: <AppIcon {...appSlate(a.id)} size={24} /> })),
      ...[...listed(files).map((f) => fileItem(f, false)), ...listed(homeFiles).map((f) => fileItem(f, true))],
    ];
  }, [windows, project.files, home.files, art]);

  const select = (id: string) => {
    onClose();
    if (id.startsWith("app-")) launch({ app: id.slice(4) });
    else if (id.startsWith("win-")) wm.focus(id.slice(4));
    else { const f = byId.get(id.slice(5)); if (f) ops.openFile(f, byId); }
  };
  return <div data-overlay><CommandPalette fixed large limit={LIMIT} items={items} placeholder="Search files, apps and windows" onClose={onClose} onSelect={select} /></div>;
}
