# Design system

Both clients follow one design system, made with Claude Design on 2026-09-28. The owner keeps the full export (component specimens, contrast tables, UI kits) outside the repo, in the gitignored `references/Design System/`. The parts the code uses are copied into the repo (see [Where it lives](#where-it-lives)).

## Themes

Both themes are high contrast, and both follow the OS by default.
- **Sun** (light): near-white page (`#F7F7F5`), white surfaces, near-black ink. For harsh daylight outdoors.
- **Set** (dark): near-black page (`#0B0B0C`), stepped grey surfaces, off-white text. No large bright areas, so it doesn't glare on a dark set.

Switching:
- **Studio and admin board**: the theme button (the Studio's taskbar, also in Ctrl + K and Settings; the admin board's header) cycles Auto → Sun → Set. Stored in `localStorage["theme"]`; absent means Auto. An inline script in each `index.html` sets `data-theme` on `<html>` before first paint; `theme.ts` in `@openclapper/ui` keeps it in sync (OS changes, the `theme-color` meta). A change crossfades the whole page (a View Transition over `--dur-slow`, #167), except under reduced motion and at page load.
- **Phone**: `settings.theme` (`"auto" | "sun" | "set"`), set on the Settings hub (Auto · Sun · Set), the only theme control; the camera screen has no theme button. Auto uses `useColorScheme()` (`app.json` has `userInterfaceStyle: "automatic"`).

## Rules

- **Contrast**:
  - body and label text ≥ 7:1
  - dim text ≥ 4.5:1
  - every control border ≥ 3:1
  - `--border-subtle` is only for decorative dividers, never the only affordance
  The ratios are listed in the export (`guidelines/contrast.md`). Re-check a pair if you change a value.
- **Never colour alone.**
  - Selected = accent fill + bold + a check icon, or an accent bar on rows.
  - A state = colour + icon + label; icon-only on thumbnails, then it carries a title.
  - A disabled control is dashed.
- **Pills choose, rectangles act.** Tabs, segmented switches and chips are pills. Action buttons are rounded rectangles.
- **Photos never take the theme**: black letterbox, neutral mask (`rgba(0,0,0,.62)`), white frame line with a black outline, dashed when the rig sees more than the photo. Anything over a photo is opaque (black badges, solid chrome), never translucent text.
- **Semantic tokens only.** Use `--bg`, `--surface`, `--text`, `--text-dim`, `--border`, `--accent`, `--ok`, `--danger`, `--warn`, `--phase-*` and so on; never a hex value in a component. The only fixed colours are those drawn over photos or maps: photo black, the beyond-capture hatch (`--beyond`, `--beyond-line`, composed in `--beyond-hatch`; `FIXED.beyond` and `assets/hatch.png` on the phone), frame white/black, the human-view cyan, recording red, and map pins.
- **Accent is cobalt.** Amber (`--warn`) means only "warning / unreviewed".
- **Icons**: Material Design Icons, with the same names on both clients. Shared names (review states, light phases) are `STATE_ICONS` and `PHASE_ICONS` in `packages/vocab`.
- **Font**: Atkinson Hyperlegible Next, chosen for legibility under glare (1/l/I and 0/O are distinct). Readouts use tabular figures (`.num`).
- **Scrollbars** (Studio, `styles.css`): a 6 px pill on a clear track, `--text-disabled`, `--border` on hover, `--accent` while dragged (Chrome's `::-webkit-scrollbar`; setting `scrollbar-color` or `scrollbar-width` anywhere switches them off). Scrolling areas keep the scrollbar's room at all times (`scrollbar-gutter: stable`; the timeline and photo strips keep a permanent clear track), so a scrollbar appearing never shifts the layout.
- **Copy**: sentence case, units spaced (`24 mm`, `±5 m`, `30 %`), `·` between facts, no emoji.

## Icons

The slate icons of the Studio (`AppIcon` of `@openclapper/design`, #536) follow one rule, at every size. The cards "OS chrome" and "Data" of the specimen app show it.

- **Striped = an app.** The launcher, taskbar pins and tasks, the task view, apps found by a search, a shortcut to an app, the title bar of a window while no file is open (a start screen). Three stripes from 24 px, two wider ones below.
- **Plain = a file.** List rows, cards, reference chips, desktop files, files found by a search, crumbs and content lists, lists of file types, the title bar of a window with a file open, a file pinned to the taskbar.
- **A folder is a folder, and a glyph on it means a fixed one** (#746). `AppIcon` with `kind="folder"` draws the shape all over in its colour, the back and the tab darker. A **default folder** ([files](features/files.md#default-folders)) has the colour of its type and the type's glyph, dark on the front; the Desktop and Settings have the shape too, in the system's grey. A **folder of one's own** is the same shape in the folders' blue, plain; a **content folder** ([files](features/files.md#content)) is plain too, in the colour of its file's type. Nothing else in a list is coloured all over, so a folder is told from a file of its type at 16 px. `folderLook(fixed)` in `glyphs.ts` says glyph and colour for both clients; no padlock marks a fixed folder.
- **Colour = the app.** A file type has the colour of the app that opens it (`TYPE_COLORS` in `glyphs.ts`, for both clients, against `apps/registry.ts`). A type without an app of its own (filter, progression) has its own colour, a collection the photo's; the eleven a script's breakdown makes have the Script app's and are told apart by the glyph. The app Compositions shares Sketch's colour, since every app colour is taken; its two types have a glyph each (`composition`, `template`).
- **Device types** (phone, tablet, light, battery, camera, transmitter) are hardware, neither app nor file: `DeviceBadge`, the glyph in the tile's dark colour on a round badge of the type's colour. The file that stands for a device in Files is a file like any other.

**A file with a picture keeps its type** (#578). It has a picture when it is a photo, a sketch, a board with something on it, a shot, set or location with a cover, a shot list (its first shot with one), or a collection (its first photo); a folder never has one.

| Where | With a picture | "Icon only" |
| --- | --- | --- |
| A row (Files, the docked Files panel, the recycle bin, the timeline's In use), the search, a desktop icon | The slate with the picture on the board below the plain stick (`AppIcon`'s `picture`), cut to fill it, with no border, rim or edge: a white picture on a white row shows only its stick. A table's row is 32 px high with a 24 px slate | The plain slate with its glyph, in a table at 20 px in a 28 px row |
| A card (Files, start screens, the docked Files panel) | The picture with the type's slate as a mark in the corner, S 20, M 28 (the default) or L 36 px; a photo has no mark | The slate at 48 px |

- `AppIcon` draws the glyph below 20 px, where a picture is noise, and while a picture cannot be loaded (a sketch not rendered yet).
- The three choices (rows, cards, the mark's size) are the person's: Settings, Appearance, kept with the account (`rowArt`, `cardArt`, `cardMark`).
- **One function decides**: `useFileArt(files, map)` (`apps/studio/src/fileArt.tsx`) hands out `icon(file)` for a row and `card(file)` to spread on `FileCard`. Whatever lists files uses it and never picks between a thumbnail and an icon itself.
- **A card shows more under the pointer** (`FileCard`): a collection is a `stack` whose photos follow each other, with "n / count"; a shot shown by its progression has a `scrub`, its stage at the time the pointer stands for, with that time in the corner (#570). Both have the same line. What a `scrub` needs is loaded when the pointer comes, never for a grid beforehand.

Special cases:

| Thing | Icon |
| --- | --- |
| Recycle bin | An app, on the desktop too |
| Link to a file: a shortcut, a file pinned to the taskbar | The icon of what it opens, with the `shortcut` arrow at its lower left. Pinned files stand apart from the pinned apps |
| Master timeline | The Timeline app's own icon: a view of that app |
| Collection | A file in the photo's colour, like any other (#709). The colour the person gave it is a **dot**: beside its name in a list (its own row and its photos'), in the Collection column where that shows, and on cards the mark chosen in Settings, Appearance (a bar, a dot, a frame) |
| Project, property, naming pattern, settings page, preferences | Files |
| Folder in a tree | Its icon at 16 px (`TreeNodeData.icon` takes one), as in a list; a thin line (`apart`) stands between the fixed folders and one's own |
| A shortcut to a folder | The folder's icon with the arrow, as for any file |
| Extension that is off, broken shortcut | The dashed outline (`off`) |

### Glyphs

Decided in #709. The glyphs are `packages/design/src/core/glyphs.ts`: Tabler's outline set under our names, and those drawn in-house (source `custom`). The card "Film glyphs" shows the latter.

- **One glyph per concept, on every client.** An app and the file type it opens share theirs. `TYPE_GLYPHS` in `glyphs.ts` is the one table of the file types, extensions' included: the Studio (`kindOf`, the app registry) and the phone (`kindOf`, its app registry) both read it, and neither has a table of its own. A type without an entry shows the plain `file`.
- **One concept per glyph.** A glyph that stands for an app or a file type stands for nothing else: not for a panel, a button or a setting. When two things want the same picture, the app or type keeps it and the other takes another; two types never share one (settings pages and preferences, both "settings", do). The same thing in another place is the same concept: Make a sketch has the sketch's brush, the Tracks panel and a clip the timeline's tracks. Known exceptions, left as they are: the shot list and the List view (`list`), and the close pairs `brush` (drawing tools), `tag` (a script's tags), `edit` (Rename).
- **The clapperboard is the product's** (#735): the logo, the app icons, the start-up clapper, the mark, and the slate every icon in the Studio stands on. No app, file type, button or empty state has the glyph `slate`: the project is the `reel`, a shot the `film-frame`, a person and the team the `crew-pass` (a bare head, `user`, is the account, two heads, `users`, the members). The one place the clapperboard is still picked is the stencil of a drawing, where it is the thing itself on a floor plan.
- **The relation between types is the slate's colour, nothing in the glyph**: a template and a composition share theirs, and so do a collection and a photo. Each has a glyph of its own.
- **When to draw our own.** First look in Tabler. Draw when it has no picture of the thing, or when its picture means something else here (the line chart for a timeline). Never to make an icon prettier.
- **How:** the 24 grid, a 2 px stroke, round caps and joins, no fill, 2 px clear at the edges, corners of rectangles 2 px, strokes at least 2 px apart. Plain paths, no masks, no transforms: both clients draw the same markup. It must read at 16 px, and at 12 px inside a 24 px slate, before it goes in. A new glyph gets its place on the "Film glyphs" card, and its SVG in `packages/design/assets/icons/film/`.
- **A double meaning is found, not waited for:** before a glyph is given to a new thing, search both clients for its name. What it already stands for decides.

| Glyph | Stands for | No longer |
| --- | --- | --- |
| `tracks` (ours) | The timeline: app, file, master timeline, Tracks panel, clips | |
| `keyframes` (ours) | A flow: app and file | |
| `graph` (ours) | A graph as a view: the properties' in Settings | |
| `collection` (ours) | A collection, and grouping into one | |
| `bulb` | A light: "any light" of a shot list, Drive from here | Flows, Edit with AI… |
| `layers` | The Layers panel | Collections |
| `sliders` | Customize and options | Remotes: `device-remote` |
| `reel` (ours) | The project: the taskbar's switcher, the roots of the trees, its page in Settings, the cards and rows of projects, the phone's readout | `slate` |
| `home` | One's own Home: the place button, the roots of its trees, the mark "From your Home" (`PlaceMark`) | The set: `stage` |
| `stage` (ours) | A set: app and file | |
| `film-frame` (ours) | A shot: app, file, the phone's tab Shots, New shot | `slate` |
| `slate` (ours) | Kept for the product | The shot, the project; Break down…: `files`, since it makes files |
| `sparkles` | Edit with AI… | |
| `activity` | The task manager | |

`kind: "app" | "file" | "folder"` is required on `AppIcon` and in `AppFrame`'s `slate`, with no default, so every use says which it is. In the Studio a listed file comes from `useFileArt` (above); elsewhere take the whole icon from `appSlate(id)`, `fileSlate(file)` or, where a shortcut may show, `lookOf(file, files).slate`. The phone app and the admin board use no slates, only plain glyphs; the phone draws the folders (`FolderIcon`), in the same shape and colours.

## Windows

Every app window of the Studio is one frame, `AppFrame` of `@openclapper/design` (#540, #709), used through `Frame` (`apps/studio/src/Frame.tsx`), which keeps the bar's buttons with the account. In the window's **title bar** stand the slate (the open file's plain one, the app's striped one while none is open), the name, the menus, and at the end the saved state and the lock. Below it is the **bar** with the buttons the person chose, then the panels around the middle, then the status bar. An app fills the slots and never writes `oc-app`, a `Toolbar` or a `StatusBar` itself. The card "Window frame" of the specimen app (`#/card/window-frame`) shows it.

**An app says once what its window can do**: `menus`, a list of commands by menu (`Command`, `packages/design/src/layouts/commands.ts`): id, label, icon, key, whether it is off or set, what it does. The frame makes the menus, the bar's buttons, View › Toolbar and Panels from it. No app builds a menu bar or a button of the bar by hand.

| Slot | Holds |
| --- | --- |
| `slate`, `name` | The open file's icon and name (`fileSlate(file)`), else the app's (`appSlate(id)`) |
| `onRename` | Saves another name. Without it File › Rename is off |
| `lock`, `saved` | `LockControl`, or a badge that says why a file is never edited; `SavedMark`: Saved, Changed, Saving…, Not saved |
| `menus` | Everything the window can do |
| `bar` | The ids of the commands that are buttons from the start, in their order, `BAR_GAP` before those at the right |
| `search`, `options` | What is always in the bar: the search; what the tool in hand draws with |
| `second` | A second bar for a state of the window (a script's review), or for a tool's options on a small screen |

### Menus

**Everything a window can do is in a menu**: every action, every way to show its content, every setting that belongs to this app alone. The bar, a panel's own row and a right-click menu are shorter ways to the same commands, never the only one. What applies to every list of files in every app (rows and cards, type and collection marks, the colour of found text) stays in Settings, as does the taskbar.

| Menu | Holds |
| --- | --- |
| File | The file as a whole: New, Import, what is made of it, then `fileCommands`: Rename, Duplicate, Move to the recycle bin. **Close window** is always its last entry; the frame adds it |
| Edit | Undo and Redo first (`historyCommands`). Then what is done to the content, its own Duplicate and Delete included, and how a click edits (Snap, the tool where the app has no menu for it) |
| View | How it is shown, never what is in the file: modes, zoom, what is drawn, *Stage*, *Paper*; and **moving through what is open**: the next photo, the scene before, the folder above. There is no Go menu. **Toolbar** is its last entry; the frame adds it |
| The app's own | At most two, named by a noun after what their commands act on: Clip, Playback, Frame, Format, Lights, Draw. Never after the app |
| Panels | Always last, made by the frame: one entry per panel with a check mark, then **Reset panels** |

- **Always this order.** A menu an app never fills is left out. One whose entries are all off right now stays, with them off, so the row does not jump.
- **Off, not gone**, when an entry applies at other times (nothing selected, not editing). Gone only when it can never apply in this window.
- **An entry** is named as a button would be ([Text](#text)): a verb or a noun, "…" when a dialog asks for more. Its icon is its button's; its key comes from the shortcut table (`keyFor`).
- **A check mark** stands where an icon would. Setting one keeps the menu open. **One of several** (`options`) has the same mark and closes the menu.
- **What deletes** is the last of its group, in the danger colour.
- **When to nest.** A list has about twelve entries at most; more go behind a submenu named by a noun (New ›, Order ›, Element ›). One of several with more than three choices is a submenu named after what is chosen; two or three may stand in the list between lines (`inline`). Two steps in at most, and never a submenu with a single entry.
- **A row of a list has a context menu** (#709): a right-click on a row, a card or an icon opens it wherever the window's menus act on what is selected, never the browser's. The right-clicked row becomes the selected one first (one of several selected keeps them). **It is made from the commands the menus are made from**: a command that is about the selected row says `row`, the list calls `useRowMenu().open(e, select)`, and `Frame` (`rows`) opens what File offers for that row. Where a menu bar is not the source (a device card's ⋯, the recycle bin) one function answers the entries for both. Rename edits the name in the row (`useNaming`; in the panel at the side `nameEdit` of `SidebarNav`), not in the title. A text field on a card keeps the browser's menu (`cardMenu`).
- **Shift + F10 and the menu key** open the menu of the selected row, wherever the focus is in the window; it takes the focus. `rowKeys.ts` does that for every list: the design system marks what has `onContextMenu` (`data-menurow`: `Table`, `FileCard`, `FileTile`, `ListRow`, `SidebarNav`), and a list drawn by hand sets the mark and `aria-selected` or `aria-current` itself.
- **What View sets is kept** with the account, per app: `useAppView(app, setting, first)` (`prefs.ts`). How the file browser lists each kind of file stays with the browser, as its columns stay with the account.
- **Rename** turns the title into a field. A click on the name does nothing: the title bar is what the window is dragged by, and a double click maximises it.
- **Keys**: Alt (pressed and let go alone) or F10 goes to the first menu and back; ← and → along the row, ↓ or Enter opens, a letter jumps, → goes into a submenu, ← and Esc one step back.

### The bar

- **View › Toolbar** lists what can be a button (a command with an icon or with `options`, unless it says `button: false`), under the menu it comes from; more than ten are one step further in, by menu. What is ticked stands in the bar in the app's order, what the person added after it. Left of the gap is what edits, right of it how it is shown and the one main action.
- Each app has its own first choice, few buttons. The person's is kept with the account under the app's id (in the phone app apart, `<app>-phone`); only what differs is kept. **Reset the toolbar** brings the app's back.
- **A bar with nothing in it is not drawn**, and one too full for its window wraps. There is no ⋯.
- **A panel's own row** (the transport of Tracks) belongs to the panel and is not chosen; its commands are in the menus too.

### Where there is no such title bar

- **A narrow window**: the menus fold into one button after the name, each a submenu, as soon as the row no longer fits beside the name and the lock.
- **A detached panel's window** has no menus: its commands are its window's.
- **An editor in the phone app** has no window: the menu button is the first thing in its bar, and its menu shows one list at a time (`DrillMenu`).
- **An editor inside another window's middle** (a sketch edited in a shot) has a bar of its own with a menu button; the title bar stays the outer window's.

### Panels

- **Panels** (`dock`): a list of the app's files is a panel at the left, not a fixed sidebar; what is chosen is a panel at the right, always titled **Properties** with the `info` glyph; things over time (lanes, a shooting day) are a panel at the bottom. The person moves any of them: to the left, the right, above or below the middle, beside another panel or into its tabs.
- **The status bar** (`status`) is in every window: a count, the selection, facts about what is open.
- **Two wide sides** (`dock.oneSide`; a number is the width the middle needs): a window with the docked Files panel has too little room for both of its sides when it is narrow. Only the one opened last is then open, the other folds to its rail and comes back when there is room; the middle always keeps some. `onSqueezed` tells which panels are folded that way.
- **A panel can be hidden** (Panels): nothing of it shows then, no rail and no tab, detached or not. Its place is kept (`DockLayout.hidden`), and `dockShow` brings it back, so a button that opens a panel always works. Reset panels shows all of them.
- **Where the panels sit** is kept with the account under the app's id: `usePanels(app, initial, variant?)` (`apps/studio/src/panels.ts`) hands `dock` its layout, setter and reset. `Dock` itself is controlled and keeps nothing.
- **Detached panels** (#567): the button in a panel's head, or dragging it out of its window, gives it a window of its own ("Files – First cut"). An app does nothing for it: `Dock` still draws the panel, only elsewhere (`PanelsOutContext`, given by the Studio's window manager; without it, as in the phone app, nothing is detached). The layout keeps the panel's place. `dockShow(layout, id)` brings a detached panel's window to the front, so a button that opens a panel works in both cases. What a panel shows is made anew when it is detached or docked, so what must stay is kept outside it (the docked Files panel's `session`). A dock inside another one's middle (a sketch edited in a shot) has panels of its own.

| Case | Use |
| --- | --- |
| An app window | `Frame` with `dock`; without it when there is nothing to put beside the middle (Devices, Recycle bin) |
| A form of settings | `SettingsLayout` in `Frame` |
| Files and whatever else lists files | `FileBrowser` ([below](#the-file-browser)), which builds on the frame |

### On a small screen

An editor that also stands alone in the phone app's web view (`apps/studio/src/embed.tsx`: the sketch, the board, a photo's framing) keeps its parts and changes their shape:

- **Panels are sheets** (`dock.sheets`) on a page narrower than 900 px (`sheetsFor`): the middle has the whole width, the slim panel (the tools) is a strip with every tool in sight, the others are buttons that open **one panel at a time**. On an upright screen the sheet opens below the middle and is pulled by its head (a list, `tall`, opens taller; pulled down it closes); on one held sideways it opens beside it and the second bar goes into the first. The middle gives way, so what was in the centre of the view stays there. It goes by the screen's shape, not the page's, so the keyboard moves nothing.
- **What brings up a panel** is still `dockShow`. Selecting something does not: with one panel at a time it is the person who changes it. A file that was asked for ("Choose the file in the Files panel") opens Files, and the choice goes back to where it was asked.
- **The arrangement** comes from `useEditorPanels` (`panels.ts`): in the phone app one of its own, as sheets always the same at first (closed; the framing on an upright screen with its list of frames) and never kept.
- **Sizes for a finger**: `data-touch` on `<html>` raises the heights of controls, rows and bars (`base.css`). Nothing sets a size of its own for the phone. Keys are not shown in the menus of a bar there.
- **Android's back** closes the innermost thing that is open in the page, a menu or a list before the sheet it was opened from, and only then the editor. What lies over a page registers with `useStepBack(close)` (`Floating`, `ContextMenu`, `Dialog`, the sheets and the stencil picker do); the app asks the page (`openclapperBack`, `embed.tsx`). The header's back leaves at once.
- **There is no title bar**: the app's header names the file, the menus are behind the bar's first button. A page there has no other window: `openFile` asks the app (`elsewhere.ts`), and what it has no page for is not offered (`opensHere`).
- **A list of draggable rows** scrolls under a finger (`touch-action: pan-y` on the Layers rows); its order is changed with the arrows.

### The file browser

**Every place in the Studio that lists or picks files is built on `FileBrowser`** of `@openclapper/design` (#574): folders, the path line, a list or cards, groups with headings that fold, the selection, and room for what is selected. The card "File browser" (`#/card/file-browser`) shows both shapes.

| `frame` | For | Folders | What is selected |
| --- | --- | --- | --- |
| `window` | The Files app, the start screens (no folders, no path) | A panel the person arranges, on `AppFrame` | The Properties panel, always there |
| `panel` | Docked in another window: `FilesPanel` in Shot, Set, Location, Timeline, Board, Sketch and Shot list (#568) | Beside the list, folded away by the button in the path line | Large below both, under a border to drag, only while something is selected |

- **A place that is clicked stays where it is** (#709). What stands above it does not change with the click: the places have one order on every entry, what the person pinned, the trees, the filters and the recycle bin, and a branch of the tree that was opened stays open. What stands below may get shorter: `Places` around the trees and lists keeps the scroll. So whoever shows something else in the same window changes what the window shows and never builds the window anew, and `instead` puts something without files (the recycle bin) in the middle. A docked panel comes back with its scroll (`frame.scroll`).
- **It draws and selects, nothing else.** Files are ids to it; the caller hands in the rows' cells, the cards and what each may do (`item`: dragging, a menu). Another view (lanes, a map) takes the place of the list through `other` and gets the same cards.
- **In the Studio `useBrowser`** (`browser.tsx`) fills it: what lies in a folder or below it, narrowed to the types on offer (`offer`), search, the Filter menu, groups, columns, icons and labels, and the choices kept under `keep`. The rules behind it are pure and in `packages/model` (`browse.ts`, `relations.ts`, `filters.ts`).
- **In the docked panel the preview waits a moment** after the first click (350 ms): it covers the lower part of the list, where the second click of a double click may still be on its way.
- **A window that gathers files docks `FilesPanel`** and says what it takes; it never opens a dialog or lists files itself ([files](features/files.md#the-docked-files-panel-appsstudiosrcfilespaneltsx-568)). `FileInspector` is the Properties panel of Files and the start screens.
- **A collection listed as one card stands for all its photos** (`stackCollections`), and a change of properties goes to them (`editTargets`, #580). `PropertySections` does that by itself: hand it the selection, collections included.
- **The keys run over `shownIds(sections)`**: what is in a folded group is out of sight and never selected by them.
- **What is not listed is not selected**: folding a group, a search, a filter or another view takes what it hides out of the selection (`useBrowser`), so no command reaches a file nobody sees.

**On the phone** every list of files is `Listing` with `useShelf` (`apps/mobile/src/browse/parts.tsx`), as rows or as cards: Files, Media and the start screens ([phone app](features/phone-app.md#lists-of-files-srcbrowse-597)). A page of one file is `FilePage`, wherever it is opened from.

**On the phone** every screen is `Screen` with `Header` (`apps/mobile/src/ui/chrome.tsx`). The line under the title (`sub`) names where you are: the project on a tab's first screen, the file's type one step in. It is never a hint: that is a `Hint` in the screen's body. A long title takes two lines, and the header grows with it.

## States

What every control does when it is pointed at, focused, pressed, chosen or off (#537), in Sun and in Set. The styles are in `packages/design`; an app that styles an element of its own uses the same tokens.

| State | Must | With |
| --- | --- | --- |
| **Hover** | Change visibly: a step of ground of at least 1.1:1 against rest, or a border, an underline or the text's colour | The table below. A text field: its border turns `--text`, its ground stays |
| **Keyboard focus** | A ring of at least 3:1 against what surrounds it (against the control's own ground when it is drawn inside) | `--ring`; `--ring-inset` where a container would cut it off (rows, breadcrumbs); `--ring-gap` around something filled with the accent. What has no rule of its own gets an outline in `--focus` from `base.css`. Over photos and maps `--over-human`, with black beside it on a light ground |
| **Pressed** | One step further than hover, at least 1.1:1 against it. Not for text fields, slider tracks and links | The table below |
| **Selected** | Stay recognisably selected while hovered and pressed: it steps within its own colour, never to the grey of the others | `--selection-hover`, `--selection-pressed`; filled with the accent: `--accent-hover`, `--accent-pressed` |
| **Open**: its menu or popover shows | Stay readable and marked for as long as it shows, without getting wider | A `Button` with `aria-haspopup` and `aria-expanded` does it by itself, never with `selected`: the ground of a selected one; filled with the accent it stays filled, in `--accent-pressed` |
| **Disabled** | Not react at all | `pointer-events: none`, or `:not(:disabled)` on the rule |

| The control at rest | Hover | Pressed |
| --- | --- | --- |
| Has a ground of its own (button, chip, card) | `--surface-hover` | `--surface-pressed` |
| Has none (row, menu item, tab, launcher app) | `--wash-hover` | `--wash-pressed` |
| A quiet or icon-only button, which must also show on a hovered row | `--wash-strong-hover` | `--wash-strong-pressed` |
| Filled: primary, approve, danger | `--accent-hover` | `--accent-pressed`, `--success-pressed`, `--danger-pressed` |
| Its colour or picture is the content (swatch, photo, map pin) | A thin line around it | The same line, thicker |

- **A toggle button** (`ToggleButton`, on the phone too) is something that is on or off with a large target, as on a remote: on is filled with the accent, bold and ticked, so it reads without its colour and while disabled. `tone="record"` is red while on, only for what runs a recording. A setting in a form stays a `Switch`.
- **Hover is for a pointer that hovers**: every rule with `:hover` stands in `@media (hover: hover)`, since a touch screen keeps `:hover` on what was tapped last and a tool button stayed lit. Pressed (`:active`) is the feedback there. `scripts/hover-rules.test.mjs` checks the stylesheets.
- **Why washes**: a fixed grey is a step on one surface only. `--surface-hover` nearly equals the sunken surface and equals the bar in Sun, and is darker than a raised menu in Set. A wash is a step on all of them.
- **Text keeps its contrast in every state** (4.5:1; the washes are tuned so that `--text-secondary` keeps it on rows and menus). Whoever changes the ground checks the text on it. The contrast card (`#/card/contrast`) holds the fixed pairs.
- A press on a control inside a row is not a press on the row: `.row:active:not(:has(:is(button,input,a,[role=button]):active))`.
- A focus ring never fades in: no `box-shadow` in a `transition` of something that can be focused.
- A new component shows its states on its card in the specimen app.
- **On the phone** there is no hover: pressed is `surfaceSunken` for rows and outlined buttons, `accentPressed`, `okPressed` and `dangerPressed` for filled ones (`apps/mobile/src/ui/theme.tsx`). Disabled: a dashed outline and `textDisabled`, never the accent; what is chosen stays recognisable (a `Seg`'s option is outlined and bold, a `Switch` keeps its knob and tick).

## Fields that save

A field whose value goes to the server never sends a request per key or per pointer move (#593). Several under way at once arrive in any order, and each answer puts an older value back into the field.

- **Text and numbers** keep their own text while they are typed in and are saved on blur and Enter. Esc puts the stored value back; so does a blank text where one is needed. A `TextInput` that refuses a text says why: the text stays in the field, marked, with the reason under it, until it is changed or Esc takes it back. A date or a time that cannot be read is marked while it is typed, and the stored one comes back.
  `TextInput` with `onCommit` (`required`: never blank; `check`: why a text cannot be saved, or null), `TextArea` with `onCommit` (Enter is a new line), `NumberInput` with `commitOnBlur` (`onClear`: may be emptied; an arrow key held down is one change; `mixed`: it stands for several things whose numbers differ). A field drawn by hand takes the same from `useCommit`. Nobody writes a draft state of their own. Answer the save's promise from `onCommit`: the field then shows what was typed until the save has settled.
- **What is dragged** is saved once, when it is let go. `ColorChooser` and `ColorPicker` tell every colour on the way through `onInput` (show it, never save it) and the chosen one through `onChange`. A `Slider` calls `onChange` with every move: fine for a view or for a document held in the window, not for a request.
- **Saves of one thing go out one after the other**, the newest replacing the one that waits, and nothing read meanwhile replaces what is being edited. In the Studio (`apps/studio/src/saving.ts`, `files.ts`): every change of a file goes through `saveFile` (or `rename`, `saveBody`, `changeBody`), anything else through `saveInOrder`; `usePending` shows a change at once and holds it until its saves have settled.
- **A document held in the window** (a sketch, a timeline, a flow, a layout, a remote) changes with every key and move and is saved a moment after the last one. Its fields need none of the above; its saves go through `saveFile` too.
- **On the phone** a name is a `NameField`, any other field saves with `useSaveOnLeave` (`apps/mobile/src/ui/forms.tsx`): once editing ends, the keyboard is put away, or the page with the field is closed. `onEndEditing` alone is not enough: a page that closes takes its field with it before Android says that editing ended, and what was typed is lost.
- **`onChange` is not "on commit".** `preact/compat` is in the bundle and turns `onChange` on text inputs into `onInput` for the whole app: it runs with every key.

## Naming

**A file is named where it is shown, never in a dialog while it is in sight** (#587). Making one never asks first: it is made with its pattern's name, which then opens for editing. A type that is set up in its own window opens there at once instead and is named in that window's bar (`opens: "made"` in `fileKinds.ts`: a shot list, with its date, crew call and location beside the name).

- **One editor**: `NameEdit` of `@openclapper/design` (`forms/NameEdit.tsx`, on `useCommit`), in a `Table` cell, or as `nameEdit` of `FileCard` and `FileTile`. The whole name is selected. Enter, Tab and a click outside save; Esc and a blank name leave it as it was; what is wrong with a name (`check`, or the server's answer) stands under the field, which stays open.
- **One hook in the Studio**: `useNaming` (`apps/studio/src/naming.tsx`) makes a file and opens its name (`make`), renames (`rename`; `save` passes an edit lock along, as the shot's content does for the files made inside it), and falls back to the dialog for a file the view does not show as a row, card or icon (a pin on the map).
- **Click, pause, click** on the name of the only selected file renames too (`useNameClick`; the name's element carries `data-filename`).
- **A copy is told apart from its siblings by its name** (#707): `copyName` in `packages/model` (`copies.ts`) gives "Quay copy", then "Quay copy 2"; a copy of a copy counts on instead of piling up marks. Siblings (`siblingNames`) are the files in the same place and every file of that type, since each type is also listed as a whole. The server's Duplicate names by it when no name is sent, so a client sends one only where the person chose it; what a client copies itself (a shot list for the day after, a layout) takes the same rule (`copyNameOf` in the Studio's `files.ts`). Nobody writes " copy" by hand.
- **What can be made** is one list, `makeableIn` (`fileKinds.ts`), for every New button and menu ("Menus"); a type joins it with `registerMakeable` (#586).
- The card "Naming in place" of the specimen app (`#/card/naming`) shows it.

## A file's label

**A file is called by the label helper, never by `f.name`** (#609, [shown as](features/properties.md#shown-as)): the project can show a type's files as a property instead of their name.

- **Studio**: `labelOf(f)` (`props.ts`), and `ownNameOf(f)` for the name where the label is something else; `namesOf(f)` is what a search by name looks at. **Phone**: `useNames()` (`media/values.ts`: `label`, `own`, `line`, `order`).
- **A list by name** is ordered with `inNameOrder(files)` (`props.ts`), on the phone `useNames().order`: scenes stand by their number, the rest by name.
- **The name stays reachable** wherever the label replaces it: a second, quieter line or text where there is room (`FileCard`'s `own`, `CommandPalette`'s and `Combobox`'s `also`, `FileLabel` and `OwnName` of `labels.tsx`), else the tooltip (`labelTip`).
- **`f.name` is for** naming the file (`NameEdit`, a name field), its own window's title, sorting by name, and new files named after it.

## Columns

**Optional columns are picked from the header row's menu, never with a button in the toolbar** (#582): `Table`'s `onHeaderMenu` is called on a right-click anywhere on the header row, and with Shift + F10 or the menu key on a focused header. The view opens its menu there with `contextMenu`: for the column under the pointer Sort ascending, Sort descending (only if it sorts) and Size to fit (`fit`), then every column as a checkable entry (the one that cannot be hidden is disabled) and "Reset columns". A type's own facts (a shot list's date, location and counts: `registerTypeFacts`) are columns where only that type is listed. A shot list's rows have the same menu for the properties of its shots.

**A list in an order of its own** (a day's shots, #633) is a `Table` with `order`: a grip leads every row, dragged or moved with Alt and an arrow on it. `above` puts a line between two rows across all columns, `across` a heading in place of a row's cells. Sorted by a column, such a list is a view: `order.off` says why the grips are off, and the app offers to make the view the order.

## Menus

A menu is a `DropdownMenu` (a button's), or `contextMenu` of the Studio (`hosts.tsx`: at the pointer or a point). Its entries are `MenuEntry` of `@openclapper/design` everywhere, also what a frame makes of an app's commands: a label, an icon, its key, `run`, or `items` for a submenu (#709). An `id` is its own in the whole menu.

- **When it is nested**: a menu longer than about a dozen entries groups some of them into submenus, named by a noun or a command that goes on in them: New ›, Breakdown ›, Move to ›. What belongs together goes together; a rest that is only long is no group. A shorter menu stays flat.
- **Two steps in at most**: New › Breakdown › Scene.
- **Never in a submenu**: the main thing one does with what was clicked (Open), what deletes, an entry standing alone (a submenu holds two or more), and what has to be seen to be known: why something is off, a state that needs attention.
- **An entry with a submenu does nothing itself**, and has no key.
- **How it opens**: beside its entry after the pointer has rested there for a moment (150 ms), at once with a click, → or Enter; to the other side where the page ends. On the way into it the pointer may cross other entries.
- **Keys**, the same in every menu, wherever the focus was when it opened: ↑ ↓ go round, Home, End, a letter goes to the next entry that starts with it, → and Enter go in, ← and Esc one step back, Tab closes. A button's menu also opens with ↓. When the menu closes the focus is back where it was.
- **What can be made** comes from one list: `newEntries` for a New button, `newSubmenu` for "New ›" in a context menu (`fileKinds.ts`).

The card "Overlays" of the specimen app (`#/card/overlays`) shows one with submenus.

## Before one is signed in

Every page one sees without an account stands on `BootPanel` (`SignIn` is one): a line on what it is for, a notice (`Banner`), its parts (`BootTitle`, `BootText`), and links at the foot. A new password is always typed twice, with `NewPassword`. A code from a mail, an app or a list is typed into `CodeInput` (the phone: `CodeField` in `shell/Factor.tsx`), one field. Two ways to do the same stand apart with `BootOr`; `SignIn` has a place for a passkey, first in a browser that made one. What the browser or Android draws itself (choosing a passkey, the screen lock) is theirs: we only say that it is open. A QR code is `QrCode` (`src/data/qr.ts`, by hand): dark on light in both themes.

## Dates and times

**A date or a time is entered with `DateInput` or `TimeInput`, on the phone with `DateField`, `TimeField` or their sheets; never with the browser's or the system's own input, and never as plain text** (#620).

- **Fixed conventions, no setting**: weeks start on Monday, times have 24 hours ("10:00"), a day reads "Tue 22 Dec 2026". Stored are `YYYY-MM-DD` and `HH:MM`, without a time zone; "today" is the device's day.
- **One set of rules, in `packages/model`** (`dates.ts`): `readDate` and `readTime` for what is typed, `showDate` for a day that is shown, `showMoment` for a timestamp ("Tue 22 Dec 2026, 13:40", in the device's time zone), `calendarWeeks` and `timeColumns` for the pickers. Nobody parses or formats a day of their own.

| Typed | Means |
| --- | --- |
| `2026-12-22`, `22.12.2026`, `Tue 22 Dec 2026` | That day |
| `22.12.`, `22/12`, `22 dec` | The next such day from today on, today included: "5 jan" at Christmas is next January |
| `today`, `tomorrow`, `yesterday`, `+3`, `-3` | Counted from today |
| `10`, `1000`, `10:30`, `7.15`, `730` | 10:00, 10:00, 10:30, 07:15, 07:30 |

- **The field** (web) is typed in: a click selects its text. The calendar or clock icon, or Alt with the down arrow, opens the popover. The up and down arrows move a day (Shift: a week) or a time by its `step` (Shift: an hour). It saves as every field does ("Fields that save"): `onCommit` on Enter, on leaving it, when an arrow is let go and on a pick; Esc restores; what cannot be read or lies outside `min` and `max` is marked and not saved. `required`: never empty, so no Clear.
- **The calendar** always shows six weeks. Today is outlined, the chosen day filled, days of other months are muted, days outside the limits struck through; `marks` puts a dot on days, `markLabel` says what it means. The title switches to the months of a year. Keys: arrows, Page Up and Page Down (a month), Home and End (the week), Enter picks, Esc closes and the field has the focus again.
- **The clock** has a column of hours and one of minutes in steps (5 by default; any minute can be typed). A click hands the time on and leaves it open for the other column; Enter goes from the hour to the minute, then closes.
- **On the phone** the same in a bottom sheet (`apps/mobile/src/ui/pickers.tsx`): a tap on a day picks it, the time is handed on with Done; both can be typed there too. `DateField` and `TimeField` stand in a form; a row that opens a sheet itself uses `DateSheet` or `TimeSheet`.
- The card "Date and time" of the specimen app (`#/card/dates`) shows every state.

**Periods** (#743) are entered with `PeriodsInput` (a row each: first and last day, times where the property has them, a note), read with `PeriodsList` and seen on `PeriodsStrip`, a small calendar of whole weeks: amber and struck through for "Not available", green for "Available", half a day where only a part is taken. A value that needs the width of the panel stands in a `PropertyBlock`, under its label.

## Search

**Every list filtered by a typed query marks the matched text with `Highlight`, using the shared rule. A new search without it is incomplete** (#592).

- **One rule, in `packages/model`** (`properties.ts`): `matchesSearch(query, texts)` decides what stays in the list, `matchRanges(text, query)` says what to mark: every word of the query wherever it occurs, case, accents and ß folded ("uber str" marks two places in "Über der Straße"). Never `toLowerCase().includes`, or the list and its marks disagree.
- **One component per client**: `Highlight` of `@openclapper/design` (`core/Highlight.tsx`) and of the phone's `src/ui` (`core.tsx`), with `text` and `query`. `FileCard` and the phone's `ListRow` take the `query` and mark their name themselves; `Combobox`, `Launcher` and `CommandPalette` do it on their own.
- **Mark only what is searched**: a type or a date beside the name is not marked when the search does not look at it. When a value matched that the list does not show, show it ("· Set: **Side** wing"): `matchingValue` picks it.
- **The look** is the person's: Settings, Appearance, "Matched text in a search", kept with the account (`searchMark`); the phone follows it. The card "Core" of the specimen app (`#/card/core`) shows both.

| Look | Ground | Text | Line |
| --- | --- | --- | --- |
| Accent (the default) | `--accent-tint` | `--text`, bold | 1 px `--accent`: it keeps the match visible on a selected row, whose ground is the same tint. On Android it takes the text's colour |
| Amber | `--match` | `--match-text` | none |

- The text is at least 7:1 on its mark in both looks and themes, and the accent's line at least 3:1 on a selected row in every state (the contrast card holds the pairs).
- In the Studio the look is `data-match` on the root element, set by the shell; on the phone it is in the theme (`useTheme().searchMark`).
- Text in a field that can be edited in place (a phone's name on its card in Devices) cannot be marked.

**Finding in a text** (#709) is the other kind: the text stays as it is and one goes from match to match, as in a browser's find bar (the Script app's Find).

- **One field**: `FindInput` of `@openclapper/design`: the field, "2 of 5" beside it ("No match"), then the previous and the next match (`chevron-up`, `chevron-down`). Enter and Shift + Enter in the field do the same, F3 and Shift + F3 (or Ctrl + G) also from the text; the tooltips take their keys from the shortcut table. After the last match comes the first.
- **Every match has the look chosen for matched text**, the same as in a list, without the bold: the lines must not move. **The current one keeps that look and gets a box**, 2 px in `--text`, so it is told by its shape and not by another colour. Marks and box take the colours of the ground the text stands on, not the window's theme (a script's white paper in the dark theme): the box lies inside the element that carries the paper's `data-theme`.
- **The current match stays where it is** while the matches change. Each further letter searches from the place the search began at (what was in sight), not from where the last letter scrolled to; when the text changes, the box stays on its match, or goes to the next one when that is gone (`hitAt` in `packages/model`). Esc leaves the field with the match selected in the text.

## Text

Every text on screen has one of five jobs (#538). One that has none goes.

1. **Name** a thing or an action: a label, a title, a button. A noun or a verb, not a sentence; the same word for the same thing everywhere, and never two things under one word in one sentence.
2. **State** what is so right now, when it can change: Saved, 3 waiting, Nobody is editing. A status bar counts and states; it does not teach.
3. **Consequence**: before something that cannot be undone, affects others or touches data, what will happen, in one sentence.
4. **Failure**: what went wrong and what to do about it, in the user's words. The system's words (a status, a protocol's answer, counters) go to the log.
5. **An empty place**: what belongs here and the one action that starts it.

**What goes:** a hint that repeats its label or a second sentence that restates the first; the same thing said twice on one screen at one moment; how the program works inside (what is stored where, what is sent when); lessons on hover ("click to…, drag to…"); narration, reassurance, the roadmap and the app's history; text that describes the layout ("in the bar above"); developer words (render, mount, relay, message, request, queue, sync, cron, API, HTTP).

**What stays:** what a first-time user needs once and cannot guess, in an empty state rather than a permanent caption; every consequence and every failure (short, dropped only when the dialog's title says the same); promises about data (a photo stays on the phone until the server has it) and the steps of pairing hardware.

**A tooltip** names its button, with its key in brackets, and may add the one consequence the label cannot carry. A button that already shows its name needs none.

**Keys** are never typed into a text: `tip("Undo", "tracks", "undo")` gives "Undo (Ctrl + Z)", `keyFor(scope, action)` the key alone (`apps/studio/src/shortcuts.ts`; a key missing there is added there, with `info` when the element handles it itself). Always the Ctrl spelling, the parts joined with spaces: `Ctrl + Z`, `Ctrl + Shift + Z`, `Alt + ↑`. `Kbd` draws such a string as key caps. A design-system component cannot reach the table and writes its one key by hand in the same form (`PickerField`).

**Words:**

| Say | For | Not |
| --- | --- | --- |
| selected, Select all | What is marked to act on ("choose" stays for picking a value) | chosen, ticked ("mark" for a shot list's done and skipped) |
| recycle bin | Where deleted files wait | bin, trash |
| Delete | The thing itself goes (to the recycle bin, or for good) | discard, throw away |
| Remove | It leaves this place and still exists | take out, give up |
| New … / Create / Make | The command / the button that confirms its dialog / turning one thing into another | Make a …, Add new |
| proxy | The phone or tablet that holds the Bluetooth connections; explained once, at its switch | the device that holds the connections |
| the phone, the light, the camera | Each by its name where a sentence has both | the device, twice |
| composed property | A property made from others by its pattern; its pieces are parts, its place among siblings the counter | formula, token, ID field |
| Settings › Properties | Where a project's properties are edited | the Project app |
| Files | The Files app | file browser |
| is gone / Missing file | In a sentence / as the name in its place | no longer exists |
| drives | What a flow or a hand does to a light. **Drive from here**: another flow does from now on | holds |
| release | The version the server and the app are built from: "not on the same release" | incompatible, mismatch, out of date |
| device link | The live connection to phones and tablets | phone link |
| card | A picture with its name in a grid | tile |
| installation | A copy of OpenClapper on someone's server ("the server" is the machine that answers) | instance (which is made from a template) |
| composition | A drawing made once and **placed** in other files, where it follows its original; one that is no instance is "drawn here" | component, symbol, flow object |
| template | What several compositions are made from; it **exposes** what each of them sets | master, main component, class |
| instance | A composition made from a template: "Car 1 is an instance of “Car”" | copy, variant, made from |
| light (of a composition) | A light that stands on a composition and names its device; in a template a slot for one. Outside a flow it is a symbol | lamp, fixture |
| track | What a flow programs for one light or camera; the tracks of a composition's lights stand under its name | lane (that is where it is drawn), channel |
| mute, solo | A track left out; the tracks that are driven alone | deactivate, disable; isolate |
| intensity offset | What a track adds to the intensity of all its keyframes | trim, master |
| dialog, slot, pane | Over the flow; the room beside it; one of the things that stand in it (on the device) | dock, split, float |
| detach | A placed composition becomes plain drawings, an instance a drawing of its own; neither follows any more. A panel gets a window of its own; **Dock again** puts it back | unlink, ungroup, break apart; undock, pop out, float |
| script | The file, and the screenplay in it | screenplay (only where a script from outside is meant), book |
| element | A paragraph of a script by its type: scene heading, action, character, dialogue, parenthetical, transition, shot, section, synopsis, note | block, line |
| scene, scenes | A part of a script from its heading to the next; the file a breakdown makes of it | take, sequence |
| checkpoint | A state of a script its writer set to go back to; one **rolls back** to it | version, snapshot, commit |
| breakdown, break down | Taking a checkpoint apart into files; what comes of it | analysis, extraction, sync |
| tag | Words of a script marked as a prop, a vehicle and so on; to do that | highlight, annotation, mark |
| review | The list of what a breakdown would change, before it is applied | diff, preview |
| left, done, skipped | Where a shot of a shot list stands; both clients, as words and as the three marks | pending, open, ticked, omitted |
| block | What stands between the shots of a shot list: a stretch of time with a name, or without minutes a heading | pause, break, divider |
| conflict | Something the script owns on a scene that was changed by hand in the project | mismatch, override |
| omitted | A scene cut from the script whose file is kept | removed, archived |
| character(s), extra(s), prop(s), vehicle(s), costume(s), make-up, animal(s), sound(s), special effect(s), set dressing | What a scene needs, each a file type. Make-up and set dressing have no plural | element (that is a paragraph), asset |
| plays in | A scene's set | location |
| person, people | Somebody of the production, a file. Together they are the **team**; an account that can open the project is a **member** | contact, member (of the team), user |
| crew, cast, extra | The groups of the team. In the breakdown an extra is the role, with a head count; the people in it are named | talent, staff |
| plays, played by | Which characters a person plays, and the same from the character's side | portrays, actor |
| period | A stretch of days, with times where the property has them | range, slot |
| window | What an app stands in, on a desktop of the Studio | app, tab |
| OS window | A window of the computer the Studio stands in. The extra ones have a number: "OS window 2" | surface (that is the code's word), monitor, external window, pop-up |
| main window | The OS window the Studio was opened in | first window, home |
| reopen | An OS window that is not there opens again, with its windows | restore (that is one window's size) |
| timeline | The file, and what is in it | the cut |
| progression | The same inside a shot | sequence |
| stage | What the clips stand on, with a shape and a colour | canvas, frame, viewer |
| track | One layer of clips, in front of the ones below it | lane, layer |
| clip | What is on a track: a file, a drawn object, a shot, a placeholder; it starts and lasts | item, block, hold time |
| playhead | The moment that is shown | cursor |
| keyframe | A value of a clip at a time; up to the next one it goes smoothly or holds | point, key |
| sketch | A drawing on a paper or on one photo, a shot's internal ones too; what is under it is its paper, or its photo | canvas, drawing |
| board | An endless surface with files on it. The view of Files by a property is Lanes | canvas, mood board |
| area | A region of a board that links what is dropped into it; it **stands for** a file or a value | section, frame, zone, linker, binding |
| linked, not linked | Whether the files say what a file's area says | bound, connected |
| placed file | A file on a board, or a composition in any drawing; it stands in several places, a copy of the place is no copy of the file | file object, reference |
| item | A thing in a shot's content | entry |
| refers to | What a reference property does | points at |
| Settings | On the phone as in the Studio | Setup |

## Drag and drop

One way per kind of drag (#539). The utilities are in `packages/design/src/drag`; the card "Drag and drop" of the specimen app (`#/card/drag`) shows them.

| Kind | Looks like | Use |
| --- | --- | --- |
| **Another order** | The item lifts, tilts and follows the pointer, the others make room, the release drops it in | `useSort("y" \| "x" \| "grid", onMove)`: a column, a row, items that wrap (#572). It scrolls the list near its edges and stays right while the list scrolls (#584). Always put `keys(i)` on what can be focused: Alt with an arrow moves the item, in a grid in all four directions |
| **Onto a target** | A small card follows the pointer: icon and name, "12 files" for several, and under it the label. A target that takes it lights up (`is-drop`, `dropTarget`); in a lane or a list a line marks the gap | `dragKind` names what is dragged, `dragThing` starts it, `useDropTargets` makes the targets, `insertAt` finds the gap and its line, in a row, a column or items that wrap (`oc-drop-line`). Files in the Studio: `dragFiles` and `FILES` (`apps/studio/src/fileOps.tsx`) |
| **Both**: a list's item that can also go onto a target | The lifted item; over a target the small card | `useSort` with `ontoTargets(…)` as its `out` |
| **A border** | The border itself, live | `useGrip` (a panel, a split), `dragBorder` (anything else with a border) |
| **A rectangle** | The rectangle; what it touches is selected live | `useMarquee` |
| **Along time** on tracks: a clip, its edge, a keyframe | The thing itself; a line marks what holds it, the others make room live | `startDrag` with `autoScroll` (`tracks/TracksPanel.tsx`): every move works out the whole body from the one the drag began with |
| **A line** to a target: a reference drawn in the properties' graph, its end moved | A dashed line from where it begins, at the pointer the small card with its label | `dragThing`; the surface draws the line itself (`apps/studio/src/apps/project/graph/Graph.tsx`) |
| **Moving freely** on a surface, **scrubbing** a value | The thing itself | On a drawing surface `draw.drag` of the drawing module ([below](#drawing-surfaces)); elsewhere each its own for now |

**A drag says what a drop does** (#709). Under whatever follows the pointer, a card or a lifted item, hangs a dark label (`DragLabel`): what a drop **here** does with the keys as they are.

- **The keys: plain moves, Ctrl copies, Alt makes a link** (a shortcut). They are read all through the drag (`modeOf`, `DragSession.keys`): pressing or letting go of one changes the drop and the label at once, also while the pointer rests. A place that can do one thing only does that with any key, and says that.
- **A target has one function for both**: `takes(thing, mode, e, el)` gives the sentence, or null when it does not take the thing, or not that way. So there is no place that takes something without saying what happens, and none that says something it does not do. Null asks what lies around it.
- **The sentence** is a verb and the place, without quotes and full stop: "Move to Harbour", "Copy to Harbour", "Link in Harbour", "Link on Desktop", "Add to Rooftops" (a collection, a shot list, a shot's content), "Place on the stage", "Pin to the taskbar", "Move to the recycle bin". In an ordered list it is "Move here", or "Stays here" where a drop would change nothing. A panel: "Move beside Properties", "Move into the tabs of Files", "Detach".
- **"Not here"** with the ban sign, where nothing takes it.
- **A place to rest on** (`HoldTarget`, #735) takes nothing, nor does what lies around it, but does something once the drag has been over it for half a second (`HOLD_MS`): a window's button in the taskbar, and a row of its list, bring the window forward; "»" opens the list. Its label says so: "Hold to bring forward", "Hold to open the list". What opened that way closes with the drag.
- It is made by the utilities and drawn in the window the pointer is over. At the lower and the right edge card and label go to the pointer's other side, so they are read over the taskbar too.
- **No label** where no card follows the pointer, because the thing itself shows what happens: a border, a rectangle, a clip on its track, moving on a drawing surface (there Alt drags a copy and Ctrl switches the snapping off), scrubbing, a window by its title bar.

**Always**, and given by `startDrag`, on which all of them run (a drag with rules of its own starts there too, with `useLift` for the lifted item):
- It starts after 5 px, so a click stays a click; a border at once.
- Esc cancels and puts everything back.
- Its release is never a click, also not after Esc.
- A long press that opened a menu is over: the finger that is still down neither drags nor clicks what lies under the menu.
- No text is selected meanwhile, and the browser's own drag never starts.
- The cursor is the grabbing hand, and not-allowed where nothing takes the drop.
- Controls inside something draggable keep their press: fields and menus by themselves, anything else with `data-nodrag`.

**The browser's drag and drop** (`draggable`, `dataTransfer`) is only for files coming in from the computer (Files' `fromComputer`): its ghost cannot be styled and nothing can move aside.

**From one OS window to another** (`drag/across.ts`, #567): while a button is held, Chrome gives every pointer event to the window it was pressed in, also far outside it, and the window under the pointer hears nothing. So the drag stays where it began, and `across(view, e)` says over which window the pointer is and gives the event in that window's own px, worked out from its place on the screen. `dragThing`, `useDropTargets` and a sorted item with `out` do this by themselves: the card is drawn in the window it is over, and a target's `onOver` and `onDrop` get the event of its own window. A drag with rules of its own asks `across`. The windows are named with `dragPage` (`pages.ts` does). Where two overlap, the one the drag began in counts, then the one used last. The browser's drag and drop is not used for this.

**Several OS windows** (#567): one app draws into several browser windows, each with its own `document`, and a window's elements are moved from one to another while they stay mounted. So no UI code uses the global `document` or `window`:
- **In an event or a drag** go through the element: `el.ownerDocument`, `viewOf(el)` (listeners, `getComputedStyle`, `innerWidth`, `elementFromPoint`), `layerOf(el)` for what is drawn over everything.
- **In an effect that binds something to the window** (a listener, a `ResizeObserver`) take `const view = useView()` and name `view` among its dependencies: what it bound to the old window hears nothing in the new one. An observer is `new view.ResizeObserver(…)`; one of the global page is only told when that page draws.
- **Never `instanceof HTMLElement` or `instanceof Event`**: an event of another window is of that window's class. Ask for `tagName`, `type`, or a member.
- **What has no element** (the keys, a toast, the clipboard, a download) is in `apps/studio/src/pages.ts`: `eachPage`, `activePage`, `copyText`, `download`. What belongs to the page the app runs in (`pagehide`, the address bar) says so: `main`.
- **Leaflet** listens on the document it was loaded in; `draggedIn` (`places/map.tsx`) hands it the drags of a map that stands elsewhere.

`scripts/page-globals.test.mjs` fails on a page global in `packages/design/src`, `packages/draw/src` and `apps/studio/src`; an exception is recorded in `scripts/page-globals.json` (one: `surface.ts`, a page of its own).

**Not on these yet**, until they are rebuilt: the Flows lanes.

**On the phone** a list is put in another order with `ReorderList` (`apps/mobile/src/ui/reorder.tsx`): a grip, the row lifts, the others make room. The scroll view around it gets `useDragScroll` (`Screen`'s `drag`): it is held while a row is dragged, and scrolls when the row comes near its top or bottom. Never in a list that is pulled down to refresh: Android's refresh takes a drag downwards for itself.

## Drawing surfaces

Everything one draws on uses the drawing module, `packages/draw` (`@openclapper/draw`, #558): the sketch, the board, the stage of a progression or a timeline and a flow's stage, any later editor too. Tools, selection, handles, snapping, groups, copies, colours, the layer list, the inspector, undo and the keys are written there once and are the same everywhere; nobody writes a second editing layer. The card "Drawing" of the specimen app (`#/card/drawing`) shows it alone.

- **The surface keeps the document.** `useDraw` gets the stored objects (`DrawObject` in `packages/model`, in fractions of the surface) and hands the changed ones back (`onObjects`); it gets the selection too, since a light or a frame can be selected instead. It never reads a store: a photo's address, what a key is called and who may edit are passed in.
- **What a surface adds is its own**: things under or over the objects (`DrawObjects`' children and `over`), a press it takes first (`onPress`: a frame's edge, a comment), tools (`tools`), snapping lines (`lines`), a grid (`grid`, a setting any surface may have; moved things snap to one that is shown), rows and inspector lines. Its own things are dragged with `draw.drag` and held with `draw.snapped`, so Esc, a second finger, Ctrl and the history work alike.
- **One step per drag or command** (`History`, `Steps`): the surface keeps one `History` of its whole document and records before every change.
- **Units**: stored in fractions, calculated in px of the paper, where both directions are alike. Only `units.ts` converts. Places and sizes are shown and typed in px of the paper, or in the surface's own `unit` (a stage's squares).
- **A surface without edges** (`endless`, #610: the board): the part in view and how far objects may lie. To the module it is a paper of 1000 × 1000 px whose objects lie anywhere around it, so a stored 1 is 1000 px and nothing else converts; only what is in view snaps, what lies far outside it is not drawn, and no paper holds anything. `plane.ts` has the maths of its view (`viewOn`, `seenIn`), its grid and rows. The box around it is `overflow: clip`, or a focus far outside would scroll it.
- **Objects of the surface's own** (`own`: a board's placed files and areas, a placed composition anywhere, `apps/studio/src/composition/placing.tsx`): the module moves, sizes and stacks them, a file as a picture that is never stretched, an area as a box that is taken by its title (`dr-grab`) and pressed through elsewhere; what stands in them, their names and icons in Layers, the double click and the menu's first entries come from the surface.
- **Clips as objects** (`tracks`, #611): on a progression's or a timeline's stage each object stands for a clip at the playhead (`apps/studio/src/tracks/onStage.ts` turns clips into objects and changes back into clips). There are no groups, a track is locked and hidden instead of an object, `without` leaves out tools, and `centred` names what is sized around its middle.
- **What a move takes along and what a drop means** are the surface's: `carried` names the objects that go with the moved ones (and are copied with them), `onDropped` is told of every drag that is let go, inside its step, with the objects as they were before.
- **Sizing** (#575, #589): one selection box with eight handles for one object, a group and several; Move stretches, Scale (K) and the chain keep the ratio, Alt holds the centre, Ctrl switches snapping off. Handles are white in the same blue in both themes, so they show on dark and on light objects.
- **Text** (#571): laid out only in the module (`text.ts` with the browser's measure); whoever else draws a text takes its lines from the object through `textDrawing` (`packages/model`) and never wraps or measures. The size a new text starts with is passed in and handed back (`textSize`, `onTextSize`: the account's preferences).
- **Stencils** (#553): the surface puts `StencilPicker` into the box around it (`dr-view`); it shows itself when it is asked for. The set is fetched by the picker only (`stencilSet.ts`) and an object keeps its drawing, so no renderer needs the set; each strokes it with `STENCIL_STROKE` on `STENCIL_GRID` (`packages/model`). The ones used last are passed in and handed back (`stencils`, `onStencils`).
- **Locks and the menu** (#585, #583): a locked object takes no pointer; what is under a point is worked out in `locks.ts`. The menu's entries come from `menu.ts` and are shown by the surface's own host, passed in as `menu`; the menu, the keys and the buttons ask the same `can`.
- **Zoom and pan** are `useDrawView`, also for a photo that is looked at (`wheelZooms`, `bound`: the Photo app). The element that is zoomed sets `--inv` (1 / zoom); the module's handles use it to keep their size on screen, and `DrawOverlay` gets the same `zoom` to leave out handles there is no room for. `DrawOverlay` goes over everything on the surface, outside what cuts the drawing off at its edges.
- **A surface of a fixed colour** (the white paper, the dark stage) sets `data-theme` on itself, so the eight colours and the handles read on it in both themes.
- **Keys**: `draw.keys` are the handlers; the app binds them to its scope of the shortcut table.

## Motion

Epic [#156](https://github.com/OpenClapper-dev/core/issues/156). Web only (the phone has its own platform animations). Everything that moves is in `packages/ui/src/design/motion.css`, imported last of the package's CSS so it overrides the transitions of the files copied from the design export, which stay as exported (the switch knob now slides with a transform instead of `left`, #158).

**Tokens** (`spacing.css`, `motion.css`): `--dur-fast` 90 ms, `--dur` 160 ms, `--dur-slow` 240 ms, `--ease` (enter and state changes), `--ease-in` (exits).

**Tiers**:
- `--dur-fast`: hover, active, colour, border, shadow.
- `--dur`: menus, lists, toasts, the switch knob, chips, section collapse.
- `--dur-slow`: modals, the command palette, windows, the task view, the workspace switch, the theme crossfade.

**Mechanisms**:

| Shape of change | Mechanism |
| --- | --- |
| An element mounts (`{open && <X/>}`) | `@starting-style` + `transition` on opacity, translate, scale. Pure CSS. |
| A state is a class on a kept element (`--min`, `--away`, `is-collapsed`, `is-focused`) | `transition-behavior: allow-discrete` with `display` in the transition list. |
| An element unmounts and needs an exit | `<Presence show>` (keeps the last render, adds `is-leaving`, unmounts on `transitionend`). Only for modal-like overlays. |
| A whole-page change (workspace switch, theme) | `withViewTransition(fn)` from `@openclapper/ui` (`motion.ts`). |

**Rules**:
- Menus, popovers, context menus and Select/Combobox lists enter but never exit: native desktops close menus at once, and an exit would keep stale handlers and `[data-overlay]` (which pauses shortcuts) alive.
- Select, Combobox and Popover lists hang below their anchor unless the list does not fit there and there is more room above (`useDropDirection` in `hooks.ts`, #196); either way they are capped to the room on that side and scroll. Room is measured inside the nearest ancestor that clips vertically (a window, a panel), else the window. A list that opened upward slides up out of its anchor with its own animation (`f-drop-up`).
- **A floating surface keeps itself on the screen** (`Floating`, used by Select, Combobox, DropdownMenu and Popover; the placement rule is `floatLeft` in `overlays/place.ts`): it opens upward when there is no room below, and sideways it lines up with the wanted edge of its anchor (`align`, a preference) when that fits, with the other edge when only that fits, and is pushed in from the screen's edge when neither does. One opened from inside another (a select or a date picker in a popover) belongs to it: a press in it leaves the outer one open, and Esc closes the innermost. It is placed again when its content grows. So a caller never sets `align` to keep a menu on the screen; a new floating thing is built on `Floating`, not positioned by hand. The context menu (`hosts.tsx`) flips the same way at the pointer, a submenu beside its entry (`floatBeside`).
- Use the `translate` and `scale` properties, not `transform`, where code measures the element (`getBoundingClientRect`) or writes `transform` itself.
- **Never moves**: focus rings, the press `translateY(1px)`, text, photos, frames and masks (their geometry is measured), anything a gesture writes per frame (window drag and resize, the split grip, icon drag, the panel grip), scroll positions, the list cursor `is-hi`. While a window gesture runs, `body.wm-gesture` switches transitions off.
- **Reduced motion** (`prefers-reduced-motion: reduce`): the duration tokens are zeroed, not `transition: none`, so meaningful keyframes (spinner, skeleton) keep running. JS-driven motion asks `reducedMotion()`; `withViewTransition` then just runs the change.
- Switched content (a tab, a layout) fades in with the `f-fade` class plus a `key` that changes with it. A collapsible section keeps its body mounted in `.f-sec__body` (a 1fr ↔ 0fr grid row) so it folds open and shut.
- Not used: native `<dialog>` and the `popover` attribute (the top layer would put modals above the toasts and the task view).

## Where it lives

| Surface | Files |
| --- | --- |
| Phone | `apps/mobile/src/ui/` is the component library, imported as `../ui` (see below). `ui/theme.tsx`: the Sun and Set palettes (from `openclapper-tokens.rn.json`), `FIXED` colours for things over photos, the type scale (`type(step, weight)`: the custom font needs a family per weight, so use it instead of `fontWeight`), `RADIUS`, `SIZE`, `BORDER`, `ThemeProvider`, `useTheme()` and `makeStyles()` (a themed `StyleSheet`, built once per theme). The primitives are split by design-system group in `ui/` (`Icon`, `Button`, `IconButton`, `Chip`, `Seg`, `Toggle`, `Switch`, `Checkbox`, `ListRow`, `Input`, `PasswordInput`, `Sheet`, `DateField`, `TimeField`, `StateMarker`, `SeqBadge`, `PhotoTag`, `Banner`, `Empty`, `Skeleton`, `SectionLabel`); `ui/chrome.tsx` the redesign's additions (`AppHeader`, `PushScreen`, `SyncIcon`/`SyncCard`, `FieldRow`, `ActionBar`, `OfflineBanner`) and `ui/dialogs.tsx` the confirm sheets and toasts ([phone app](features/phone-app.md)). Icons come from `@expo/vector-icons/MaterialCommunityIcons`; the font from `@expo-google-fonts/atkinson-hyperlegible-next` (only the five weights used are imported, per weight). Maps in WebViews share `components/mapHtml.ts`. Control borders are 2 dp and touch targets at least 48 dp. |
| Web (`packages/ui`, `@openclapper/ui`) | `packages/ui/src/design/*.css`: tokens (`colors.css`, `typography.css`, `spacing.css`) and component classes (`f-btn`, `f-tab`, `f-seg`, `f-chip`, `f-input`, `f-combo__*`, `f-card`, `f-state`, `f-seq`, `f-tl__*`, `f-wx__*`, `f-pin`, …), copied unchanged from the export. `design/studio.css` holds the rework additions: page body, toolbar, side panel, inspector sections, data table, selection bar, rule builder, menu, command palette, save status, JSON editor, stage, plan grid. `packages/ui/src/` is the component library that renders them (see below); its own CSS additions, and the utilities `meta`, `num`, `mono`, `grow`, `ellipsis`, are in `design/components.css`. Any import from `@openclapper/ui` brings all of it in this order. |
| Studio | `apps/studio/src/openclapper.css`: the photo classes (`f-framed`, …). `src/wm/desktop.css` is the desktop shell (epic #72, `src/wm/`): `wm-root`/`wm-area`, `wm-desktop`, `wm-window` (`__bar`, `__title`, `__content`, `.is-focused`, `--max`, `--snap-left/right`, `--min`), `wm-handle--<dir>`, `wm-snap-preview`, `wm-taskbar`, `wm-task`, `wm-launcher`; its tokens are `--desktop-bg`, `--snap-preview-bg/-border` (colors.css) and `--taskbar-h`, `--wm-radius`, `--elev-window(-focused)` (spacing.css). A focused window is marked by `--border-strong` plus the tinted bar and bolder title, never by shadow or colour alone. `.wm-window__content` is a size container: app CSS sizes against it with `cqh`/`cqw`, not `vh`. `src/styles.css` holds only page layouts and must use tokens (`--space-*`, `--control-*`, `--text-*`). `main.tsx` imports `@openclapper/ui`, then `openclapper.css`, `wm/desktop.css`, `styles.css`. |
| Admin board | `apps/admin/ui/src/admin.css`: the board's layouts only, on the same tokens. |

**Head contract** (both web `index.html`, kept in step by hand because it must run before the first paint, which a module cannot): the inline theme script, `<meta name="theme-color">` (its target) and `color-scheme`. The CSP in each `public/_headers` allows that script by its SHA-256: after editing it, `node scripts/csp-hash.mjs` prints the new hash (`pnpm build` fails until `_headers` has it).

**Font and icons on the web** are bundled, not loaded from a CDN (#224): `@openclapper/ui` imports Atkinson Hyperlegible Next from `@fontsource/atkinson-hyperlegible-next` (weights 400 to 800, latin and latin-ext; SIL OFL 1.1, its licence ships in the package) and the icon font from `@mdi/font` (7.4.47, Apache 2.0), so Vite emits the font files with the build and the CSP needs `font-src 'self'` only.

**App icons inside the product** (`AppIcon`, every app and file type of the Studio): the same family at small size, a **slate tile**. A dark board (`--app-body`) with the clapstick across its top in the app's colour and the glyph in white on the board; the stick is striped for an app and plain for a file ("Icons" above). It looks the same in both themes (fixed tokens), with a faint rim (`--app-rim`) on the Dark desktop only. Colours: `color` 0 light grey, 1 to 8 the categorical hues (their Dark values, bright enough on the board), 9 green, 10 cyan, 11 violet, 12 dark grey, 13 yellow, 14 tan (`--app-0` to `--app-14`); every app has its own. An extension that is not on is the dashed outline with a grey glyph.

**App icon and mark** (#249, replacing the striped family of #170; the generator, its geometry and the review pages are in the gitignored `references/logo-redesign/`: `build-icons.mjs` writes every file below, `icons.json` holds the exact paths). One family: the **slate corner**, a clapperboard cropped to its hinge corner (the striped stick rising off the top-left, the hinge, the board running off the tile to the bottom-right), with a glyph per surface cut out of the board face:
- **Phone**: a portrait phone with a lens.
- **Studio**: a window.
- **Admin**: a shield.
- **Org** (the GitHub organisation avatar): no glyph. `docs/brand/org-avatar.svg` and `org-avatar-1024.png`, full bleed so the round crop keeps the mark.

The mark is white on the background colour, which tells the environments apart, so a dev or staging build is never mistaken for the real one. The shape never changes, so the themed (monochrome) Android icon is the same for all three.

| Environment | Background | White on it |
| --- | --- | --- |
| Production | `#1E3FBF` ultramarine | 8.3:1 |
| Development | `#3B7A1A` moss | 5.3:1 |
| Staging | `#B8471F` clay | 5.3:1 |

Production is a deeper blue than the UI accent (`#0040D8`); development stays clear of approve green by hue and lightness. Staging's web sets are picked by builds with `INSTANCE_LABEL=staging` (the Vite configs: an installation whose label names an icon set gets that set, any other build the production one), and its badge (`InstanceBadge`, `--instance` / `--on-instance`) is the same clay; the phone set is the staging app's (`APP_VARIANT=staging`).

| Surface | Files | Which set |
| --- | --- | --- |
| Studio | `apps/studio/public/icons/{prod,dev,staging}/`: `favicon.svg` (a separate 16-unit drawing on the pixel grid, three stripes instead of seven), `icon-192/512.png` (rounded tile, 22 % radius), `icon-maskable-512.png` (full bleed, the glyph inside the 80 % safe circle), `manifest.webmanifest` | `index.html` links `/icons/%VITE_ICON_SET%/…`; `vite.config.ts` sets `dev` for the dev server, `prod` for builds, the installation's set for builds with `INSTANCE_LABEL` naming one (`staging`) |
| Admin | `apps/admin/ui/public/icons/{prod,dev,staging}/`, the same files | the same switch in `apps/admin/vite.config.ts` |
| Phone | `apps/mobile/assets/icons/{prod,dev,staging}/`: `app-icon-1024.png` (opaque, full bleed), `android-adaptive-foreground-1024.png` and `android-adaptive-monochrome-1024.png` (white on transparent; the 72 box is the visible 72 dp of the 108 dp layer) | `app.json` names the prod set and background; `APP_VARIANT` (`app.config.ts`) switches to the dev set and moss (`development`, `local`) or the staging set and clay (`staging`) |

Inside the apps the mark is `Mark`: web `core.tsx` in `@openclapper/ui` (an inline SVG, `surface="studio"`, the default, or `"admin"`), phone `src/ui/core.tsx` (`assets/mark.png`, a white silhouette made with the icons, tinted). Both draw the whole mark in the text colour with the glyph cut out, so the page shows through and it works in Sun and Set; the in-app mark has no environment colours.

## Web component library

`packages/ui/src/`, imported as `@openclapper/ui` by the Studio and the admin board (a workspace package without a build step, like `@openclapper/vocab`; it declares `@openclapper/vocab` and preact itself). Pages build from these instead of writing `f-*` markup, so a variant or size is changed in one place. Files follow the design system's groups:

| File | Components |
| --- | --- |
| `core.tsx` | `cx`, `Icon` (optional slot class), `Mark`, `Kbd`, `Highlight`, `Img` (an image that fades in once loaded; use it for photos and thumbnails) |
| `actions.tsx` | `Button` (kind, size, icon, iconAfter, kbd hint), `IconButton` (ghost/sm by default, needs a label), `ReorderButtons` (up, down, remove), `LinkButton` |
| `forms.tsx` | `Field` (label, help, error), `Input` (sm, unit, invalid, after), `PasswordInput` (an eye button beside it shows the password), `SearchInput`, `Checkbox`, `Switch`, `Select`, `Chip`, `LightChips`; `Combobox.tsx` |
| `navigation.tsx` | `Seg` |
| `data.tsx` | `ListRow`, `MenuItem`, `StateMarker`, `SeqBadge`, `ProjectTag` |
| `feedback.tsx` | `Banner`, `Empty` (a whole page), `EmptyNote` (inside a list), `Loading`, `Spinner`, `ProgressBar`, `ErrorLine`, `SaveStatus`, `toast`/`ToastHost` |
| `Markdown.tsx` | `MarkdownView` (rendered description), `MarkdownField` (textarea + formatting toolbar + Write · Preview) |
| `overlays.tsx` | `Overlay`, `Modal`, `Popover`, `confirmDialog`/`promptDialog`/`ConfirmHost`; `Overlay` focuses the first `autofocus` field itself (Chrome ignores the attribute on inserted elements while something has focus) |
| `Presence.tsx` | `Presence`: keeps a modal-like overlay mounted while it fades out ([Motion](#motion)) |
| `layout.tsx` | `Toolbar`, `ToolbarTitle`, `ToolbarSpacer`, `Panel`, `PanelHead`, `PanelBody`, `PanelFoot` |
| `hooks.ts` | `useOutsideClick` |
| `theme.ts` | `useTheme`, `getTheme`, `setTheme`, and the theme button's `THEME_CYCLE`, `THEME_LABEL`, `THEME_ICON` |
| `motion.ts` | `reducedMotion()`, `withViewTransition(fn)` (see [Motion](#motion)) |

Domain pieces that draw photos (`Framed`, `FramedThumb`, `ShotCard`) stay next to the pages because they depend on the frame math in `format.ts`. The compose editor (`src/compose/`) draws over photos with the fixed `COMPOSE_PALETTE` colours; its own classes (`compose__*`, `swatch`, `f-range`, `md*`) are in `styles.css`.

## Phone component library

`apps/mobile/src/ui/`, imported as `../ui` (`./src/ui` from `App.tsx`). Screens and sheets build from these; numbers come from the tokens, not literals.

| File | Contents |
| --- | --- |
| `theme.tsx` | Palettes, `FIXED`, `FONT`, `type(step, weight)`, `num`, `SPACE`, `RADIUS`, `SIZE` (incl. `header` 64, `actionColumn` 148), `BORDER` (`control` 2, `badge` 1.5), `ThemeProvider`, `useTheme`, `makeStyles` |
| `core.tsx` | `useLayoutSize`, `useKeyboardOver` (how much of a view the keyboard covers), `Icon`, `Mark`, `SectionLabel`, `SectionHeading` (padded, between full-width rows), `Hint` |
| `actions.tsx` | `Button`, `IconButton` (`on` makes it a toggle, filled while on), `SideBySide` (two controls 8 dp apart) |
| `forms.tsx` | `Chip`, `ChipRow`, `ChipGrid`/`ChipCell`, `Input`, `PasswordInput` (an eye button beside it shows the password), `Switch`, `Toggle`, `Checkbox`, `Row`, `Slider` (drag on a 48 dp track, the thumb kept inside it, or − and + for exact steps; lights) |
| `navigation.tsx` | `Seg` (`block`: the full width, each option by its label; a label of several words wraps) |
| `data.tsx` | `StateMarker`, `SeqBadge`, `PhotoTag`, `ListRow` (`art`: a picture in the icon's place; `selected`: a choice, with a tick in the icon's place, whose room is kept in the rows without one, or behind the text beside a picture) |
| `feedback.tsx` | `Banner`, `Empty`, `Skeleton`, `ErrorText`, `useRefreshControl` |
| `overlays.tsx` | `Sheet` (keeps clear of the system bars; one with a height is dragged taller by its handle; with `keep` (a name) that height is kept on the device and used when it opens again, #426), `SheetList` (edge-to-edge rows), `SearchStrip` (a search field above a list, in a sheet or on a screen) |
| `pickers.tsx` | `DateField`, `TimeField` (in a form), `DateSheet`, `TimeSheet` (opened by a row): see "Dates and times" |
| `dialogs.tsx` | `confirm`, `notice`, `ConfirmHost`, `toast` (with an action, Undo, it stays 5 s and a bar runs out with it), `ToastHost`, `useToastOffset` |
| `chrome.tsx` | `AppHeader`, `PushScreen`, `Block`, `OfflineBanner`, `SyncIcon`, `SyncCard`, `Badge`, `FieldRow`, `ActionBar`, `Layers` (what is opened from a list lies over it, the list keeps its place) |
| `reorder.tsx` | `ReorderList`: the one way to reorder a list, by a grip ([Drag and drop](#drag-and-drop)) |
| `styles.ts` | The one style sheet behind the primitives |

Some look-alikes are kept apart on purpose because they differ by a few dp or a weight: the two "LAST" tags (field row and tag editor), the header count badge and the tab badge, the option-sheet and location-sheet rows, and the full-screen headers of Tag and Gates versus `AppHeader`. Unifying them is a visual change.

To update the design system: re-export from Claude Design, copy the changed CSS over `packages/ui/src/design/`, carry colour changes into the palettes in `apps/mobile/src/ui/theme.tsx`, and check the screens that use them.

## Track colours (#323)

`--track-1` … `--track-8` in `colors.css`, for Sun and Set: the Sequences editor's track colours (label stripe, lane tint, keyframe border, graph line, a track's markers), each at least 3:1 on `--surface` and `--surface-sunken`. A keyframe's **light colour** fill (View → Light colour) is the light's real colour computed from kelvin or hue (`sequenceView.tsx`): content, like a photo, not a theme colour.

## Desktop v2 tokens (epic #90)

Defined for Sun and Set in `packages/ui/src/design/colors.css`: `--marquee-bg` / `--marquee-border` (the desktop's rubber band, the accent at low alpha and full), `--taskview-text` (text on the task view's scrim, which is near-black in both themes), `--split-grip` (the side-by-side grip's thumb, `--border-strong`). The recycle bin's drop highlight uses `--danger-tint` and `--danger`.
