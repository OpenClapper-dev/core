// Where the nodes of the graph stand and which are folded: kept with the project, in its settings page Properties, so
// everyone in it sees the same picture. While the page is narrowed its graph is arranged for itself, for as long as that lasts.
import { useMemo, useState } from "preact/hooks";
import type { PropertyGraph } from "@openclapper/model";
import type { FileRec } from "../../../api";
import { changeBody } from "../../../files";
import { toastError } from "../../../hosts";
import { usePending } from "../../../saving";
import type { Places } from "./layout";

const NOTHING: PropertyGraph = { at: {}, folded: [] };

/** `narrowed`: what to, null when everything shows. */
export function usePlaces(files: readonly FileRec[] | null, narrowed: string | null) {
  const page = files?.find((f) => f.type === "settings" && f.body?.page === "properties");
  const [kept, change] = usePending((page?.body?.graph as PropertyGraph | undefined) ?? NOTHING);
  // Places this window knows and the project does not (yet): those of a narrowed graph, and the first layout for someone who may not save it.
  const key = narrowed ?? "", [here, setHere] = useState<{ key: string; at: Places }>({ key, at: {} }), mine = here.key === key ? here.at : NOTHING.at;
  const at = useMemo(() => (narrowed === null ? { ...mine, ...kept.at } : mine), [mine, kept, narrowed]);
  const folded = useMemo(() => new Set(kept.folded), [kept]);
  const save = async (fn: (g: PropertyGraph) => PropertyGraph, tell: boolean) => {
    if (!page) return;
    try { await change(fn, (graph) => changeBody(page, (body) => ({ ...body, graph }))); } catch (e) { if (tell) toastError(e); }
  };
  return {
    at, folded,
    /** `tell`: a person moved it, so a refusal is said. */
    put: (places: Places, tell = true) => { setHere({ key, at: { ...mine, ...places } }); if (narrowed === null) void save((g) => ({ ...g, at: { ...g.at, ...places } }), tell); },
    /** All of them afresh. */
    putAll: (places: Places) => { setHere({ key, at: narrowed === null ? {} : places }); if (narrowed === null) void save((g) => ({ ...g, at: { ...places } }), true); },
    fold: (type: string) => void save((g) => ({ ...g, folded: g.folded.includes(type) ? g.folded.filter((t) => t !== type) : [...g.folded, type] }), true),
  };
}
