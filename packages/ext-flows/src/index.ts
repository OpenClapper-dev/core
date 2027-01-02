/**
 * The Flows extension (docs/rewrite/08-extensions.md, docs/features/flows.md): timed programmes that drive what the
 * Hardware extension's devices expose, today's light sequences grown to cameras. A flow is a file of a project,
 * edited by one person at a time; it plays from the Studio through the proxy phone or on the phone itself.
 */
import { registerDefaultFolder, registerExtension, registerFileType, registersHere, type ExtensionDef, type FileType, type Ref, type RunModule } from "@openclapper/model";
import { EFFECTS, modelOf } from "@openclapper/ext-hardware";
import { FLOW_MAX_MS, parseFlowMarkers, parseFlowTracks, type Flow, locksFromV2 } from "./flow.ts";
import { parseFlowGroups } from "./groups.ts";
import { flowRefsError } from "./placed.ts";
import { stagesError, stagesFromV1 } from "./stage.ts";

/** The module itself, where Metro runs it (registry.ts of the model). */
declare const module: RunModule | undefined;
registersHere(typeof module === "undefined" ? undefined : module);

export const FLOWS: ExtensionDef = {
  id: "flows",
  name: "Flows",
  about: "Timed programmes for lights and cameras, played from the Studio or the phone",
  needs: ["hardware"], feature: "flows-hardware", apps: ["flows"],
  brings: ["File type: flow", "Apps: Flows in the Studio, on the phone and tablet"],
};
registerExtension(FLOWS);

/** A flow's body: its length, whether it loops, its tracks, markers, stages and groups. The name is the file's. */
export type FlowBody = Omit<Flow, "id" | "name" | "updatedAt">;

const EFFECT_IDS = new Set<string>(EFFECTS.map((e) => e.id));
const isKind = (id: string) => { const m = modelOf(id); return m?.type === "light" || m?.type === "camera"; };

/** Null when a flow's body is valid. */
export function flowError(b: Record<string, unknown>, refs: readonly Ref[] = []): string | null {
  for (const k of Object.keys(b)) if (!["durationMs", "loop", "tracks", "markers", "stages", "groups"].includes(k)) return `a flow has no "${k}"`;
  if (typeof b.durationMs !== "number" || !Number.isInteger(b.durationMs) || b.durationMs < 1000 || b.durationMs > FLOW_MAX_MS) return `durationMs is 1000 to ${FLOW_MAX_MS}`;
  if (typeof b.loop !== "boolean") return "loop is true or false";
  const t = parseFlowTracks(b.tracks, b.durationMs, isKind, (id) => EFFECT_IDS.has(id));
  if ("error" in t) return t.error;
  if (new Set(t.tracks.map((x) => x.id)).size !== t.tracks.length) return "each track has its own id";
  const m = parseFlowMarkers(b.markers, b.durationMs, new Set(t.tracks.map((x) => x.id)));
  if ("error" in m) return m.error;
  const g = parseFlowGroups(b.groups, t.tracks);
  if ("error" in g) return g.error;
  return (b.stages === undefined ? null : stagesError(b.stages, t.tracks)) ?? flowRefsError(b as unknown as FlowBody, refs);
}

export const emptyFlow = (): FlowBody => ({ durationMs: 30_000, loop: false, tracks: [], markers: [] });

/**
 * A flow: a file of a project, lockable like a timeline (one editor, the others watch).
 * Version 2 (#426): the one optional `stage` became a list of `stages` (stagesFromV1).
 * Version 3 (#426): the light's locks became a hierarchy (locksFromV2).
 */
export const FLOW: FileType = {
  type: "flow", extension: "flows", label: "Flow", plural: "Flows", roots: ["project"], version: 3, lockable: true,
  empty: () => emptyFlow() as unknown as Record<string, unknown>,
  check: flowError,
  refs: ["placed"], refTargets: { placed: ["composition"] },
  upgrade: (body, from) => { let b = body; if (from < 2) b = stagesFromV1(b); if (from < 3) b = locksFromV2(b); return b; },
  // A copy whose stages' underlay photos and compositions were copied along shows the copies, and their tracks come from them.
  remap: (body, ids) => {
    const b = body as unknown as FlowBody, to = (id: string) => ids.get(id) ?? id;
    return {
      ...body, tracks: b.tracks.map((t) => (t.from ? { ...t, from: { ...t.from, composition: to(t.from.composition) } } : t)),
      ...(b.stages ? { stages: b.stages.map((s) => ({ ...s, ...(s.underlay ? { underlay: { ...s.underlay, photo: to(s.underlay.photo) } } : {}), objects: s.objects.map((o) => (o.kind === "file" && o.file ? { ...o, file: to(o.file) } : o)) })) } : {}),
    };
  },
  // A composition that is gone for good keeps its place, which says so; what was programmed for it goes with it.
  forget: (body, gone) => {
    const b = body as unknown as FlowBody;
    return { ...body, tracks: b.tracks.filter((t) => !t.from || !gone.has(t.from.composition)), ...(b.stages ? { stages: b.stages.map((s) => ({ ...s, objects: s.objects.map((o) => (o.kind === "file" && o.file && gone.has(o.file.toLowerCase()) ? { ...o, file: null } : o)) })) } : {}) };
  },
};

/**
 * A flow's body as this code reads it, from a file saved at `version` (absent: the current one). The server upgrades
 * a stored body only when it is saved again, so a client reading an older one brings it up to date as the server would.
 */
export function flowBodyOf(body: unknown, version?: number): FlowBody {
  const b = { ...emptyFlow(), ...(body as Partial<FlowBody> | undefined) } as unknown as Record<string, unknown>;
  return (version !== undefined && version < FLOW.version ? FLOW.upgrade!(b, version) : b) as unknown as FlowBody;
}
registerFileType(FLOW);
registerDefaultFolder(FLOW.type, FLOWS.id);

export * from "./flow.ts";
export * from "./drive.ts";
export * from "./player.ts";
export * from "./protocol.ts";
export * from "./edit.ts";
export * from "./batch.ts";
export * from "./look.ts";
export * from "./stage.ts";
export * from "./lights.ts";
export * from "./placed.ts";
export * from "./groups.ts";
