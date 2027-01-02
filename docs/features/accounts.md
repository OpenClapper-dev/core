# Accounts and workspaces

Epic [#107](https://github.com/OpenClapper-dev/core/issues/107). OpenClapper has users, and every project belongs to a **workspace**. One installation (one Worker with its D1 and R2) is a closed world: users, workspaces and data never reach another installation.

## Accounts

- **Sign-in** is email + password and, where the account has one, a [second factor](#the-second-factor), or a passkey alone (`apps/worker/src/authn/`). Accounts are made by an administrator: the admin board (#116), or `node scripts/user.mjs --email … [--remote]` ([development](../development.md)). Where the installation has it switched on, people [register](#registering) and an administrator approves them.
- **Sessions** are opaque tokens, stored hashed. The Studio keeps its session in an HttpOnly cookie for 30 days; the phone keeps a bearer token for 180 days. Both slide while in use. A session that ends (it expires, or the account is blocked or signed out elsewhere) shows the sign-in page at the next request.
- The message for an unknown email and for a wrong password is the same, and both cost the same time. Signing in is limited per network: fifty tries in a quarter of an hour that do not sign in, then, also for the right password, "Too many tries" with the wait (#749). Before the right password there is **no limit per account** (#224): the lockout was dropped (anyone could lock an account out with it, and its 429 told a guesser the email exists). After it there is one, on codes ([below](#the-second-factor)). `users.failed_logins` and `locked_until` stay in the schema, unused.
- **Changing one's password** (#148): Settings › Security in the Studio, Settings › Account › Change password on the phone. With a second factor that is asked for first. The current password, then the new one twice (at least 10 characters, the same rule as everywhere). A wrong current password is refused (403) and counts as a wrong code does. Every other session of the account ends; the one that changed it stays signed in. Only an administrator can change an account's email or name (admin board › Edit).

## The second factor

Issue [#544](https://github.com/OpenClapper-dev/core/issues/544). The constants and the one rule for what is asked (`askAfterPassword`) are in `packages/model/src/secondFactor.ts`; the Worker's part in `apps/worker/src/authn/`: `factors.ts` (the step, the codes, proving it again), `second-factor.ts` and `passkeys.ts` (the routes), `webauthn.ts` and `totp.ts` (the checks, on Web Crypto, without a library), `secrets.ts`, `place.ts`.

| An account has | |
| --- | --- |
| A code by e-mail | Every account starts with it where the installation sends [mail](../self-hosting.md#mail), also those from before; each can turn it off |
| or an authenticator app | In its place, once set up in the Studio: a QR code (or the key to type), proved with a first code |
| Passkeys | Beside either, at most 20. A passkey is unlocked by its person (screen lock, fingerprint, PIN), so it signs in alone. Password and code stay a way in for a device without one |
| Recovery codes | Ten, each once, in place of a code. Made with the authenticator app or any time, shown once; new ones end the old |

**Signing in.** After the right password comes the factor, never before, so the page tells a guesser nothing. Between the two is a step that grants nothing: 30 minutes, bound to the browser (an HttpOnly cookie for `/api/auth`) or the phone that started it, ended by a change of the password, a factor or the account's state. Then, in a browser or on a phone that can keep passkeys and has none of the account: "Is this device yours?", the offer of a passkey; "Don't ask" is kept there. Nobody who was signed in when this came was signed out.

- **The code by e-mail**: six digits for ten minutes, for the sign-in that asked for it, once. Five wrong tries end it. Another after a minute; five mails an hour and twenty a day per account; proving it again in a session has as many of its own.
- **The authenticator app**: the current code or the one before, each once.
- **Ten wrong codes** of any kind within a day, then a wait: 15 minutes, and in a row an hour, four hours, a day. Each wait mails the person once, since whoever typed them has the password or a session. Signing in with the factor starts all of it anew (a wait that is on goes on); a new password or the administrator's reset ends the wait at once and gives the mails back. Only who has the right password gets there, so nobody locks an account out by knowing its address. A passkey still signs in.
- **Nothing to get a code with**: an administrator [resets](admin.md#sign-in) the second factor. Nothing else lets one in.

**Passkeys** are made for the hostname of the installation's `APP_URL`, and work at no other. After a move they are listed as "Made for …" and do nothing; everybody signs in with password and code and gets new ones. The same holds for a copy of an installation. The browser lists them by itself under the email field; the button stands first in a browser that made one. A passkey is listed by the name the person gave it, the browser and system that made it (as the request said), the password manager it names, and "Synced" or "On one device", which it says of itself: never as a claimed device. Removing one ends the sessions it signed in or was made in, so a lost phone is signed out by it, and tells the password manager where the browser can.

**Asked again** ("Confirm it is you"): before the password changes, the factor is turned off or on, an app is set up or removed, a passkey is created or removed, or recovery codes are made. With the passkey this session has, else the code; an account without a second factor gives its password. It holds for ten minutes in that session; signing in counts.

**Every change mails the person**: a passkey added or removed, an app set up or removed, the code turned on or off, new recovery codes, a recovery code used, too many wrong codes, the administrator's reset. None of these can be switched off. Turning a factor on signs out every other browser and phone; the phone says why.

**Required** (`sign_in`, [admin](admin.md#sign-in)): a stricter setting signs out at once who has nothing that counts, and the phone says why. With "Any second factor" nobody turns theirs off. With "Authenticator app or passkey" a code by e-mail does not count: who has only that sets up one of the two after it, before getting in. An account that has a passkey and no app is then asked for the passkey, or a recovery code: password and mailbox alone never bring in another factor. Without mail, an account that has nothing sets one up after its password.

**From the phone into the browser**: Settings › Account › Security on the phone opens the Studio's page with a link that works once, for a minute; the browser asks before it signs in as that account.

Another auth provider ([seam](../self-hosting.md#your-own-sign-in)) brings its own factor; all of this belongs to the first-party one.

## Registering

Issue [#749](https://github.com/OpenClapper-dev/core/issues/749). Off for every installation until the operator switches it on in the [admin plane](admin.md#registration), which needs outgoing mail ([self-hosting](../self-hosting.md#mail)). On, it is sign-up with approval: nobody signs in before an administrator approved them, and there are no invitations.

An account's **status**: `unconfirmed` → `pending` → `active`; `rejected` comes from pending, `blocked` from active.

1. **The form** (`#/register`): email, name (needed, up to 80 characters, one line without a web address), Turnstile where the installation has its keys, what is kept, and a link "Privacy" where the installation names an address (`PRIVACY_URL`). No password yet.
2. **Check your mail**: the same page for every address. One that has an account already gets a mail that says so, and nothing about it changes; a rejected one gets none. "Send again" works after a minute; it is here and on the page of a link that is too old, nowhere else.
3. **The link** works once, for 24 hours. Its page (`#/confirm/<token>`) asks for the password, twice (at least 10 characters); setting it confirms the address in the same step. Opening the page changes nothing, so a mail scanner that opens links, also in a real browser, confirms nothing. The page also says when the link is too old (with a new one to send), used, or unknown. These pages, and the one of a reset link that no longer works, offer a new link only where the installation sends mail and "Create an account" only where registration is on; else they lead back to the sign-in.
4. **Waiting**: the account is `pending`. The operator approves or rejects it. Approved, it is active, gets its personal workspace, and a mail says so; no features and no projects, somebody adds them. Rejected, it gets a short mail without a reason unless the operator switched that off.

- **The password is set behind the link, by who reads the address's mail**, never in the form. So nobody can leave a password on an address of somebody else, and there is none stored before. **Registering again** while the address is unconfirmed replaces its name and its links.
- **Signing in while not active** says why, only after the right password: waiting, declined, blocked. An unconfirmed address has no password and answers like one without an account; anything else would tell whoever registers an address whether it had one.
- **Deleted**: unconfirmed accounts after 7 days; rejected ones after 30, with their address in the audit trail. Until then the address cannot register again.
- **Limits** (constants in `packages/model/src/registration.ts`): per network (an IPv6 network is its first 64 bits) five registrations and twenty other requests for a mail an hour, and twenty confirmed addresses a day (one link sent many times counts once); per address ten tries and five mails a day, to register and for a new password each on their own, so that registering somebody's address does not use up their "Forgot password?". For the limits an address counts without its `+tag`; it is stored as typed. With as many waiting as the operator set (50), the form says that registration is closed for the moment. The price: who asks for a new password for somebody else's address uses up that address's five mails of the day.
- **No answer says whether an address has an account.** The limits count the address as typed, and the account is looked up only after the answer went out (`apps/worker/src/authn/registration.ts`); a test compares a whole sequence of requests for an address with and without an account.

**Forgot password** (`#/forgot`) shows wherever the installation sends mail, also with registration off. The link works once, for an hour, and a mail goes to active and waiting accounts only. The new password (twice) ends every session of the account and does not sign in. A password changed otherwise, a new address or a block end such links too.

**The mails** (`packages/service-kit/src/mail.ts`) are English, plain text and the same words as HTML with the link as a button; no pictures, nothing that tracks. They name the installation by its address. A name in a mail is letters only, so that nobody puts a web address in one: the greeting takes its first word, the operator's mail the whole name, or the address alone. Locally no mail is sent: the Worker's log shows it with its link.

## Workspaces

- Every user has a **personal** workspace. It is where new projects and rigs go unless another workspace is named.
- A user can create **shared** workspaces and add other accounts of the same installation by email, each with a role:

  | Role | Can |
  | --- | --- |
  | Viewer | look at every project of the workspace |
  | Editor | also change content: shots, uploads, projects, locations, days, timelines, drawings, the recycle bin |
  | Admin | also add, re-role and remove editors and viewers, rename the workspace |
  | Owner | also manage admins; cannot leave, and is never removed or re-roled here |

  Anyone can leave a workspace they do not own.
- **New members reach every project** (a switch of the workspace, on): off, who is added from then on reaches only the projects they are added to. Who is a member already keeps what they have.
- **What belongs where:**
  - Projects and rigs belong to a workspace. Everything inside a project follows its project.
  - Devices and viewfinder layouts belong to a user. A phone is a person's; a phone signed in to another account takes its device row over.
  - Photos, sketches, boards, scripts, optics presets and the like can be a person's own too, in their home ([files](files.md#at-home)).
  - Shots, timelines and days never move to a project of another workspace.
- **Lists** (projects, shots, locations, …) cover everything the caller reaches, so the phone and the Studio need no workspace picker. What you do not reach answers like a missing one (404). The rules are in [api](../api.md#sign-in-authn-epic-107).

## Access per project

A role in the workspace holds in every project of it, unless the project says otherwise (#748; `apps/worker/src/tenancy.ts` `roleIn`, `members.ts`):

| Someone who is | Reaches | As |
| --- | --- | --- |
| Owner or admin of the workspace | Every project of it | That; a project does not narrow them, they manage its members |
| Editor or viewer of the workspace | Every project of it, unless it says "No access to this project"; with "New members reach every project" off when they came, only those they are added to | Their role there, or the one the project gives them, lower or higher |
| Added to one project | That project, and nothing else of the workspace | Viewer, editor or admin of it |
| Anybody else | Nothing: the project answers as if it did not exist | |

- **A project has no owner of its own.** Its admins make members of the workspace its editors and viewers. Only an admin or the owner of the workspace makes its admins, keeps somebody out or lets them back, and lets in somebody from outside by e-mail; anybody else gets the same answer whether an account exists or not.
- **From outside**, also as an admin of the project, one sees only the people the project itself names, not the workspace's.
- **Made an admin of the workspace**, an account loses what single projects said about it, so an old role or "no access" does not come back with a lower role later.
- **Removing** someone from the workspace takes them out of all its projects, also where one had given them a role. Nobody lifts a narrowing themselves; who was added to a single project can leave it.
- **At once, also in open windows:** the next request goes by it, and the [live rooms](sketch.md) close the sockets of whoever lost access. A room is told of a change of members right away. It also asks by itself, before a message, when it last asked more than ten seconds ago. So for up to ten seconds an open window can still hear what changes: after an account was blocked or lost a feature in the admin plane, after a project came into another workspace, when a room could not be told, and in the room of a file nobody holds the edit lock of.
- **A project's name** is unique in its workspace, so making or renaming one to a name that is taken says so, also where the project that has it is out of reach.
- **Ids** tell a little: making a file under an id that is taken answers 404, under a free one 201. Ids are random, so this finds nothing one does not know already.
- **What stays:** images a browser or a phone had loaded before may still lie in its own cache.

## Features

Some of the app is for accounts that were given it (#748). Today that is one feature, **Flows and hardware** (`flows-hardware`, `packages/model/src/features.ts`): the [extensions](extensions.md) Hardware and Flows, with remotes. An operator gives it in the admin plane ([admin](admin.md)), and each change is in its audit trail.

- **With it** an account has lights, cameras, batteries and remotes in its home, and switches the extensions of the projects **it made**. In a project somebody else made it uses what is on.
- **Without it** nothing of them is there, also in a project that has them on: no flow and no folder Flows, no shortcut to either, no remote, light or camera at home, no lights on compositions, no Extensions page. The project says it has no extensions. The server holds to it on every route, list, search, reference and live room (`apps/worker/src/gate.ts`), not only the clients.
- **What is not seen is not lost by it.** Who does not see them saves a composition and its lights stay; bins or purges a folder and the flows in it stay (they go to the folder Flows, or stay in the recycle bin); purges a file and a flow made inside it becomes an entry of its own in the bin; changes references or a value and those to a flow stay in it; cannot delete a project that holds some. An ordinary file that lies in the folder Flows is shown to them at the top of the project.
- **Taken away, everything is kept** and shows again with the feature. Open live windows follow within ten seconds.
- **What is internal to a flow** (a sketch under its stage) is not there either.
- **Who made a project** switches its extensions. For projects from before this was kept, that is who made their Settings folder, else the workspace's owner.
- **What still shows:**

  - that there is something: a project that holds unseen files is not deleted, and a property whose change would touch an unseen value is not changed; both say so without a name;
  - an id in the body of a file that names a flow (an area of a board): it opens nothing;
  - that something changed, where a write does not name its files (a flow moved or binned): open windows read the project again and find nothing new;
  - a property or a naming pattern of the project that is about flows keeps the word.

## Studio

- **Sign-in page** (the design system's `SignIn`): shown by the shell (`wm/Shell.tsx`) while `user.ts` knows no user, with the links "Create an account" and "Forgot password?" where the installation has them. What follows the password, and the passkey's part (`passkey.ts`), is in `signin/SignIn.tsx`. The pages behind the links and behind those of the mails are in `apps/studio/src/signin/` (`#/register`, `#/confirm/<token>`, `#/forgot`, `#/reset/<token>`), on the design system's `BootPanel`. The last two of a mail open also for somebody who is signed in. On the sign-in page an eye button in the password field shows what was typed. Signing in as another account starts from fresh data. Window layouts are per browser, account and place, so they come back and nobody else sees them; preferences are the account's ([desktop](desktop.md#preferences-prefsts-themets)).
- **Taskbar**: the account button (last before the clock) shows who is signed in, and opens Account or signs out. Signing out empties the address, so whoever signs in next starts on their own desktop. The palette (Ctrl + K) can sign out too.
- **Settings › Account** (`apps/AccountPage.tsx`, `#/settings/account`): who is signed in, and Sign out.
- **Settings › Security** (`apps/SecurityPage.tsx`, `#/settings/security`): the password (a dialog with the current one and the new one twice; a wrong current one is said inside it), the second factor in use, the passkeys, the recovery codes ([above](#the-second-factor)).
- **Settings › Workspaces**, at home or in a project's "Your settings" ([home](home.md#settings-by-scope)): new workspace, and every workspace on a page of its own with your role and its members.
  - Admins get a role picker per member and a form to add one (email + role), and can rename a shared workspace; editors can make a project in it. Remove or Leave asks first.
  - Admins also see where a project gives somebody another role, who is in single projects only, and the switch "New members reach every project".
- **Settings › Members of a project** (`apps/project/Members.tsx`, #748): who of the workspace reaches it and as what, who is in this project only and, for its admins, who has no access. What one may not set is not offered ([above](#access-per-project)). An admin or the owner of the workspace adds somebody from outside there by e-mail; who came from outside can leave.
- **Settings › Extensions of a project** is there with the feature only, and switches for who made the project only.
