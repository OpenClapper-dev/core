// Settings › Security in the Studio (#544), a new page of "You" beside Account: the password (moved from Account), the
// second factor in use, the passkeys, the recovery codes, with the dialogs behind their buttons and the one that asks
// for the factor again. In a Settings window on the design system's `AppWindow` and `SettingsLayout`; the Studio's own
// Settings app needs its store. Drawn only: nothing is saved.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { AppIcon, AppWindow, Badge, Banner, Button, Checkbox, Dialog, FormField, Icon, SettingsGroup, SettingsLayout, TextInput } from "@openclapper/design";
import { clock, CodeInput, Go, MIRA, QrPlaceholder, TODAY } from "./kit";

const NAV = [
  { label: "You", items: [{ id: "appearance", label: "Appearance", icon: "palette" }, { id: "files", label: "Files", icon: "folder" }, { id: "taskbar", label: "Taskbar", icon: "taskbar" }, { id: "account", label: "Account", icon: "user" }, { id: "security", label: "Security", icon: "lock" }, { id: "shortcuts", label: "Shortcuts", icon: "keyboard" }, { id: "about", label: "About", icon: "info" }] },
  { label: "Workspaces", items: [{ id: "workspaces", label: "All workspaces", icon: "users" }, { id: "ws", label: "Mira Okafor", icon: "user" }] },
  { label: "Projects", items: [{ id: "projects", label: "All projects", icon: "files" }] },
] as const;

/**
 * A passkey as the account lists it. The name is the person's; `where` is the browser and system that made it, as the
 * request said; `provider` is the password manager its maker names (not known for every one); `synced` is what the
 * passkey itself says about being kept on more than one device. None of it names a device: the server is not told one.
 */
export interface Passkey { id: string; name: string; made: string; where: string; used: string; provider?: string; synced: boolean; now?: boolean; host?: string }
export const PASSKEYS: Passkey[] = [
  { id: "k1", name: "Chrome on Windows", made: TODAY, where: "Chrome on Windows", used: "today", synced: false, now: true },
  { id: "k2", name: "My phone", made: "28 Dec 2026", where: "OpenClapper on Android", used: "yesterday", provider: "Google Password Manager", synced: true },
  { id: "k3", name: "Laptop", made: "20 Dec 2026", where: "Chrome on macOS", used: "21 Dec 2026", provider: "Google Password Manager", synced: true },
];
const OLD = "studio.old.example";
/** The same list after the installation moved to another address. */
export const MOVED: Passkey[] = [{ ...PASSKEYS[1], host: OLD }, { ...PASSKEYS[2], host: OLD }, { ...PASSKEYS[0], id: "k4", used: "today" }];
export const RECOVERY = ["K7Q2M-9XDPT-4HWRC", "B3FZN-6TKLA-8YJQE", "R9WCD-2MHXV-5PGSU", "T4NKE-7QBZJ-3LFYA", "H8XPM-5DRGW-9CTVK", "Q2JLS-4VNYB-6EZHD", "W6TGA-8KCFR-2MXPN", "D5YHV-3SJQL-7BWKE", "N9BRZ-6XEMT-4GDCJ", "F3KQW-9LPHS-8VNYA"];

type Factor = "mail" | "app" | "none";
type Asks = "app-setup" | "codes" | "codes-new" | "rename" | "remove" | "off" | "app-remove" | "again-app" | "again-mail" | "again-passkey" | "again-wrong";
interface Props { factor?: Factor; keys?: Passkey[]; codes?: { left: number; made: string } | null; required?: boolean; mail?: boolean; asks?: Asks }

const Row = ({ title, badge, note, children }: { title: string; badge?: ComponentChildren; note: ComponentChildren; children?: ComponentChildren }) => (
  <div className="sf-row"><span><strong>{title}</strong>{badge}<br /><span className="sf-note">{note}</span></span>{children && <span className="sf-row__act">{children}</span>}</div>
);
const InUse = () => <Badge tone="success" icon="check">In use</Badge>;
/** A question with its consequence and two buttons; the one that takes something away is red. */
const Ask = ({ title, children, label, danger, onClose }: { title: string; children: ComponentChildren; label: string; danger?: boolean; onClose: () => void }) => (
  <Dialog fixed role="alertdialog" title={title} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant={danger ? "danger" : "primary"} onClick={onClose}>{label}</Button></>}><div className="sf-form">{children}</div></Dialog>
);

