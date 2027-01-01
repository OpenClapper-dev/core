import { Button } from "../actions/Button";
import { Icon } from "../core/Icon";

/** Who edits the file, and the button to start or stop: one window edits a file at a time, the others watch. */
export interface LockControlProps {
  /** What the file is, for the tooltips: "shot", "sketch". */
  what: string;
  /** This window edits. */
  editing: boolean;
  /** Who edits when this window doesn't: a name, "You" for another window of the same person, null for nobody. */
  by?: string | null;
  onStop?: () => void;
  onEdit?: () => void;
  /** Take the file from another window of one's own; without it that window has to stop first. */
  onTakeOver?: () => void;
}

export function LockControl({ what, editing, by, onStop, onEdit, onTakeOver }: LockControlProps) {
  if (editing) return <Button size="sm" variant="quiet" icon="eye" title="Saves it; someone else can edit it then" aria-label="Stop editing" onClick={onStop}><span className="oc-lock__word">Stop editing</span></Button>;
  const own = by === "You";
  return (
    <span className="oc-lock">
      <Icon name="eye" size={14} />
      <span>{own ? "Editing in another window of yours" : by ? `${by} is editing` : "Nobody is editing"}</span>
      {own && onTakeOver
        ? <Button size="sm" variant="primary" icon="edit" title="Edit here: the other window stops editing and offers what it had not saved yet" onClick={onTakeOver}>Take over</Button>
        : <Button size="sm" variant="primary" icon="edit" disabled={!!by} title={by ? `Only one can edit a ${what} at a time` : `Edit the ${what}: others see it read-only meanwhile`} onClick={onEdit}>Edit</Button>}
    </span>
  );
}
