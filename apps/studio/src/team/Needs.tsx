// Who plays whom, and whom a shot, a scene or a shooting day needs (docs/features/team.md, "Who is needed"). Read from the
// people's "Plays" and the breakdown (`teamOf`), never stored a second time; "Played by" sets the same link from the role's side.
import { AppIcon, Badge, Button, Combobox, PropertyBlock, PropertyList, PropertySection, type IconName } from "@openclapper/design";
import type { ExtraNeed } from "@openclapper/model";
import { useState } from "preact/hooks";
import type { FileRec } from "../api";
import { count } from "../count";
import { fileSlate } from "../fileKinds";
import { openFile } from "../fileOps";
import * as store from "../files";
import { toastError } from "../hosts";
import { placeRoot } from "../place";
import { addStarters, inNameOrder, labelOf, setValues, starterOf, teamIn } from "../props";
import { Face, FileChip, roleLine } from "./parts";

interface Where { files: readonly FileRec[]; map: ReadonlyMap<string, FileRec>; projectId: string }

/** "6 people", or that nobody said how many. */
const headText = (x: ExtraNeed<FileRec>) => (x.count === null ? (x.people.length ? count(x.people.length, "person", "people") : "No head count") : count(Math.max(x.count, x.people.length), "person", "people"));
const unnamed = (x: ExtraNeed<FileRec>) => Math.max(0, (x.count ?? 0) - x.people.length);

/** The roles of a shot or a scene, each with who plays it, and its extras with their head count. Nothing where there are none. */
export function NeedsSection({ f, ...w }: Where & { f: FileRec }) {
  const { cast, extras } = teamIn(w.files).needs(f);
  if (!cast.length && !extras.length) return null;
  return (
    <PropertySection title={`Cast · ${cast.length + extras.length}`} icon="character">
      {cast.length > 0 && <PropertyBlock label="Characters"><ul className="pe-needs">{cast.map((c) => <li key={c.character.id}><FileChip f={c.character} {...w} /><span className="st-note">{c.people.length ? "played by" : "nobody yet"}</span>{c.people.map((p) => <FileChip key={p.id} f={p} {...w} />)}</li>)}</ul></PropertyBlock>}
      {extras.length > 0 && <PropertyBlock label="Extras"><ul className="pe-needs">{extras.map((x) => <li key={x.extra.id}><FileChip f={x.extra} says={headText(x)} {...w} />{x.people.map((p) => <FileChip key={p.id} f={p} {...w} />)}{x.people.length > 0 && unnamed(x) > 0 && <span className="st-note">and {unnamed(x)} not named</span>}</li>)}</ul></PropertyBlock>}
    </PropertySection>
  );
}

/** Who plays a character: the people whose Plays names it. Somebody added or taken out here is changed there; a name that is not in the team yet makes a person of the cast. */
export function PlayedBy({ f, ...w }: Where & { f: FileRec }) {
  const plays = starterOf(w.files, "plays"), team = teamIn(w.files), by = team.playedBy(f.id), [busy, setBusy] = useState(false);
  const run = (what: Promise<unknown>) => { setBusy(true); void what.catch(toastError).finally(() => setBusy(false)); };
  const roles = (p: FileRec) => { const v = p.values?.[plays!.id]; return Array.isArray(v) ? (v as string[]) : []; };
  const set = (p: FileRec, ids: string[]) => run(setValues(w.projectId, [p.id], { [plays!.id]: ids.length ? ids : null }));
  const make = async (name: string) => {
    const id = crypto.randomUUID(), group = starterOf(w.files, "group");
    await store.create(placeRoot(w.projectId), "person", { id, name });
    await setValues(w.projectId, [id], { [plays!.id]: [f.id], ...(group?.def.options?.some((o) => o.id === "cast") ? { [group.id]: "cast" } : {}) });
  };
  return (
    <PropertySection title={`Played by${by.length ? ` · ${by.length}` : ""}`} icon="crew-pass">
      <PropertyBlock>
        {!plays ? <Button size="sm" icon="plus" loading={busy} onClick={() => run(addStarters(w.projectId, w.files, "person", ["plays"]))}>Add the property “Plays” to people</Button> : <span className="st-tags">
          {by.map((p) => <FileChip key={p.id} f={p} says={team.position(p) || undefined} {...w} onRemove={() => set(p, roles(p).filter((x) => x !== f.id))} />)}
          <Combobox size="sm" value="" disabled={busy} placeholder={by.length ? "Add a person" : "Nobody yet: pick or type a name"} options={inNameOrder(team.people.filter((p) => !by.includes(p))).map((p) => ({ value: p.id, label: labelOf(p), also: roleLine(w.files, p) || undefined }))}
            onChange={(id) => { const p = w.map.get(id); if (p) set(p, [...roles(p), f.id]); }} onCreate={(name) => run(make(name))} />
        </span>}
      </PropertyBlock>
    </PropertySection>
  );
}

