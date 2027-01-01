import { starterDef, teamOf, type Named, type Team, type TeamStarter } from "@openclapper/model";
import type { FileRec } from "../api";
import { useProjectFiles } from "../media/library";
import { usePropertyReader } from "../media/values";

const teams = new WeakMap<readonly FileRec[], Team<FileRec>>();
/** The team of the project (docs/features/team.md): who is who, who plays whom, whom a file needs. One until something changed, as the reader it asks. */
export function useTeam(): Team<FileRec> & { def: (key: TeamStarter) => Named | undefined } {
  const files = useProjectFiles(), read = usePropertyReader();
  let t = teams.get(files);
  if (!t) teams.set(files, (t = teamOf(read, files)));
  return { ...t, def: (key) => starterDef(read.defs, key) };
}
/** What a person is, in a line: their roles and position. */
export const roleLine = (t: Pick<Team<FileRec>, "roles" | "position">, f: FileRec): string => [t.position(f), t.roles(f).join(", ")].filter(Boolean).join(" · ");
