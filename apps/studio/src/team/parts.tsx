// Small parts of a person wherever the Studio shows one (docs/features/team.md).
import "./team.css";
import { AppIcon, Avatar, Icon } from "@openclapper/design";
import type { FileRec } from "../api";
import { fileSlate } from "../fileKinds";
import { openFile } from "../fileOps";
import { thumbOf } from "../photoParts";
import { labelOf, labelTip, readerOf, starterOf, teamIn } from "../props";

/** What a list counts a group with. */
export const many = (label: string): string => (label === "Extra" ? "Extras" : label);
/** What somebody is, in a line: the position with the roles they play. */
export function roleLine(files: readonly FileRec[] | null, f: FileRec): string {
  const team = teamIn(files);
  return [team.position(f), team.roles(f).join(", ")].filter(Boolean).join(" · ");
}
/** A person's face: the portrait, or the initials. */
export const Face = ({ f, files, map, size }: { f: FileRec; files: readonly FileRec[]; map: ReadonlyMap<string, FileRec>; size?: "sm" | "md" | "lg" }) => <Avatar name={labelOf(f)} size={size} src={thumbOf(f, files, map) ?? undefined} />;
/** A file as a chip that opens it: a person by their face, a role by its type's slate. `onRemove`: with a cross that takes it out. */
export function FileChip({ f, files, map, says, onRemove }: { f: FileRec; files: readonly FileRec[]; map: ReadonlyMap<string, FileRec>; says?: string; onRemove?: () => void }) {
  return (
    <span className="st-tag st-tag--ref">
      <button type="button" className="st-tag__open" title={`Open ${labelTip(f)}`} onClick={() => openFile(f, map)}>{f.type === "person" && thumbOf(f, files, map) ? <img className="pe-mini" src={thumbOf(f, files, map)!} alt="" /> : <AppIcon {...fileSlate(f)} size={16} />}{labelOf(f)}{says && <small>{says}</small>}</button>
      {onRemove && <button type="button" className="st-tag__x" aria-label={`Remove ${labelOf(f)}`} onClick={onRemove}><Icon name="close" size={12} /></button>}
    </span>
  );
}
/** The head of a person's Properties: the portrait, the name, position and department. */
export function PersonHead({ f, files, map }: { f: FileRec; files: readonly FileRec[]; map: ReadonlyMap<string, FileRec> }) {
  const pic = thumbOf(f, files, map), read = readerOf(files), department = starterOf(files, "department"), dept = department ? read.text(f, department) : "";
  return (
    <header className="pe-head">
      {pic ? <img src={pic} alt="" /> : <AppIcon {...fileSlate(f)} size={56} />}
      <span><strong>{labelOf(f)}</strong><small>{[teamIn(files).position(f), dept].filter(Boolean).join(" · ") || "No position yet"}</small></span>
    </header>
  );
}
