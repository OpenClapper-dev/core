# Shot list (interim)

> **Interim ([#617](https://github.com/OpenClapper-dev/core/issues/617)).** A stopgap for an upcoming shoot, built to be removed or replaced when the timeline is rethought ([#611](https://github.com/OpenClapper-dev/core/issues/611)). Every file of it starts with `// INTERIM (#617)`; `grep -rn "INTERIM (#617)"` finds all of it. The Studio's layout (one window with all lists in a side bar) is redone with the harmonised file browsing ([#597](https://github.com/OpenClapper-dev/core/issues/597)). Not interim, and kept whatever happens: the sun times (`packages/model/src/daylight.ts`) and the forecast (`packages/model/src/weather.ts`).

A shot list is one shooting day: a date, a crew call, a location, and the shots of that day in the order they are shot, with how long each takes and blocks (a meal, a lens switch) between them, each ticked when it is done. Above them, the day's light, the weather forecast at the location, and the plan: when each row happens in that order and whether each light has room for its shots. Both clients do everything: make a list, set its name, date, crew call and location, add shots and blocks, set durations, remove, reorder by dragging, tick.

## The file

A file of the type `shotlist` at the project's root (any folder of it; it is no container) ([data model](../data-model.md)):

- body `{ date: "YYYY-MM-DD", notes?, call?: "HH:MM", blocks?: [{ id, name, minutes, at, done? }] }`: a real calendar day (a new list is today), the crew call, and the blocks;
- its shots as `item` references to shots, in shooting order, with `data` `{ done?: true, minutes? }` (null when neither: not ticked, no duration); a shot is in a list once;
- its location as one `target` reference to a location.

**Blocks** are rows that are no shot: a name (at most 80 characters), minutes (0 to 720) and `at`, the number of shots before it, so the shots' order stays in the references alone. Blocks with the same `at` keep the order of the array; `at` runs from 0 to the number of shots and never goes down along the array. A block has its own tick. `readShotList` merges shots and blocks into one row list (`rows`) for the clients; `shotListBody` and `shotListRefs` turn the rows back into body and references, counting every block's `at` from where it stands. A minute value is a whole number from 0 to 720 for shots too.

The Worker checks that the items are shots and the target a location (`refTargets`); a shot binned or deleted later stays as a missing reference and is shown as "a shot that is gone", which can be removed from the list. Rules and the shared reading of a list: `packages/model/src/shotlist.ts`. No route of its own: the general file route saves it ([API](../api.md)).

**Last write wins.** A save sends the list's whole set of references, as any file's save does. Two clients changing the same list at the same moment: the later save stands. The tablet's ticks are the exception that is merged: they are sent against the list as read just before (see Offline).

## The day: light and forecast

For the list's date at its location's Position (the location's first position property with a value, `STARTERS.position`):

- **Six times:** dawn (civil twilight, sun at −6°), sunrise (−0.833°), golden hour ends (+6°), golden hour starts (+6°, evening), sunset, dusk. Computed on the device (`sunTimes`), no connection needed. A time the sun does not reach that day (polar days) is "–".
- **The band:** an hour before dawn to an hour after dusk, coloured night, blue hour (−6° to −4°), golden hour (−4° to +6°), day; lines at sunrise and sunset.
- **The hours** under the band (every second one).
- **The forecast in one line** with a **Weather** button: "Rain likely 14–17 · 3–6 °C · gusts to 48 km/h" (`forecastSummary`; "Dry" when no hour is wet), with when it was fetched; or why there is none (the day has passed, it is too far ahead and from which day it can be had, no Position, Open-Meteo did not answer, offline with nothing kept). The button opens the weather dialog (below), also when there is no forecast, which then says why.
- **Now:** only on the list's own day. A line with the time, the light it is in and how long until the next of the six times and until sunset ("Now 13:35 · Day · Golden hour starts in 1 h 20 min, sunset in 2 h 28 min"); a marker on the band; times gone by greyed, the next one with its countdown; the running hour marked in the weather dialog. After dusk: "The day's light is over." It follows the clock while the list is open (every 30 s).

No location: the head asks for one. A location without a Position: the head says it needs one (the Studio opens the location to set it; both offer another location).

**Time zone.** The times are read in the device's time zone (`localDay`) and the forecast in the place's. The interim assumes the device is where the shoot is; a list planned from another time zone shows its times shifted.

### The weather dialog

The forecast of the list's date at its location, for reading on set and packing the gear: in the Studio a dialog, on the tablet a sheet nearly full screen (inside the system bars). From Open-Meteo, asked directly by the browser or the tablet, not through the Worker (`packages/model/src/weather.ts`, shared, tested against a stored answer): one day (`start_date` = `end_date`), `timezone=auto` (the place's own hours), Open-Meteo's units (°C, mm, cm of snow, km/h, m). It reaches today and 15 days ahead.

- **Which place:** the location's name, its Position as sent, and what Open-Meteo answered: the grid point the forecast was made for (its latitude and longitude, the distance from the Position, its elevation) and the time zone the hours are in. A small map shows the Position as a pin and the grid point as a ring when they differ (the Studio's Leaflet map; on the tablet the Locations map's web view, which needs a connection).
- **The day:** its weather, minimum and maximum temperature, total precipitation, the highest rain chance and the strongest gust (Open-Meteo's daily values; read from the hours when missing), and the one line with how many hours the dew point is close.
- **Every hour, 0 to 23:** the light at the hour's middle by the band's borders (night, blue hour, golden hour, day; sunrise and sunset written in their hour), the weather (WMO code in words, with an icon), temperature and feels-like, rain chance (%), precipitation (mm; snow in cm under it), dew point, humidity, gusts, wind and where it comes from, cloud cover, visibility (km). Night hours are sunken, the running hour marked (on the list's day), hours gone by dimmed. On the tablet the hour stays in view while the table is scrolled sideways (upright the last columns are scrolled to).
- **Marked for the gear** (bold on the warning tint, `hourFlags`): rain chance from 50 % or 0.5 mm in the hour, gusts from 40 km/h, a dew point within 2 °C of the temperature (lenses and bodies mist up). A value Open-Meteo does not give is "–".

The Studio fetches again after an hour and keeps answers per tab. The tablet keeps the last forecast per list (all of it, with the grid point and when it was fetched, `shotlist.forecast.v2`) and fetches again when it is older than an hour, for another day or another place.

## Timing: light, durations, crew call, the plan

**A shot's light** is the value of the first property of the field type `light` shown on shots ([properties](properties.md)): Dawn, Golden hour, Day, Dusk or Night; none means any time. Nothing is added to shots by itself: make a Light property in the Project app and tick Shots. Without one the list says so and plans every shot as any time. Its windows on the list's day come from the sun times (`windowsOf`): Dawn is dawn to sunrise, Day sunrise to sunset, Golden hour sunrise to golden hour ends and golden hour starts to sunset, Dusk sunset to dusk, Night before dawn and dusk to the next dawn.

**The plan** (`planDay`, pure, in `packages/model/src/shotlist.ts`, tested): the rows in the list's order, never reordered or cut. A row starts when the one before ends, when its light's window begins, or at the crew call, whichever is latest; the wait shows as a line ("Waits 1 h 10 min for golden hour (14:49)"). A shot past its window is flagged ("Runs 12 min past sunset", "Starts after sunset: no day light left"). A row without a duration takes no time. Without a crew call the day starts with the first row's light (else at sunrise). On the list's own day only the rows not ticked are planned, from now. **Budget per light:** the durations of a light's shots, plus what stands between its first and its last shot ("+ 45 min in between": blocks and shots of other lights), against how long its windows last from the start; over, out of the light in this order, or spare. Overbooking is shown, not fixed.

**The ID in the number's place (interim, replaced by [#609](https://github.com/OpenClapper-dev/core/issues/609)).** Where the running number stood (rows, cards, the plan, the shot's sheet) a shot shows its ID: the first property of the field type `id` shown on shots, composed from its pattern ([properties](properties.md#definitions-packagesmodelsrcpropertiests)). A pill: thin outline, sunken, bold tabular mono digits, in a fixed column so the times line up; a ticked row dims it. Without an ID (no such property, or its parts are empty) the running number "#9" in the same shape, dashed and muted. The ID field type is a quick stopgap for this list; #609 replaces it.

## Studio

The **Shot list** app (launcher, or a double-click on a shot list file): one window, the project's lists in a side bar (coming days first, then past ones, each with its number of shots) and the open list beside it. The bar holds the name, the date, the crew call (a time field; empty: none), the location, Add block (a few usual names with a duration, or another; the block goes to the end of the list and is dragged to its place), Add shots, and a menu (duplicate for the day after, with the ticks cleared; move to the bin). The status bar adds the crew call, what is planned, the wrap and how many shots are out of the light. The day's head adds the plan on the band's axis (each row in its light's colour with its ID, blocks hatched, out of the light hatched red, the crew call marked), a budget per light and the sum. Under it the agenda: the crew call, the sun's times and the waits as lines between the rows; each shot with drag handle (or Alt with the arrows on it), ID pill, its start and end, picture, name, Set (or what is wrong with its place), its light (a menu that sets the shot's Light property), the filled short properties (choices, yes/no, numbers shown on shots) as chips, its duration in minutes, a done checkbox and a menu (its light, add a block after this, clear the duration, remove from the list). A block: hatched tile, its name typed in the row, its minutes, its tick, the same menu without the light. A double-click opens the shot. Add shots lists the project's shots with a search; those already in the list are shown and not offered.

## Tablet: the Shot list tab

A tab of its own (`shotlist`; add it to the device's tabs in Setup). It opens the next dated list (today or later; else the last one). The header: date and name, location, crew call and how many are done; actions to choose another list (or make one), switch between **list and cards** (remembered on this device), edit name, date, crew call and location, add a block (at the end, its sheet opens), and add shots.

- **List:** ID pill, picture, name, Set (or what is wrong with its place), light and chips (under the name when the tablet is upright), its time and duration as one button (a tap sets the duration), the row's menu (open the shot, how long it takes, add a block after this, move to the top, remove from the list) and a large tick. Between the rows the crew call, the sun's times and the waits. A block is a lower hatched-tile row with its name, its time, its menu and its own tick; a tap opens its sheet. Reordered by dragging the handle, blocks too.
- **Cards:** the picture across the full width with the light on it, a bar under it with handle, ID, name, Set, chips, time, menu and tick; blocks as dashed cards.
- **The head** shows the times in one row in landscape and two rows upright, the plan under the band and the budgets (three a row in landscape, one upright). Scrolled past it, it shrinks to a slim bar with the now line, the band, the plan and what is over or out of the light; scrolled back, it is whole again.
- **Duration sheet:** usual durations, five minutes back and forth, "No duration", and the plan's line (light, window, when, what is wrong). **A block's sheet:** its name (typed or a usual one), its duration, Remove and "Mark as done".
- **A tap on a shot** opens it nearly full screen: its ID, its cover large with a strip of its other photos and canvases, the plan's line, how long it takes (five minutes back and forth), all its properties and its long texts, "Mark as done", the shots before and after it in shooting order (blocks passed over), and "Edit in Shots", which opens its form in the Shots tab (its light is set there). The tick and the duration change here.

The date is typed as YYYY-MM-DD, with a day back, a day forward and Today beside it; the crew call as HH:MM, with a quarter of an hour back and forth and "No crew call" (the app has no date or time picker).

## Offline

The lists are part of the phone's cached library, so a list reads offline as last loaded, its pictures as far as they are kept on the phone. The sun times and the now marker need no connection. The forecast is kept per list with the time it was fetched, and shown with its age when it cannot be fetched again, in the head's line and in the weather sheet (Setup's offline mode fetches nothing). The sheet's map needs a connection and says so.

**Ticks are never lost.** A tick is written on the tablet first and sent from there, also when online; offline it waits and goes with the next sync (the connection back, the app to the front). Blocks are ticked the same way (kept as `block:<id>`). Sending reads the list fresh and changes only the ticks, of shots in the references (their durations kept) and of blocks by id in the body, so an order, a duration or shots changed elsewhere meanwhile stay. The header says how many ticks are not sent yet. Everything else (order, adding, removing, durations, blocks, name, date, crew call, location, a new list) needs a connection, as the phone's other edits: offline the handles, the row menus and those actions are gone.

## When it is removed

The `shotlist` files stay in the database as files of a type the app no longer knows. Convert them to whatever replaces the list, or delete them, with the owner's yes (production data). The touch points outside the interim files: the type's registration (`packages/model/src/types.ts`, `index.ts`), the Studio's app registry, the phone's app index, the phone library's list of loaded types (`apps/mobile/src/media/library.ts`), the Studio's `connect-src` (keep it if the forecast stays). The field type Light stays (it is not interim). The field type ID is interim and goes with #609: `packages/model/src/idfield.ts`, `idpattern.ts` and the test, `"id"` in `FIELD_TYPES` and the `pattern` key (`properties.ts`), its filter kind (`filters.ts`, `FilterBuilder.tsx`), `apps/studio/src/idfield/`, its pieces in `Properties.tsx`, `parts.tsx`, `AiEdit.tsx`, `propertyEditors.tsx` and the phone's `PhotoProperties.tsx` (all marked `INTERIM (#617)`).
