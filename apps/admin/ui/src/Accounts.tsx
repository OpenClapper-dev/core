/** The Accounts section (issue #116): every account that does not wait for approval (Registration.tsx), create, edit, reset the password, block, delete. */
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { Badge, Button, Dialog, FormField, Select, Switch, Table, TextInput } from "@openclapper/design";
import { FEATURES, type AccountStatus, type Feature } from "@openclapper/model";
import { createUser, deleteUser, patchUser, resetPassword, type AdminUser } from "./api";
import { confirm } from "./hosts";
import { Approve } from "./Registration";
import { Factors, Reset, resets } from "./SignIn";
import { day, Section } from "./shared";

export type Act = (fn: () => Promise<unknown>, ok?: string) => Promise<void>;

/** A password shown once: the operator passes it on, the user signs in with it. */
function showPassword(email: string, password: string) {
  void confirm({
    title: `Password for ${email}`, only: true, confirmLabel: "Done",
    message: <><p className="adm-meta">Shown once. Pass it on to them; it works in the Studio and the phone.</p><p className="adm-password">{password}</p></>,
  });
}

const STATUS: Record<AccountStatus, ComponentChildren> = {
  active: "Active",
  unconfirmed: <Badge icon="mail" title="Deleted 7 days after registering, unless confirmed">Unconfirmed</Badge>,
  pending: <Badge icon="hourglass">Waiting</Badge>,
  rejected: <Badge tone="warning" icon="ban" title="Deleted 30 days after it was rejected">Rejected</Badge>,
  blocked: <Badge tone="danger" icon="ban">Blocked</Badge>,
};
const FILTER = [{ value: "all", label: "Every status" }, { value: "active", label: "Active" }, { value: "unconfirmed", label: "Unconfirmed" }, { value: "rejected", label: "Rejected" }, { value: "blocked", label: "Blocked" }];

/** `mail`: whether the installation sends any, which says what an account has without doing anything. */
export function Users({ users, mail, act }: { users: AdminUser[]; mail: boolean; act: Act }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<AdminUser | null>(null), [approving, setApproving] = useState<AdminUser | null>(null), [resetting, setResetting] = useState<AdminUser | null>(null);
  const [filter, setFilter] = useState("all");
  const list = users.filter((u) => filter === "all" || u.status === filter);
  const create = () => act(async () => {
    const r = await createUser(email.trim(), name.trim() || null);
    setEmail(""); setName("");
    showPassword(r.user.email, r.password);
  });
  const reset = async (u: AdminUser) => {
    if (await confirm({ title: `New password for ${u.email}?`, message: "The current one stops working and every session of the account ends.", confirmLabel: "Create a new password" })) {
      await act(async () => showPassword(u.email, await resetPassword(u.id)));
    }
  };
  const block = async (u: AdminUser) => {
    const blocking = u.status === "active";
    if (blocking && !(await confirm({ title: `Block ${u.email}?`, message: "Every session ends now and sign-in is refused until you unblock the account. Its data stays.", confirmLabel: "Block", danger: true }))) return;
    await act(() => patchUser(u.id, { status: blocking ? "blocked" : "active" }), blocking ? `${u.email} is blocked` : `${u.email} can sign in again`);
  };
  const remove = async (u: AdminUser) => {
    const registered = u.status === "unconfirmed" || u.status === "rejected";
    if (await confirm({ title: `Delete ${u.email}?`, message: registered ? "The registration goes with its email, name and password. The address can register again." : "Only an account whose workspaces hold no projects can go. Its devices, layouts and empty workspaces go with it. This cannot be undone.", confirmLabel: "Delete", danger: true })) {
      await act(() => deleteUser(u.id), `${u.email} deleted`);
    }
  };
  return (
    <Section icon="users" title={`Accounts · ${users.length}`} action={<Select size="sm" aria-label="Status" value={filter} onChange={setFilter} options={FILTER} />}>
      <form className="adm-form" onSubmit={(e) => { e.preventDefault(); if (email.trim()) void create(); }}>
        <TextInput size="sm" type="email" placeholder="Email" aria-label="Email" value={email} onInput={(e) => setEmail(e.currentTarget.value)} style={{ flex: "2 1 220px" }} />
        <TextInput size="sm" placeholder="Name (optional)" aria-label="Name" value={name} onInput={(e) => setName(e.currentTarget.value)} style={{ flex: "1 1 160px" }} />
        <Button type="submit" size="sm" variant="primary" icon="plus" disabled={!email.trim()}>New account</Button>
      </form>
      <div className="adm-scroll">
        <Table columns={[{ key: "who", label: "Account" }, { key: "status", label: "Status", width: 120 }, { key: "factors", label: "Second factor", width: 330 }, { key: "features", label: "Features", width: 160 }, { key: "sessions", label: "Sessions", numeric: true, width: 80 }, { key: "seen", label: "Last seen", width: 110 }, { key: "ws", label: "Workspaces", numeric: true, width: 100 }, { key: "created", label: "Created", width: 110 }, { key: "act", label: "", width: 340 }]}
          rows={list.map((u) => ({
            id: u.id,
            who: <span className="adm-who"><strong>{u.name ?? u.email}</strong>{u.name && <span className="adm-meta">{u.email}</span>}{u.no_password && u.status !== "unconfirmed" && <Badge>No password</Badge>}</span>,
            status: STATUS[u.status],
            factors: (u.status === "active" || u.status === "blocked") && <span className="adm-factors"><Factors has={u.second_factor} mail={mail} />{resets(u.second_factor, mail) && <Button size="sm" variant="quiet" icon="undo" aria-label={`Reset the second factor of ${u.email}`} onClick={() => setResetting(u)}>Reset</Button>}</span>,
            features: u.features.length ? u.features.map((f) => <Badge key={f} icon="extension">{FEATURES[f as Feature] ?? f}</Badge>) : <span className="adm-meta">None</span>,
            sessions: u.sessions, seen: day(u.last_seen), ws: u.workspaces, created: day(u.created_at),
            act: (
              <span className="adm-act">
                {u.status === "rejected" && <Button size="sm" variant="quiet" icon="check" onClick={() => setApproving(u)}>Approve after all</Button>}
                {(u.status === "active" || u.status === "blocked") && (
                  <>
                    <Button size="sm" variant="quiet" icon="edit" onClick={() => setEditing(u)}>Edit</Button>
                    <Button size="sm" variant="quiet" icon="lock" onClick={() => void reset(u)}>Password</Button>
                    <Button size="sm" variant="quiet" icon={u.status === "active" ? "ban" : "check"} onClick={() => void block(u)}>{u.status === "active" ? "Block" : "Unblock"}</Button>
                  </>
                )}
                <Button size="sm" variant="danger" icon="trash" onClick={() => void remove(u)}>Delete</Button>
              </span>
            ),
          }))} />
      </div>
      {approving && <Approve user={approving} act={act} onClose={() => setApproving(null)} />}
      {resetting && <Reset user={resetting} mail={mail} act={act} onClose={() => setResetting(null)} />}
      {editing && <EditUser user={editing} onSaved={(email) => { setEditing(null); void act(async () => {}, `Saved ${email}`); }} onClose={() => setEditing(null)} />}
    </Section>
  );
}

