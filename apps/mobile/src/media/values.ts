import { useMemo } from "react";
import { definitionsAmong, propertyReader, shownAsAmong, type PropertyReader } from "@openclapper/model";
import { ApiError, canCall, isRejection, putValues, type FileRec } from "../api";
import { log } from "../log";
import { persisted } from "../store";
import { onSync } from "../sync";
import { toast } from "../ui";
import { storedValues, takeValues, useProjectFiles } from "./library";
import { onUploaded, queue } from "./queue";

/**
 * Property values set on the phone (docs/features/properties.md): shown at once and kept on the phone
 * until the server has them, so an edit made offline is not lost. A photo still in the queue gets its
 * values once the server knows it. A value the server refuses (the property changed meanwhile) is
 * dropped with a message; the photo shows the server's values again.
 */
const pending = persisted<Record<string, Record<string, unknown>>>("pendingValues.v1", {});

/** Stored values with what waits on top. */
function over(stored: Record<string, unknown> | undefined, waiting: Record<string, unknown> | undefined): Record<string, unknown> {
  const merged = { ...stored, ...waiting };
  for (const [k, v] of Object.entries(merged)) if (v === null) delete merged[k];
  return merged;
}
/** A file's stored values as the phone shows them, to edit them. */
export function useValues(id: string): Record<string, unknown> {
  const p = pending.use();
  return over(storedValues(id), p[id]);
}

const readers = new WeakMap<readonly FileRec[], { pending: unknown; read: PropertyReader }>();
function readerFor(files: readonly FileRec[], p: Record<string, Record<string, unknown>>): PropertyReader {
  const had = readers.get(files);
  if (had?.pending === p) return had.read;
  const read = propertyReader(definitionsAmong(files), files.map((f) => (p[f.id] ? { ...f, values: over(f.values, p[f.id]) } : f)), shownAsAmong(files));
  readers.set(files, { pending: p, read });
  return read;
}
/**
 * Reads the property values of the project's files, composed ones too, with the changes that wait to be sent (so an ID
 * follows an edit made offline): everything that shows, finds or orders by a value asks it. One until something changed.
 */
export function usePropertyReader(): PropertyReader {
  const files = useProjectFiles(), p = pending.use();
  return readerFor(files, p);
}

/** What the phone calls files (docs/features/properties.md, "Shown as"). A file is asked for by its record or by what Media keeps of it. */
export interface FileNames {
  /** The label: what every list, tile, row and title shows, never `f.name`. The name is for the name field and sorting by name. */
  label(f: { id: string; name: string }): string;
  /** The name where the label is something else, to show beside it. */
  own(f: { id: string; name: string }): string | null;
  /** What it is ordered by in a list by name: its name, a scene by its number. */
  order(f: { id: string; name: string }): string;
  /** A second line: that name before the facts; undefined with neither. */
  line(f: { id: string; name: string }, facts?: string | null): string | undefined;
}
export function useNames(): FileNames {
  const read = usePropertyReader();
  return useMemo(() => {
    // The reader looks the file up by its id; one it does not know is called by its name.
    const asked = (f: { id: string; name: string }) => ({ type: "", created_at: "", ...f });
    const own = (f: { id: string; name: string }) => read.ownName(asked(f));
    return { label: (f) => read.label(asked(f)), own, order: (f) => read.nameOrder(asked(f)), line: (f, facts) => [own(f), facts].filter(Boolean).join(" · ") || undefined };
  }, [read]);
}

export function setValue(fileId: string, defId: string, value: unknown) {
  pending.set((p) => ({ ...p, [fileId]: { ...p[fileId], [defId]: value } }));
  void flushValues();
}

let running: Promise<void> | null = null;
export function flushValues(): Promise<void> {
  if (running) return running;
  running = (async () => {
    if (!canCall()) return;
    for (const [fileId, change] of Object.entries(pending.get())) {
      // Not on the server yet: it waits for the photo's first upload step.
      if (queue.get().some((q) => q.id === fileId && q.step === "meta")) continue;
      try {
        takeValues(fileId, await putValues(fileId, change));
        // What was changed again while this was on its way stays for the next run.
        pending.set((p) => {
          const left = Object.fromEntries(Object.entries(p[fileId] ?? {}).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(change[k])));
          const { [fileId]: _sent, ...rest } = p;
          return Object.keys(left).length ? { ...rest, [fileId]: left } : rest;
        });
      } catch (e) {
        if (!isRejection(e)) { log("warn", "values wait", { fileId, error: e }); return; }
        log("warn", "values refused", { fileId, error: e });
        toast(`A property was not saved: ${e instanceof ApiError ? e.message : String(e)}`, "danger");
        pending.set((p) => { const { [fileId]: _gone, ...rest } = p; return rest; });
      }
    }
  })().finally(() => { running = null; });
  return running;
}
onSync(flushValues);
// A photo that has just reached the server can take the values set while it waited.
onUploaded(() => void flushValues());
