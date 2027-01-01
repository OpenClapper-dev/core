/** The ways between the places (#748): the menu of the taskbar's place button, and a new project from it or the start screen. */
import { ApiError } from "../api";
import { launch } from "../apps/registry";
import { prompt, toast, toastError, type MenuEntry } from "../hosts";
import { HOME } from "../place";
import { switchProject } from "../project";
import { getProjects, placeName, refreshProjects, saveProject } from "../projects";

/** To another place, saying where one is now. */
export async function goTo(place: string): Promise<boolean> {
  const ok = await switchProject(place);
  if (ok) toast(place === HOME ? "Now in Home" : `Now working on ${placeName(place)}`);
  return ok;
}
/** Asks for a name, makes the project and goes there; one of this name that is there already is opened. */
export async function makeProject(): Promise<void> {
  const name = await prompt({ title: "New project", label: "Name", confirmLabel: "Create" });
  if (!name) return;
  try { await goTo((await saveProject(crypto.randomUUID(), name)).id); }
  catch (e) { if (e instanceof ApiError && e.status === 409 && typeof e.body.existing_id === "string") await goTo(e.body.existing_id); else toastError(e); }
}
export function placeMenu(at: string): MenuEntry[] {
  // What one reaches may have changed: the next time it opens, the menu has it.
  void refreshProjects();
  const projects = getProjects();
  return [
    { id: HOME, label: "Home", icon: "home", checked: at === HOME ? true : undefined, run: () => { if (at !== HOME) void goTo(HOME); } },
    { heading: "Projects" },
    ...projects.map((p): MenuEntry => ({ id: p.id, label: p.name, icon: "reel", checked: p.id === at ? true : undefined, run: () => { if (p.id !== at) void goTo(p.id); } })),
    ...(projects.length ? [] : [{ id: "none", label: "No project yet", disabled: true, run: () => {} } satisfies MenuEntry]),
    { separator: true },
    { id: "new", label: "New project…", icon: "plus", run: () => void makeProject() },
    { id: "all", label: "All projects…", icon: "settings", run: () => { launch({ app: "settings", state: { tab: "projects" } }); } },
  ];
}
