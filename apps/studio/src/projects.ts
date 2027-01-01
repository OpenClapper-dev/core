import { useEffect, useState } from "preact/hooks";
import { switchExtension } from "@openclapper/model";
import { HOME } from "./place";
import { saveInOrder, saveUnderWay } from "./saving";
import { deleteProject, fetchProjects, putProject, type Project, deleteProjectPicture, putProjectPicture } from "./api";

/**
 * The projects the signed-in person can reach: one list for the picker, the taskbar's switcher and
 * the Project app, so a rename in one shows in all.
 */
export interface ProjectsState { list: Project[] | null; error: string | null }

let state: ProjectsState = { list: null, error: null };
const listeners = new Set<(s: ProjectsState) => void>();
function put(s: ProjectsState) { state = s; for (const cb of listeners) cb(s); }

export const getProjects = () => state.list ?? [];
/** How watchers in a place see a file change while somebody edits it: in a project as it is set there, at home at once. */
export const liveOf = (place: string): Project["live"] | undefined => (place === HOME ? "realtime" : getProjects().find((p) => p.id === place)?.live);
/** The same as state. */
export function useLive(place: string): Project["live"] | undefined { useProjects(); return liveOf(place); }
/** What a place is called. */
export const placeName = (place: string): string => (place === HOME ? "Home" : getProjects().find((p) => p.id === place)?.name ?? "Project");
/** The same as state. */
export function usePlaceName(place: string): string { useProjects(); return placeName(place); }

export async function loadProjects(): Promise<void> {
  try { put({ list: await fetchProjects(), error: null }); } catch (e) { put({ list: state.list, error: (e as Error).message }); }
}
/**
 * Reads the list again while the Studio is open (it is looked at again, the place menu opens): what one reaches changes
 * without one's doing. Answers the projects that came, none when the list was not read before.
 */
export async function refreshProjects(): Promise<Project[]> {
  const had = state.list;
  if (!had) return [];
  await loadProjects();
  return getProjects().filter((p) => !had.some((x) => x.id === p.id));
}
/** Forget the list (another account signed in). */
export const clearProjects = () => put({ list: null, error: null });

const byName = (a: Project, b: Project) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });

type Change = Omit<Parameters<typeof putProject>[1], "name"> & { name?: string };
/** Saves a change of a project after the ones before it; the server's answer replaces it in the list, unless a newer change is on its way. */
async function save(id: string, change: Change): Promise<Project> {
  const line = `project:${id}`;
  const next = await saveInOrder(line, change, (c) => putProject(id, { ...c, name: c.name ?? getProjects().find((x) => x.id === id)?.name ?? "" }));
  if (!saveUnderWay(line)) put({ list: [...getProjects().filter((x) => x.id !== next.id), next].sort(byName), error: null });
  return next;
}

/** Make or rename a project. A name taken in the workspace is the server's 409, passed on as it is. */
export const saveProject = (id: string, name: string, workspaceId?: string): Promise<Project> => save(id, workspaceId ? { name, workspace_id: workspaceId } : { name });

/** How watchers of the project's sketches see them change. */
export async function setLive(p: Project, live: Project["live"]): Promise<void> {
  await save(p.id, { live });
}

/** The master timeline: the order of the project's timelines. Shown at once; the server's answer replaces it. */
export async function setMaster(p: Project, master: string[]): Promise<void> {
  put({ list: (getProjects() ?? []).map((x) => (x.id === p.id ? { ...x, master } : x)), error: null });
  await save(p.id, { master });
}

/** Switches an extension on or off for the project, with what it needs or what needs it (docs/rewrite/08-extensions.md). */
export async function setExtension(p: Project, id: string, on: boolean): Promise<void> {
  await save(p.id, { extensions: switchExtension(p.extensions ?? [], id, on) });
}

/** What the project is about (#426). */
export async function setDescription(p: Project, description: string): Promise<void> {
  await save(p.id, { description });
}

/**
 * The project's picture (#426): scaled down in the browser to fit 2000 × 2000 (the server takes at most 4 MP and
 * 5 MB), as a JPEG; null removes it.
 */
export async function setPicture(p: Project, file: File | null): Promise<void> {
  let next: Project;
  if (!file) next = await deleteProjectPicture(p.id);
  else {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const c = new OffscreenCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k));
    const g = c.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    next = await putProjectPicture(p.id, await c.convertToBlob({ type: "image/jpeg", quality: 0.88 }));
  }
  put({ list: [...getProjects().filter((x) => x.id !== next.id), next].sort(byName), error: null });
}

export async function removeProject(id: string): Promise<void> {
  await deleteProject(id);
  put({ list: getProjects().filter((x) => x.id !== id), error: null });
}

export function useProjects(): ProjectsState {
  const [s, set] = useState(state);
  useEffect(() => { listeners.add(set); set(state); return () => { listeners.delete(set); }; }, []);
  return s;
}
