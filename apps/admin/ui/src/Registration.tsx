/** Registration in the admin board (#749): who waits with Approve and Reject, and the installation's settings for it. */
import { useEffect, useState } from "preact/hooks";
import { Badge, Banner, Button, Checkbox, Confirm, Dialog, FormField, NumberInput, Segmented, Switch, Table, TextInput } from "@openclapper/design";
import { emailProblem, MAX_WAITING, type RegistrationSettings } from "@openclapper/model";
import type { Act } from "./Accounts";
import { approveUser, putRegistration, rejectUser, sendTestMail, type AdminUser, type MailResult, type Settings } from "./api";
import { toast } from "./hosts";
import { moment, Section } from "./shared";

/** What became of the mail that goes with a decision. */
const told = (r: MailResult) => (r === "sent" ? "a mail tells them" : r === "failed" ? "but the mail to them was not sent" : "no mail was sent");
/** Asks, approves, and says so; also for an account that was rejected. */
export function Approve({ user, act, onClose }: { user: AdminUser; act: Act; onClose: () => void }) {
  const approve = () => { onClose(); void act(async () => { const r = await approveUser(user.id); toast(`${user.email} can sign in, ${told(r)}`, r === "failed" ? "warning" : "success"); }); };
  return <Confirm fixed title={`Approve ${user.email}?`} message="They can sign in from now on and get a workspace of their own. A mail tells them." confirmLabel="Approve" onCancel={onClose} onConfirm={approve} />;
}
/** How many addresses the dialog names. */
const NAMED = 8;
/** Asks, and rejects one or several, each on its own: one that cannot be rejected any more holds up no other. */
function Reject({ users, mail, act, onClose }: { users: AdminUser[]; mail: boolean; act: Act; onClose: () => void }) {
  const [tell, setTell] = useState(mail), one = users.length === 1 ? users[0] : null;
  const reject = () => {
    onClose();
    void act(async () => {
      if (one) { const r = await rejectUser(one.id, tell); toast(`${one.email} is rejected, ${told(r)}`, r === "failed" ? "warning" : "success"); return; }
      const failed: string[] = [];
      let unsent = 0;
      for (const u of users) { try { if ((await rejectUser(u.id, tell)) === "failed") unsent++; } catch { failed.push(u.email); } }
      toast([`${users.length - failed.length} of ${users.length} rejected`, ...(unsent ? [`${unsent} ${unsent === 1 ? "mail was" : "mails were"} not sent`] : []), ...(failed.length ? [`not rejected: ${failed.slice(0, 3).join(", ")}${failed.length > 3 ? "…" : ""}`] : [])].join(" · "), failed.length || unsent ? "warning" : "success");
    });
  };
  return (
    <Dialog fixed role="alertdialog" title={one ? `Reject ${one.email}?` : `Reject ${users.length} registrations?`} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="danger" icon="ban" onClick={reject}>Reject</Button></>}>
      <div className="adm-dialog">
        {!one && <span className="adm-meta">{users.slice(0, NAMED).map((u) => u.email).join(", ")}{users.length > NAMED ? ` and ${users.length - NAMED} more` : ""}</span>}
        <span>They cannot sign in, and {one ? "this address" : "these addresses"} cannot register again for 30 days. After that their email, name and password are deleted. Until then you can approve them after all.</span>
        <Switch checked={tell} disabled={!mail} onChange={setTell}>Tell them by mail</Switch>
      </div>
    </Dialog>
  );
}

/** Who confirmed their address and waits for the operator. Not there while nobody waits and registration is off. */
export function Waiting({ list, settings, act }: { list: AdminUser[]; settings: Settings; act: Act }) {
  const [approving, setApproving] = useState<AdminUser | null>(null), [rejecting, setRejecting] = useState<AdminUser[] | null>(null), [picked, setPicked] = useState<string[]>([]);
  // Who was decided on meanwhile is picked no more.
  const chosen = list.filter((u) => picked.includes(u.id));
  const mail = settings.mail.from !== null;
  if (!list.length && (settings.registration.mode === "off" || !mail)) return null;
  return (
    <Section icon="hourglass" title={`Waiting for approval · ${list.length}`} action={list.length > 1 && (
      <span className="adm-line">
        <Checkbox checked={chosen.length === list.length} indeterminate={chosen.length > 0 && chosen.length < list.length} onChange={(on) => setPicked(on ? list.map((u) => u.id) : [])}>Select all</Checkbox>
        <Button size="sm" variant="quiet" icon="ban" disabled={!chosen.length} onClick={() => setRejecting(chosen)}>{chosen.length ? `Reject ${chosen.length} selected` : "Reject selected"}</Button>
      </span>
    )}>
      {list.length === 0 ? <div className="adm-pad"><span className="adm-meta">Nobody is waiting. Who registers and confirms their email shows here.</span></div> : (
        <div className="adm-scroll">
          <Table columns={[...(list.length > 1 ? [{ key: "pick", label: "", width: 36 }] : []), { key: "who", label: "Account" }, { key: "registered", label: "Registered", width: 170 }, { key: "confirmed", label: "Email confirmed", width: 170 }, { key: "act", label: "", width: 220 }]}
            rows={list.map((u) => ({
              id: u.id, pick: <Checkbox aria-label={`Select ${u.email}`} checked={picked.includes(u.id)} onChange={(on) => setPicked(on ? [...picked, u.id] : picked.filter((x) => x !== u.id))} />, who: <span className="adm-who"><strong>{u.name ?? u.email}</strong>{u.name && <span className="adm-meta">{u.email}</span>}</span>, registered: moment(u.created_at), confirmed: moment(u.confirmed_at),
              act: <span className="adm-act"><Button size="sm" variant="primary" icon="check" onClick={() => setApproving(u)}>Approve</Button><Button size="sm" variant="quiet" icon="ban" onClick={() => setRejecting([u])}>Reject</Button></span>,
            }))} />
        </div>
      )}
      {approving && <Approve user={approving} act={act} onClose={() => setApproving(null)} />}
      {rejecting && <Reject users={rejecting} mail={mail} act={act} onClose={() => setRejecting(null)} />}
    </Section>
  );
}

