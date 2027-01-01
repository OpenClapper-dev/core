# Shot list

A shot list is one shooting day (#633, #622): a date, a crew call, a location, and the shots of that day in the order they are shot, with how long each takes and blocks (a meal, a lens switch, a heading) between them. Each shot is **left**, **done** or **skipped**. With them go the day's light, the weather forecast at the location, and the plan: when each row happens in that order and whether each light has room for its shots. Both clients do everything: make a list, set its name, date, crew call and location, add shots and blocks, set durations, mark, reorder, remove.

Rules and the shared reading of a list are in `packages/model/src/shotlist.ts`; the sun times in `daylight.ts`, the forecast in `weather.ts`.

## The file

A file of the type `shotlist` at the project's root (any folder of it; it is no container) ([data model](../data-model.md)):

- body `{ date: "YYYY-MM-DD", notes?, call?: "HH:MM", blocks?: [{ id, name, at, minutes?, state?: "done" }] }`: a real calendar day (a new list is today), the crew call, and the blocks;
- its shots as `item` references to shots, in shooting order, with `data` `{ state?: "done" | "skipped", minutes? }` (null when neither: left, no duration); a shot is in a list once;
- its location as one `target` reference to a location.

**What an entry carries** ([entry values](../data-model.md#tables), #622): `minutes`, how long it takes, and `state`: **left**, **done** or **skipped**. They belong to the shot in this list; the same shot can take longer in another. A block is left or done, never skipped.

**Blocks** are rows that are no shot: a name (at most 80 characters), minutes (none for a new one, else 0 to 720) and `at`, the number of shots before it, so the shots' order stays in the references alone. Blocks with the same `at` keep the order of the array; `at` runs from 0 to the number of shots and never goes down along the array. `readShotList` merges shots and blocks into one row list (`rows`) for the clients; `shotListBody` and `shotListRefs` turn the rows back into body and references, counting every block's `at` from where it stands. A minute value is a whole number from 0 to 720 for shots too.

A block **without minutes** only structures the list: it is drawn as a heading line and takes no time. One with minutes is a row of the day like a shot.

The Worker checks that the items are shots and the target a location (`refTargets`); a shot binned or deleted later stays as a missing reference and is shown as "a shot that is gone", which can be removed from the list.

**Two clients on one list.** Each shows what the other changes within a moment: the Studio always, the phone while its Shot list tab is in front (`src/media/live.ts`, on the project's socket, [API](../api.md)). What an entry carries is changed entry by entry ([API](../api.md#the-entries-of-a-list)): a mark on set and an edit in the Studio never undo each other. What the list is (its day, its rows, their order, the blocks' names) is saved whole by the general file route: of two such saves at the same moment the later one stands.

## The day: light and forecast

For the list's date at its location's Position (the location's first position property with a value, `STARTERS.position`):

- **Six times:** dawn (civil twilight, sun at −6°), sunrise (−0.833°), golden hour ends (+6°), golden hour starts (+6°, evening), sunset, dusk. Computed on the device (`sunTimes`), no connection needed. A time the sun does not reach that day (polar days) is "–".
- **The band:** an hour before dawn to an hour after dusk, coloured night, blue hour (−6° to −4°), golden hour (−4° to +6°), day; lines at sunrise and sunset.
- **The hours** under the band (every second one).
- **The forecast in one line** with a **Weather** button: "Rain likely 14–17 · 3–6 °C · gusts to 48 km/h" (`forecastSummary`; "Dry" when no hour is wet), with when it was fetched; or why there is none (the day has passed, it is too far ahead and from which day it can be had, no Position, Open-Meteo did not answer, offline with nothing kept). The button opens the weather dialog (below), also when there is no forecast, which then says why.
- **Now:** only on the list's own day. A line with the time, the light it is in and how long until the next of the six times and until sunset ("Now 13:35 · Day · Golden hour starts in 1 h 20 min, sunset in 2 h 28 min"); a marker on the band; times gone by greyed, the next one with its countdown; the running hour marked in the weather dialog. After dusk: "The day's light is over." It follows the clock while the list is open (every 30 s).

No location: the head asks for one. A location without a Position: the head says it needs one (the Studio opens the location to set it; both offer another location).

**Time zone.** The times are read in the device's time zone (`localDay`) and the forecast in the place's. The device is taken to be where the shoot is; a list planned from another time zone shows its times shifted.

### The weather dialog

The forecast of the list's date at its location, for reading on set and packing the gear: in the Studio a dialog, on the tablet a sheet nearly full screen (inside the system bars). From Open-Meteo, asked directly by the browser or the tablet, not through the Worker (`packages/model/src/weather.ts`, shared, tested against a stored answer): one day (`start_date` = `end_date`), `timezone=auto` (the place's own hours), Open-Meteo's units (°C, mm, cm of snow, km/h, m). It reaches today and 15 days ahead.

- **Which place:** the location's name, its Position as sent, and what Open-Meteo answered: the grid point the forecast was made for (its latitude and longitude, the distance from the Position, its elevation) and the time zone the hours are in. A small map shows the Position as a pin and the grid point as a ring when they differ (the Studio's Leaflet map; on the tablet the Locations map's web view, which needs a connection).
- **The day:** its weather, minimum and maximum temperature, total precipitation, the highest rain chance and the strongest gust (Open-Meteo's daily values; read from the hours when missing), and the one line with how many hours the dew point is close.
- **Every hour, 0 to 23:** the light at the hour's middle by the band's borders (night, blue hour, golden hour, day; sunrise and sunset written in their hour), the weather (WMO code in words, with an icon), temperature and feels-like, rain chance (%), precipitation (mm; snow in cm under it), dew point, humidity, gusts, wind and where it comes from, cloud cover, visibility (km). Night hours are sunken, the running hour marked (on the list's day), hours gone by dimmed. On the tablet the hour stays in view while the table is scrolled sideways (upright the last columns are scrolled to). On a phone the light is its colour alone, named in a line above the table, sunrise and sunset stand under their hour and the weather's icon without its word: so temperature, rain (chance and amount) and gusts are in sight beside the hour from 360 dp on, and the rest, the weather in words first, is scrolled to.
- **Marked for the gear** (bold on the warning tint, `hourFlags`): rain chance from 50 % or 0.5 mm in the hour, gusts from 40 km/h, a dew point within 2 °C of the temperature (lenses and bodies mist up). A value Open-Meteo does not give is "–".

The Studio fetches again after an hour and keeps answers per tab. The tablet keeps the last forecast per list (all of it, with the grid point and when it was fetched, `shotlist.forecast.v2`) and fetches again when it is older than an hour, for another day or another place.

## Timing: light, durations, crew call, the plan

**A shot's light** is the value of the first property of the field type `light` shown on shots ([properties](properties.md)): Dawn, Golden hour, Day, Dusk or Night; none means any time. Nothing is added to shots by itself: add a Light property in Settings › Properties and select Shots. Without one the list says so and plans every shot as any time. Its windows on the list's day come from the sun times (`windowsOf`): Dawn is dawn to sunrise, Day sunrise to sunset, Golden hour sunrise to golden hour ends and golden hour starts to sunset, Dusk sunset to dusk, Night before dawn and dusk to the next dawn.

**The plan** (`planDay`, pure, in `packages/model/src/shotlist.ts`, tested): the rows in the list's order, never reordered or cut. A row starts when the one before ends, when its light's window begins, or at the crew call, whichever is latest; the wait shows as a line ("Waits 1 h 10 min for golden hour (14:49)"). A shot past its window is flagged ("Runs 12 min past sunset", "Starts after sunset: no day light left"). A row without a duration takes no time, and a skipped shot is not planned at all. Without a crew call the day starts with the first row's light (else at sunrise). On the list's own day only what is left is planned, from now. **Budget per light:** the durations of a light's shots, plus what stands between its first and its last shot ("+ 45 min in between": blocks and shots of other lights), against how long its windows last from the start; over, out of the light in this order, or spare. Overbooking is shown, not fixed.

**What a shot is called.** By its label ([shown as](properties.md#shown-as)), in the rows, the plan's tooltips, the shot's sheet and when adding shots; its name then stands before the Set. The Set is the shot's own, else the one its scene plays in ([shots](shots.md)). Shots shown as their ID say it twice, in the pill and as the title: a long ID is cut in the pill.

**Where shots are added** (the Studio's Files panel, the phone's Add shots) the ID stands as the same pill before the name, on the Studio's cards over the picture; the search finds by it and marks what it found in it. A shot without an ID has no pill there (it has no running number yet), nor has one whose ID is what it is called.

**The ID.** Rows, cards, the plan and the shot's sheet show a shot's ID: a composed property shown on shots ([properties](properties.md#definitions-packagesmodelsrcpropertiests)), the first that should be unique, else the first in the catalogue (`idProperty`). A pill: thin outline, sunken, bold tabular digits (monospaced in the Studio; the UI font on the tablet, since Android's monospace has no bold face); a row that is done or skipped dims it, and an amber warning mark says "Another file has the same value" (`REPEATED_VALUE`, the words of both clients, also on the property itself). Without an ID (no such property, or no value) the running number "#9" in the same shape, dashed and muted.

## The filter and the order

**Left · Done · Skipped · All**, with how many shots each has. A block is listed with its own state and not counted; it is never under Skipped. Headings alone are nothing: without a shot or a block that takes time the filter says that there is none. A list opens on Left on its own day, on what was picked for it that day, and on other days on what was picked last (All at first); each device or browser remembers its own (`openingFilter`).

**The order is the shooting order** and drives the times. It is changed by dragging while all rows are shown, and only then: with rows hidden nobody could say where they go.

## Studio

A shot list is a file like the others: made with New in Files or on the start screen, renamed, moved, duplicated, found in Files under **Shot lists** (its default folder) with its date, location and how many shots are in it, done and skipped as columns.

**A new list** opens at once, in the start screen's window or, made in Files, in one of its own: today, named by the pattern, at the location of the list made last (the newest one with a location that is still there, `lastLocation`; the phone's form for a new list starts with the same). Name, date, crew call and location are set in its bar.

- **The app's start screen** has all lists, the **coming** ones first (today's on top), then the **past** ones, the latest first; New shot list, a search (names, dates, locations) and Browse in Files. The right-click menu adds "Duplicate for the day after".
- **A window per list** (`apps/ShotListApp.tsx`), on the window frame: the date, the crew call and the location in the bar, each saved when its field is left; **Add shots** opens the Files panel; in Edit "Add a block" and what is done to the selected rows, in File "Duplicate for the day after" (its rows with their durations, everything left again) and the recycle bin. The filter, the order and the columns are in View, the filter also in the bar; the status bar says what is planned, the wrap and how many shots are out of their light.

**The rows** are a table (`Table` with `order`, `above`, `across`): a grip, the place in the order, the ID, when it is planned, the picture and the name with what is wrong with its place (else its own name and its Set), its light (a menu that sets the shot's Light property), its minutes, its state, then properties of the shot. Between the rows stand now or the crew call, the sun's times and the waits. A done row has a green bar and ground and its name struck through; a skipped one a dashed bar, a sunken ground and its name in italics. The state is three small buttons (left, done, skipped), a block's a checkbox.

- **Columns:** the shot's own properties are picked in the header row's menu (right-click), kept with the account; at first only the first that is a choice, yes / no or a number and has a value in at least one row (in a window of the usual size a second one cut the names after a dozen letters). A column switched on there stays, with values or without; Reset columns goes back to that first one. Beside the open Files panel only the list's own columns show.
- **Cast** (#743) is a column too, a face per role of the shot's scene, and the panel **People** beside Properties lists everybody the day needs: [Team](team.md#who-is-needed). Properties a project puts on shot lists show in Properties while no row is selected.
- **Sorting is a view.** A click on a header sorts by it, a second one turns it round, a third goes back to the shooting order. Blocks are sorted along by what they have (minutes, state, name, time); what has no value stands last. The times stay those of the shooting order and the grips are off. **Make this the order** puts the rows where the view has them, blocks too, with Undo; it is offered while all rows are shown.
- **Selecting** as in Files: a click, Ctrl, Shift, the arrow keys ([shortcuts](../shortcuts.md)). The right-click menu sets the state and the light, adds a block after a row, clears durations, removes. Enter or a double click opens the shot, or a block's name for editing.
- **Properties** (`shotlist/properties.tsx`) shows what the selected rows carry **in this list** first (minutes, state), then the shots' own properties. With several rows selected a value they do not share reads "Mixed" and a change goes to all of them. A block among them takes Skipped away. For one block it has the name with a few usual ones. With nothing selected it says what the list is.
- **Shots come from the docked Files panel**, dragged to their place (a line shows it) or added at the end with the plus, Enter or a double click. It lists the project's shots, those in this list marked, each with its state in other shot lists; the ready filter "Skipped in a shot list" finds what earlier days left over: shots skipped in at least one list and done in none ([filters](properties.md#filters-packagesmodelsrcfiltersts)). They arrive as left, without a duration. While rows are hidden or sorted they go to the end.
- Under a filter a row that is marked leaves at once; a toast has Undo.

**The day is a panel** (`shotlist/day.tsx`), below the rows at first; like any panel it can be moved above them, to a side, into another panel's tabs, or folded. It has four rows, each folded to a line by its chevron, remembered in the browser: **now** with the six times (on other days the times alone), **the plan** on the light band, **the weather** in one line with its dialog, and **the daylight**: a budget per light and the sum of the day.

## Phone and tablet

A tab of its own (`shotlist`; put it among the device's tabs in its Settings or in the Studio's Devices). Where it is no tab, a list opened from Files opens over Files, with a way back.

**The tab opens on today's list** on a shooting day (of several, the one opened last that day on this device, else the first by name), else on the project's lists: coming ones first, then past ones, each with its day and how far it is, a search, New and **Browse in Files**. Back leads from a list to the lists. When the tab or the app comes to the front on another day it starts over, but not before five in the morning: a night's shoot goes on in its list.

**A list** (`src/shotlist/ListScreen.tsx`) has its name, day and location in the header, with list or cards (remembered on this device) and a menu: name, date, crew call and location; add shots; add a block; arrange (phone); duplicate for the day after.

- **The day** is folded to one line and the band with the plan, or whole: the six times, the band, the forecast with its button, the budgets and the sum. A tap on its line changes it, remembered on the device; at first it is whole on a tablet and folded on a phone. Whole, it scrolls away and the filter stays.
- **The filter** is a bar under it ([above](#the-filter-and-the-order)).
- **A row on a phone:** a small picture (72 × 40 dp), the ID and the name, under them the start, the duration and the light, or what is wrong with its place, or its state in words; at the end the **mark** (56 dp). **On a tablet** (from 600 dp on its short side) also the grip, the start and the duration as a button that sets it, a larger picture, the Set, the short properties and the row's menu.
- **The marks:** left is an empty circle; done a filled green one with a check, a green bar at the row's edge, a tinted ground and the name struck through; skipped a dashed one with the skip glyph, a dashed bar, a sunken ground and the name greyed. A tap sets done, a tap on a mark that is set back to left. **Skipped is set in the shot's sheet only.** Under a filter a marked row leaves at once; the toast has Undo for 5 seconds, with a bar that runs out.
- **Cards:** the picture across the width with the light on it, done and skipped as a large mark with the word, a bar with ID, name, Set, start, duration and mark; two a row where there is room. The order is changed in the list.
- **The order:** on a phone in **Arrange**, a mode from the header's menu: all rows with a grip and their menu (how long it takes, add a block after this, move to the top, remove) in place of the mark. On a tablet by the grip in the row, while all rows are shown. A row dragged to the top or bottom edge scrolls the list.
- **Add shots** (`AddShots.tsx`): Files in a sheet, narrowed to the shots that are not in the list: the project's folders, a search, and filters: Skipped, Left or Done in a list (any, or one; Skipped leaves out what is done in any other list), and the project's saved filters. A tap selects, several at once; they go to the end in the order they were selected.
- **How long it takes:** usual durations, five minutes back and forth, "No duration", and what the plan says (light, window, when, what is wrong). A block's sheet also has its name (typed or a usual one), Delete and "Mark as done".

### The shot's sheet

A tap on a shot opens it over the list, on a phone the whole screen (`ShotSheet.tsx`): its ID and name, its state as a band, its pictures large with a strip of all of them, the plan's line, how long it takes, all its properties, its long texts, its content, and "Edit in Shots", which opens its form in the Shots tab. At its foot the shot before, **Skipped**, **Done** and the shot after, in shooting order.

- **A progression plays in the large picture** (#625) when it is the cover or the picture chosen in the strip, with the Shots tab's player (`src/places/progression.tsx`). Photos and sketches stay stills.
- **The content** (#625): every entry in order with its picture (a progression the start of its stage) or its type's glyph, its name and type and where a tap takes it: a file opens in its own tab and closes the sheet, a progression plays in the sheet's picture. A tab that is not on this device says so. A type no phone tab opens (a timeline) and a file that is gone are listed only.

The date and the crew call open their picker in a sheet ([dates and times](../design.md#dates-and-times)); beside the date are a day back, a day forward and Today, beside the crew call a quarter of an hour back and forth and "No crew call".

## Offline

The lists are part of the phone's cached library, so a list reads offline as last loaded, its pictures as far as they are kept on the phone. The sun times and the now marker need no connection. The forecast is kept per list with the time it was fetched, and shown with its age when it cannot be fetched again (the offline mode in Settings fetches nothing). The weather sheet's map needs a connection and says so.

**Every change works offline** (`src/shotlist/store.ts`, through the [outbox](offline.md#the-outbox-srcoutbox)): marks, durations, the order, blocks, shots added and removed, name, date, crew call, location, a new list and a copy for the day after. It shows at once and is kept on the device until the server has it. Only what was changed is sent, so what the Studio changed meanwhile stays: a shot added there stands in the list also when the order was changed here. A row that waits carries a crossed-out cloud ("Not sent yet" to a screen reader; a block on a tablet and the open shot say it in words), and a line under the header counts the changes: at once without a connection, with one only when sending takes longer than four seconds (a line that came and went with every tap pushed the rows from under the finger).
