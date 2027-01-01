import { useEffect, useState } from "preact/hooks";
import { Avatar, Badge, Button, Icon, Select, SettingsGroup, Spinner, TextInput } from "@openclapper/design";
import { deleteProjectMember, fetchProjectMembers, putProjectMember, type Project, type ProjectMember, type ProjectRole } from "../../api";
import { confirm, toast, toastError } from "../../hosts";
import { loadProjects } from "../../projects";
import { useUser } from "../../user";

export const ROLE: Record<string, string> = { owner: "Owner", admin: "Admin", editor: "Editor", viewer: "Viewer" };
/** What a role is, where one picks it. */
export const ROLE_SAYS: Record<"viewer" | "editor" | "admin", string> = { viewer: "Viewer · looks only", editor: "Editor · changes content", admin: "Admin · also manages members" };
const AS_THERE = "ws", above = (role: string | null | undefined) => role === "owner" || role === "admin";

/** Who somebody is, in a list of members. */
export const Who = ({ m, me }: { m: { user_id: string; name: string | null; email: string }; me: string }) => (
  <span className="st-member__who"><Avatar name={m.name ?? m.email} size="sm" /><span><strong>{m.name ?? m.email}</strong>{m.user_id === me && <span className="st-note"> (you)</span>}{m.name && <><br /><span className="st-note">{m.email}</span></>}</span></span>
);

/**
 * Settings › Members of a project (#748, docs/features/accounts.md): everyone of its workspace with what they are here, which
 * can be narrowed, raised or taken away for this project alone, and who is in this project only. Who may set what is the
 * server's rule (`members.ts` of the Worker); here it decides what is offered.
 */
