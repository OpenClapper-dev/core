// The account a person is linked to (docs/features/team.md, "The account"): it says that the two are the same human and
// grants nothing. It is offered when the person's e-mail is that of somebody who reaches the project, never made by itself.
import { Avatar, Badge, Button, Combobox, Link, PropertyBlock, PropertySection } from "@openclapper/design";
import { accountFor, accountOf } from "@openclapper/model";
import { useEffect, useState } from "preact/hooks";
import { fetchProjectMembers, type FileRec, type ProjectMember } from "../api";
import { launch } from "../apps/registry";
import * as store from "../files";
import { toastError } from "../hosts";
import { useProjects } from "../projects";
import { readerOf, starterOf, teamIn } from "../props";

const called = (m: ProjectMember) => m.name ?? m.email;
export function AccountSection({ f, files, projectId }: { f: FileRec; files: readonly FileRec[]; projectId: string }) {
  const [members, setMembers] = useState<ProjectMember[] | null>(null), [choosing, setChoosing] = useState(false);
  useEffect(() => { let on = true; void fetchProjectMembers(projectId).then((r) => { if (on) setMembers(r.members.filter((m) => m.role)); }, () => { if (on) setMembers([]); }); return () => { on = false; }; }, [projectId, f.id]);
  const may = useProjects().list?.find((p) => p.id === projectId)?.role !== "viewer";
  if (!members) return null;
  const account = accountOf(f), member = members.find((m) => m.user_id === account), email = starterOf(files, "email");
  const linked = teamIn(files).people.flatMap((p) => (p.id === f.id ? [] : accountOf(p) ?? [])), free = members.filter((m) => !linked.includes(m.user_id));
  const match = account || !email ? null : accountFor([readerOf(files).text(f, email)], members, linked);
  const link = (id: string | null) => { setChoosing(false); void store.saveBody(f, id ? { account: id } : {}).catch(toastError); };
  return (
    <PropertySection title="Account" icon="user">
      <PropertyBlock>
        {account ? <>
          <span className="pe-account">{member ? <><Avatar name={called(member)} size="sm" /><span><strong>{called(member)}</strong>{member.name && <small>{member.email}</small>}</span></> : <span className="st-note">An account that does not reach this project any more</span>}<Badge icon="link">Linked</Badge></span>
          <span className="st-note">The link grants nothing. Who may open the project is set in <Link href="#/settings/members" onClick={(e: Event) => { e.preventDefault(); launch({ app: "settings", state: { tab: "members" } }); }}>Settings › Members</Link>.</span>
          {may && <Button size="sm" variant="quiet" icon="close" onClick={() => link(null)}>Remove the link</Button>}
        </> : !may ? <span className="st-note">Not linked to an account.</span> : choosing ? (
          <Combobox size="sm" style={{ width: "100%" }} value="" placeholder="Pick a member of the project" options={free.map((m) => ({ value: m.user_id, label: called(m), also: m.name ? m.email : undefined }))} onChange={(id) => { if (id) link(id); }} />
        ) : match ? <>
          <span className="pe-account"><Avatar name={called(match)} size="sm" /><span><strong>{called(match)}</strong><small>A member of this project with the same e-mail address</small></span></span>
          <span className="st-inline"><Button size="sm" icon="link" onClick={() => link(match.user_id)}>Link them</Button><Button size="sm" variant="quiet" onClick={() => setChoosing(true)}>Somebody else…</Button></span>
        </> : <><span className="st-note">{free.length ? "Not linked to an account." : members.length ? "Not linked to an account. Every account of this project you can see is linked to somebody else already." : "Not linked to an account. There is none in this project you can see."}</span><Button size="sm" variant="quiet" icon="link" disabled={!free.length} onClick={() => setChoosing(true)}>Link to an account…</Button></>}
      </PropertyBlock>
    </PropertySection>
  );
}