/** The panel People of a shot list: the cast its shots need with their shots, the extras, the crew. `short`: what a shot is called in one word. */
export function PeoplePanel({ list, short, ...w }: Where & { list: FileRec; short: (shot: string) => string }) {
  const team = teamIn(w.files), { cast, extras } = team.needs(list), crew = team.crewOf(list), heads = team.heads(extras);
  const shots = (l: readonly FileRec[]) => l.map((s) => short(s.id)).join(", ");
  const person = (p: FileRec | undefined, role: FileRec | null, name: string, says: string, badge?: { icon: IconName; text: string }) => (
    <li key={`${role?.id}:${p?.id}`}><button type="button" className="pe-person" onClick={() => openFile(p ?? role!, w.map)}>
      {p ? <Face f={p} files={w.files} map={w.map} /> : <AppIcon {...fileSlate(role!)} size={24} />}<span><strong>{name}</strong><small>{says}</small></span>{badge && <Badge icon={badge.icon}>{badge.text}</Badge>}
    </button></li>
  );
  return (
    <PropertyList>
      <PropertySection title={`Cast · ${cast.length}`} icon="character">
        {cast.length ? <ul className="pe-list">{cast.flatMap((c) => (c.people.length ? c.people : [undefined]).map((p) => person(p, c.character, p ? labelOf(p) : "Nobody yet", `${labelOf(c.character)} · ${shots(c.shots)}`, p ? undefined : { icon: "alert", text: "Not cast" })))}</ul>
          : <p className="sh-note">No scene of these shots names a character.</p>}
      </PropertySection>
      {extras.length > 0 && <PropertySection title={`Extras · ${heads}`} icon="crowd"><ul className="pe-list">{extras.map((x) => person(undefined, x.extra, labelOf(x.extra), [headText(x), shots(x.shots), x.people.length && `${x.people.length} named`].filter(Boolean).join(" · ")))}</ul></PropertySection>}
      <PropertySection title={`Crew · ${crew.length}`} icon="crew-pass" defaultOpen={false}>
        {crew.length ? <ul className="pe-list">{crew.map((p) => person(p, null, labelOf(p), team.position(p) || "No position yet"))}</ul> : <p className="sh-note">Nobody of the team is in the group Crew.</p>}
      </PropertySection>
    </PropertyList>
  );
}
/** The cast of one shot in its row: a face per role, the role itself while nobody plays it, and how many extras. */
export function CastCell({ shot, ...w }: Omit<Where, "projectId"> & { shot: FileRec | undefined }) {
  const team = teamIn(w.files), { cast, extras } = shot ? team.needs(shot) : { cast: [], extras: [] }, heads = team.heads(extras);
  if (!cast.length && !extras.length) return <span className="st-note">–</span>;
  return (
    <span className="pe-faces">
      {cast.flatMap((c) => (c.people.length ? c.people.map((p) => <span key={`${c.character.id}:${p.id}`} title={`${labelOf(c.character)}: ${labelOf(p)}`}><Face f={p} files={w.files} map={w.map} size="sm" /></span>) : [<span key={c.character.id} title={`${labelOf(c.character)}: nobody yet`}><AppIcon {...fileSlate(c.character)} size={20} /></span>]))}
      {extras.length > 0 && <span className="st-note" title={extras.map((x) => `${labelOf(x.extra)}: ${headText(x)}`).join(", ")}>+{heads || "?"}</span>}
    </span>
  );
}
