import { Icon } from "../core/Icon";
import type { IconName } from "../core/glyphs";

export type SavedState = "saved" | "changed" | "saving" | "unsaved";
const LOOK: Record<SavedState, { label: string; icon?: IconName }> = { saved: { label: "Saved", icon: "check" }, changed: { label: "Changed" }, saving: { label: "Saving…" }, unsaved: { label: "Not saved", icon: "warning" } };

/** Whether what is on screen is stored, for files that save by themselves: "unsaved" is a change that could not be. */
export interface SavedMarkProps { state: SavedState }

export function SavedMark({ state }: SavedMarkProps) {
  const { label, icon } = LOOK[state];
  return <span className="oc-saved" data-state={state}>{icon && <Icon name={icon} size={12} />}{label}</span>;
}
