// What a window could not save because somebody else edits the file, or changed it while this window was cut off (#775,
// docs/features/sketch.md, "The lock, editing and watching"): the window shows what is stored, and this dialog holds what
// one had until it is saved as a copy or thrown away.
import { useState } from "preact/hooks";
import { Button, Dialog } from "@openclapper/design";
import { fileType, MAX_FILE_NAME } from "@openclapper/model";
import * as api from "./api";
import type { FileRec } from "./api";
import type { Unsaved } from "./editSession";
import { openFile } from "./fileOps";
import * as store from "./files";
import { queueDialog, toast, toastError } from "./hosts";
import { labelOf } from "./props";

const MINE = " (my changes)";

/** `by`: who edits it now, by name; `self`: that is another window of one's own; null: nobody, it was changed meanwhile. */
export function tellUnsaved(f: FileRec, what: readonly Unsaved[], by: string | null, self: boolean) {
  for (const u of what) queueDialog((close) => <UnsavedDialog f={store.getRoot(store.rootOf(f)).files?.find((x) => x.id === u.id) ?? f} u={u} by={by} self={self} close={close} />);
}

function UnsavedDialog({ f, u, by, self, close }: { f: FileRec; u: Unsaved; by: string | null; self: boolean; close: () => void }) {
  const root = store.rootOf(f), [files] = useState(() => store.byId(store.getRoot(root).files ?? [])), [busy, setBusy] = useState(false);
  const why = self ? "You are editing it in another window now." : by !== null ? `${by} is editing it now.` : "It was changed elsewhere while this window was cut off.", name = labelOf(f);
  // A shot is saved as the list of its content: what changed of that is quicker said than copied.
  const listed = f.type === "shot", ids = (c: Unsaved["saved"]) => (c?.refs ?? []).map((r) => r.to), had = ids(u.saved), have = ids(u.change);
  const names = (x: string[]) => x.map((id) => { const at = files.get(id); return at ? `“${labelOf(at)}”` : "a file"; }).join(", ");
  const added = have.filter((id) => !had.includes(id)), gone = had.filter((id) => !have.includes(id));
  const copy = async () => {
    setBusy(true);
    try {
      const inside = f.internal_of ? files.get(f.internal_of) ?? null : null, own = { body: u.change.body as Record<string, unknown>, refs: u.change.refs };
      // A progression lives in a shot only, and its own is somebody else's now: it gets a new one around it.
      const shot = fileType(f.type)?.insideOf && inside ? inside : null, as = shot ?? f, id = crypto.randomUUID();
      const made = await store.create(root, as.type, { name: `${as.name.slice(0, MAX_FILE_NAME - MINE.length)}${MINE}`, container: (inside ?? f).container, ...(shot ? { refs: [{ kind: "content", to: id }] } : own) });
      if (shot) { await api.createFile(root, id, { type: f.type, name: f.name, internal_of: made.id, ...own }); await store.loadRoot(root); }
      close();
      toast(`Saved as “${made.name}”`, { tone: "success", action: { label: "Open", onClick: () => openFile(made, store.byId(store.getRoot(root).files ?? [])) } });
    } catch (e) { toastError(e); setBusy(false); }
  };
  return (
    <Dialog fixed title="Your last changes were not saved" onClose={listed ? close : undefined}
      footer={listed ? <Button variant="primary" onClick={close}>Close</Button> : <><Button disabled={busy} onClick={close}>Discard them</Button><Button variant="primary" icon="copy" loading={busy} disabled={busy} onClick={() => void copy()}>Save as a copy</Button></>}>
      <p>What you changed last in “{name}” could not be saved. {why} The window shows what is stored.</p>
      {listed && <p>{[added.length && `You had added ${names(added)}.`, gone.length && `You had taken out ${names(gone)}.`, !added.length && !gone.length && "You had changed the order of its content."].filter(Boolean).join(" ")}</p>}
    </Dialog>
  );
}
