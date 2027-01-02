// The admin plane with the second factor (#544), rebuilt from `apps/admin/ui` (its CSS sets the page's body, so it
// cannot be loaded beside other boards): what each account has, "Reset" with what it asks first, the audit trail, and
// the installation's settings for signing in. Drawn only: nothing is saved.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { Badge, Banner, Button, Dialog, EnvMarker, FormField, Icon, Segmented, Switch, Table, type IconName } from "@openclapper/design";
import { ADMIN_HOST, FROM, HOST, MIRA, OPERATOR, TODAY } from "./kit";

const TABS = [{ value: "board", label: "Board", icon: "grid" }, { value: "monitoring", label: "Monitoring", icon: "histogram" }, { value: "audit", label: "Audit", icon: "history" }] as const;
const Section = ({ icon, title, children }: { icon: IconName; title: string; children: ComponentChildren }) => <section className="sf-adm-sec"><h2><Icon name={icon} size={16} />{title}</h2>{children}</section>;
const Tile = ({ label, value, sub }: { label: string; value: ComponentChildren; sub: ComponentChildren }) => <div className="sf-adm-tile"><span className="sf-adm-tile__label">{label}</span><span className="sf-adm-tile__value">{value}</span><span className="sf-adm-meta">{sub}</span></div>;
/** The admin board's page: its head with the tabs, and one tab's content. */
function Shell({ tab, children }: { tab: "board" | "audit"; children: ComponentChildren }) {
  return (
    <div className="sf-adm-page"><div className="sf-adm">
      <header className="sf-adm-head">
        <span className="sf-adm-brand">OpenClapper admin<EnvMarker env="production" /></span>
        <Segmented label="Page" value={tab} options={TABS.map((t) => ({ ...t }))} />
        <span className="sf-adm-meta">Signed in as {OPERATOR} (Cloudflare Access) · <span className="sf-num">0.32.0 (db74b68)</span></span>
      </header>
      {children}
    </div></div>
  );
}

/** What an account has: the code by e-mail or an authenticator app, its passkeys, its recovery codes. */
interface Has { factor: "mail" | "app" | "none"; keys: number; codes: number }
type Status = "active" | "blocked";
interface Account extends Has { id: string; name: string; email: string; status: Status; sessions: number; seen: string; ws: number; created: string; feature?: boolean }
const ACCOUNTS: Account[] = [
  { id: "a1", name: "Lena Voss", email: "lena@example.org", status: "active", factor: "app", keys: 2, codes: 8, sessions: 3, seen: TODAY, ws: 2, created: "19 Oct 2026", feature: true },
  { id: "a2", name: MIRA.name, email: MIRA.email, status: "active", factor: "mail", keys: 1, codes: 0, sessions: 2, seen: TODAY, ws: 1, created: "2 Jan 2027" },
  { id: "a3", name: "Tarek Haddad", email: "tarek@example.org", status: "active", factor: "mail", keys: 0, codes: 0, sessions: 1, seen: "30 Dec 2026", ws: 1, created: "4 Nov 2026" },
  { id: "a4", name: "Jonas Brandt", email: "jonas@example.net", status: "active", factor: "none", keys: 0, codes: 0, sessions: 1, seen: "29 Dec 2026", ws: 1, created: "12 Nov 2026" },
  { id: "a5", name: "Sam Whitlock", email: "sam@example.org", status: "blocked", factor: "app", keys: 0, codes: 10, sessions: 0, seen: "12 Dec 2026", ws: 1, created: "21 Oct 2026" },
];
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
/** Whether there is anything a reset would remove; the code by e-mail alone is what a reset goes back to. */
const resets = (h: Has, mail: boolean) => h.factor === "app" || h.keys > 0 || h.codes > 0 || (mail && h.factor === "none");
function Factors({ has, mail }: { has: Has; mail: boolean }) {
  const factor = has.factor === "mail" && !mail ? "none" : has.factor;
  return (
    <span className="sf-adm-factors">
      {factor === "mail" && <Badge icon="mail">Code by e-mail</Badge>}
      {factor === "app" && <Badge icon="mobile">Authenticator app</Badge>}
      {factor === "none" && <Badge tone="warning" icon="warning">None</Badge>}
      {has.keys > 0 && <Badge icon="key">{plural(has.keys, "passkey")}</Badge>}
    </span>
  );
}
/** What a reset says it removes, in words. */
const removes = (h: Has) => [h.factor === "app" ? "authenticator app" : "", h.keys ? plural(h.keys, "passkey") : "", h.codes ? plural(h.codes, "recovery code") : ""].filter(Boolean).join(", ").replace(/, ([^,]+)$/, " and $1");

