// Small parts of a person wherever the Studio shows one (docs/features/team.md).
import "./team.css";
import { AppIcon, Avatar } from "@openclapper/design";
import type { FileRec } from "../api";
import { fileSlate } from "../fileKinds";
import { thumbOf } from "../photoParts";
import { labelOf, readerOf, starterOf, teamIn } from "../props";

/** What somebody is, in a line: the position with the roles they play. */
export function roleLine(files: readonly FileRec[] | null, f: FileRec): string {
  const team = teamIn(files);
  return [team.position(f), team.roles(f).join(", ")].filter(Boolean).join(" · ");
}
/** A person's face: the portrait, or the initials. */
export const Face = ({ f, files, map, size }: { f: FileRec; files: readonly FileRec[]; map: ReadonlyMap<string, FileRec>; size?: "sm" | "md" | "lg" }) => <Avatar name={labelOf(f)} size={size} src={thumbOf(f, files, map) ?? undefined} />;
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
