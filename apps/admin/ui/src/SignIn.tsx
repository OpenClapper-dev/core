/** The second factor in the admin board (#544): what each account has, its reset, and what the installation asks for. */
import { Badge, Banner, Button, Dialog, FormField, Segmented } from "@openclapper/design";
import { isStricter, type Requires } from "@openclapper/model";
import type { Act } from "./Accounts";
import { putSignIn, resetSecondFactor, type AdminUser, type SecondFactor, type Settings } from "./api";
import { confirm, toast } from "./hosts";
import { plural, Section } from "./shared";

type Has = Omit<SecondFactor, "mail">;
const kind = (h: SecondFactor, mail: boolean) => (h.app ? "app" : mail && h.mail ? "mail" : "none");
/** Whether a reset would change anything; the code by e-mail alone is what it goes back to. */
export const resets = (h: SecondFactor, mail: boolean) => h.app || h.passkeys > 0 || h.recovery > 0 || (mail && !h.mail);
/** How many accounts that can sign in have nothing but the password. */
export const without = (users: AdminUser[], mail: boolean) => users.filter((u) => u.status === "active" && kind(u.second_factor, mail) === "none" && !u.second_factor.passkeys).length;
/** What a reset takes away, in words; empty: nothing. */
export const removes = (h: Has) => [h.app ? "authenticator app" : "", h.passkeys ? plural(h.passkeys, "passkey") : "", h.recovery ? plural(h.recovery, "recovery code") : ""].filter(Boolean).join(", ").replace(/, ([^,]+)$/, " and $1");

export function Factors({ has, mail }: { has: SecondFactor; mail: boolean }) {
  const is = kind(has, mail);
  return (
    <span>
      {is === "mail" && <Badge icon="mail">Code by e-mail</Badge>}
      {is === "app" && <Badge icon="mobile">Authenticator app</Badge>}
      {is === "none" && <Badge tone="warning" icon="warning">None</Badge>}
      {has.passkeys > 0 && <Badge icon="key">{plural(has.passkeys, "passkey")}</Badge>}
    </span>
  );
}

/** Asks, resets, and says whether the person was told. */
export function Reset({ user, mail, act, onClose }: { user: AdminUser; mail: boolean; act: Act; onClose: () => void }) {
  const h = user.second_factor, what = removes(h), one = h.passkeys + h.recovery + (h.app ? 1 : 0) === 1;
  const reset = () => { onClose(); void act(async () => { const r = await resetSecondFactor(user.id); toast(`The second factor of ${user.email} is reset, ${r === "sent" ? "a mail tells them" : r === "failed" ? "but the mail to them was not sent" : "no mail was sent"}`, r === "failed" ? "warning" : "success"); }); };
  return (
    <Dialog fixed role="alertdialog" title="Reset the second factor?" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="danger" icon="undo" onClick={reset}>Reset</Button></>}>
      <div className="adm-dialog">
        <span><strong>{user.email}</strong>: {what ? <>the {what} {one ? "is" : "are"} removed, and every</> : "every"} session of the account ends.</span>
        <span>{mail ? "They sign in with their password and a code by e-mail, and set up the rest again. A mail tells them." : "They sign in with their password alone, and set it up again. This installation sends no mail: tell them yourself."}</span>
      </div>
    </Dialog>
  );
}

export const REQUIRE: Record<Requires, string> = { off: "Off", any: "Any second factor", strong: "Authenticator app or passkey" };
const SAYS: Record<Requires, string> = {
  off: "Each account can turn its own off.",
  any: "Nobody turns theirs off. Who had none when this was switched on was signed out; they set one up at their next sign-in.",
  strong: "A code by e-mail is not enough. Who had neither an authenticator app nor a passkey when this was switched on was signed out; they set one up at their next sign-in.",
};
/** The installation's settings for signing in. What depends on the environment is shown only. */
export function SignInSection({ settings: { sign_in: { require }, mail, passkeys }, act }: { settings: Settings; act: Act }) {
  const sends = mail.from !== null, phone = passkeys.packages.length > 0 && passkeys.certificates > 0;
  const save = async (next: Requires) => {
    if (next === require) return;
    if (isStricter(next, require) && !(await confirm({ title: `Require ${next === "any" ? "a second factor" : "an authenticator app or a passkey"}?`, message: "Accounts that have none are signed out now, in the Studio and on phones. They set one up at their next sign-in.", confirmLabel: "Require it" }))) return;
    await act(async () => { const n = await putSignIn({ require: next }); if (n) toast(`${plural(n, "account")} signed out`); });
  };
  return (
    <Section icon="lock" title="Sign-in">
      <div className="adm-settings">
        {!sends && require !== "off" && <Banner tone="warning" title="Without mail, the second factor is an authenticator app or a passkey">Nobody gets a code by e-mail here. An account that has neither sets one up before it gets in.</Banner>}
        <FormField label="Require a second factor" hint={SAYS[require]}>
          <div className="adm-line"><Segmented label="Require a second factor" value={require} onChange={(v) => void save(v as Requires)} options={(Object.keys(REQUIRE) as Requires[]).map((value) => ({ value, label: REQUIRE[value] }))} /></div>
        </FormField>
        <FormField label="Code by e-mail" hint={sends ? "Every account starts with it, until it sets up an authenticator app." : "Accounts start without a second factor. Each can set up an authenticator app and passkeys. How to send mail: docs/self-hosting.md, “Mail”."}>
          <div className="adm-line">{sends ? <><Badge tone="success" icon="check">On</Badge><span className="adm-meta">Resend, from {mail.from}</span></> : <Badge tone="warning" icon="warning">Off: this installation sends no mail</Badge>}</div>
        </FormField>
        <FormField label="Passkeys" hint={passkeys.host ? "A passkey works at this address only. After a move to another address everybody creates theirs again." : "They are made for the address of the installation."}>
          <div className="adm-line">{passkeys.host ? <><Badge tone="success" icon="check">On</Badge><span className="adm-meta">Made for {passkeys.host}</span></> : <Badge tone="warning" icon="warning">Off: APP_URL is not set</Badge>}</div>
        </FormField>
        <FormField label="Passkeys in the phone app" hint={phone ? undefined : "The app signs in with password and code only. How: docs/self-hosting.md, “The phone”."}>
          <div className="adm-line">{phone ? <><Badge tone="success" icon="check">On</Badge><span className="adm-meta">{passkeys.packages.join(", ")} · {plural(passkeys.certificates, "certificate")} · {passkeys.host}/.well-known/assetlinks.json</span></> : <Badge tone="warning" icon="warning">Off: ANDROID_PACKAGE and ANDROID_CERT_SHA256 are not set, or cannot be read</Badge>}</div>
        </FormField>
      </div>
    </Section>
  );
}