/** One passkey of the list. */
function KeyRow({ k }: { k: Passkey }) {
  return (
    <li>
      <Icon name="key" />
      <span className="sf-keys__main">
        <span><strong>{k.name}</strong>{k.now && <Badge tone="accent" icon="check">Signed in with it now</Badge>}{k.host ? <Badge tone="warning" icon="warning">Made for {k.host}</Badge> : <Badge icon={k.synced ? "cloud" : "desktop"}>{k.synced ? "Synced" : "On one device"}</Badge>}</span>
        <span className="sf-note">{k.host ? "Does not work at this address." : <>Created {k.made} in {k.where}{k.provider && <> · {k.provider}</>} · Last used {k.used}</>}</span>
      </span>
      <span className="sf-row__act"><Button size="sm" variant="quiet" icon="edit" label={`Rename ${k.name}`} /><Button size="sm" variant="quiet" icon="trash" label={`Remove ${k.name}`} /></span>
    </li>
  );
}

/** What asks for the factor again before something that weakens the account: a passkey where the session has one, else the code. */
function Again({ how, before, onClose }: { how: "app" | "mail" | "passkey" | "wrong"; before: string; onClose: () => void }) {
  const [code, setCode] = useState(how === "wrong" ? "118 204" : "");
  return (
    <Dialog fixed title="Confirm it is you" className="sf-dialog" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button>{how !== "passkey" && <Button variant="primary" onClick={onClose}>Continue</Button>}</>}>
      <div className="sf-form">
        <p className="sf-note">{before}</p>
        {how === "passkey" && <><Button variant="primary" icon="key">Use your passkey</Button><Go>Use a code instead</Go></>}
        {how === "mail" && <>
          <FormField label="Code" htmlFor="sf-again" hint={<>We sent it to {MIRA.masked}. It works for 10 minutes.</>}><CodeInput id="sf-again" value={code} onValue={setCode} /></FormField>
          <Button icon="send" disabled>Send again in {clock(52)}</Button>
        </>}
        {(how === "app" || how === "wrong") && <>
          <FormField label="Code from your authenticator app" htmlFor="sf-again" error={how === "wrong" ? "Not the right code. Wait for the next one and try again." : undefined}><CodeInput id="sf-again" value={code} onValue={setCode} invalid={how === "wrong"} /></FormField>
          <Go>Use a recovery code</Go>
        </>}
        <p className="sf-note">Not asked again for 10 minutes.</p>
      </div>
    </Dialog>
  );
}

/** Scanning the key into an authenticator app and proving it with the first code. */
function AppSetup({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState("");
  return (
    <Dialog fixed title="Set up an authenticator app" className="sf-dialog sf-dialog--wide" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={onClose}>Turn on</Button></>}>
      <div className="sf-form">
        <div className="sf-setup">
          <div className="sf-qrbox"><QrPlaceholder /><span>Drawn for the board, not a code</span></div>
          <ol>
            <li>Scan this with the app. Or type the key into it:<div className="sf-secret"><code>JBSW Y3DP EHPK 3PXP 6WQL N4RD GE2T SMZY</code><Button size="sm" variant="quiet" icon="copy" label="Copy the key" /></div></li>
            <li><FormField label="Enter the code the app shows" htmlFor="sf-setup-code"><CodeInput id="sf-setup-code" value={code} onValue={setCode} /></FormField></li>
          </ol>
        </div>
        <p className="sf-note">Turning it on signs out your other browsers and phones. Codes by e-mail stop; your passkeys keep working.</p>
      </div>
    </Dialog>
  );
}

/** The recovery codes, the one time they are shown. */
function Codes({ onClose }: { onClose: () => void }) {
  const [kept, setKept] = useState(false);
  return (
    <Dialog fixed title="Your recovery codes" className="sf-dialog" footer={<Button variant="primary" disabled={!kept} onClick={onClose}>Done</Button>}>
      <div className="sf-form">
        <p className="sf-note">Shown this once. Each signs in once, in place of a code. Keep them where you keep passwords, not in your mailbox.</p>
        <ul className="sf-codes">{RECOVERY.map((c) => <li key={c}>{c}</li>)}</ul>
        <span className="sf-row__act"><Button icon="copy">Copy</Button><Button icon="download">Download</Button></span>
        <Checkbox checked={kept} onChange={setKept}>I have kept them</Checkbox>
      </div>
    </Dialog>
  );
}

