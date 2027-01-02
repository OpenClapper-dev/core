# Studio desktop

> **Mid-rewrite (epic [#371](https://github.com/OpenClapper-dev/core/issues/371)).** This page describes the rebuilt Studio shell (step B1, [#373](https://github.com/OpenClapper-dev/core/issues/373)), on the design system `@openclapper/design`. The apps that fill it come with their build steps; what the first app's Studio could do is in the history up to release v0.16.0 and is carried over step by step.

The Studio is a desktop scoped to one **place**, a project or the account's own [Home](home.md): apps in windows, a taskbar, virtual desktops. Specified in [09 · shells](../rewrite/09-shells.md).

## Startup and projects

- `main.tsx` mounts `wm/Shell.tsx`. It asks who is signed in (`user.ts`, `GET /api/me`) and shows the sign-in page until someone is ([accounts](accounts.md)). On an installation that is not production, `instance.ts` reads its label from `GET /api/ping`: it goes in front of the tab title, and a marker shows it on the sign-in page, the project picker and in the taskbar (the dev server shows "Development").
- Then the projects load (`projects.ts`). The place is the one this tab was in before a reload (`project.ts`, `sessionStorage["project"]`), else where the person wants to start ([home](home.md)): the place used last in this browser (`localStorage["project"]`), Home, or the **picker**, which has Home first and then the projects.
- Then that place's desktop is restored as it was left, and a deep link in the URL opens or focuses its window on top.
- **The start-up clapper** (#523, `BootClapper` of the design system, in `wm/Shell.tsx`): on the first load it covers the Studio and its slate names the step the shell is at: Signing in (who is signed in), Projects (the projects load), Desktop (the desktop is restored); once the desktop is there it says Action, claps (`BOOT_CLAP_MS`, 700 ms) and goes, the desktop already drawn underneath. Once per page load: later loads (another account, a reload of the projects) show the spinner as before. The sign-in page, an error and the project picker end it at once, without the clap.
- **Switching the place** (the taskbar's place button, Ctrl + K, Settings › All projects): every app with unsaved work may veto first (`beforeProjectSwitch`); then the current layout is saved and the other project's comes back.

## Windows (`wm/wm.ts`, `wm/Window.tsx`, `wm/useWindowDrag.ts`)

- `wm.ts` is a module store, pure and tested (`wm.test.ts`): windows with bounds, z-order, mode (normal · max · snapped left/right · minimised), the focused one, the desktops. `Window.tsx` draws each with the design system's `AppWindow`.
- Drag by the title bar, resize from the 8 edges and corners (the app's minimum size holds), double-click the bar to maximise. Dragging to the left or right edge of the desktop snaps to that half, to the top maximises; a preview shows the zone. Dragging a maximised or snapped window out restores its normal size under the pointer.
- **Side by side:** between snapped windows a grip sits at the split; dragging moves it and both windows follow live (20–80 %, never below either app's minimum width). A snapped window's inner edge does the same. Double-click for half and half; with the grip focused, ←/→ nudge it and Home resets. The split is per desktop.
- During a drag or resize the window is moved directly in the DOM and committed once at the end; `body.wm-gesture` switches pointer events off inside every window.
- **Motion** comes from the design system's window frame: opening, closing (a closed window fades, then leaves the store), minimising toward its taskbar button, and maximise, snap and restore as one move.
- Click anywhere in a window to bring it to the front. Its menus are in the title bar ([design](../design.md#menus)). Right-click the title bar for minimise, maximise, snap, **Move to** another desktop, and close.
- **One window per file:** opening something that is open focuses its window, on whichever desktop it is. An app marked `singleton` has one window in all; one marked `multi` (Files) gets a new window each time it is launched without a file (#594), every other app has one start window.
- **Start screens** (`apps/StartScreen.tsx`, #426, #573): an app for one file opened without one (from the launcher) shows the 24 files of its type that were changed last, newest first, with how many there are in the status bar, as a desktop program does. It is the [file browser](files.md): cards first with a switch to a list, a **Properties** panel that stays, and selecting, renaming (`F2`), changing several at once and deleting (`Del`, with Undo) as in Files. Enter or a double click opens the file in the same window (or brings up its window if it is open). The bar has a search (through every file of the type, by name and properties), **Browse in Files** (Files narrowed to the type) and **New**, which makes the file with its pattern's name and names it in place; Enter on a new sketch also opens it. Photo has no New (photos are imported); Timeline has the master timeline beside it; Shot list shows all its lists in two groups, coming and past ([shot list](shot-list.md#studio)).
- **Closing** asks first when the app registered a guard (`wm/closeGuards.ts`).
- **Layout per project and browser** (`wm/desktopState.ts`): windows, z-order, each window's route and the desktops in `localStorage["desktop.<projectId>"]` (`v: 4`; anything else starts fresh), saved 600 ms after a change, on a project switch and on `pagehide`.

## Extra OS windows (#567)

A desktop can stand in more than one window of the computer: on a second monitor, or beside the main one. An extra OS window is a second piece of the desktop, a **surface**: windows float, snap, overlap and minimise in it as in the main window, and it has a taskbar of its own. In words: project → desktop → surfaces (the main window and any number of extra ones) → windows.

- **Opening one:** a window's menu (title bar or taskbar button) has **Move to › New OS window**, the other OS windows and the main window. An empty one comes from the taskbar's OS windows button, the task view button's menu or the desktop's menu.
- **Its taskbar** has the launcher, the task view, the pins, the buttons of its own windows, its name (with the menu to close it) and Search. Project, theme, account and clock, and the desktop's icons, are the main window's only. Settings › Taskbar says whether it has one, whether the pins stand there, and which bars have a window's button (#735).
- **Without a taskbar of its own** the windows of an extra OS window have their buttons on the main one, so a minimised window comes back from there. Search, the task view and every window key work in it as before. It closes as any window of the computer, from the main taskbar's OS windows button, or from the menu of its ground, which also has Task view and Taskbar settings.
- **Dragging between them:** a window by its title bar over another OS window goes there (its bar over an empty frame shows where; the edges snap as usual), and files are dragged from one to the other as within one: from Files into a timeline, onto a board, the desktop, the taskbar. The windows need not touch.
- **What is opened** (launcher, a double click, Search) opens in the OS window one works in. What is open already comes to the front where it stands, and its OS window with it. An address (`#/…`) opens in the main window, and the address bar shows the main window's focused window.
- **Closing it** sends its windows to the main window. Closing the main window closes the extra ones.
- **They follow the desktop:** switching to another closes those of the one that was left and opens those of the new one at the places they had. An OS window that is open is taken over by the next desktop and moves to that one's place, so nothing flickers and only what is missing is opened. A window sent to another desktop stands in that one's main window.
- **While its OS window is not there** (after a reload where it was closed, another project, Chrome blocked it) a surface keeps its windows, and they are not shown. The main taskbar then offers **Reopen**, and beside it **Bring their windows here**. Something of such a window that is asked for (its file opened again) comes to where it was asked.
- **One click opens one OS window** in Chrome, unless pop-ups are allowed for the site: then a desktop with several opens them all. What Chrome blocked stays offered in the taskbar.
- **Places and monitors:** where each OS window stood, its size and its monitor are kept with the layout. Chrome lets a page place windows on another monitor than the main window's only with the permission "window management" (its Window Management API): with several monitors the OS windows menu offers **Place them on other monitors…**, and Reopen says so once with **Allow…**. Without it they open on the main window's monitor, and the place on the other one is kept until one moves the window oneself. With it a monitor is known again by its name when the arrangement changed, and a window whose monitor is not connected opens on the main window's, where it can be seen.
- **Quitting Chrome** keeps them: when the extra ones close less than 3 s before the main window, the layout from before is kept, and Reopen is offered next time.
- **A reload** of the main window takes the extra ones that are open back; a reload of an extra one likewise.
- A window keeps everything when it moves (what is typed, undo, the playhead, how far it was scrolled): its elements are moved, not made anew.
- Toasts, questions, dialogs, menus, Search, the task view and the shortcut sheet appear in the OS window they were asked for in. Keys go to the focused window of the OS window that has the focus.
- Not offered in the phone app's web view (it has no desktop) and in browsers on phones and tablets, where a new window is a tab over the Studio (`canOpen`, by the user agent).

### Detached panels

A panel of any app's window can stand in a window of its own, in the main window or an extra OS window: the button in its head detaches it beside its window, dragging it (by its grip) out of the window puts it where it is dropped. Its title is the panel's and its window's: "Files – First cut".

- It still belongs to its window and shows what that one is about: files dragged from it go into the timeline, its window's keys work in it, and it is never covered by its window on the same surface.
- **Dock again** (its menu), closing it, or dragging it by its title bar onto its dock puts it back; dropped on the dock it goes where it is dropped, else where it was. "Reset panels" docks them all.
- It closes with its window and goes to another desktop with it. While its window shows something without that panel (a start screen, Photo without its framing) it is hidden, and comes back with it.
- Which panels are detached, and where they stand, is part of the layout in this browser; where a panel sits in its dock stays with the account.
- `wm/panelWindows.tsx` is what the window manager and the docks say to each other; `Win.panel` in the store names the window and the panel.

### How it is built

One app draws into all of them; nothing is synced.

| File | What |
| --- | --- |
| `surface.html`, `src/surface.ts` | The page of an extra OS window: no Studio of its own. It hands itself to the page that opened it (`openclapperSurface`), asks again after a reload of either, and closes when the Studio is gone. Its address (`#<surface>`) says which surface it is |
| `src/pages.ts` | The browser windows that are drawn in, which one was used last, and what has no element: keys, clipboard, downloads. While the main window is hidden and an extra one is not, animation frames come from the extra one |
| `wm/osWindows.ts` | Opens (`window.open`), takes and closes them, copies the styles, follows the desktop |
| `wm/screens.ts` | Pure: the place that is kept, and where it is with the monitors there are now (`screens.test.ts`) |
| `wm/places.ts` | Every window is drawn into a box of its own that is put into the area of the surface it stands on; a hidden one waits in the main window |
| `wm/barWindows.ts` | Pure: which windows a taskbar has buttons for (`barWindows.test.ts`) |
| `wm/wm.ts` | The surfaces in the store: size, split, focus and windows of each (`surfaces.test.ts`) |

Rules for code that may stand in another OS window: [design](../design.md#drag-and-drop), "Several OS windows".

## Desktops and task view

- **Desktops** are virtual desktops ("workspace" now means only the tenancy unit): every window sits on one. The taskbar (unless it is set to show all desktops' windows), Show desktop and window cycling work on the active one. Windows of the other desktops stay mounted (hidden), so their apps keep their state.
- **Task view** (`wm/TaskView.tsx` on the design system's `TaskView`; the taskbar button next to the launcher, Ctrl + Alt + V, or Ctrl + K): the desktops as tiles with a miniature of their windows, and the windows of the tile under the pointer as cards with a picture of what they show (a copy of the window's content, scaled down and `inert`; `wm/windowPreview.ts`). Click a tile to go there, a card to bring that window up (`Enter` too; arrows move between cards, `Delete` closes one); drag a card onto a tile (or onto New desktop) to move the window (a small card follows, Esc puts it back). A tile shows the main window; what stands in an extra OS window has a card with that one's name; double-click a name to rename; × deletes a desktop (its windows go to the one before). Esc leaves.
- The taskbar button carries the active desktop's number once there are two; right-click it for the list and New desktop.
- **Keys:** Ctrl + Alt + V task view, Ctrl + Alt + N new desktop (and go there), Ctrl + Alt + Shift + ←/→ previous/next, Ctrl + Alt + 1–9 go to desktop n, Ctrl + Alt + Shift + 1–9 move the focused window there. Digits are matched by their physical key.

## Task manager

`apps/TasksApp.tsx` (#742): every window of every desktop in one list, to go to, move or close without going there first. One window; Ctrl + Alt + T, the right-click menu of the taskbar and of the task view's button, the launcher and Ctrl + K open it. It comes to the desktop and the OS window one is on (`follows` in the app registry). The [task view](#desktops-and-task-view) shows pictures and is for switching; this one is for order among many windows.

- **The list** (`tasks/rows.ts`, pure, tested): desktop › OS window, where a desktop has several › window › its detached panels, wherever those stand. Name and **State**, an icon and words each: in front (looking through the task manager itself), minimised, maximised, snapped, a detached panel, changed or not saved, who edits it, what a window does ("Drives the lights"). Narrow, the states are icons with their words on hover. An OS window says which monitor it is on, where Chrome may tell, or that it is closed and opens with its desktop.
- **What it does**, in the menus, the bar (Go to, Move to, Close) and a right-click: **Go to** (double-click, `Enter`), **Minimise** and **Restore**, **Dock again** for a detached panel, **Move to** a desktop, an OS window or a new one of either, **Close** (`Del`, the ✕, the middle button) and **Close all** of an app, on a desktop, in an OS window; the task manager is left out of those. An extra OS window: **Close the OS window** (its windows go to the main one) and **Bring it here**, for one lost on a monitor that is gone. A desktop: **Rename** in its row (`F2`), New desktop, **Remove the desktop** (its windows go to the one before, as in the task view).
- **Dragged** onto a desktop or an OS window, one window or several move there ("Move to Edit"); what has the focus keeps it. A detached panel stays on its window's desktop.
- **Several** are selected as in a file manager. Closing goes one after the other through `requestClose`; a window whose last changes are **not saved** asks first, here as with its own ✕ (`Frame.tsx` sets that guard).
- **The search** and the choice of an app narrow it to what matches, with the rows that stands in. **View**: grouped by desktop, app or nothing; OS windows as rows where there are several, always or never; without detached panels or minimised windows; App and Opened (the order they were opened in) as columns. These are kept with the account, nothing else is.
- It reads the window manager's store. What a title bar says of its file is not in that: each window's `Frame` notes it in `wm/windowNotes.ts`.
- **Ctrl + Shift + Esc** is not bound: Windows takes it for its own task manager.

## Taskbar, launcher, palette

- **Taskbar** (`wm/Taskbar.tsx` on the design system's `Taskbar`): the launcher, task view, the **pins**, one button per window of the active desktop (click focuses, or minimises the focused one; the middle button closes it; right-click: pin the app, the window's menu; drag to reorder, the others make room, or Alt with an arrow along the bar), then the installation marker, the project switcher (with "Manage projects…"), Search (Ctrl + K), the theme (as the system → light → dark), the account menu and the clock.
  - **Taskbar settings** (#735): Settings has a page **Taskbar** with everything below, kept with the account; the phone has no taskbar and ignores it. A right-click on an empty place of the bar offers **Taskbar settings**, with Task view, Task manager and Show the desktop; so does the menu key on a button that has no menu of its own.
  - **Position and alignment**: on any edge; items at the start or centred. **Shown** (#426): switch project, OS windows, search, theme, account and the clock can each be hidden; the launcher and the task view always stay. On a side bar the labels are tooltips and the clock takes two lines.
  - **More windows than room** (#735; the rule is `packages/design/src/os/overflow.ts`, pure and tested). The names shrink together, down to 88 px; then every button is an icon with the name as its tooltip; then the bar keeps the windows used last, in the order they always had, and the rest stands behind **»** at the end, with their number in its corner. The active window always has a button. Pinned files and then apps go behind » last, only when not even the active window has room. In a window narrower still the right-hand group goes without its words, then it is cut, never the windows. So every window and pin can be reached at any width, on every bar: the main one, one at a side (icons from the start), an extra OS window's.
  - **How it does that is the person's.** One default, derived from Windows 11, and the variants as settings (`taskbarOf` in `prefs.ts`, `TASKBAR_RULE` in the design system; only what was set is stored). The default stands first:

    | Setting | Values |
    | --- | --- |
    | Names | Until the bar is full · Always (they shrink, then the list; icons only where not one name has room) · Never |
    | Narrowest name | 88 px · 64 · 120 |
    | Windows of one app | Each for itself · Combined when the bar is full (when its names, or its icons where there are no names, have no room) · Always combined. Such a button has the app's name and their number, opens the list of its windows, and its menu closes them all |
    | The active window keeps its name among icons | Off · On (140 px) |
    | Into the list first | Least recently used · Opened first · From the bar's end |
    | The active window always has a button | On · Off (» is marked active then) |
    | Pinned apps and files | Give way last · Never give way (but for » itself) |
    | » stands | After the last window · Before the first |
    | Its count | In the corner · As text (in the corner at a side) · None |
    | The list | In the bar's order · Headings per app |
    | A file held over a button | Brings the window forward, opens the list · Nothing |
    | Windows on the taskbar | Of this desktop only · Of all desktops: the others' are on the main taskbar, named with their desktop; a click goes there |
    | An extra OS window has a taskbar of its own | On · Off ([extra OS windows](#extra-os-windows-567)) |
    | A window of an extra OS window has its button | Where the window is · On the main taskbar too · On every taskbar (then the main window's windows are on all of them as well). Away from its window a button says where it is ("OS window 2") |
    | Pinned apps and files there, too | On · Off |
  - **The list** behind » has a row per window in the bar's order: icon, name, app, "Minimised"; the active one is marked. A click goes there, the middle button, the row's ✕ or `Del` closes the window and leaves the list open, a right-click is the window's menu. `↑` `↓`, `Home`, `End`, a letter, `Enter`, `Esc` ([shortcuts](../shortcuts.md)). Pins that gave way stand under "Pinned". Sorting is for the buttons in the bar; the list follows.
  - **A file held over a window's button** for half a second brings that window forward, so it can be dropped in there; over » it opens the list, where a row does the same. Nothing is dropped on a button itself.
  - **Pins** are apps, folders and files: a single-window app's pin is also the button of its window, with a bar under it while it is open; an app with one window per file or folder (Files, Photo, Shot, Sketch, …) launches from its pin and each of its windows keeps a button of its own (#426); a folder or file pin opens it. **Pinned files stand in a group of their own** after the apps (#709), each with the arrow a shortcut has on the desktop, since a pin is a link to the file; each group has an order of its own. Pin from the launcher or a window's taskbar menu (apps), from a file's menu in Files, or by dragging files from Files or icons from the desktop onto the taskbar (a line shows where they land); reorder by dragging, or Alt with an arrow along the bar. Pins are a preference, kept per project (`prefs.ts`). A project starts with Files and Settings.
- **Launcher** (the design system's `Launcher`): every app with a search field (what matched is marked), extensions in their own group, in a project the account's apps in a last one ([home](home.md#the-accounts-apps-in-a-project)); right-click pins an app to the taskbar. Esc or a click beside it closes it.
- **Search** (Ctrl + K or the taskbar's search button; `wm/Search.tsx` on the design system's `CommandPalette` with `large`, #426): every file of the place one is in, with the setting the home's in a project too (by name and property values, with its picture, type and path; the newest first, at most 40 per group), the open windows and the apps. Every word must match, accents folded; what matched is marked ([design](../design.md#search)), and a property value that did is shown before the path. Search only: no actions, no project switching.
- **Desktop:** clicking it takes focus away from the windows (the URL shows `#/`). Its icons are the files of the project's Desktop folder and the recycle bin ([files](files.md#desktop-icons-wmdesktopiconstsx-wmgridts)).
- **Hosts** (`hosts.tsx`): `toast`, `confirm`, `prompt` and `contextMenu`, callable from any app and drawn once above every window. A toast has a tone (#426): info (the default, the accent), success, warning or danger, shown as a stripe down its side and its icon in a tinted ring; the same notice again replaces the one shown instead of stacking, and an error starts with a capital. No browser dialogs anywhere.

## Apps (`apps/registry.ts`)

An app declares its name, glyph and colour (every app and extension its own colour, #426: `AppIcon` is a slate tile with the clapstick in the app's colour, 0 to 12, striped for an app and plain for a file, see `docs/design.md`, "Icons"; Flows has the bulb), tier, whether it is one window in all, the file types it opens, its sizes, and how a deep link becomes a launch. The shell knows apps only through the registry; each build step adds the apps it builds.

| App | File | What |
| --- | --- | --- |
| Files | `apps/FilesApp.tsx` | The files of the place: its folders, one window per folder ([files](files.md)). A project starts with a folder per type: Photos (collections, import; [media](media.md)), Shots, Sets and so on, as an OS's Pictures or Documents (#426, #746) |
| Photo | `apps/PhotoApp.tsx` | One photo with its facts, one window per photo ([media](media.md#photo-app-appsphotoapptsx-route-photoid)) |
| Shot, Set, Location, Sketch, Board, Timeline, [Script](script.md) | `apps/ShotApp.tsx`, `SketchApp.tsx`, `BoardApp.tsx`, `TimelineApp.tsx`, `ScriptApp.tsx` | One file per window; Timeline also shows the project's master timeline ([timeline](timeline.md)) |
| Team | `apps/TeamApp.tsx` | The project's people: a list by department, cards, lanes; a person opens in a window ([team](team.md)) |
| Task manager | `apps/TasksApp.tsx` | Every window of every desktop ([above](#task-manager)) |
| Recycle bin | `apps/BinApp.tsx` | What was deleted: restore, delete permanently, empty |

| Settings | `apps/SettingsApp.tsx`, `apps/AccountPage.tsx`, `apps/ProjectApp.tsx` (the project's pages) | By scope ([home](home.md#settings-by-scope)). At home, and in a project in the window "Your settings": You (Appearance, Files: where new files go, Taskbar, Account: who you are, Security: your password, second factor and passkeys, Shortcuts, About), Workspaces (#426: an overview of every workspace you belong to with your role, members and projects, and one page per workspace: rename, members and roles, a new project in it; not files, a workspace is shared), this project (General: name, picture (uploaded from the computer, scaled to fit 2000 × 2000) and description, facts, delete; Properties; Naming patterns; Extensions; Customizations: the project's behaviour, so far how sketches update while edited) and all projects as cards grouped by workspace (picture, name, description, files, created; open, rename, delete). Opens the settings page files, property definitions and naming patterns at their page (#426: the Project app folded in) |

## Preferences (`prefs.ts`, `theme.ts`)

Theme, taskbar position and alignment, how the taskbar behaves (`taskbar`), the pins, how a collection's colour is drawn, how files with a picture are drawn (`rowArt`, `cardArt`, `cardMark`; [files](files.md)), how the text a search found is marked (`searchMark`: accent or amber; the phone follows it), the places of the desktop icons, whether the bin has one and where the panels of each app's windows sit are the person's **preferences**: one file of the type `preferences` in their account home ([09 · shells](../rewrite/09-shells.md)), so they follow the account to every browser. `prefs.ts` is the only module that knows where they are kept:

- On sign-in the copy this browser kept for the account is used at once, then the account's file is read and wins. An account without one gets it on first sign-in.
- A change is saved 600 ms later. When the server cannot be reached the change stays in the browser's copy and Settings › Appearance says so; it is saved when the server answers again, also after the page was closed meanwhile (the copy keeps which keys wait).
- **In step** (#709): an open Studio listens to the home's socket (`watch` in `files.ts`, [files](files.md)); when the preferences file is changed elsewhere, on a phone or in another browser, it is read again and shows at once. A save reads the file first and writes only the keys changed here over it, and an answer older than the one here is not taken (`packages/model/src/preferences.ts`, tested). Merged is key by key: of two changes of the same key the later one counts. An open window's panels stay where they are when the arrangement was changed elsewhere; an editor inside the phone app reads the preferences when it opens only.
- **Panels** (`panels.ts`, #540): `panels` holds an arrangement per app id, with a variant where a window has its own (`shot-hosted`, a shot edited inside a timeline; `sketch-hosted`; `timeline-master`). A hidden panel is in the arrangement's `hidden` (#709). "Reset panels" drops the entry. An open window keeps its arrangement while another window of the app is arranged; the next one opened takes the last. One that doesn't place exactly the panels the app has now is ignored. The zones' widths are not kept.
- **The bars' buttons** (`Frame.tsx`, #709): `toolbars` holds per app id what a person set or took away in View › Toolbar, by the command's id (`<app>-phone` for an editor in the phone app); what is not in it is as the app has it.
- **View settings** (`useAppView`, #709): `views` holds per app id what its View menu sets. Every open window of the app follows.
- Window positions and sizes are not preferences: they depend on the screen and stay with the browser.
- The theme is also `localStorage["theme"]` (`light` | `dark`, absent: as the system), read by the inline script of `index.html` before the first paint.
- The file is not listed in Files; the Appearance settings page in the home's Settings folder opens its page. A client writes back only the keys this version knows (`knownPreferences`), so a key that went (`originalsOnWifi`, #426) is dropped instead of refused.

## URL and keys

- **Hash routes** are launch commands (`wm/routeBridge.ts`): `#/<app>[/<rest>]`, where `rest` is whatever the app reported with `setRoute` (a tab). On load and on every `hashchange` the hash opens or focuses its window. The address bar always shows the focused window's route (`history.replaceState`); the desktop is `#/`.
- **Keys** (`keys.ts`, `wm/keyboard.ts`): one keydown listener. An app's keys reach it only while its window has focus. Global keys (Ctrl + K, `?`, the G jumps) and the window keys work everywhere. An open dialog, palette or menu pauses them all (`[data-overlay]`).
- Every shortcut is declared once in `src/shortcuts.ts`; apps bind handlers by action (`useKeys(bind(scope, { … }))`). The `?` sheet, Settings › Shortcuts and [docs/shortcuts.md](../shortcuts.md) are rendered from it; `pnpm -C apps/studio test` fails when a key does two things in scopes that are live together, and when the page drifts. While focus is in a text field, plain keys go to the field (a checkbox or a slider that was clicked keeps only the keys it uses itself: `ownsKey` in the design system), and so do its editing keys (Ctrl + A, C, X, V, Z, Y, Shift + Z; #426: Ctrl + A in a track name selected every keyframe instead of the text).

## Styles

Everything visible comes from `@openclapper/design` (`packages/design`); `src/shell.css` holds only the shell's own layout (resize handles, the launcher's place, hosts). No colour is written outside the design tokens.
