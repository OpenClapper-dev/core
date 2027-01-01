# Accounts and workspaces

Epic [#107](https://github.com/OpenClapper-dev/core/issues/107). OpenClapper has users, and every project belongs to a **workspace**. One installation (one Worker with its D1 and R2) is a closed world: users, workspaces and data never reach another installation.

## Accounts

- **Sign-in** is email + password (`apps/worker/src/authn/`). There is no sign-up for now: `#/register` says so. Accounts are made by an administrator: the admin board (#116), or `node scripts/user.mjs --email … [--remote]` ([development](../development.md)).
- **Sessions** are opaque tokens, stored hashed. The Studio keeps its session in an HttpOnly cookie for 30 days; the phone keeps a bearer token for 180 days. Both slide while in use. A session that ends (it expires, or the account is blocked or signed out elsewhere) shows the sign-in page at the next request.
- The message for an unknown email and for a wrong password is the same, and both cost the same time. There is **no brute-force limit** (#224): the account lockout was dropped (anyone could lock an account out with it, and its 429 told a guesser the email exists). Rate limiting by IP and email comes with the sign-in revamp before the app opens up to users; `users.failed_logins` and `locked_until` stay in the schema, unused.
- **Changing one's password** (#148): Settings › Account in the Studio, Settings › Account › Change password on the phone. The current password, then the new one twice (at least 10 characters, the same rule as everywhere). A wrong current password is refused (403). Every other session of the account ends; the one that changed it stays signed in. Only an administrator can change an account's email or name (admin board › Edit).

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

- **A project has no owner of its own.** Its admins manage its editors and viewers; its admins are made by an admin or the owner of the workspace.
- **Removing** someone from the workspace takes them out of all its projects, also where one had given them a role. Nobody lifts a narrowing themselves; who was added to a single project can leave it.
- **At once, also in open windows:** the next request goes by it, and the [live rooms](sketch.md) close the sockets of whoever lost access. Access taken away past the app's own routes (a blocked account) is noticed by a room within ten seconds, before it sends anything more.
- **What stays:** images a browser or a phone had loaded before may still lie in its own cache.

## Features

Some of the app is for accounts that were given it (#748). Today that is one feature, **Flows and hardware** (`flows-hardware`, `packages/model/src/features.ts`): the [extensions](extensions.md) Hardware and Flows, with remotes. An operator gives it in the admin plane ([admin](admin.md)), and each change is in its audit trail.

- **With it** an account has lights, cameras, batteries and remotes in its home, and switches the extensions of the projects **it made**. In a project somebody else made it uses what is on.
- **Without it** nothing of them is there, also in a project that has them on: no flow and no folder Flows, no shortcut to either, no remote, light or camera at home, no lights on compositions, no Extensions page. The project says it has no extensions. The server holds to it on every route, list, search, reference and live room (`apps/worker/src/gate.ts`), not only the clients.
- **What is not seen is not lost by it.** Who does not see them saves a composition and its lights stay; bins or purges a folder and the flows in it stay (they go to the folder Flows, or stay in the recycle bin); cannot delete a project that holds some. An ordinary file that lies in the folder Flows is shown to them at the top of the project.
- **Taken away, everything is kept** and shows again with the feature. Open live windows follow within ten seconds.
- **What still shows:** the stored picture of a composition, or of a board or sketch it is placed in, as whoever saved it drew it; a property or a naming pattern of the project that is about flows keeps the word.

## Studio

- **Sign-in page** (the design system's `SignIn`): shown by the shell (`wm/Shell.tsx`) while `user.ts` knows no user; an eye button in the password field shows what was typed. Signing in as another account starts from fresh data. Window layouts are per browser and project, so they come back; preferences are the account's ([desktop](desktop.md#preferences-prefsts-themets)).
- **Taskbar**: the account button (last before the clock) shows who is signed in, and opens Account or signs out. The palette (Ctrl + K) can sign out too.
- **Settings › Account** (`apps/AccountPage.tsx`, `#/settings/account`):
  - Who is signed in, and Sign out.
  - Change password: a dialog with the current password and the new one twice. A wrong current password is said inside the dialog.
  - New workspace, and every workspace with your role and its members. Admins get a role picker per member and an invite form (email + role); editors can make a project in it; admins can rename a shared one.
  - Remove or Leave, after a confirm.