/** Settings › Security. `asks`: the dialog that is open. */
export const security = ({ factor = "mail", keys = [], codes = null, required, mail = true, asks }: Props = {}) => function Security() {
  const [open, setOpen] = useState<Asks | undefined>(asks), [name, setName] = useState("My phone"), close = () => setOpen(undefined);
  const stays = mail ? "Signing in on a device without a passkey asks for a code by e-mail again." : "Your password alone then signs in on a device without a passkey.";
  return (
    <div className="sf-desk">
      <AppWindow title="Settings · Security" icon={<AppIcon kind="app" glyph="settings" color={0} size={16} />} focused resizable={false} onClose={() => {}} onMinimize={() => {}} onMaximize={() => {}} style={{ left: 120, top: 20, width: 1040, height: "calc(100% - 40px)", minWidth: 0 }}>
        <SettingsLayout value="security" title="Security" sections={NAV.map((s) => ({ label: s.label, items: s.items.map((i) => ({ ...i })) }))}>
          <SettingsGroup title="Password">
            <div className="sf-row"><p className="sf-note">Changing it signs out your other browsers and phones.</p><Button icon="lock">Change password</Button></div>
          </SettingsGroup>
          <SettingsGroup title="Second factor">
            {required && <Banner tone="info" icon="lock" title="This installation requires a second factor">{mail ? "It can be changed, not turned off." : "The authenticator app can be set up again, not removed."}</Banner>}
            <p className="sf-note">Asked after your password on a device without a passkey.</p>
            <Row title="Code by e-mail" badge={factor === "mail" && <InUse />} note={!mail ? "This installation sends no mail." : factor === "mail" ? `Sent to ${MIRA.email}.` : factor === "app" ? "Not used while an authenticator app is set up." : "Off: your password alone signs in."}>
              {mail && factor === "mail" && <Button disabled={required} onClick={() => setOpen("off")}>Turn off</Button>}
              {mail && factor === "none" && <Button>Turn on</Button>}
            </Row>
            <Row title="Authenticator app" badge={factor === "app" && <InUse />} note={factor === "app" ? "Set up 28 Dec 2026." : mail ? "A code from an app on your phone, in place of the mail." : "A code from an app on your phone."}>
              {factor === "app" ? (required && !mail ? <Button onClick={() => setOpen("app-setup")}>Set up again</Button> : <Button onClick={() => setOpen("app-remove")}>Remove</Button>) : <Button icon="mobile" onClick={() => setOpen("app-setup")}>Set up</Button>}
            </Row>
          </SettingsGroup>
          <SettingsGroup title="Passkeys">
            <div className="sf-row"><p className="sf-note">A device with a passkey signs in with its screen lock, without password and code.</p><Button icon="plus">Create a passkey</Button></div>
            {keys.length ? <ul className="sf-keys">{keys.map((k) => <KeyRow key={k.id} k={k} />)}</ul> : <p className="sf-note">No passkey yet.</p>}
          </SettingsGroup>
          <SettingsGroup title="Recovery codes">
            <div className="sf-row">
              <p className="sf-note">{codes ? <><strong>{codes.left} of 10 left</strong>, made {codes.made}. Each signs in once when you can get no code.</> : "None. A recovery code signs in once when you can get no code."}</p>
              <Button onClick={() => setOpen(codes ? "codes-new" : "codes")}>{codes ? "Make new ones" : "Make recovery codes"}</Button>
            </div>
          </SettingsGroup>
        </SettingsLayout>
      </AppWindow>
      {open === "app-setup" && <AppSetup onClose={close} />}
      {open === "codes" && <Codes onClose={close} />}
      {open === "codes-new" && <Ask title="Make new recovery codes?" label="Make new ones" onClose={close}><span>The {codes?.left ?? 8} that are left stop working.</span></Ask>}
      {open === "rename" && (
        <Dialog fixed title="Rename passkey" className="sf-dialog" onClose={close} footer={<><Button onClick={close}>Cancel</Button><Button variant="primary" onClick={close}>Rename</Button></>}>
          <FormField label="Name" htmlFor="sf-rename"><TextInput id="sf-rename" maxLength={60} value={name} onInput={(e) => setName(e.currentTarget.value)} /></FormField>
        </Dialog>
      )}
      {open === "remove" && <Ask title="Remove “My phone”?" label="Remove" danger onClose={close}><span>It stops signing in at once: where it was used, the password and a code are asked again.</span><span className="sf-note">A browser or password manager that can be told forgets it too. Another may still list it; it does nothing here.</span></Ask>}
      {open === "off" && <Ask title="Turn off the second factor?" label="Turn off" danger onClose={close}><span>Your password alone then signs in on any device. Passkeys keep working.</span></Ask>}
      {open === "app-remove" && <Ask title="Remove the authenticator app?" label="Remove" danger onClose={close}><span>{stays} Your recovery codes stay.</span></Ask>}
      {open === "again-app" && <Again how="app" before="Before your password is changed." onClose={close} />}
      {open === "again-wrong" && <Again how="wrong" before="Before your password is changed." onClose={close} />}
      {open === "again-mail" && <Again how="mail" before="Before the second factor is turned off." onClose={close} />}
      {open === "again-passkey" && <Again how="passkey" before="Before “My phone” is removed." onClose={close} />}
    </div>
  );
};
