// The admin plane with registrations (#749), rebuilt from `apps/admin/ui` (its CSS sets the page's body, so it cannot be
// loaded beside other boards): who waits, Approve and Reject with what they ask first, the audit trail, and the
// installation's settings for registration. Drawn only: nothing is saved.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { Badge, Banner, Button, Confirm, Dialog, EnvMarker, FormField, Icon, NumberInput, Segmented, Select, Switch, Table, TextInput, type IconName } from "@openclapper/design";
import { ADMIN_HOST, FROM, MIRA, OPERATOR } from "./kit";

const TABS = [{ value: "board", label: "Board", icon: "grid" }, { value: "monitoring", label: "Monitoring", icon: "histogram" }, { value: "audit", label: "Audit", icon: "history" }] as const;
const Section = ({ icon, title, action, children }: { icon: IconName; title: string; action?: ComponentChildren; children: ComponentChildren }) => <section className="rg-adm-sec"><h2><Icon name={icon} size={16} />{title}{action && <span className="rg-adm-sec__act">{action}</span>}</h2>{children}</section>;
const Tile = ({ label, value, sub }: { label: string; value: ComponentChildren; sub: ComponentChildren }) => <div className="rg-adm-tile"><span className="rg-adm-tile__label">{label}</span><span className="rg-adm-tile__value">{value}</span><span className="rg-adm-meta">{sub}</span></div>;
/** The admin board's page: its head with the tabs, and one tab's content. */
function Shell({ tab, children }: { tab: "board" | "audit"; children: ComponentChildren }) {
  return (
    <div className="rg-adm-page"><div className="rg-adm">
      <header className="rg-adm-head">
        <span className="rg-adm-brand">OpenClapper admin<EnvMarker env="production" /></span>
        <Segmented label="Page" value={tab} options={TABS.map((t) => ({ ...t }))} />
        <span className="rg-adm-meta">Signed in as {OPERATOR} (Cloudflare Access) · <span className="rg-adm-num">0.31.0 (dc2ea5e)</span></span>
      </header>
      {children}
    </div></div>
  );
}

type Waiting = { id: string; name: string; email: string; registered: string; confirmed: string };
const WAITING: Waiting[] = [
  { id: "w1", name: MIRA.name, email: MIRA.email, registered: "2 Jan 2027, 14:09", confirmed: "2 Jan 2027, 14:12" },
  { id: "w2", name: "Jonas Brandt", email: "jonas@example.net", registered: "2 Jan 2027, 14:31", confirmed: "2 Jan 2027, 14:40" },
];
type Status = "active" | "unconfirmed" | "rejected" | "blocked";
const ACCOUNTS: { id: string; name: string; email: string; status: Status; sessions: number; seen: string; ws: number; created: string; feature?: boolean }[] = [
  { id: "a1", name: "Lena Voss", email: "lena@example.org", status: "active", sessions: 3, seen: "2 Jan 2027", ws: 2, created: "19 Oct 2026", feature: true },
  { id: "a2", name: "Tarek Haddad", email: "tarek@example.org", status: "active", sessions: 1, seen: "30 Dec 2026", ws: 1, created: "4 Nov 2026" },
  { id: "a3", name: "Ines Moreau", email: "ines@example.com", status: "unconfirmed", sessions: 0, seen: "–", ws: 0, created: "1 Jan 2027" },
  { id: "a4", name: "Rob Calloway", email: "rob@example.net", status: "rejected", sessions: 0, seen: "–", ws: 0, created: "28 Dec 2026" },
  { id: "a5", name: "Sam Whitlock", email: "sam@example.org", status: "blocked", sessions: 0, seen: "12 Dec 2026", ws: 1, created: "21 Oct 2026" },
];
const STATUS: Record<Status, ComponentChildren> = {
  active: "Active",
  unconfirmed: <Badge icon="mail" title="Deleted 7 days after registering, unless confirmed">Unconfirmed</Badge>,
  rejected: <Badge tone="warning" icon="ban" title="Deleted 30 days after it was rejected">Rejected</Badge>,
  blocked: <Badge tone="danger" icon="ban">Blocked</Badge>,
};
const FILTER = [{ value: "all", label: "Every status" }, { value: "active", label: "Active" }, { value: "unconfirmed", label: "Unconfirmed" }, { value: "rejected", label: "Rejected" }, { value: "blocked", label: "Blocked" }];

