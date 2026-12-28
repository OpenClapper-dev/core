import { AppState } from "react-native";
import { flowBodyOf, flowRefs, revisionOf, type FlowBody } from "@openclapper/ext-flows";
import type { FileRec } from "../../api";
import { libraryFile, useProjectFiles } from "../../media/library";
import { change, make, mine, onCopied, outbox } from "../../outbox/outbox";

/**
 * The project's flows on this device (docs/features/flows.md, "On the device"; #426): files of the phone's library, kept
 * with their bodies, so a flow opens, changes and plays without a connection, as on set. An edit goes into the outbox as
 * the whole flow: under the edit lock while the editor holds it, else as a save of the version it started from. When the
 * server's flow changed meanwhile (the Studio edited it), or it is gone, it is saved as a copy beside it.
 */
export interface LocalFlow { id: string; projectId: string; name: string; body: FlowBody; /** The server's version; null: not on the server yet. */ updatedAt: string | null }

const read = new WeakMap<FileRec, LocalFlow>();
const flowOf = (f: FileRec): LocalFlow => {
  let x = read.get(f);
  if (!x) read.set(f, (x = { id: f.id, projectId: f.project_id!, name: f.name, body: flowBodyOf(f.body, f.body_version), updatedAt: f.unsent ? null : revisionOf(f) }));
  return x;
};
/** The active project's flows as this device has them, its own changes in them, by name. */
export function useFlows(projectId: string | undefined): LocalFlow[] {
  return useProjectFiles().filter((f) => f.type === "flow" && f.project_id === projectId).map(flowOf).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}
/** What of a flow is not on the server yet, with the server's words when it refused it; null: nothing. */
export function useUnsent(id: string): { error?: string } | null {
  const own = mine(outbox.use()).filter((o) => o.id === id);
  return own.length ? { error: own.find((o) => o.error)?.error } : null;
}

// A drag changes a flow many times a second, and each change lies over every list of files: the outbox gets them in steps.
const STEP_MS = 300, SEND_MS = 800;
let latest: { id: string; name: string; body: FlowBody; holder?: string } | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
/** Puts the last edit into the outbox now. */
export function keepNow() {
  if (timer) clearTimeout(timer);
  timer = null;
  const l = latest, f = l && libraryFile(l.id);
  latest = null;
  if (l && f) change(f, { name: l.name, doc: { body: l.body as unknown as Record<string, unknown>, refs: flowRefs(l.body) } }, { after: SEND_MS, holder: l.holder });
}
AppState.addEventListener("change", (s) => { if (s !== "active") keepNow(); });
onCopied((id, copy) => { if (latest?.id === id) latest = { ...latest, id: copy, holder: undefined }; });
/** A change to a flow; `holder`: the editor holds the edit lock. */
export function saveFlow(f: { id: string; name: string; body: FlowBody }, holder?: string) {
  if (latest && latest.id !== f.id) keepNow();
  latest = { id: f.id, name: f.name, body: f.body, holder };
  timer ??= setTimeout(keepNow, STEP_MS);
}

/** A new flow, made here (also offline). */
export const newFlow = (projectId: string, count: number): string => make({ project_id: projectId }, "flow", { name: `Flow ${count + 1}`, body: flowBodyOf({}) as unknown as Record<string, unknown> }).id;
