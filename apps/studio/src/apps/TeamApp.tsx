// The Team app (docs/features/team.md, #743): the project's people as one list, by department, as cards or in lanes; a
// person opens in a window of their own (the shot window without its stage, ShotApp.tsx). Crew, cast and extras are told
// apart by the property Group, which is also the filter beside the search.
import { Segmented } from "@openclapper/design";
import { useEffect, useRef } from "preact/hooks";
import type { FileRec } from "../api";
import { useRemembered } from "../browser";
import { toastError } from "../hosts";
import { placeRoot } from "../place";
import { TeamOffer } from "../propertyEditors";
import { readerOf, setValues, starterOf, teamIn } from "../props";
import { useRoot } from "../files";
import { printCrewList } from "../team/CrewList";
import { many, roleLine } from "../team/parts";
import { ShotView } from "./ShotApp";
import { StartScreen } from "./StartScreen";
import type { AppProps } from "./registry";

export function TeamApp(p: AppProps) { return p.resource ? <ShotView {...p} /> : <Team {...p} />; }

const ALL = "all";

function Team({ win, projectId, setTitle, setRoute }: AppProps) {
  const { files } = useRoot(placeRoot(projectId)), team = teamIn(files), defs = readerOf(files).defs;
  const group = starterOf(files, "group"), groups = group?.def.options ?? [];
  const [kept, setShown] = useRemembered<string>(`team.group.${projectId}`, ALL), shown = groups.some((o) => o.id === kept) ? kept : ALL;
  const number = (id: string) => team.people.filter((f) => team.groupOf(f) === id).length;
  const columns = (["position", "plays", "phone", "email", "unavailable"] as const).flatMap((k) => { const d = starterOf(files, k); return d ? [`p:${d.id}`] : []; });
  // A new person gets the group that is shown, and is listed from the moment it is there, so its name can be edited.
  const since = useRef(new Date(Date.now() - 60_000).toISOString()).current;
  const made = (f: FileRec) => { if (group && shown !== ALL) void setValues(projectId, [f.id], { [group.id]: shown }).catch(toastError); };
  useEffect(() => { if (files && kept !== shown) setShown(ALL); }, [files, kept, shown]);
  return (
    <StartScreen winId={win.id} projectId={projectId} type="person" setTitle={setTitle} setRoute={setRoute} adds={[{ id: "crew-list", label: "Print the crew list…", icon: "printer", disabled: !team.people.length, button: { text: "Crew list" }, run: () => printCrewList(projectId) }]} every={{
      name: "Team", only: (all) => (shown === ALL ? all : all.filter((f) => team.groupOf(f) === shown || (team.groupOf(f) === null && f.created_at > since))), group: starterOf(files, "department")?.id,
      visible: columns.length ? columns : undefined, meta: (f) => roleLine(files, f), made, reset: () => setShown(ALL),
      counts: shown === ALL && groups.some((o) => number(o.id)) && <> · {groups.filter((o) => number(o.id)).map((o) => `${number(o.id)} ${many(o.label).toLowerCase()}`).join(", ")}</>,
      tools: groups.length > 0 && team.people.length > 0 && <Segmented label="Group" value={shown} onChange={setShown} options={[{ value: ALL, label: "Everyone" }, ...groups.map((o) => ({ value: o.id, label: `${many(o.label)} ${number(o.id)}` }))]} />,
      notice: files && <TeamOffer projectId={projectId} defs={defs} files={files} />,
      none: { title: "Nobody in the team yet", says: "The crew and the cast of this project, each a file with a position and how to reach them." },
    }} />
  );
}