/** The installation's settings for registration. Each is saved as it is set; what depends on the environment is shown only. */
export function Registration({ settings: { registration: reg, mail, turnstile }, me, act }: { settings: Settings; me: string; act: Act }) {
  const can = mail.from !== null, open = can && reg.mode === "approval";
  // On without an address: nothing is saved before there is one.
  const [notify, setNotify] = useState(reg.notify);
  useEffect(() => { setNotify(reg.notify); }, [reg.notify]);
  const save = (patch: Partial<RegistrationSettings>) => act(() => putRegistration(patch));
  const tell = (on: boolean) => {
    setNotify(on);
    const to = reg.notify_to || (emailProblem(me) ? "" : me);
    if (!on || to) void save({ notify: on, ...(on && to !== reg.notify_to ? { notify_to: to } : {}) });
  };
  return (
    <Section icon="user" title="Registration">
      <div className="adm-settings">
        {!can && <Banner tone="warning" title="Registration needs outgoing mail">This installation sends no mail: {mail.missing.join(", ").replace(/, ([^,]+)$/, " and $1")} {mail.missing.length === 1 ? "is" : "are"} not set. How: docs/self-hosting.md, “Mail”.</Banner>}
        <FormField label="Registration" hint={open ? "Anyone who reaches this installation can register. Nobody signs in before you approve them." : "Only you make accounts. The sign-in page has no link to register."}>
          <div className="adm-line"><Segmented label="Registration" value={open ? "approval" : "off"} onChange={(v) => void save({ mode: v as RegistrationSettings["mode"] })} disabled={!can} options={[{ value: "off", label: "Off" }, { value: "approval", label: "With approval" }]} /></div>
        </FormField>
        <FormField label="When someone waits" hint="At most one mail per hour; it names everyone who waits.">
          <div className="adm-line">
            <Switch checked={open && notify} disabled={!open} onChange={tell}>Send a mail to</Switch>
            <TextInput size="sm" type="email" aria-label="Address for the mail" placeholder="you@example.org" check={(t) => (t.trim() ? emailProblem(t.trim()) : null)} disabled={!open || !notify} value={reg.notify_to} onCommit={(v: string) => save(v.trim() ? { notify: true, notify_to: v.trim() } : { notify: false, notify_to: "" })} style={{ width: 260 }} />
          </div>
        </FormField>
        <FormField label="Waiting at most" htmlFor="adm-cap" hint="With as many waiting, the sign-up form says that registration is closed for the moment.">
          <NumberInput id="adm-cap" size="sm" min={1} max={MAX_WAITING} value={reg.cap} commitOnBlur disabled={!open} onChange={(cap) => save({ cap: Math.round(cap) })} style={{ width: 96 }} />
        </FormField>
        <FormField label="Mail">
          <div className="adm-line">{can ? <><Badge tone="success" icon="check">Set</Badge><span className="adm-meta">Resend, from {mail.from}</span><Button size="sm" icon="send" onClick={() => void act(async () => { await sendTestMail(); }, `Test mail sent to ${me}`)}>Send a test mail to {me}</Button></> : <Badge tone="warning" icon="warning">Not set</Badge>}</div>
        </FormField>
        <FormField label="Turnstile on the forms" hint={turnstile ? undefined : "Without it only the limits per address and per network hold back scripts. How: docs/self-hosting.md, “Turnstile”."}>
          <div className="adm-line">{turnstile ? <><Badge tone="success" icon="check">On</Badge><span className="adm-meta">Sign-up and Forgot password</span></> : <Badge tone="warning" icon="warning">Off: its keys are not set</Badge>}</div>
        </FormField>
      </div>
    </Section>
  );
}
