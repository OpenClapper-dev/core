# Properties, naming patterns, search and filters

> **Built in step B4 ([#376](https://github.com/OpenClapper-dev/core/issues/376)).** Specification: [04 shots](../rewrite/04-shots.md#properties), [07 organisation](../rewrite/07-organisation.md#properties-in-detail), [U1 files](../rewrite/ux-1-files.md). Replaces the first app's extra fields, fixed tags, saved views and Metadata board.

The metadata of a file apart from its content. One mechanism for every file type: a project keeps one **catalogue** of property definitions, each attached to the file types that carry it.

## Definitions (`packages/model/src/properties.ts`)

A definition is a file of the type `property` in the project's **Settings** folder; its name is the property's name. Its body:

| Part | Meaning |
| --- | --- |
| `field` | `text` (one line, 500 characters), `long` (20 000), `number` (with an optional `unit`), `yesno`, `choice`, `multi`, `date` (YYYY-MM-DD), `periods`, `phone`, `email` ([see below](#phone-e-mail-and-periods)), `reference` (files), `position` (latitude and longitude), `light` (the light a file needs, see below), `composed` (made from other properties, see below) |
| `pattern`, `unique` | For a composed property: what it is made from, and whether its values should differ |
| `options` | For a choice: `{ id, label, color, short? }` each; `short` is its abbreviation (12 characters), the short form in composed properties. Values store the id, so renaming an option keeps its values. Colour 0 (none), 1–8 (the categorical colours) or #rrggbb |
| `dependsOn` | For a choice: `{ property, map }`, the options it offers per option of another single choice (line → station). Changing the parent clears a value that no longer fits, and what depended on that one, to the end of the chain |
| `means`, `times` | For periods: what they mean (`out` Not available, the default; `in` Available), and whether they can have times (yes unless `false`) |
| `starter` | The key of the starter it was made from, kept through a rename, so a view finds it again ([team](team.md#the-starter-properties)); it binds nothing |
| `targets`, `many` | For a reference: the file types it may point at (empty: any) and whether it holds several |
| `section` | A heading that groups properties in lists; visual only |
| `attached` | `[{ type, hidden? }]`: the file types that carry it; hidden keeps the values |
| `order` | Its place in the catalogue |
| `system` | The key of a property the app brings ([below](#the-apps-own-properties)) |

**Light.** Its values are fixed, not options: `dawn`, `golden` (golden hour), `day`, `dusk`, `night` (`LIGHTS`); no value means any time. A fixed set so the shot list, and any other app that plans by the light, can rely on it: meant to stay. Not on any file type by itself: make such a property and attach it (the shot list reads the first one shown on shots, [shot list](shot-list.md)). In filters it is a choice.

**Composed** ([#609](https://github.com/OpenClapper-dev/core/issues/609)). A property made from others, for example a shot's ID; it is calculated whenever it is read and never stored, so it follows its parts at once and the Worker refuses a value for it. Its form is in `packages/model/src/pattern.ts`, what it gives in `values.ts`. The `pattern` is a list of texts and at most 40 parts. A part is one of:

| Part | Reads |
| --- | --- |
| `{ property, of? }` | A property of the file, of any type, another composed one too. For a reference: the label of the file it refers to ([shown as](#shown-as)), or with `of` that file's own property (one step) |
| `{ fact }` | `name`, `type`, `created`, `taken` (photos). Days are UTC, as in filters |
| `{ counter, groupBy?, orderBy?, when? }` | The file's place among its siblings, as `number` or `letter` (A … Z, AA): the live files of its type in the project with the same value of `groupBy` (none: all of the type; a file without a value is in no group and gets no place). `orderBy`: when created (left out), `name`, or a property (those without its value last); ties go by creation. `when: "several"` shows it only when the group has more than one: `{Scene}{Counter}` gives "1" for the only shot of scene 1, "2A" and "2B" for two |

Any part may have `short` (the type's short form), `digits` (a number padded to 1–6), `date` (`iso` 2026-12-04, `day` 04.12., `dayyear` 04.12.2026, `compact` 20261204; else "Fri 4 Dec 2026"), `case` (`upper`, `lower`), and `fallback`: `{ text }` or `{ property }`, used when it is empty. A fixed text counts as a value: a file where nothing else is filled in shows it alone.

**An empty part goes with its separator**: of the separators (spaces and `- – — _ . , : ; / \ | · • + &`) on its two sides one is left, at an end none, and brackets around it go: `A--C` reads `A-C`. Letters typed as text stay. Without any part that has a value there is no value.

Properties are stored by id, so a rename breaks nothing. A property that would be made from itself, on whatever way (a part, a fallback, a counter's group or order), is refused, and so is one that names a property the project does not have; one that is purged later reads as empty and does not stop other changes (`composedProblems`). `unique` marks the files whose value another file has too, among all files the property is on; nothing is refused.

**Kinds**: system properties (name, type, created, updated, created by) are not definitions and only the name is editable; facts of a file type (a photo's size, time taken, angle of view, device) are read-only; definitions are the project's. The fourth kind, provided by an app or extension: next.

<a id="the-apps-own-properties"></a>**The app's own properties** ([#619](https://github.com/OpenClapper-dev/core/issues/619), `packages/model/src/breakdown.ts`). What a script's breakdown fills: a scene's number, INT/EXT, time of day, set, synopsis, script and what it needs, and a shot's scene ([the list](script.md#the-types-of-a-breakdown)). They are definitions in the catalogue like any other, so columns, filters, lanes, areas and composed properties read them the same way; `system` says which one it is, and an app finds it by that, never by its name.

- **Made by the server** with the project's first script or file of a breakdown, all at once and once only (`apps/worker/src/system.ts`). A project without a script has none.
- **Fixed**: the field type, what a reference refers to, the app's own options, the file type it belongs on. It cannot be deleted, copied, or made by hand. The rule is `systemError`; the Worker checks it on every save.
- **The project's**: its name, section, place, the labels, colours and abbreviations of options, more options, more file types, and hiding it on a type.
- In Settings › Properties they stand under "Provided by apps and extensions"; "Edit with AI" leaves them out.

**Deleting** a definition bins it with its values; restoring brings both back; purging removes them and the references they kept.

**A new project starts without properties** (#426; project templates come later). A view that needs one offers to add it with one click, made as "New property" makes one (`STARTERS` in `packages/model/src/properties.ts`): the map a Position on locations, a set's "Shots that play here" a Set on shots (a reference to one set), a location's "Sets filmed here" Locations on sets (a reference to any number). They are ordinary definitions: change, hide or delete them. Those for people, extras and a location's "Not available" are in [team](team.md#the-starter-properties).

### Phone, e-mail and periods

- **Phone** (`contact.ts`): kept as it was written, at most 40 characters: digits with what people put between them, a plus only in front. Only its link is brought into one form (`telLink`); the "(0)" behind a country's code is not dialled.
- **E-mail**: one address of at most 254 characters. Whether mail arrives there is not checked.
- **Periods** (`periods.ts`): a list of `{ from, to, start?, end?, note? }`, at most 200. `from` and `to` are days, both included; `start` is a time on the first day, `end` one on the last, if the property has times. They keep the order they were entered in and are read the earliest first; a list shows how many there are, sorts by the first day and filters by empty or set. **Nothing plans with them** ([team](team.md#the-starter-properties)).
- **Changing the field type** converts a text that is a number or an address, either of them to text, and a date to a period of one day. Periods that lose their times ask first, with the rule "Keep the days, without the times".

## Changing a definition

A changed definition never clears a value that fits it, and never clears one unasked (#598). The rules are shared (`packages/model/src/propertyChange.ts`): the Studio runs them before it saves (`planChange`), the Worker on the save (`changeDefinition`), which writes the definition and all values at once or nothing ([api](../api.md#a-changed-definition)).

**What converts by itself**, because nothing is lost (`convertValue`):

| From | To | When |
| --- | --- | --- |
| Multiple choice | Single choice | One option is chosen |
| Single choice | Multiple choice | Always |
| Text | Long text | Always |
| Long text | Text | One line, within 500 characters |
| Number, date | Text, long text | Always, as written (a number without its unit, a date as YYYY-MM-DD) |
| Text, long text | Number, date | It is written exactly as one: `35`, `2026-12-04`; not `007` or `35 mm` |
| Text, long text | Single or multiple choice | It equals an option's label, case and accents ignored |
| Single or multiple choice, light | Text, long text | Always, as the labels, separated by commas |
| Reference to several files | to one file | One file is named |

A composed property stores nothing: one that becomes another type has no values to convert, and one that becomes composed asks about every value it has.

Everything else is a **conflict**: two options for a single choice, yes / no and a choice, a chosen option that is removed, several files where one is allowed, an option the parent no longer allows.

**The migration step** (Studio) settles the conflicts before anything is saved; see [below](#in-the-studio-settings-the-projects-pages-appsstudiosrcappsproject). **Choices that depend on** the changed property follow it as they do on a file: an option the parent's new value does not allow is cleared, and the step says how many files that affects.

A change of the file types a property is on, its section, unit or option labels touches no value.

## Values

Rows of `property_values` ([data model](../data-model.md)); set through `PUT /api/files/:id/properties` or, for many files, `POST /api/properties/set` ([api](../api.md#properties-propertiests)). Interactive edits are checked strictly by the shared rules (`valueError`). A reference value also keeps `refs` rows of kind `property`, so "where is this file used" counts it, and a copy of files (`duplicate`) points a reference at a file copied along at the copy.

## Reading a value (`packages/model/src/values.ts`)

**One contract per field type** (`CONTRACT`): how a value reads as text, its short form, and what it sorts by. `isEmptyValue` says when there is none.

| Type | Text | Short | Sorts by |
| --- | --- | --- | --- |
| Text, long text | as written | long text: its first line | the text, numbers in it as numbers |
| Number | 35 mm | 35 | the number |
| Yes / no | Yes, No | Y, N | no before yes |
| Single, multiple choice | the labels | the abbreviations, where an option has one | the order of the options |
| Date | Tue 22 Dec 2026 | 2026-12-22 | the day |
| Reference | the labels of the files ([shown as](#shown-as)) | the same | the labels |
| Position | five decimals | three | latitude |
| Light | Golden hour | Golden | the order of the day |
| Composed | the value it is made to | the same | as text |

**One reader** (`propertyReader(defs, files)`) gives a file's value, text, sort key, everything a search looks at, and whether a unique value repeats. Everything that shows, finds, filters or orders by a value goes through it, never through a file's `values` (#621: a composed value is not there). It also says what a file is called (`label`, `ownName`). The Studio has one per state of a project's files (`readerOf`, `apps/studio/src/props.ts`), the phone one that also has the changes still to be sent (`usePropertyReader`, `apps/mobile/src/media/values.ts`), the Worker makes one for a search. Composed values, the groups of counters and repeats are worked out once per reader, on first use: 5000 shots with a grouped, ordered counter and the check for repeats take about 50 ms in Node.

Editing a stored value, converting values and following a reference or a position to its file read `values` as they are.

## Shown as

**Which property labels the files of a type** ([#609](https://github.com/OpenClapper-dev/core/issues/609)): their name (the default), or a text or composed property on that type, for example a shot's ID. Set per file type in the project, beside its naming pattern: `shownAs`, the property's id, in the type's `naming` file (`shownAsAmong` reads them; of two files for one type the older counts).

- **One place decides**: the reader's `label(file)`. Every card, list row, chip, clip, search result and reference value asks it, never `f.name`. `ownName(file)` is the name where the label is something else, to show beside it.
- **A scene is called by its number and name**, "2 · EXT. QUAY - NIGHT", while it has a number and its type is not shown as another property (`sceneLabel`). Lists by name, pickers, lanes and groups have scenes in the script's order, A12 before 12 before 12A (`nameOrder`, `sceneKey`); one without a number comes last.
- **The name shows instead** when the label is empty on a file, and when the property is deleted, taken off the type or changed to another field type; the setting stays, so a restored property labels again.
- **The name stays** what the file is called itself: renaming and naming in place, the title of the file's own window, the name field, sorting by name, a counter ordered by name, the fact "Name" in a composed property, filters on Name, and the recycle bin (a file there has lost its place among its siblings). Files that carry no properties (filters, shot lists, presets, flows, devices, the account home) are always shown by name.
- **A search finds both**: the label is a property value, and the name is always looked at.
- **No label is made from itself.** A reference reads as the labels of the files it points at, so a shot's ID that names another shot would need that shot's ID. The Worker refuses it from every side: choosing the label, changing the pattern, or letting a reference point at the type (`shownAsProblem`, `composedProblems`). One that exists anyway (both sides changed at the same moment, a deleted property restored) ends at the name.

## Naming patterns

Every file of a project gets a name when it is made: the type's pattern, a file of the type `naming` in Settings (`{ for, pattern, digits, shownAs? }`; `shownAs`: [above](#shown-as)), else the default "{type} {counter}" (photos with 4 digits, others 3: "Shot 001", "Photo 0001"). Tokens: `{type}`, `{counter}` (per project and file type, `name_counters`), `{date}`, `{time}`, and on photos `{device}` (the readout's model) and `{focal}` (35 mm). A pattern with an unknown token, a photo token on another type or an unmatched brace is not used until fixed (`patternProblems`). Names stay editable and need not be unique; files that exist keep their names.

## Search

Over names and property values as text (choices by label, references by the labels of the files they name), every word must match, case, accents and ß folded (`matchesSearch`, `fold`): "uber strasse" finds "Über der Straße". What matched is marked (`matchRanges`, [design](../design.md#search)): in the name, in the property columns, and, when it is in a property the list does not show, after the name in a row and under it on a card ("Set: Side wing"). `GET /api/files?q=` runs it in the Worker; in a project with a composed property it reads the whole project's values, since siblings and referenced files count.

## Filters (`packages/model/src/filters.ts`)

A saved query, itself a file of the type `filter`: a group of rules joined by **all** or **any**, groups nesting four deep, optionally narrowed to file types and a search text. Rules test the system properties (name, type, created, changed, folder or collection), a photo's facts (taken, horizontal angle of view), what a file belongs to (`belongs:shot`, `belongs:scene`, `belongs:set`, `belongs:location`, `belongs:timeline`), a shot's state in a shot list (`entry:shotlist:state`) and any property (`p:<id>`), with the operators of its kind:

| Kind | Fields | Operators |
| --- | --- | --- |
| text | Name, text, long text, composed | contains, does not contain, is, is not, is empty, is set |
| number | Number, angle of view | =, <, >, between, is empty, is set |
| date | Created, changed, taken, date | is, before, after, between, is in the last (so many days, to the minute for created, changed and taken), is empty, is set |
| enum | Type, single choice, yes / no | is, is not, is one of, is none of, is empty, is set |
| set, ref | Multiple choice, reference, folder | is one of, is none of, is empty, is set |
| belongs | Belongs to shot, scene, set, location, timeline | is one of, is none of |
| entry | State in a shot list: Left, Done, Skipped; in any list, or in the one the rule names (`list`) | is one of, is none of |
| presence | Position | is empty, is set |

A light property is an enum (its five values).

**State in a shot list** asks the [entry values](../data-model.md) of the lists a shot is in (`entriesIn`), those in the recycle bin left out: "is one of Skipped, in any list" finds what earlier days left over, for the next list. A shot that is in no list is none of the three. The **ready filter Skipped** where shots are added to a shot list (`stateInList`; "Skipped in a shot list" in the Studio's Files panel, "Skipped in a list" on the phone) means more than that one rule: skipped in a list (any, or the one picked) **and** done in none, so a shot leaves it once it is shot. One that is left in a later list stays in it. In the Studio both rules stand in the Filter menu and can be changed there; a saved filter keeps the rules it was saved with.

**Belongs to follows the chain** (#574, `relations.ts`, `belongings`), however many steps it takes, so "belongs to set Pier" finds the shots that play there and what those shots hold. A file belongs to

- the shot, set or location that has it in its content;
- the timeline one of whose clips shows it;
- the shot whose progression shows it;
- the file it lives in (an internal file);
- a set or location that one of its reference properties names (a shot its scene, a scene its set, a set its locations; only upward, so a shot that names another shot is not part of it);
- the scene that names it as something it needs (a character, a prop);

and to everything those belong to. Never to itself. A photo a sketch is drawn on does not belong to the sketch's shot. What is placed on a board belongs to the board, and so does what that holds. A file in the recycle bin ends the chain.

Evaluated by the clients on what they loaded (`evaluate`), the same code everywhere. A rule on a deleted property matches as empty.

## In the Studio: Settings, the project's pages (`apps/studio/src/apps/project/`)

**Properties** (`Properties.tsx`): the catalogue as a **list** in its sections or as a [**graph**](#the-graph) (a switch on the page and in the View menu, kept with the account), both narrowed by file type and by section; switching keeps what is selected and the editor beside it. The list has each property's field type, option count and the file types it is on; narrowed to a type it also lists the system properties and the type's read-only facts. "New property" starts a text property on the type, and in the section, the page is narrowed to. The list, the graph and the editor save through one hook (`changes.tsx`), so each change is tried, asked about and told in the same way. The editor beside it (resizable; under the list in a narrow window) saves every change at once, a text (name, unit, an option's name) when its field is left or on Enter (Esc puts the stored one back, and so does an empty name) and a colour when the picker is let go ([fields that save](../design.md#fields-that-save)): name, field type, unit, what a reference refers to and whether it holds several, options (colour from the design system's chooser, rename, abbreviation, reorder, remove, add), what a single choice depends on and which of its options each parent option allows, a light's fixed values, a composed property's pattern ([below](#the-pattern-editor)), the file types it is on with hide, the section (pick or type a new one), and Delete (to the recycle bin with its values). A project without properties says so; there is no default set to add.

<a id="the-graph"></a>**The graph** (#731, `graph/`; Studio only). File types are nodes that list the properties on them, in the catalogue's order; a reference is an edge from its row to the type it refers to, with its name. It shows the catalogue, not the files.

| | |
| --- | --- |
| Which file types | Those that carry a property or are referred to. **View › In the graph › Orphaned file types and properties** adds the rest and marks what is orphaned with a dashed amber outline: a file type without any property says "No properties", and the properties on no file type stand in a node of their own, "On no file type", from where a row is dragged onto a type. While that is off, a line at the lower left counts the properties on no file type, with a button that shows them. Off while the page is narrowed |
| An edge's text | The name, and "several" where it holds several files; "one" too with View › In the graph. An edge of a property the app brings has the extension mark, as its row has |
| Several, any, its own type | One line that parts on the way (one per side when the types stand on both; a line for each type with View); a node "Any file"; a loop at the node's right |
| "Depends on" (dashed), "made from" (dotted) | Shown with the property that is selected or pointed at, either end; a small ring at a row's left says that it has one |
| Rows | The field type's glyph and the name; with the field type in words, or under their sections, with View. Hidden on the type: struck through, with the eye |
| Folded | The arrow in a node's head leaves its references, with "5 more" below |

**What one can do**, each also without a drag:

| | With the pointer | In a menu | Key |
| --- | --- | --- | --- |
| New reference | From the round port at the right of a type's head onto a type: "New reference to sets" | The type › New reference to | |
| Onto another type too | The row onto the type: "Add to sets" | The row › Add to | |
| Refer to another type | The end of the selected reference onto a type: "Refer to locations instead" | The row › Refers to | |
| Another place | The row inside its node | The row › Move up, Move down | Alt + ↑, Alt + ↓ |
| New property | + in the head | The type › New property, by field type | |
| Rename | Double click | The row › Rename | F2 |
| Hide, remove from the type, delete | | The row's menu | Del |
| Move a type, fold it | Its head; its arrow | The type › Only its references | Alt + an arrow, ↵ on the head |
| Zoom | Ctrl + wheel; the wheel alone and a drag of the ground move the view | View | +, -, 0, 1 |

- **What a new property is called**: a new reference after the type it refers to, with a number when that is taken; its name is open for typing.
- **The order** is the property's place in the whole catalogue (`order`), on every type and in the list, which has no way of its own to change it. A property moved past another takes a number right beside it, so it passes as few as possible of those that are not on this type (`reorder` in `graph/rules.ts`). Under their sections a row moves inside its section; another section is set in the editor.
- **The app's own properties**: what is fixed on them is off here too (Refers to, Remove from their own type, Delete, the grip at the end of the edge).
- **Where the types stand**: the first time in columns from left to right along the references, from then on where they were. The places and the folded types are kept with the project, for everyone in it (`graph` in the body of its settings page Properties, [data model](../data-model.md); `graph/usePlaces.ts`). A change of the catalogue moves nothing: a type that is new to the graph goes to a free place, and one that grew over the next pushes it down for as long as it is that tall. Only **Arrange** lays all of them out afresh. For someone who may only read the project a moved type goes back, with a notice.
- **Narrowed** to a type or a section the graph has a layout of its own, which is not kept.
- Layout and edges are worked out from the catalogue alone, by hand and without a library (`graph/layout.ts`, tested).

<a id="the-pattern-editor"></a>**The pattern editor** (`PatternEditor.tsx`): one field with the texts and the parts as chips. "Insert a part" puts one at the caret; typed braces become one too (`{Scene}`, `{Set → Code}` or `{Set > Code}`, `{Name}`, `{Counter}`; a property wins over a fact of the same name). Backspace and Delete next to a chip, or on it, remove it. A chip clicked shows its settings below: where a reference reads, the counter's kind, group, order and when it shows, the format, and what stands in if it is empty; also earlier, later and remove. "Should be unique" is a switch. "What it gives" shows it on up to six files, those with a value first, as it is typed, and counts the repeats. A name that is nothing, a brace without its partner and a way back to itself are said and not saved; a part whose property is gone is marked. Properties that would lead back are not offered.

**The migration step** (`ChangeStep.tsx`). Every change of a definition is tried on the files' values first ([changing a definition](#changing-a-definition)). Without a conflict it is saved at once, and a notice says how many values were converted. With conflicts a dialog opens; nothing is saved before its last button, and Cancel changes nothing. It has:

- **The files**: each with its old value and the new one in the control of the new type, filled in where the old value itself says it (`suggestValue`: "35 mm" is 35, what is left of a multiple choice, yes / no as text). A control that is emptied clears the value.
- **Rules** (`changeRules`): from multiple to single choice, keep the first, the last or the one that comes first in the options; from several files to one, keep the first or the last; from text to number, take the first number in the text. A rule leaves the files changed by hand alone.
- **Old values to new ones** (`conflictGroups`): every old value that several files share, once, with the new value for all of them (yes to "Day", no to "Night"); single options and yes / no always. A removed option is moved to another here.
- **New options**: a property that becomes a choice starts without options; typing a new one makes it, and files whose text equals it take it.
- **Clear the rest**, with the count, for the files that have no new value yet. The change is made only when none is left.

A conflict only the server sees (a file in the recycle bin, a value set meanwhile) opens the same step with those files. There is no undo.

**Edit with AI** (`AiEdit.tsx`): three steps. Ask: the mode (add properties, or change and add) and the request; the prompt is built live from the request, the catalogue (with ids) and the answer format, and copied with one click. Paste the answer (a code fence is accepted). Review: new properties drawn as the inputs they will be; changed ones now and after, with what each change costs from the project's values ("6 files use 'Idea' and lose the value", "2 files have a value that does not fit and lose it"; what converts is converted, without the migration step); a proposed deletion never selected; entries that cannot be used, with the reason. Options keep their ids and abbreviations by label, so values survive. A composed property cannot be made here, and its pattern stays as it is. Nothing is saved before "Apply".

**Naming patterns** (`Naming.tsx`): a pattern and its digits per file type, the tokens drawn as boxes behind the text (red and underlined when unknown or not for this type, with the reason; such a pattern is not used), the name a file would get, and tokens put in at the caret by clicking them. Saved when the field is left or on Enter; Esc puts the stored pattern back, and so does an empty one. **Shown as**, the last column, picks what the type's files are called ([above](#shown-as)): Name, or a text or composed property on the type; one made from this very label is listed and cannot be picked, and a property that is gone since says so. "Edit with AI" runs the same three steps with a now-and-after review of each changed pattern.

## In the Studio: the file browser (`apps/studio/src/apps/FilesApp.tsx`)

- **The properties panel** shows a file's project properties in their sections, below its facts, each with the control of its field type (`propertyEditors.tsx`): text and long text committed when left, a number with its unit, yes / no, a single choice (only what a dependent choice's parent allows), a multiple choice as coloured tags, a date typed or picked from a calendar (`DateInput`, [dates and times](../design.md#dates-and-times)), a reference as the named files plus a picker of the files it may point at, a position as "latitude, longitude" or a pasted map link, a light as one of its five values or Any time, a phone number or an address with a button that calls or writes, periods as lines with a small calendar and rows to change them, a composed property read only, with what it is composed from and a warning mark when it should be unique and is not. Every value is saved at once; one that is typed when its field is left or on Enter, and Esc puts the stored one back. A number emptied is cleared.
- **Bulk edit**: with several files selected, the panel shows the properties all of their types carry (a composed one read only); a value set there goes to every selected file (`POST /api/properties/set`), values that differ read "Mixed".
- **Collections in a bulk edit** (#580): for properties a selected collection stands for its photos, each photo once. The panel says so: "6 photos get the changes (5 through 2 collections)". One selected collection shows "Properties of its 3 photos", so it can be tagged without being opened. Properties that collections carry themselves have a section of their own, "Of the collection". Moving, the recycle bin and everything else act on the collection itself. One request takes 500 files (`MAX_BULK`); more go out in parts, one after the other, so when a part is refused the ones before it stay changed.
- **Search** looks at names and property values (choices by label, references by their files' labels), every word, case, accents and ß folded.
- **Sort**: every property column sorts by its type's key; files without a value come last. Files with the same value stand by name, then the older first. **Group** ([files](files.md)) puts files with the same value under a heading, a collection under the value its photos share.
- **Filter** (View › Filter…, a button of the bar, `FilterMenu.tsx`): opens the saved filters, the file types and the builder (`FilterBuilder.tsx`) with nested all/any groups and the operators of each field's kind, dates with the date picker; the list follows as it is built, through everything below the open folder. The filter in force is a chip beside the button; its cross removes it. "Save as a filter" makes a filter file (with the search text and types); a filter file opens in the browser, lists what matches now, says "changed" once it is, and its changes are saved with "Save". The sidebar lists the project's filters.
- **Lanes** (the third view, `Lanes.tsx`): lanes by a single choice or a reference to one file (#579) that the listed files carry, for example Set. A reference has a lane for every file of the types it refers to, in the order of their labels (scenes by number), with the file's icon or picture in its head; a double click on the head opens it. Options stand in their own order, "No value" last. Lanes without files show too, to drop onto; "Hide empty lanes" leaves them out. Dragging a file, or the selected ones, to a lane sets the value, to "No value" clears it (a dependent choice refuses a lane its parent does not allow); a collection sets it on its photos, and stands in a lane as one card while they share the value. A value whose file is gone has a lane "Missing file" that takes nothing. A reference to any type has lanes only for the files that are named. Lanes as columns or rows, in S · M · L or Fit, remembered per entry with the property and the switch. Files that do not carry the property are counted, not shown. Where nothing can make lanes, it says what can, names the references to several files and the multiple choices that cannot, and links to Settings › Properties. The rules are `lanesOf` in `packages/model` (`browse.ts`).
- **Shots** in Files, the default folder: the shot list as a table with the shot properties as columns, new shots from New or the context menu (named by the pattern), lanes, filters in the sidebar. A shot opens in a window of its own (double-click; [shots](shots.md)); its card shows its cover through its frame.

## On the phone

A photo's page (and a shot's form in Shots) lists its properties with touch controls (a light in a sheet of its five values, a composed one read only with its parts named) and keeps edits made offline until they are sent ([phone app](phone-app.md#media-srcappsmediatsx-srcmedialibraryts)). Files are called by their label, with the name below it ([shown as](#shown-as)); what a type is shown as is set in the Studio. New photos are named by the server.
