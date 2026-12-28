import { useMemo } from "react";
import { definitionsAmong, propertyReader, shownAsAmong, type PropertyReader } from "@openclapper/model";
import type { FileRec } from "../api";
import { edit, useLibraryMap, useProjectFiles } from "./library";

/**
 * Property values on the phone (docs/features/properties.md): read from the files as they are shown, so a value set here
 * counts everywhere at once, also before the server has it (the outbox sends it). A value the server refuses (the
 * property changed meanwhile) stays here and is listed under Settings › Changes.
 */
export const useValues = (id: string): Record<string, unknown> => useLibraryMap().get(id)?.values ?? {};
export const setValue = (fileId: string, defId: string, value: unknown) => edit(fileId, { [`value:${defId}`]: value });

const readers = new WeakMap<readonly FileRec[], PropertyReader>();
/** Reads the property values of the project's files, composed ones too: everything that shows, finds or orders by a value asks it. One until something changed. */
export function usePropertyReader(): PropertyReader {
  const files = useProjectFiles();
  let read = readers.get(files);
  if (!read) readers.set(files, (read = propertyReader(definitionsAmong(files), files, shownAsAmong(files))));
  return read;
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