/** Who confirmed their address and waits for the operator. Not there while nobody waits and registration is off. */
function WaitingList({ list, onApprove, onReject }: { list: Waiting[]; onApprove?: (w: Waiting) => void; onReject?: (w: Waiting) => void }) {
  return (
    <Section icon="hourglass" title={`Waiting for approval · ${list.length}`}>
      {list.length === 0 ? <div className="rg-adm-pad"><span className="rg-adm-meta">Nobody is waiting. Who registers and confirms their email shows here.</span></div> : (
        <Table columns={[{ key: "who", label: "Account" }, { key: "registered", label: "Registered", width: 170 }, { key: "confirmed", label: "Email confirmed", width: 170 }, { key: "act", label: "", width: 220 }]}
          rows={list.map((w) => ({
            id: w.id, who: <span className="rg-adm-who"><strong>{w.name}</strong><span className="rg-adm-meta">{w.email}</span></span>, registered: w.registered, confirmed: w.confirmed,
            act: <span className="rg-adm-act"><Button size="sm" variant="primary" icon="check" onClick={() => onApprove?.(w)}>Approve</Button><Button size="sm" variant="quiet" icon="ban" onClick={() => onReject?.(w)}>Reject</Button></span>,
          }))} />
      )}
    </Section>
  );
}
/** Every account as today, with the two new statuses and a filter by status. */
function Accounts() {
  const [filter, setFilter] = useState("all");
  const list = ACCOUNTS.filter((u) => filter === "all" || u.status === filter);
  return (
    <Section icon="users" title={`Accounts · ${ACCOUNTS.length}`} action={<Select size="sm" aria-label="Status" value={filter} onChange={setFilter} options={FILTER} />}>
      <form className="rg-adm-form" onSubmit={(e) => e.preventDefault()}>
        <TextInput size="sm" type="email" placeholder="Email" aria-label="Email" style={{ flex: "2 1 220px" }} /><TextInput size="sm" placeholder="Name (optional)" aria-label="Name" style={{ flex: "1 1 160px" }} />
        <Button type="submit" size="sm" variant="primary" icon="plus" disabled>New account</Button>
      </form>
      <Table columns={[{ key: "who", label: "Account" }, { key: "status", label: "Status", width: 120 }, { key: "features", label: "Features", width: 160 }, { key: "sessions", label: "Sessions", numeric: true, width: 80 }, { key: "seen", label: "Last seen", width: 110 }, { key: "ws", label: "Workspaces", numeric: true, width: 100 }, { key: "created", label: "Created", width: 110 }, { key: "act", label: "", width: 300 }]}
        rows={list.map((u) => ({
          id: u.id, who: <span className="rg-adm-who"><strong>{u.name}</strong><span className="rg-adm-meta">{u.email}</span></span>, status: STATUS[u.status],
          features: u.feature ? <Badge icon="extension">Flows and hardware</Badge> : <span className="rg-adm-meta">None</span>, sessions: u.sessions, seen: u.seen, ws: u.ws, created: u.created,
          act: (
            <span className="rg-adm-act">
              {u.status === "rejected" && <Button size="sm" variant="quiet" icon="check">Approve after all</Button>}
              {(u.status === "active" || u.status === "blocked") && <><Button size="sm" variant="quiet" icon="edit">Edit</Button><Button size="sm" variant="quiet" icon="lock">Password</Button><Button size="sm" variant="quiet" icon={u.status === "active" ? "ban" : "check"}>{u.status === "active" ? "Block" : "Unblock"}</Button></>}
              <Button size="sm" variant="danger" icon="trash">Delete</Button>
            </span>
          ),
        }))} />
    </Section>
  );
}

/** The Board tab with people waiting. `asks`: the dialog that is open, for the first of them. */
export const adminBoard = ({ asks, none }: { asks?: "approve" | "reject"; none?: boolean } = {}) => function AdminBoard() {
  const [dialog, setDialog] = useState<{ what: "approve" | "reject"; who: Waiting } | null>(asks ? { what: asks, who: WAITING[0] } : null);
  const [tell, setTell] = useState(true);
  const close = () => setDialog(null), list = none ? [] : WAITING;
  return (
    <Shell tab="board">
      <div className="rg-adm-tiles">
        <Tile label="Accounts" value={ACCOUNTS.length + list.length} sub={`2 active in 30 days · 1 blocked${list.length ? ` · ${list.length} waiting` : ""}`} />
        <Tile label="Workspaces" value={4} sub="6 projects" /><Tile label="Files" value="2,318" sub="1,204 photos" /><Tile label="Storage" value="3.42 GB" sub="photos in R2" />
      </div>
      <WaitingList list={list} onApprove={(who) => setDialog({ what: "approve", who })} onReject={(who) => setDialog({ what: "reject", who })} />
      <Accounts />
      {dialog?.what === "approve" && <Confirm fixed title={`Approve ${dialog.who.email}?`} confirmLabel="Approve" onCancel={close} onConfirm={close}
        message="They can sign in from now on and get a workspace of their own. A mail tells them." />}
      {dialog?.what === "reject" && (
        <Dialog fixed role="alertdialog" title={`Reject ${dialog.who.email}?`} onClose={close} footer={<><Button onClick={close}>Cancel</Button><Button variant="danger" icon="ban" onClick={close}>Reject</Button></>}>
          <div className="rg-adm-dialog">
            <span>They cannot sign in, and this address cannot register again for 30 days. After that their email, name and password are deleted. Until then you can approve them after all.</span>
            <Switch checked={tell} onChange={setTell}>Tell them by mail</Switch>
          </div>
        </Dialog>
      )}
    </Shell>
  );
};

