# Home

Issue [#748](https://github.com/OpenClapper-dev/core/issues/748). The account's own **Home** is a desktop of its own beside the projects', in the same shell: the same windows, taskbar, launcher, Files and menus. What one makes there is one's own alone. It is called Home, never a project: it has no team, no breakdown and no shot planning. In the code a **place** is a project's id or `home` (`apps/studio/src/place.ts`); an app is told its place as `projectId` and reads its files through `placeRoot`.

## Where one is, and the way to another place

- **The place button** stands at the start of the taskbar, beside the launcher: the house and "Home", or the reel and the project's name. Its menu (`wm/placeMenu.ts`) has Home, the projects one reaches, New project… and All projects…. Search (Ctrl + K) lists the other places too. Settings › Taskbar can hide the button.
- **Each place keeps its own** desktops, windows, extra OS windows (per browser and account), pins, desktop icons and side-bar pins (with the account). A switch puts one desktop away and brings the other back as it was left; an app with unsaved work may stop it. A window of a home file does not stay open in a project.
- **Where the Studio starts** (Settings › Appearance): in the place used last (default), at Home, or it asks each time. A page that is loaded again stays where it was. A place out of reach gives way to Home, which says so.
- **A new account** lands in Home, with a card that says what it is, how a project starts and how one joins one (`wm/FirstHome.tsx`; it goes with the first project). Somebody who was added to a project is told when they look at the Studio again, with the way there.

## What lives where

| | At home only | In both | In a project only |
| --- | --- | --- | --- |
| Apps | Camera layouts, Devices, Remotes ([feature](accounts.md#features)) | Files, Photo, Sketch, Compositions, Board, Script (writing only), Optics presets, Recycle bin, Task manager, Settings | Shot, Set, Location, Timeline, Shot list, Flows (feature) |
| Files | Devices, camera layouts, remotes, preferences | [files](files.md#at-home) | Everything that plans a shoot, properties, naming patterns, flows |

Each app says where it is at work (`lives` in `apps/registry.ts`); the launcher, Search, pins, a restored desktop and links go by that. At home an extension is there for who has its feature, without a switch.

## The account's apps in a project

Devices, Camera layouts, Remotes (while the project has Hardware on) and **Your settings** are in a project's launcher too, in the group **From your Home**, with the house on their icons. They open as ordinary windows of the project's desktop, so a remote stands beside the flow it is used with, and say "From your Home" in the title bar.

## Settings by scope

In a project Settings has the project's pages and the entry **Your settings**, which opens one's own in a window of its own. At home it has You (Appearance, Files, Taskbar, Account, Security, Shortcuts, About), the workspaces and All projects. A link to a page opens the window its scope has where one is.

## On the phone and the tablet

Home is the first of the [places](phone-app.md#shell-appsmobileapptsx-srcshell), and the tabs go by the place.

- **The camera works at home**: photos go to Home › Photos, with collections, folders, the day's folder and frames as in a project. Its readout names the place and leads to the others. Where one may only look it takes no photo and says why.
- **Frames**: the sheet lists "This project's" presets and "Yours"; at home yours only. A photo taken in a project with one of yours puts a copy of the preset into the project, once ([optics](optics.md)). Presets are made in the Studio.
- **What waits is one account's**: photos taken at home, and what is made there, go only to the home of the account they were made with; made before anyone signed in, to whoever signs in first. Another account on the same device sees none of it.
- Devices, camera layouts and remotes have pages of their own there, so Files at home leaves their folders out.

## Files

Files shows the place one is in. Settings › Files can show Home under a project's folders; a home file opened from there opens at home, after asking. In Search the home's files are found in a project only then.