/** What a feature gives, as the operator reads it. */
const GIVES: Record<Feature, string> = { "flows-hardware": "They can switch on Hardware and Flows in projects they make, and have lights, cameras and remotes in their Home. Accounts without it see none of this, also in those projects. Taken away, nothing is deleted." };
/** Email, name (issue #148) and features (#748) of an account. The email is what they sign in with from now on; their sessions stay. */
function EditUser({ user, onSaved, onClose }: { user: AdminUser; onSaved: (email: string) => void; onClose: () => void }) {
  const [email, setEmail] = useState(user.email);
  const [name, setName] = useState(user.name ?? ""), [features, setFeatures] = useState(user.features);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const patch: { email?: string; name?: string | null; features?: string[] } = {};
    if ([...features].sort().join() !== [...user.features].sort().join()) patch.features = features;
    if (email.trim() !== user.email) patch.email = email.trim();
    if ((name.trim() || null) !== user.name) patch.name = name.trim() || null;
    if (!Object.keys(patch).length) { onClose(); return; }
    setBusy(true);
    // A refusal (409: the email is taken) stays in the dialog.
    try { await patchUser(user.id, patch); onSaved(email.trim()); } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return (
    <Dialog fixed title={`Edit ${user.email}`} onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" icon="check" disabled={busy || !email.trim()} onClick={() => void save()}>Save</Button></>}>
      <form className="adm-dialog" onSubmit={(e) => { e.preventDefault(); if (email.trim()) void save(); }}>
        <FormField label="Email" htmlFor="adm-email" hint="What they sign in with. Tell them when it changes; their sessions stay." error={error ?? undefined}>
          <TextInput id="adm-email" type="email" autoFocus value={email} disabled={busy} invalid={!!error} onInput={(e) => { setEmail(e.currentTarget.value); setError(null); }} />
        </FormField>
        <FormField label="Name" htmlFor="adm-name"><TextInput id="adm-name" value={name} maxLength={80} placeholder="Optional" disabled={busy} onInput={(e) => setName(e.currentTarget.value)} /></FormField>
        {(Object.keys(FEATURES) as Feature[]).map((f) => (
          <FormField key={f} label="Features" hint={GIVES[f]}><Switch checked={features.includes(f)} disabled={busy} onChange={(on) => setFeatures(on ? [...features, f] : features.filter((x) => x !== f))}>{FEATURES[f]}</Switch></FormField>
        ))}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
