# Accounts and workspaces

Epic [#107](https://github.com/OpenClapper-dev/core/issues/107). OpenClapper has users, and every project belongs to a **workspace**. One installation (one Worker with its D1 and R2) is a closed world: users, workspaces and data never reach another installation.

## Accounts

- **Sign-in** is email + password (`apps/worker/src/authn/`). Accounts are made by an administrator: the admin board (#116), or `node scripts/user.mjs --email … [--remote]` ([development](../development.md)). Where the installation has it switched on, people [register](#registering) and an administrator approves them.
- **Sessions** are opaque tokens, stored hashed. The Studio keeps its session in an HttpOnly cookie for 30 days; the phone keeps a bearer token for 180 days. Both slide while in use. A session that ends (it expires, or the account is blocked or signed out elsewhere) shows the sign-in page at the next request.
- The message for an unknown email and for a wrong password is the same, and both cost the same time. Signing in is limited per network: fifty tries in a quarter of an hour that do not sign in, then, also for the right password, "Too many tries" with the wait (#749). There is **no limit per account** (#224): the account lockout was dropped (anyone could lock an account out with it, and its 429 told a guesser the email exists). That, and a second factor, belong to the sign-in revamp (#544); `users.failed_logins` and `locked_until` stay in the schema, unused.
- **Changing one's password** (#148): Settings › Account in the Studio, Settings › Account › Change password on the phone. The current password, then the new one twice (at least 10 characters, the same rule as everywhere). A wrong current password is refused (403). Every other session of the account ends; the one that changed it stays signed in. Only an administrator can change an account's email or name (admin board › Edit).

## Registering

Issue [#749](https://github.com/OpenClapper-dev/core/issues/749). Off for every installation until the operator switches it on in the [admin plane](admin.md#registration), which needs outgoing mail ([self-hosting](../self-hosting.md#mail)). On, it is sign-up with approval: nobody signs in before an administrator approved them, and there are no invitations.

An account's **status**: `unconfirmed` → `pending` → `active`; `rejected` comes from pending, `blocked` from active.

1. **The form** (`#/register`): email, name (needed, up to 80 characters, one line without a web address), Turnstile where the installation has its keys, what is kept, and a link "Privacy" where the installation names an address (`PRIVACY_URL`). No password yet.
2. **Check your mail**: the same page for every address. One that has an account already gets a mail that says so, and nothing about it changes; a rejected one gets none. "Send again" works after a minute; it is here and on the page of a link that is too old, nowhere else.
3. **The link** works once, for 24 hours. Its page (`#/confirm/<token>`) asks for the password, twice (at least 10 characters); setting it confirms the address in the same step. Opening the page changes nothing, so a mail scanner that opens links, also in a real browser, confirms nothing. The page also says when the link is too old (with a new one to send), used, or unknown.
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

- **Sign-in page** (the design system's `SignIn`): shown by the shell (`wm/Shell.tsx`) while `user.ts` knows no user, with the links "Create an account" and "Forgot password?" where the installation has them. The pages behind them and behind the links of the mails are in `apps/studio/src/signin/` (`#/register`, `#/confirm/<token>`, `#/forgot`, `#/reset/<token>`), on the design system's `BootPanel`. The last two of a mail open also for somebody who is signed in. On the sign-in page an eye button in the password field shows what was typed. Signing in as another account starts from fresh data. Window layouts are per browser, account and place, so they come back and nobody else sees them; preferences are the account's ([desktop](desktop.md#preferences-prefsts-themets)).
- **Taskbar**: the account button (last before the clock) shows who is signed in, and opens Account or signs out. Signing out empties the address, so whoever signs in next starts on their own desktop. The palette (Ctrl + K) can sign out too.
- **Settings › Account** (`apps/AccountPage.tsx`, `#/settings/account`):
  - Who is signed in, and Sign out.
  - Change password: a dialog with the current password and the new one twice. A wrong current password is said inside the dialog.
- **Settings › Workspaces**, at home or in a project's "Your settings" ([home](home.md#settings-by-scope)): new workspace, and every workspace on a page of its own with your role and its members.
  - Admins get a role picker per member and a form to add one (email + role), and can rename a shared workspace; editors can make a project in it. Remove or Leave asks first.
  - Admins also see where a project gives somebody another role, who is in single projects only, and the switch "New members reach every project".
- **Settings › Members of a project** (`apps/project/Members.tsx`, #748): who of the workspace reaches it and as what, who is in this project only and, for its admins, who has no access. What one may not set is not offered ([above](#access-per-project)). An admin or the owner of the workspace adds somebody from outside there by e-mail; who came from outside can leave.
- **Settings › Extensions of a project** is there with the feature only, and switches for who made the project only.
