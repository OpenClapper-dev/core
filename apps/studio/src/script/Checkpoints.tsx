// The checkpoints of a script: a list to look at one, go back to one, name and delete them.
import { useEffect, useState } from "preact/hooks";
import { Badge, Button, cx, EmptyState, NameEdit, Spinner } from "@openclapper/design";
import { MAX_FILE_NAME, showMoment } from "@openclapper/model";
import * as api from "../api";
import type { Checkpoint, FileRec } from "../api";
import { confirm, contextMenu, toastError } from "../hosts";
import { keyFor } from "../shortcuts";

/** What a checkpoint is called: its name, else when it was set. */
export const checkpointLabel = (c: Checkpoint) => c.name || showMoment(c.created_at);

/** A script's checkpoints, read again with every save someone else makes and after what this window does. */
export function useCheckpoints(f: FileRec, editing: boolean) {
  const [list, setList] = useState<Checkpoint[] | null>(null);
  const load = () => api.fetchCheckpoints(f.id).then(setList).catch(toastError);
  // The window that edits knows what it did itself; its own saves change no checkpoint.
  useEffect(() => { void load(); }, [f.id, editing, editing ? null : f]);
  return { list, load };
}

export function Checkpoints({ f, list, load, editing, looking, naming, onNaming, onLook, onBack, onSet, onBreak, onUndo, who }: {
  f: FileRec; list: Checkpoint[] | null; load: () => Promise<unknown>; editing: boolean; looking: string | null;
  /** The checkpoint being named. */
  naming: string | null; onNaming: (id: string | null) => void;
  onLook: (c: Checkpoint | null) => void; onBack: (c: Checkpoint) => void; onSet: () => void;
  /** Opens the review of what a checkpoint would change in the project. */
  /** Absent at home: a script is broken down in a project. */
  onBreak?: (c: Checkpoint) => void;
  /** Takes the last breakdown back. */
  onUndo: () => void; who: (id: string | null) => string;
}) {
  const remove = async (c: Checkpoint) => {
    if (!(await confirm({ title: `Delete “${checkpointLabel(c)}”?`, message: "The script stays as it is. This checkpoint is gone for good.", confirmLabel: "Delete", danger: true }))) return;
    try { await api.deleteCheckpoint(f.id, c.id); if (looking === c.id) onLook(null); } catch (e) { toastError(e); }
    await load();
  };
  if (!list) return <div className="st-center"><Spinner /></div>;
  if (!list.length) return <EmptyState icon="flag" title="No checkpoints yet" action={editing ? <Button size="sm" variant="primary" icon="flag" onClick={onSet}>Set a checkpoint</Button> : undefined}>A checkpoint keeps the script as it is now, to go back to, and to break down.</EmptyState>;
  const menu = (c: Checkpoint, e: MouseEvent) => contextMenu(e, [
    onBreak && { id: "break", label: "Break down…", icon: "files", run: () => onBreak(c) },
    c.last && { id: "undo", label: "Undo its breakdown…", icon: "undo", run: onUndo },
    { separator: true },
    { id: "look", label: "Look at it", icon: "eye", run: () => onLook(c) },
    { id: "back", label: "Roll back to it", icon: "history", disabled: !editing, run: () => onBack(c) },
    { id: "name", label: "Rename", icon: "edit", run: () => onNaming(c.id) },
    { separator: true },
    { id: "delete", label: c.last ? "Delete (broken down last, so it stays)" : "Delete", icon: "trash", danger: true, disabled: c.last, run: () => void remove(c) },
  ]);
  return (
    <ul className="sc-points">
      {list.map((c, n) => (
        <li key={c.id} className={cx("sc-point", looking === c.id && "is-current")} tabIndex={0} role="button" aria-current={looking === c.id ? "true" : undefined} title={looking === c.id ? undefined : "Look at it"}
          onClick={() => { if (naming !== c.id) onLook(looking === c.id ? null : c); }} onContextMenu={(e) => menu(c, e)}
          onKeyDown={(e) => { if (e.target !== e.currentTarget) return; if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onLook(looking === c.id ? null : c); } else if (e.key === "F2") { e.preventDefault(); onNaming(c.id); } }}>
          <span className="sc-point__text">
            {naming === c.id ? <NameEdit name={checkpointLabel(c)} aria-label="Name of the checkpoint" check={(v) => (v.length > MAX_FILE_NAME ? `At most ${MAX_FILE_NAME} characters` : null)} onSave={(name) => api.putCheckpoint(f.id, c.id, name).then(load)} onLost={toastError} onDone={() => onNaming(null)} />
              : <strong className={c.auto ? "is-auto" : undefined}>{c.auto ? "Before a roll back" : checkpointLabel(c)}</strong>}
            <small>{c.name || c.auto ? `${showMoment(c.created_at)} · ` : ""}{who(c.created_by)}</small>
            {c.broken_down && <span title={showMoment(c.broken_down)}><Badge tone={c.last ? "accent" : "neutral"} icon="files">{c.last ? "Broken down last" : "Broken down"}</Badge></span>}
          </span>
          {onBreak && n === 0 && naming !== c.id && !c.last && <Button size="sm" onClick={(e) => { e.stopPropagation(); onBreak(c); }}>Break down</Button>}
          <Button size="sm" variant="quiet" icon="more" label={`More for ${checkpointLabel(c)}`} onClick={(e) => { e.stopPropagation(); menu(c, e); }} />
        </li>
      ))}
    </ul>
  );
}
/** The key beside "Set a checkpoint". */
export const checkpointKey = () => keyFor("script", "checkpoint");