const AUDIT: { id: string; when: string; action: string; icon: IconName; account: string; detail: string }[] = [
  { id: "1", when: "2 Jan 2027, 15:02:41", action: "Registration approved", icon: "check", account: MIRA.email, detail: "mail sent" },
  { id: "2", when: "2 Jan 2027, 15:02:10", action: "Registration rejected", icon: "ban", account: "jonas@example.net", detail: "no mail" },
  { id: "3", when: "29 Dec 2026, 10:15:33", action: "Registration approved", icon: "check", account: "rob@example.net", detail: "after a rejection · mail sent" },
  { id: "4", when: "27 Dec 2026, 09:40:02", action: "Settings changed", icon: "settings", account: "–", detail: `Mail when someone waits: ${OPERATOR}` },
  { id: "5", when: "27 Dec 2026, 09:39:48", action: "Settings changed", icon: "settings", account: "–", detail: "Registration: With approval" },
  { id: "6", when: "21 Dec 2026, 17:20:19", action: "Account changed", icon: "edit", account: "sam@example.org", detail: "blocked" },
];
/** The Audit tab with what this feature adds to it. */
export function AdminAudit() {
  return (
    <Shell tab="audit">
      <Section icon="history" title="Audit trail" action={<Button size="sm" variant="quiet" icon="refresh">Refresh</Button>}>
        <Table columns={[{ key: "when", label: "When", mono: true, width: 200 }, { key: "op", label: "Operator" }, { key: "action", label: "Action" }, { key: "account", label: "Account" }, { key: "detail", label: "Details" }]}
          rows={AUDIT.map((e) => ({ id: e.id, when: e.when, op: OPERATOR, action: <Badge icon={e.icon}>{e.action}</Badge>, account: e.account, detail: <span className="rg-adm-meta">{e.detail}</span> }))} />
      </Section>
    </Shell>
  );
}

/** The installation's settings for registration, a section of the Board tab. `mail`: whether it can send mail at all. */
export const adminSettings = ({ mail = true, on = true, turnstile = true }: { mail?: boolean; on?: boolean; turnstile?: boolean } = {}) => function AdminSettings() {
  const [mode, setMode] = useState(mail && on ? "approval" : "off"), [tell, setTell] = useState(mail && on), [to, setTo] = useState(mail && on ? OPERATOR : ""), [cap, setCap] = useState(50);
  const open = mode === "approval";
  return (
    <Shell tab="board">
      <Section icon="user" title="Registration">
        <div className="rg-adm-settings">
          {!mail && <Banner tone="warning" title="Registration needs outgoing mail">This installation sends no mail: RESEND_API_KEY and MAIL_FROM are not set. How: docs/self-hosting.md, “Mail”.</Banner>}
          <FormField label="Registration" hint={open ? "Anyone who reaches this installation can register. Nobody signs in before you approve them." : "Only you make accounts. The sign-in page has no link to register."}>
            <div className="rg-adm-line"><Segmented label="Registration" value={mode} onChange={setMode} disabled={!mail} options={[{ value: "off", label: "Off" }, { value: "approval", label: "With approval" }]} /></div>
          </FormField>
          <FormField label="When someone waits" hint="At most one mail per hour; it names everyone who waits.">
            <div className="rg-adm-line"><Switch checked={tell} disabled={!open} onChange={setTell}>Send a mail to</Switch><TextInput size="sm" type="email" aria-label="Address for the mail" placeholder="you@example.org" disabled={!open || !tell} value={to} onCommit={setTo} style={{ flex: "0 1 260px" }} /></div>
          </FormField>
          <FormField label="Waiting at most" htmlFor="rg-adm-cap" hint="With as many waiting, the sign-up form says that registration is closed for the moment.">
            <NumberInput id="rg-adm-cap" size="sm" min={1} max={500} value={cap} commitOnBlur disabled={!open} onChange={setCap} style={{ width: 96 }} />
          </FormField>
          <FormField label="Mail">
            <div className="rg-adm-line">{mail ? <><Badge tone="success" icon="check">Set</Badge><span className="rg-adm-meta">Resend, from {FROM}</span><Button size="sm" icon="send">Send a test mail to {OPERATOR}</Button></> : <Badge tone="warning" icon="warning">Not set</Badge>}</div>
          </FormField>
          <FormField label="Turnstile on the forms" hint={turnstile ? undefined : "Without it only the limits per address and per network hold back scripts. How: docs/self-hosting.md, “Turnstile”."}>
            <div className="rg-adm-line">{turnstile ? <><Badge tone="success" icon="check">On</Badge><span className="rg-adm-meta">Sign-up and Forgot password</span></> : <Badge tone="warning" icon="warning">Off: its keys are not set</Badge>}</div>
          </FormField>
        </div>
      </Section>
      <span className="rg-adm-meta">{ADMIN_HOST} · the section stands on the Board tab, under Workspaces.</span>
    </Shell>
  );
};
