import { useSyncExternalStore } from "react";
import { isHome } from "../place";
import { usePlace, type ProjectEntry } from "../projects";
import { Sheet, SheetList, type IconName } from "../ui";
import { NewProjectSheet, ProjectList } from "./Gates";

/**
 * The way to another place from wherever one is (#748): the place's name in a header and on the camera opens the list of
 * places over the app, which stays as it is. One sheet for the whole app, drawn by the shell.
 */
let open: "list" | "new" | null = null;
const listeners = new Set<() => void>();
const set = (v: typeof open) => { open = v; for (const cb of listeners) cb(); };
export const openPlaces = () => set("list");

export const placeIcon = (p: Pick<ProjectEntry, "id"> | null): IconName => (isHome(p?.id) ? "home" : "reel");
/** The place as a header shows it. */
export function usePlaceHead(): { icon: IconName; label: string; onPress: () => void } {
  const p = usePlace();
  return { icon: placeIcon(p), label: p?.name ?? "No place chosen", onPress: openPlaces };
}

export function PlacesHost() {
  const now = useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => open);
  return (
    <>
      <Sheet visible={now === "list"} title="Where to?" onClose={() => set(null)}>
        <SheetList><ProjectList onPicked={() => set(null)} onNew={() => set("new")} /></SheetList>
      </Sheet>
      <NewProjectSheet visible={now === "new"} onClose={() => set(null)} />
    </>
  );
}
