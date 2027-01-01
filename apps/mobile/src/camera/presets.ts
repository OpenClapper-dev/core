import { useMemo } from "react";
import type { PresetBody } from "@openclapper/model";
import type { FileRec } from "../api";
import { homeFiles } from "../media/homeFiles";
import { useProjectFiles } from "../media/library";
import { isHome } from "../place";
import { usePlace } from "../projects";
import { onSync } from "../sync";

/**
 * The optics presets the camera offers (#748): those of the project one is in and one's own, which are there in every
 * place. A photo taken in a project with one of one's own carries its optics, and the server puts a copy of the preset
 * into the project, once, so that the frame means something to everybody there.
 */
const own = homeFiles("preset", (f) => !!f.body && !f.deleted_at);
onSync(own.load);

export interface Offered { id: string; name: string; body: PresetBody }
const offered = (files: readonly FileRec[]): Offered[] => files.filter((f) => f.type === "preset" && f.body && !f.deleted_at).map((f) => ({ id: f.id, name: f.name, body: f.body as unknown as PresetBody })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
export function useCameraPresets(): { project: Offered[]; own: Offered[]; bodies: Map<string, PresetBody>; names: Map<string, string> } {
  const home = isHome(usePlace()?.id), files = useProjectFiles(), mine = own.use();
  return useMemo(() => {
    const project = home ? [] : offered(files), yours = offered(mine), all = [...yours, ...project];
    return { project, own: yours, bodies: new Map(all.map((p) => [p.id, p.body])), names: new Map(all.map((p) => [p.id, p.name])) };
  }, [home, files, mine]);
}