/**
 * The Board tab's Accounts with the column "Second factor". `asks`: the reset's dialog is open for the first account.
 * `mail`: whether the installation sends mail, which says what a reset goes back to.
 */
export const adminAccounts = ({ asks, mail = true }: { asks?: boolean; mail?: boolean } = {}) => function AdminAccounts() {
  const [who, setWho] = useState<Account | null>(asks ? ACCOUNTS[0] : null), close = () => setWho(null);
  const none = ACCOUNTS.filter((a) => (mail ? a.factor === "none" : a.factor !== "app") && a.keys === 0).length;
  return (
    <Shell tab="board">
      <div className="sf-adm-tiles">
        <Tile label="Accounts" value={ACCOUNTS.length} sub={`4 active in 30 days · 1 blocked · ${none} without a second factor`} />
        <Tile label="Workspaces" value={4} sub="6 projects" /><Tile label="Files" value="2,318" sub="1,204 photos" /><Tile label="Storage" value="3.42 GB" sub="photos in R2" />
      </div>
      <Section icon="users" title={`Accounts · ${ACCOUNTS.length}`}>
        <Table columns={[{ key: "who", label: "Account" }, { key: "status", label: "Status", width: 100 }, { key: "factors", label: "Second factor", width: 330 }, { key: "features", label: "Features", width: 150 }, { key: "sessions", label: "Sessions", numeric: true, width: 76 }, { key: "seen", label: "Last seen", width: 104 }, { key: "ws", label: "Workspaces", numeric: true, width: 96 }, { key: "created", label: "Created", width: 104 }, { key: "act", label: "", width: 336 }]}
          rows={ACCOUNTS.map((u) => ({
            id: u.id, who: <span className="sf-adm-who"><strong>{u.name}</strong><span className="sf-adm-meta">{u.email}</span></span>,
            status: u.status === "active" ? "Active" : <Badge tone="danger" icon="ban">Blocked</Badge>,
            factors: <span className="sf-adm-has"><Factors has={u} mail={mail} />{resets(u, mail) && <Button size="sm" variant="quiet" icon="undo" aria-label={`Reset the second factor of ${u.email}`} onClick={() => setWho(u)}>Reset</Button>}</span>,
            features: u.feature ? <Badge icon="extension">Flows and hardware</Badge> : <span className="sf-adm-meta">None</span>, sessions: u.sessions, seen: u.seen, ws: u.ws, created: u.created,
            act: <span className="sf-adm-act"><Button size="sm" variant="quiet" icon="edit">Edit</Button><Button size="sm" variant="quiet" icon="lock">Password</Button><Button size="sm" variant="quiet" icon={u.status === "active" ? "ban" : "check"}>{u.status === "active" ? "Block" : "Unblock"}</Button><Button size="sm" variant="danger" icon="trash">Delete</Button></span>,
          }))} />
      </Section>
      {who && (
        <Dialog fixed role="alertdialog" title="Reset the second factor?" onClose={close} footer={<><Button onClick={close}>Cancel</Button><Button variant="danger" icon="undo" onClick={close}>Reset</Button></>}>
          <div className="sf-form">
            <span><strong>{who.email}</strong>: {removes(who) ? <>the {removes(who)} {who.keys + who.codes + (who.factor === "app" ? 1 : 0) === 1 ? "is" : "are"} removed, and every</> : "every"} session of the account ends.</span>
            <span>{mail ? "They sign in with their password and a code by e-mail, and set up the rest again. A mail tells them." : "They sign in with their password alone, and set it up again. This installation sends no mail: tell them yourself."}</span>
          </div>
        </Dialog>
      )}
    </Shell>
  );
};

