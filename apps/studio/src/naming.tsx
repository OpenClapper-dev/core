import type { RefObject } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { NameEdit, useNameClick } from "@openclapper/design";
import type { FileRec, Root } from "./api";
import { kindOf, opensWhen } from "./fileKinds";
import * as ops from "./fileOps";
import { toastError } from "./hosts";

/**
 * Naming files where they are shown (#587, docs/design.md "Naming"): one per view that lists files (Files, a start
 * screen, the desktop). A new file is made at once with its pattern's name and that name opens for editing; Rename
 * opens the same editor. A file the view does not show as a row, card or icon (a map's pins, lanes without one
 * for it) is named in a dialog instead. `pane` holds the view's items, `open` opens a new sketch once Enter named it and a new shot list at once, `save` is for
 * a view that renames under an edit lock.
 */
export function useNaming(pane: RefObject<HTMLElement>, files: ReadonlyMap<string, FileRec>, open: (f: FileRec) => void, save: (f: FileRec, name: string) => Promise<unknown> = ops.rename) {
  const [at, setAt] = useState<{ id: string; made: boolean } | null>(null);
  /** Named with a key just now: sorted into its new place, it is brought back into sight. */
  const placed = useRef<string | null>(null);
  const rename = (f: FileRec) => {
    // A fixed folder keeps its name: its entry in the menus says so, the key does nothing.
    if (f.fixed) return;
    setAt({ id: f.id, made: false });
  };
  useEffect(() => {
    if (!at) {
      if (placed.current) pane.current?.querySelector(`[data-file-id="${placed.current}"]`)?.scrollIntoView({ block: "nearest" });
      placed.current = null;
      return;
    }
    if (pane.current?.querySelector(".oc-nameedit")) return;
    const f = files.get(at.id);
    setAt(null);
    if (f) void ops.renameFile(f, save).then((named) => { if (named && at.made && opensWhen(f.type) === "named") open(f); });
  }, [at]);
  const click = useNameClick((id) => { const f = files.get(id); if (f && !f.fixed) rename(f); });
  return {
    /** The file being named: the view keeps it in its list whatever is searched or filtered. */
    id: at?.id ?? null,
    rename,
    /** Makes a file (without a container: in its type's default folder) and opens its name, or the file itself where its type opens once made; the view selects what it answers. */
    make: async (root: Root, type: string, container?: string | null): Promise<FileRec | null> => {
      const f = await ops.newFile(root, type, container);
      if (f && opensWhen(type) === "made") open(f);
      else if (f) setAt({ id: f.id, made: true });
      return f;
    },
    /** A click on an item, before it is selected: on the name of the only selected one, it starts a rename after a pause. */
    click,
    /** The editor in place of this file's name, while it is the one being named. */
    edit: (f: FileRec) => (at?.id !== f.id ? undefined : (
      <NameEdit name={f.name} aria-label={`Name of the ${kindOf(f.type).label.toLowerCase()}`} check={ops.nameCheck} onSave={(to) => save(f, to)} onLost={toastError}
        onDone={(by) => {
          if (by !== "leave") placed.current = f.id;
          setAt((x) => (x?.id === f.id ? null : x));
          if (by === "enter" && at.made && opensWhen(f.type) === "named") open(f);
        }} />
    )),
  };
}
