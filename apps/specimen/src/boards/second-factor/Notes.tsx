// The board's pages of text (#544): what was looked up, with where; what somebody sees on `localhost`, as a
// self-hoster and after a hostname changed; every default with the setting that changes it; and the questions only
// the owner can answer, each with a recommendation.
import type { ComponentChildren } from "preact";
import { HOST, Page, Rec, Src, Veto } from "./kit";

const W3C = "https://www.w3.org/TR/webauthn-3/", MDN = "https://developer.mozilla.org/en-US/docs/Web/API/Web_Authentication_API";
const OWASP = "https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html";
const LOOKUPS: { title: string; found: ComponentChildren; so: ComponentChildren }[] = [
  { title: "A passkey, and who draws its dialog", found: <>A passkey is a discoverable credential: the site asks without naming one, and the browser or the system lists what it has for the site and asks for the screen lock (<Src href={MDN}>MDN, Web Authentication API</Src>). On Android the sheet is Credential Manager's (<Src href="https://developer.android.com/identity/passkeys/sign-in-with-passkeys">Android, Sign in with passkeys</Src>).</>, so: "Every such dialog is a dashed box on this board. It differs by browser, system and password manager." },
  { title: "Offered by the browser itself", found: <>A field with <code>autocomplete="username webauthn"</code> and a request with <code>mediation: "conditional"</code> lists passkeys beside saved passwords once the field is used; asked first with <code>getClientCapabilities().conditionalGet</code> (<Src href="https://web.dev/articles/passkey-form-autofill">web.dev, passkey form autofill</Src>, <Src href={MDN}>MDN</Src>).</>, so: "The email field does that, and the button stays for browsers that cannot (frames passkey-autofill, passkey-signin)." },
  { title: "What a site is told about a passkey", found: <>No device. The AAGUID names the authenticator's model, in practice the password manager; it can be all zeros and can be forged without attestation, which Android and Apple passkeys did not give as of March 2024. A community list maps it to a name. Recommended in a list: a name the person can change, the provider, created and last used (<Src href="https://web.dev/articles/webauthn-aaguid">web.dev, AAGUID</Src>, <Src href="https://github.com/passkeydeveloper/passkey-authenticator-aaguids">the list</Src>, <Src href="https://developer.android.com/identity/passkeys/manage-passkeys">Android, Manage passkeys</Src>).</>, so: "A passkey is listed by the name the person gave it, the browser and system that made it (as the request said), the date, and the provider where the list knows it. Never as a claimed device." },
  { title: "Synced or on one device", found: <>Two flags come with every use: backup eligibility is fixed for a passkey (“multi-device credential”), backup state says whether it is backed up now and can change. A site should keep the newest values, and see to another way in where a passkey is on one device (<Src href={W3C}>W3C WebAuthn Level 3</Src>, § 6.1.3).</>, so: "The list says “Synced” or “On one device” from these flags, and the offer says that a passkey in a password manager also works on other devices." },
  { title: "Removing a passkey", found: <>Removed on the server, it stays in the password manager and fails at the next try. The Signal API tells the manager: in Chrome 132 on desktop and Android; not in Firefox; the page contradicts itself on Safari (<Src href="https://developer.chrome.com/docs/identity/webauthn-signal-api">Chrome, Signal API</Src>). In an Android app from Android 15 with <code>androidx.credentials</code> 1.6.0-beta03 (<Src href="https://developer.android.com/identity/credential-manager/signal-api-rp">Android, Signal API</Src>).</>, so: "Removing says that a manager which can be told forgets it, and another may still list it. A removed passkey that is tried gets its own message (passkey-gone)." },
  { title: "Passkeys in an Android app", found: <>Credential Manager, from Android 9, with <code>androidx.credentials</code> and <code>credentials-play-services-auth</code>. The site must serve <code>/.well-known/assetlinks.json</code> over HTTPS, status 200, JSON, no redirect, fetchable by Google, with the relations <code>handle_all_urls</code> and <code>get_login_creds</code>, the package name and the SHA-256 of the signing certificate. The server accepts the origin <code>android:apk-key-hash:…</code> of that certificate (<Src href="https://developer.android.com/identity/credential-manager/prerequisites">Android, Prerequisites</Src>, <Src href="https://developer.android.com/identity/passkeys/create-passkeys">Create passkeys</Src>).</>, so: "The phone app is built for one installation, so that installation's Worker serves the file from two settings. Not set, or on a server Google cannot reach: the app has no passkey button." },
  { title: "Bound to the hostname", found: <>The id a passkey is made for must be the page's hostname or a registrable suffix of it (<Src href={W3C}>W3C</Src>, § 5.1.4.3). A file <code>/.well-known/webauthn</code> on the old address can let other addresses use it: Chrome and Safari, Firefox still considering in January 2026, five labels at most; a moved site is not what it describes (<Src href="https://web.dev/articles/webauthn-related-origin-requests">web.dev, Related Origin Requests</Src>).</>, so: "A passkey is made for the Studio's exact hostname. After a move the old ones are listed as not working here; nothing carries them over." },
  { title: "localhost", found: <><code>http://localhost</code> counts as secure (<Src href="https://developer.mozilla.org/en-US/docs/Web/Security/Secure_Contexts">MDN, Secure contexts</Src>), which is what the API asks for (<Src href={MDN}>MDN</Src>).</>, so: "Passkeys work in the local Studio, made for “localhost”. The phone against a local server has none: no association file Google could fetch." },
  { title: "Authenticator apps", found: <>The key goes into the app as <code>otpauth://totp/Issuer:account?secret=…&issuer=…</code>, Base32; the defaults are SHA-1, 6 digits, 30 seconds, and Google Authenticator ignores other values (<Src href="https://github.com/google/google-authenticator/wiki/Key-Uri-Format">Key URI format</Src>, archived 2021). Accept the current step and one before, never a code twice, never show the key again (<Src href={OWASP}>OWASP, MFA cheat sheet</Src>).</>, so: "The defaults, a QR code of that address and the key as text. The QR code is drawn by hand-written code, not a new dependency." },
  { title: "How strong a code by e-mail is", found: <>Easy, but it “relies entirely on the security of the email account”, and whether it is a second factor at all is debated (<Src href={OWASP}>OWASP</Src>). NIST: “Email SHALL NOT be used for out-of-band authentication” (<Src href="https://pages.nist.gov/800-63-4/sp800-63b.html">SP 800-63B</Src>, § 3.1.3.1). Passkeys with the screen lock are the phishing-resistant ones.</>, so: "The code by e-mail is the start, not the goal: an authenticator app replaces it, and the passkey is offered at once. See question 3." },
  { title: "Asking again, telling, limits, recovery", found: <>Ask for a factor again before the password or a factor changes; tell the person by another channel when a factor changed; recovery codes of at least 64 bits, each once; strict limits on tries, without a number (<Src href={OWASP}>OWASP</Src>). NIST's upper bound is 100 failed tries in a row (<Src href="https://pages.nist.gov/800-63-4/sp800-63b.html">SP 800-63B</Src>, § 3.2.2).</>, so: "Rows 5 and 6, and the numbers in the defaults." },
  { title: "Not found", found: <>How a browser tells a dialog that was closed from one that failed: <Src href="https://developer.mozilla.org/en-US/docs/Web/API/CredentialsContainer/create">MDN's page on create()</Src> does not say. On Android a cancel is an exception of its own.</>, so: "One page for both in the Studio (offer-failed). To look up in the build." },
];
/** What was read before drawing, with where, and what the board made of it. */
export function Lookups() {
  return (
    <Page>
      <h3>Looked up</h3>
      <p>Read on 2 January 2027. Left: what the page says. Right: what the board does with it.</p>
      <table><thead><tr><th>Topic</th><th>Found</th><th>So</th></tr></thead><tbody>{LOOKUPS.map((l) => <tr key={l.title}><th>{l.title}</th><td>{l.found}</td><td>{l.so}</td></tr>)}</tbody></table>
    </Page>
  );
}

const Sees = ({ children }: { children: ComponentChildren }) => <p className="sf-sees">{children}</p>;
/** Local development, a self-hosted installation, and one whose hostname changed: what the person sees. */
export function Hosts() {
  return (
    <Page>
      <h3>Local development and self-hosters</h3>
      <p>A passkey is made for one hostname and works nowhere else. The code by e-mail, the authenticator app and the recovery codes do not depend on it.</p>
      <div className="sf-cols">
        <section>
          <h4>On localhost</h4>
          <Sees>The Studio at localhost:5173 offers and takes passkeys as anywhere. They are made for “localhost” and live in that browser.</Sees>
          <Sees>No mail is sent: the Worker's log shows the code, as it shows the mails of the registration.</Sees>
          <Sees>The phone against the local server (make mobile) has no “Sign in with a passkey”: password, then the code from the log.</Sees>
          <p>The seeded dev@localhost is question 2.</p>
        </section>
        <section>
          <h4>A self-hosted installation</h4>
          <Sees>The Studio: nothing to set. Passkeys are made for the hostname it is opened at.</Sees>
          <Sees>The phone app: two settings, the app's package name and the fingerprint of the certificate it is signed with. The admin board shows whether they are set (frame admin-settings); without them the app signs in with password and code only.</Sees>
          <Sees>Without mail: no code by e-mail. Accounts start with the password alone, and each can set up an authenticator app and passkeys (frame security-nomail).</Sees>
          <p>The Worker serves <code>/.well-known/assetlinks.json</code> from the two settings. Google fetches it, so the hostname must be reachable from outside.</p>
        </section>
        <section>
          <h4>The hostname changes</h4>
          <Sees>At the new address no old passkey is offered, by the button or by the browser. Everybody signs in with the password and a code, and is offered a passkey again.</Sees>
          <Sees>Settings › Security lists the old ones as “Made for {HOST.replace("studio.", "studio.old.")}: does not work at this address”, to remove (frame moved).</Sees>
          <Sees>The same holds for a copy of an installation (staging): the passkeys that came with the data are listed and do not work there.</Sees>
          <p>The phone app is built for one address, so it is built again for the new one.</p>
        </section>
      </div>
    </Page>
  );
}

const DEFAULTS: [string, ComponentChildren, ComponentChildren][] = [
  ["The factors", <>A code by e-mail (where the installation sends mail), an authenticator app, passkeys. An account has <strong>one</strong> of the first two: the app, once set up, takes the place of the mail. Passkeys stand beside them.</>, "None."],
  ["What accounts start with", <>With mail: the code by e-mail, for every account, also those of today and those an administrator makes. Without mail: none. Who is signed in when this arrives stays signed in.</>, <>Settings › Security: each account turns its own off or sets up an app, unless “Require a second factor” is on.</>],
  ["When it is asked", <>After the right password, at every sign-in without a passkey. Never before the password, so the page tells a guesser nothing. A browser in use stays signed in for 30 days, the phone for 180, as today.</>, "None. No “remember this browser” box: the passkey is that."],
  ["The code by e-mail", <>6 digits, 10 minutes, one at a time: a new one ends the one before. 5 wrong tries end a code. “Send again” after 60 seconds; 5 mails an hour and 20 a day per account.</>, "Constants."],
  ["The authenticator app", <>6 digits every 30 seconds (SHA-1), the current code and the one before; a code works once. Set up with a QR code or the key as text, proved with a first code.</>, "None."],
  ["Limits per account", <>10 wrong codes of any kind in 15 minutes, then a wait. They count only after the right password, so nobody locks an account out by knowing its address. The limit per network of #749 stays.</>, "Constants."],
  ["Recovery codes", <>10, each once, 15 letters and digits. Shown once, with Copy and Download. Made with the authenticator app (the next dialog), or any time; new ones end the old. A mail tells when one was used.</>, "None."],
  ["No access at all", <>The page says to ask an administrator. Nothing else lets one in.</>, "None."],
  ["The administrator's reset", <>Removes the authenticator app, the passkeys and the recovery codes and ends every session; the account is back at what accounts start with. Asks first, is in the audit trail, a mail tells the person.</>, "None."],
  ["Require a second factor", <>Off. On: nobody turns theirs off; an account that has none (an installation without mail) sets up an authenticator app after its password, before it gets in. A code by e-mail counts (question 3).</>, "Admin board › Sign-in."],
  ["The passkey offer", <>After a sign-in with password and code (or password alone where there is no second factor), on a browser or phone that can keep passkeys and has none for this account marked. “Not now” asks again at the next such sign-in; “Don't ask on this device” is kept in that browser or on that phone.</>, "None."],
  ["A passkey signs in alone", <>It is asked with the screen lock (user verification required), which makes it two factors. The password and the code stay a way in (question 1).</>, "None."],
  ["The sign-in page", <>“Sign in with a passkey” under the form; first, as the main button, in a browser that made one. The email field lets the browser offer passkeys itself. A browser without passkeys shows the page of today.</>, "None."],
  ["How a passkey is listed", <>Its name (the browser and system that made it, until renamed), created, last used, the provider where known, “Synced” or “On one device”, and “Signed in with it now”. At most 20 per account.</>, "None."],
  ["Turning a factor on", <>Ends every other session of the account, in the Studio and on phones. The phone says why it asks again.</>, "None."],
  ["Asked again", <>Before changing the password, turning the second factor off, removing the authenticator app or a passkey, and making new recovery codes: the passkey where the session has one, else the code. Good for 10 minutes. An account without a second factor is asked for its password, as today.</>, "A constant."],
  ["The mails", <>The code; a passkey was added; the second factor was changed (one mail, it says what); a recovery code was used; reset by an administrator. Plain text and the same as HTML, as the registration's.</>, "None: they cannot be switched off."],
  ["Where it lives", <>Studio: a new page Settings › Security under You, and the password moves there from Account. Phone: Settings › Account › Security with the passkeys; the authenticator app and the recovery codes are set up in the Studio, opened from there in the browser and signed in.</>, "None."],
  ["Signed-in sessions", <>Not listed today, and not added here. The admin board keeps its count.</>, "None."],
  ["The phone", <>Passkeys through Android's Credential Manager, from Android 9, where the installation has the two settings. The app asks Android by itself when the form opens and the phone has a passkey at hand. Photos taken while signed out stay on the phone, as today.</>, "The installation's environment (ANDROID_PACKAGE, ANDROID_CERT_SHA256; names to settle in the build)."],
  ["Through the auth seam", <>The second factor belongs to the first-party provider, which alone has passwords. Another provider brings its own and shows no Security page.</>, "None."],
];
/** What was set without asking, each with the setting that would change it. */
export function Defaults() {
  return (
    <Page>
      <h3>Defaults and settings <Veto /></h3>
      <p>Everything here stands unless you say no. Where somebody could want it otherwise, the setting is named; “None” means one way only, “A constant” a number in the code.</p>
      <table><thead><tr><th>Topic</th><th>Default</th><th>Setting</th></tr></thead><tbody>{DEFAULTS.map(([topic, is, setting]) => <tr key={topic}><th>{topic}</th><td>{is}</td><td>{setting}</td></tr>)}</tbody></table>
    </Page>
  );
}

const QUESTIONS: { q: string; why: ComponentChildren; options: [string, ComponentChildren, boolean?][] }[] = [
  { q: "1 · With a passkey, do the password and the code stay a way in?", why: <>An account is as safe as its weakest way in. But a passkey kept on one device does not reach a new one, and a lost phone takes its passkey along.</>, options: [
    ["A · They stay", <>A new device signs in with the password and a code and gets its own passkey. What the board draws.</>, true],
    ["B · A switch “Passkeys only” per account", <>For who wants it: no password sign-in any more; a new device needs a synced passkey or a recovery code. More to build and more people locked out; can come later without changing A.</>],
  ] },
  { q: "2 · Local development: what does dev@localhost start with?", why: <>Locally the code is in the Worker's log. Every sign-in with curl (docs/development.md) and every fresh browser of a click-through is a new device.</>, options: [
    ["A · The seed turns its second factor off", <>The same switch every account has, set by the seed; no rule of its own in the code. Another seeded account keeps the code, so the step can be tried.</>, true],
    ["B · Like everybody: a code each time", <>Closest to production. Every script that signs in has to read the log first.</>],
    ["C · The seed sets up an authenticator app with a known key", <>Scripts compute the code. A key in the repository, and more to explain.</>],
  ] },
  { q: "3 · Does a code by e-mail count where the installation requires a second factor?", why: <>It is the weakest of the three (frame lookups): whoever reads the mailbox gets in, and “Forgot password?” goes to the same mailbox.</>, options: [
    ["A · Yes", <>“Require” then means: nobody turns theirs off. Nothing to do for anybody on an installation with mail.</>, true],
    ["B · No: an authenticator app or a passkey", <>Everybody sets one up at the next sign-in. Stronger, and a real step for every member of a team.</>],
    ["C · The administrator chooses", <>The setting gets three values: Off · Any · Authenticator app or passkey. Both of the above, one more thing to explain.</>],
  ] },
];
/** What only the owner can say. */
export function Questions() {
  return (
    <Page>
      <h3>Open questions</h3>
      <p>Three. Everything else is a default in the frame beside this one.</p>
      <div className="sf-cols">
        {QUESTIONS.map(({ q, why, options }) => (
          <section key={q}>
            <h4>{q}</h4>
            <p>{why}</p>
            <ul>{options.map(([name, says, rec]) => <li key={name} className={rec ? "is-pick" : undefined}><strong>{name}</strong>{rec && <Rec />}<br /><span>{says}</span></li>)}</ul>
          </section>
        ))}
      </div>
    </Page>
  );
}