const AUDIT: { id: string; when: string; action: string; icon: IconName; account: string; detail: string }[] = [
  { id: "1", when: `${TODAY}, 16:31:07`, action: "Second factor reset", icon: "undo", account: "lena@example.org", detail: "authenticator app, 2 passkeys, 8 recovery codes · 3 sessions ended · mail sent" },
  { id: "2", when: `${TODAY}, 16:02:55`, action: "Settings changed", icon: "settings", account: "–", detail: "Require a second factor: on" },
  { id: "3", when: `${TODAY}, 15:02:41`, action: "Registration approved", icon: "check", account: MIRA.email, detail: "mail sent" },
  { id: "4", when: "29 Dec 2026, 10:15:33", action: "Second factor reset", icon: "undo", account: "jonas@example.net", detail: "1 passkey · 1 session ended · the mail was not sent" },
  { id: "5", when: "21 Dec 2026, 17:20:19", action: "Account changed", icon: "edit", account: "sam@example.org", detail: "blocked" },
];
/** The Audit tab with what this feature adds to it. */
export function AdminAudit() {
  return (
    <Shell tab="audit">
      <Section icon="history" title="Audit trail">
        <Table columns={[{ key: "when", label: "When", mono: true, width: 200 }, { key: "op", label: "Operator" }, { key: "action", label: "Action" }, { key: "account", label: "Account" }, { key: "detail", label: "Details" }]}
          rows={AUDIT.map((e) => ({ id: e.id, when: e.when, op: OPERATOR, action: <Badge icon={e.icon}>{e.action}</Badge>, account: e.account, detail: <span className="sf-adm-meta">{e.detail}</span> }))} />
      </Section>
    </Shell>
  );
}

/**
 * The installation's settings for signing in, a section of the Board tab under Registration. `mail`: whether it sends
 * mail. `required`: "Require a second factor". `phone`: whether the two settings for the phone app's passkeys are set.
 */
export const adminSettings = ({ mail = true, required = false, phone = true }: { mail?: boolean; required?: boolean; phone?: boolean } = {}) => function AdminSettings() {
  const [on, setOn] = useState(required);
  return (
    <Shell tab="board">
      <Section icon="lock" title="Sign-in">
        <div className="sf-adm-settings">
          {!mail && on && <Banner tone="warning" title="Without mail, the second factor is an authenticator app">Nobody gets a code by e-mail here. An account without an authenticator app sets one up before it gets in.</Banner>}
          <FormField label="Second factor" hint={on ? "Nobody turns theirs off. An account that has none sets one up at its next sign-in; who is signed in stays so until then." : "Each account can turn its own off."}>
            <div className="sf-adm-line"><Switch checked={on} onChange={setOn}>Require a second factor</Switch></div>
          </FormField>
          <FormField label="Code by e-mail" hint={mail ? "Every account starts with it, until it sets up an authenticator app." : "Accounts start without a second factor. Each can set up an authenticator app and passkeys. How to send mail: docs/self-hosting.md, “Mail”."}>
            <div className="sf-adm-line">{mail ? <><Badge tone="success" icon="check">On</Badge><span className="sf-adm-meta">Resend, from {FROM}</span></> : <Badge tone="warning" icon="warning">Off: this installation sends no mail</Badge>}</div>
          </FormField>
          <FormField label="Passkeys" hint="A passkey works at this address only. After a move to another address everybody creates theirs again.">
            <div className="sf-adm-line"><Badge tone="success" icon="check">On</Badge><span className="sf-adm-meta">Made for {HOST}</span></div>
          </FormField>
          <FormField label="Passkeys in the phone app" hint={phone ? undefined : "The app signs in with password and code only. How: docs/self-hosting.md, “The phone”."}>
            <div className="sf-adm-line">{phone ? <><Badge tone="success" icon="check">On</Badge><span className="sf-adm-meta">org.openclapper · 2 certificates · {HOST}/.well-known/assetlinks.json</span></> : <Badge tone="warning" icon="warning">Off: ANDROID_PACKAGE and ANDROID_CERT_SHA256 are not set</Badge>}</div>
          </FormField>
        </div>
      </Section>
      <span className="sf-adm-meta">{ADMIN_HOST} · the section stands on the Board tab, under Registration.</span>
    </Shell>
  );
};