export function MembersPage({ project }: { project: Project }) {
  const user = useUser(), me = user.status === "signed-in" ? user.me : null;
  const [got, setGot] = useState<{ members: ProjectMember[]; can_manage: boolean } | null>(null), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const [email, setEmail] = useState(""), [role, setRole] = useState<ProjectRole>("editor");
  const load = () => fetchProjectMembers(project.id).then((r) => { setGot(r); setError(null); }, (e: Error) => setError(e.message));
  useEffect(() => { setGot(null); void load(); }, [project.id]);
  const ws = me?.workspaces.find((w) => w.id === project.workspace_id), all = above(ws?.role), wsName = ws?.name ?? "the workspace";
  const run = async (fn: () => Promise<unknown>, said?: string) => {
    setBusy(true);
    try { await fn(); if (said) toast(said); } catch (e) { toastError(e); }
    await load();
    setBusy(false);
  };
  const set = (m: ProjectMember, to: string) => run(() => (to === AS_THERE ? deleteProjectMember(project.id, m.user_id) : putProjectMember(project.id, m.email, to as ProjectRole)));
  const remove = async (m: ProjectMember) => {
    const self = m.user_id === me?.user.id;
    if (!(await confirm({ title: self ? `Leave ${project.name}?` : `Remove ${m.name ?? m.email} from this project?`, message: self ? "It disappears from your projects until somebody adds you again." : "They no longer reach this project.", confirmLabel: self ? "Leave" : "Remove", danger: true }))) return;
    if (!self) return run(() => deleteProjectMember(project.id, m.user_id));
    // The shell takes one Home once the project is out of the list.
    try { await deleteProjectMember(project.id, m.user_id); await loadProjects(); } catch (e) { toastError(e); }
  };
  if (!got) return error ? <p className="st-note">{error}</p> : <Spinner />;
  /** The roles offered for somebody; none: theirs is not this person's to change. */
  const offered = (m: ProjectMember): { value: string; label: string }[] => {
    if (!got.can_manage || above(m.workspace_role) || (!all && (m.project_role === "admin" || m.project_role === "none"))) return [];
    return [
      ...(m.workspace_role ? [{ value: AS_THERE, label: m.role || m.project_role === "none" ? `As in ${wsName} · ${ROLE[m.workspace_role]}` : "Not added to this project" }] : []),
      { value: "viewer", label: ROLE_SAYS.viewer }, { value: "editor", label: ROLE_SAYS.editor },
      ...(all ? [{ value: "admin", label: ROLE_SAYS.admin }, ...(m.workspace_role ? [{ value: "none", label: "No access to this project" }] : [])] : []),
    ];
  };
  const differs = (m: ProjectMember) => {
    if (!m.project_role || m.project_role === "none") return null;
    if (!m.workspace_role) return <Badge icon="reel">This project only</Badge>;
    const order = ["viewer", "editor", "admin"], by = order.indexOf(m.project_role) - order.indexOf(m.workspace_role);
    return by === 0 ? null : <Badge icon={by < 0 ? "arrow-down" : "arrow-up"}>{by < 0 ? "Narrowed" : "Raised"} here</Badge>;
  };
  const row = (m: ProjectMember) => {
    const options = offered(m), self = m.user_id === me?.user.id, leaves = !m.workspace_role && (self || options.length > 0);
    return (
      <div key={m.user_id} className="st-member">
        <Who m={m} me={me?.user.id ?? ""} />
        <span className="st-member__how">{differs(m)}</span>
        {options.length ? <Select size="sm" aria-label={`Role of ${m.name ?? m.email} in this project`} disabled={busy} style={{ width: 230 }} value={m.project_role ?? AS_THERE} options={options} onChange={(v) => void set(m, v)} />
          : <span className="st-member__fixed st-note">{above(m.workspace_role) ? `${ROLE[m.workspace_role!]} of ${wsName}` : m.role ? ROLE[m.role] : "No access"}</span>}
        {leaves ? <Button size="sm" variant="quiet" icon={self ? "logout" : "close"} disabled={busy} label={self ? "Leave this project" : `Remove ${m.name ?? m.email} from this project`} onClick={() => void remove(m)} /> : <span className="st-ws__gap" />}
      </div>
    );
  };
  const group = (title: string, list: ProjectMember[]) => list.length > 0 && <SettingsGroup title={`${title} · ${list.length}`}>{list.map(row)}</SettingsGroup>;
  const inside = got.members.filter((m) => m.workspace_role);
  return (
    <div className="st-widepage">
      <p className="st-says"><Icon name="users" />{ws ? <>Everyone of {wsName} reaches this project with their role there. Here a role is narrowed or raised for this project alone{all ? ", and somebody from outside is added to it" : ""}.</> : <>You are in this project alone, not in its workspace. These are the people it names.</>}</p>
      {group(`From ${wsName}`, inside.filter((m) => m.role))}
      {group(ws ? "This project only" : "People", got.members.filter((m) => !m.workspace_role))}
      {group("Without access to this project", inside.filter((m) => !m.role))}
      {all && (
        <SettingsGroup title="Add someone to this project">
          <form className="st-ws__invite" onSubmit={(e) => { e.preventDefault(); const to = email.trim(); if (to) void run(async () => { await putProjectMember(project.id, to, role); setEmail(""); }, `${to} is in ${project.name}`); }}>
            <TextInput size="sm" type="email" placeholder="Email of an existing account" value={email} disabled={busy} style={{ flex: "1 1 220px" }} onInput={(e) => setEmail(e.currentTarget.value)} />
            <Select size="sm" aria-label="Role in this project" value={role} style={{ width: 230 }} options={(["viewer", "editor", "admin"] as const).map((r) => ({ value: r, label: ROLE_SAYS[r] }))} onChange={(v) => setRole(v as ProjectRole)} />
            <Button size="sm" type="submit" icon="plus" disabled={busy || !email.trim()}>Add</Button>
          </form>
          <p className="st-note">They reach this project and nothing else of {wsName}.</p>
        </SettingsGroup>
      )}
    </div>
  );
}
