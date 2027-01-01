import { randomUUID } from "expo-crypto";
import { useMemo } from "react";
import { ApiError, canCall, isRejection, listProjects, putProject } from "./api";
import type { Where } from "./apps/registry";
import { openTo, useFeatures } from "./features";
import { log } from "./log";
import { HOME, isHome } from "./place";
import { persisted } from "./store";

/**
 * The places this phone knows, and the one it works in: the account's Home (#748), which is always there, and the
 * projects. A project made on the phone works at once, also offline or without an account; it is created on the server at
 * the next sync. When the name is taken there, the phone takes the existing project instead and tells its listeners (the
 * upload queue repoints its photos).
 */
/** `extensions`: those the project has switched on (docs/rewrite/08-extensions.md), `role`: what one may do in it, as last read from the server. `refused`: why the server did not make it. */
export interface ProjectEntry { id: string; name: string; synced: boolean; extensions?: string[]; role?: string; refused?: string }
/** Home as a place among the projects; it is in no list the server answers with. */
export const HOME_ENTRY: ProjectEntry = { id: HOME, name: "Home", synced: true };

export const projects = persisted<ProjectEntry[]>("projects.v2", [], Array.isArray);
/** The place one works in: a project's id, `HOME`, or null while none is chosen. */
export const activePlace = persisted<string | null>("activeProject.v2", null);

const entry = (id: string | null, list: readonly ProjectEntry[]) => (isHome(id) ? HOME_ENTRY : list.find((p) => p.id === id) ?? null);
export const currentPlace = (): ProjectEntry | null => entry(activePlace.get(), projects.get());
export function usePlace(): ProjectEntry | null {
  const list = projects.use();
  return entry(activePlace.use(), list);
}

const NONE: readonly string[] = [];
/** What is offered where one is: `on`, the extensions of the place, `own`, those of the account, whose apps are there in every place. */
export function useWhere(): Where {
  const p = usePlace(), features = useFeatures();
  const key = `${p?.id ?? ""}|${(p?.extensions ?? NONE).join()}|${features?.join() ?? "?"}`;
  return useMemo(() => {
    const open = features && openTo(features), has = p?.extensions ?? NONE;
    return { place: p?.id ?? null, on: isHome(p?.id) ? open ?? NONE : open ? has.filter((e) => open.includes(e)) : has, own: open ?? has };
  }, [key]);
}
/** The extensions on in the place one is in; none without one. */
export const useExtensionsOn = (): readonly string[] => useWhere().on;

const remapListeners = new Set<(from: string, to: string) => void>();
/** Called when a project made on the phone turned out to exist on the server under another id. */
export function onProjectRemap(cb: (from: string, to: string) => void): () => void {
  remapListeners.add(cb);
  return () => { remapListeners.delete(cb); };
}

/** A new project, made the active one. */
export function createProject(name: string): ProjectEntry {
  const p: ProjectEntry = { id: randomUUID(), name: name.trim() || "New project", synced: false };
  projects.set((l) => [...l, p]);
  activePlace.set(p.id);
  void syncProjects();
  return p;
}

let running: Promise<void> | null = null;

/** Creates what was made on the phone, then takes the server's list (keeping what is still to be created). */
export function syncProjects(): Promise<void> {
  if (running) return running;
  running = (async () => {
    if (!canCall()) return;
    try {
      for (const p of projects.get().filter((x) => !x.synced)) {
        try {
          await putProject(p.id, p.name);
        } catch (e) {
          const existing = e instanceof ApiError && e.status === 409 ? (e.body as { existing_id?: string } | null)?.existing_id : undefined;
          if (!existing) {
            if (!isRejection(e)) throw e;
            // Its photos wait for it here; the other projects go on.
            log("warn", "project not made", { project: p.id, error: e });
            projects.set((l) => l.map((x) => (x.id === p.id ? { ...x, refused: (e as Error).message } : x)));
            continue;
          }
          log("info", "project name taken, using the existing one", { from: p.id, to: existing });
          projects.set((l) => l.filter((x) => x.id !== p.id));
          if (activePlace.get() === p.id) activePlace.set(existing);
          for (const cb of remapListeners) cb(p.id, existing);
        }
        projects.set((l) => l.map((x) => (x.id === p.id ? { ...x, synced: true, refused: undefined } : x)));
      }
      const server = await listProjects();
      projects.set((l) => [...server.map((s) => ({ id: s.id, name: s.name, synced: true, extensions: s.extensions ?? [], ...(s.role ? { role: s.role } : {}) })), ...l.filter((x) => !x.synced && !server.some((s) => s.id === x.id))]
        .sort((a, b) => a.name.localeCompare(b.name)));
      // The project was deleted, or one does not reach it any more: none is active, the apps that need a place ask.
      const active = activePlace.get();
      if (active && !entry(active, projects.get())) activePlace.set(null);
    } catch (e) { log("warn", "project sync failed", e); }
  })().finally(() => { running = null; });
  return running;
}
