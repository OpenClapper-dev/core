import { useMemo } from "preact/hooks";
import { AppIcon, CommandPalette, type PaletteItem } from "@openclapper/design";
import { isDefaultFolder } from "@openclapper/model";
import type { FileRec } from "../api";
import { appDef, appSlate, fromHome, launch, offered } from "../apps/registry";

import { HOME, isHome } from "../place";
import { usePrefs } from "../prefs";
import { goTo } from "./placeMenu";
import { useProjects } from "../projects";
import * as store from "../files";
import { useFileArt } from "../fileArt";
import { kindOf } from "../fileKinds";
import * as ops from "../fileOps";
import { labelOf, ownNameOf, readerOf } from "../props";
import * as wm from "./wm";
import { placeRoot } from "../place";

const NONE: FileRec[] = [];
/** Results per group: the newest files first, so an empty query shows the recent ones. */
const LIMIT = 40;

/**
 * The desktop's search (⌘K, #426): every file of the place one is in, by name and
 * property values, with its picture and where it is (in a project the home's too, where Files shows them: #748); the
 * apps; the open windows; the other places. What matched is marked; a property that did is shown.
 */
export function Search({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const project = store.useRoot(placeRoot(projectId)), { list } = useProjects(), both_ = usePrefs().homeInFiles && !isHome(projectId);
  const home = store.useRoot("home");
  const windows = wm.useAllWindows(), desk = wm.useActiveDesk();
  const files = project.files ?? [];
  const homeFiles = (both_ && home.files) || NONE;
  const both = useMemo(() => [...files, ...homeFiles], [project.files, homeFiles]);
  const byId = useMemo(() => store.byId(both), [both]);
  const art = useFileArt(both, byId);

  const where = (f: FileRec, inHome: boolean) => {
    const path = store.pathOf(inHome ? homeFiles : files, f.container).map(labelOf);
    return `${kindOf(f.type).label} · ${[inHome || isHome(projectId) ? "Home" : "Project", ...path].join(" › ")}`;
  };
  const fileItem = (f: FileRec, inHome: boolean): PaletteItem => {
    const own = ownNameOf(f);
    return { id: `file-${f.id}`, group: "Files", label: labelOf(f), also: own ?? undefined, meta: where(f, inHome), values: inHome ? [] : readerOf(project.files).texts(f), art: art.icon(f, 24) };
  };
  const items: PaletteItem[] = useMemo(() => {
    const listed = (list: FileRec[]) => list.filter((f) => !f.internal_of && (!f.fixed || isDefaultFolder(f.fixed)) && !["preferences", "property", "naming"].includes(f.type)).sort((a, b) => Number(!!a.fixed) - Number(!!b.fixed) || (b.updated_at ?? b.created_at).localeCompare(a.updated_at ?? a.created_at));
    return [
      ...windows.filter((w) => w.desk === desk && !w.off).map((w): PaletteItem => { const d = appDef(w.app); return { id: `win-${w.id}`, group: "Open windows", label: w.title, meta: w.surface === wm.MAIN ? d?.name : `${d?.name} · ${wm.surfaceName(w.surface)}`, art: <AppIcon {...appSlate(w.app)} size={24} /> }; }),
      ...offered().map((a): PaletteItem => ({ id: `app-${a.id}`, group: "Apps", label: a.name, meta: fromHome(a.id) ? `From your Home · ${a.about}` : a.about, art: <AppIcon {...appSlate(a.id)} size={24} /> })),
      ...[...listed(files).map((f) => fileItem(f, false)), ...listed(homeFiles).map((f) => fileItem(f, true))],
      ...[{ id: HOME, name: "Home" }, ...(list ?? [])].filter((p) => p.id !== projectId).map((p): PaletteItem => ({ id: `place-${p.id}`, group: "Places", label: p.name, meta: p.id === HOME ? "Your own files" : "Project", icon: p.id === HOME ? "home" : "reel" })),
    ];
  }, [windows, desk, project.files, homeFiles, art, list, projectId]);

  const select = (id: string) => {
    onClose();
    if (id.startsWith("app-")) launch({ app: id.slice(4) });
    else if (id.startsWith("place-")) void goTo(id.slice(6));
    else if (id.startsWith("win-")) wm.focus(id.slice(4));
    else { const f = byId.get(id.slice(5)); if (f) ops.openFile(f, byId); }
  };
  return <div data-overlay><CommandPalette fixed large limit={LIMIT} items={items} placeholder="Search files, apps and windows" onClose={onClose} onSelect={select} /></div>;
}
