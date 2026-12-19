# Shot list (interim)

> **Interim ([#617](https://github.com/OpenClapper-dev/core/issues/617)).** A stopgap for an upcoming shoot, built to be removed or replaced when the timeline is rethought ([#611](https://github.com/OpenClapper-dev/core/issues/611)). Every file of it starts with `// INTERIM (#617)`; `grep -rn "INTERIM (#617)"` finds all of it. The Studio's layout (one window with all lists in a side bar) is redone with the harmonised file browsing ([#597](https://github.com/OpenClapper-dev/core/issues/597)). Not interim, and kept whatever happens: the sun times (`packages/model/src/daylight.ts`) and the forecast (`packages/model/src/weather.ts`).

A shot list is one shooting day: a date, a location, and the shots of that day in the order they are shot, each ticked when it is done. Above the shots, the day's light and the weather forecast at the location. Both clients do everything: make a list, set its name, date and location, add shots, remove them, reorder them by dragging, tick them.

## The file

A file of the type `shotlist` at the project's root (any folder of it; it is no container) ([data model](../data-model.md)):

- body `{ date: "YYYY-MM-DD", notes? }`, a real calendar day; a new list is today;
- its shots as `item` references to shots, in shooting order, with `data` `{ done: true }` when ticked (null otherwise); a shot is in a list once;
- its location as one `target` reference to a location.

The Worker checks that the items are shots and the target a location (`refTargets`); a shot binned or deleted later stays as a missing reference and is shown as "a shot that is gone", which can be removed from the list. Rules and the shared reading of a list: `packages/model/src/shotlist.ts`. No route of its own: the general file route saves it ([API](../api.md)).

**Last write wins.** A save sends the list's whole set of references, as any file's save does. Two clients changing the same list at the same moment: the later save stands. The tablet's ticks are the exception that is merged: they are sent against the list as read just before (see Offline).

## The day: light and forecast

For the list's date at its location's Position (the location's first position property with a value, `STARTERS.position`):

- **Six times:** dawn (civil twilight, sun at −6°), sunrise (−0.833°), golden hour ends (+6°), golden hour starts (+6°, evening), sunset, dusk. Computed on the device (`sunTimes`), no connection needed. A time the sun does not reach that day (polar days) is "–".
- **The band:** an hour before dawn to an hour after dusk, coloured night, blue hour (−6° to −4°), golden hour (−4° to +6°), day; lines at sunrise and sunset.
- **The forecast** by the hour on the same axis: temperature, cloud cover, rain (mm). From Open-Meteo, asked directly by the browser or the phone (`timezone=auto`: the place's own hours); it reaches today and 15 days ahead. A day that has passed says so; a day further ahead says from which day its forecast can be had.
- **Now:** only on the list's own day. A line with the time, the light it is in and how long until the next of the six times and until sunset ("Now 13:35 · Day · Golden hour starts in 1 h 20 min, sunset in 2 h 28 min"); a marker on the band; times gone by greyed, the next one with its countdown; the running forecast hour marked. After dusk: "The day's light is over." It follows the clock while the list is open (every 30 s).

No location: the head asks for one. A location without a Position: the head says it needs one (the Studio opens the location to set it; both offer another location).

**Time zone.** The times are read in the device's time zone (`localDay`) and the forecast in the place's. The interim assumes the device is where the shoot is; a list planned from another time zone shows its times shifted.

## Studio

The **Shot list** app (launcher, or a double-click on a shot list file): one window, the project's lists in a side bar (coming days first, then past ones, each with its number of shots) and the open list beside it. The bar holds the name, the date and the location, Add shots, and a menu (duplicate for the day after, with the ticks cleared; move to the bin). Under the day's head the shots: drag handle (or Alt with the arrows on it), number, picture, name, Set, the shot's filled short properties (choices, yes/no, numbers shown on shots) as chips, a done checkbox, remove from the list. A double-click opens the shot. Add shots lists the project's shots with a search; those already in the list are shown and not offered.

## Tablet: the Shot list tab

A tab of its own (`shotlist`; add it to the device's tabs in Setup). It opens the next dated list (today or later; else the last one). The header: date and name, location and how many are done; actions to choose another list (or make one), switch between **list and cards** (remembered on this device), edit name, date and location, and add shots.

- **List:** number, picture, name, Set, chips (under the name when the tablet is upright), the row's menu (open the shot, move to the top, remove from the list) and a large tick. Reordered by dragging the handle.
- **Cards:** the picture across the full width, a bar under it with handle, number, name, Set, chips, menu and tick.
- **The head** shows the times in one row in landscape and two rows upright. Scrolled past it, it shrinks to a slim bar with the now line and the band; scrolled back, it is whole again.
- **A tap on a shot** opens it nearly full screen: its cover large with a strip of its other photos and canvases, all its properties and its long texts, "Mark as done", the shots before and after it in shooting order, and "Edit in Shots", which opens its form in the Shots tab. Only the tick changes here.

The date is typed as YYYY-MM-DD, with a day back, a day forward and Today beside it (the app has no date picker).

## Offline

The lists are part of the phone's cached library, so a list reads offline as last loaded, its pictures as far as they are kept on the phone. The sun times and the now marker need no connection. The forecast is kept per list with the time it was fetched, and shown with its age when it cannot be fetched again (Setup's offline mode fetches nothing).

**Ticks are never lost.** A tick is written on the tablet first and sent from there, also when online; offline it waits and goes with the next sync (the connection back, the app to the front). Sending reads the list fresh and changes only the ticks, so an order or shots changed elsewhere meanwhile stay. The header says how many ticks are not sent yet. Everything else (order, adding, removing, name, date, location, a new list) needs a connection, as the phone's other edits: offline the handles, the row menus and those actions are gone.

## When it is removed

The `shotlist` files stay in the database as files of a type the app no longer knows. Convert them to whatever replaces the list, or delete them, with the owner's yes (production data). The touch points outside the interim files: the type's registration (`packages/model/src/types.ts`, `index.ts`), the Studio's app registry, the phone's app index, the phone library's list of loaded types (`apps/mobile/src/media/library.ts`), the Studio's `connect-src` (keep it if the forecast stays).
