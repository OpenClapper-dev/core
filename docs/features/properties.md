# Properties, naming patterns, search and filters

> **Built in step B4 ([#376](https://github.com/OpenClapper-dev/core/issues/376)).** Specification: [04 shots](../rewrite/04-shots.md#properties), [07 organisation](../rewrite/07-organisation.md#properties-in-detail), [U1 files](../rewrite/ux-1-files.md). Replaces the first app's extra fields, fixed tags, saved views and Metadata board.

The metadata of a file apart from its content. One mechanism for every file type: a project keeps one **catalogue** of property definitions, each attached to the file types that carry it.

## Definitions (`packages/model/src/properties.ts`)

A definition is a file of the type `property` in the project's **Settings** folder; its name is the property's name. Its body:

| Part | Meaning |
| --- | --- |
| `field` | `text` (one line, 500 characters), `long` (20 000), `number` (with an optional `unit`), `yesno`, `choice`, `multi`, `date` (YYYY-MM-DD), `reference` (files), `position` (latitude and longitude), `light` (the light a file needs, see below), `id` (interim, made from other properties, see below) |
| `pattern` | For an ID: its pattern, with `{<property id>}` tokens |
| `options` | For a choice: `{ id, label, color }` each. Values store the id, so renaming an option keeps its values. Colour 0 (none), 1–8 (the categorical colours) or #rrggbb |
| `dependsOn` | For a choice: `{ property, map }`, the options it offers per option of another single choice (line → station). Changing the parent clears a value that no longer fits |
| `targets`, `many` | For a reference: the file types it may point at (empty: any) and whether it holds several |
| `section` | A heading that groups properties in lists; visual only |
| `attached` | `[{ type, hidden? }]`: the file types that carry it; hidden keeps the values |
| `order` | Its place in the catalogue |

**Light.** Its values are fixed, not options: `dawn`, `golden` (golden hour), `day`, `dusk`, `night` (`LIGHTS`); no value means any time. A fixed set so the shot list, and any other app that plans by the light, can rely on it: meant to stay. Not on any file type by itself: make such a property and attach it (the shot list reads the first one shown on shots, [shot list](shot-list.md)). In filters it is a choice.

**ID (interim, [#617](https://github.com/OpenClapper-dev/core/issues/617)).** A quick, minimal ID for the shot list, deliberately not the design of composed properties ([#609](https://github.com/OpenClapper-dev/core/issues/609)), which replaces it: `packages/model/src/idfield.ts`, marked `INTERIM (#617)`. Its definition holds a `pattern`; its value is never stored but composed whenever it is read (`composeId`): each `{token}` becomes that property's value as text, an empty or unknown part becomes nothing, everything else stays as typed, and when no part has a value there is no ID. Parts may be text, number, single choice and light properties, not another ID. The pattern is stored with property ids, so renaming a part breaks nothing; the editor shows and takes names (`patternToNames`, `patternFromNames`). The Worker checks the pattern's form and refuses a value for an ID (`valueError`). On a file it is read only; filters leave it out.

**Kinds**: system properties (name, type, created, updated, created by) are not definitions and only the name is editable; facts of a file type (a photo's size, time taken, angle of view, device) are read-only; definitions are the project's. The fourth kind, provided by an app or extension, is reserved.

**Deleting** a definition bins it with its values; restoring brings both back; purging removes them and the references they kept.

**A new project starts without properties** (#426; project templates come later). A view that needs one offers to add it with one click, made as "New property" makes one (`STARTERS` in `packages/model/src/properties.ts`): the map a Position on locations, a set's "Shots that play here" a Set on shots (a reference to one set), a location's "Sets filmed here" Locations on sets (a reference to any number). They are ordinary definitions: change, hide or delete them.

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

Everything else is a **conflict**: two options for a single choice, yes / no and a choice, a chosen option that is removed, several files where one is allowed, an option the parent no longer allows.

**The migration step** (Studio) settles the conflicts before anything is saved; see [below](#in-the-studio-settings-the-projects-pages-appsstudiosrcappsproject). **Choices that depend on** the changed property follow it as they do on a file: an option the parent's new value does not allow is cleared, and the step says how many files that affects.

A change of the file types a property is on, its section, unit or option labels touches no value.

## Values

Rows of `property_values` ([data model](../data-model.md)); set through `PUT /api/files/:id/properties` or, for many files, `POST /api/properties/set` ([api](../api.md#properties-propertiests)). Interactive edits are checked strictly by the shared rules (`valueError`). A reference value also keeps `refs` rows of kind `property`, so "where is this file used" counts it, and a copy of files (`duplicate`) points a reference at a file copied along at the copy.

## Naming patterns

Every file of a project gets a name when it is made: the type's pattern, a file of the type `naming` in Settings (`{ for, pattern, digits }`), else the default "{type} {counter}" (photos with 4 digits, others 3: "Shot 001", "Photo 0001"). Tokens: `{type}`, `{counter}` (per project and file type, `name_counters`), `{date}`, `{time}`, and on photos `{device}` (the readout's model) and `{focal}` (35 mm). A pattern with an unknown token, a photo token on another type or an unmatched brace is not used until fixed (`patternProblems`). Names stay editable and need not be unique; files that exist keep their names.

## Search

Over names and property values as text (choices by label, references by the names of the files they name), every word must match, case, accents and ß folded (`matchesSearch`, `fold`): "uber strasse" finds "Über der Straße". What matched is marked (`matchRanges`, [design](../design.md#search)): in the name, in the property columns, and, when it is in a property the list does not show, after the name in a row and under it on a card ("Set: Side wing"). `GET /api/files?q=` runs it in the Worker.

## Filters (`packages/model/src/filters.ts`)

A saved query, itself a file of the type `filter`: a group of rules joined by **all** or **any**, groups nesting four deep, optionally narrowed to file types and a search text. Rules test the system properties (name, type, created, changed, folder or collection), a photo's facts (taken, horizontal angle of view) and any property (`p:<id>`), with the operators of its kind:

| Kind | Fields | Operators |
| --- | --- | --- |
| text | Name, text, long text | contains, does not contain, is, is not, is empty, is set |
| number | Number, angle of view | =, <, >, between, is empty, is set |
| date | Created, changed, taken, date | is, before, after, between, is empty, is set |
| enum | Type, single choice, yes / no | is, is not, is one of, is none of, is empty, is set |
| set, ref | Multiple choice, reference, folder | is one of, is none of, is empty, is set |
| presence | Position | is empty, is set |

A light property is an enum (its five values); an ID is left out (it is not stored).

Evaluated by the clients on what they loaded (`evaluate`), the same code everywhere. A rule on a deleted property matches as empty.

## In the Studio: Settings, the project's pages (`apps/studio/src/apps/project/`)

**Properties** (`Properties.tsx`): the catalogue in its sections, narrowed by file type (then also listing the system properties and the type's read-only facts), with each property's field type, option count and the file types it is on. "New property" starts a text property on the type the list is narrowed to. The editor beside it (resizable) saves every change at once, a text (name, unit, an option's name) when its field is left or on Enter (Esc puts the stored one back, and so does an empty name) and a colour when the picker is let go ([fields that save](../design.md#fields-that-save)): name, field type, unit, what a reference refers to and whether it holds several, options (colour from the design system's chooser, rename, reorder, remove, add), what a single choice depends on and which of its options each parent option allows, a light's fixed values, an ID's pattern (typed with property names, an insert button per property it may use, an unknown name flagged and not saved, and what it gives on the first files of its type), the file types it is on with hide, the section (pick or type a new one), and Delete (to the recycle bin with its values). A project without properties says so; there is no default set to add.

**The migration step** (`ChangeStep.tsx`). Every change of a definition is tried on the files' values first ([changing a definition](#changing-a-definition)). Without a conflict it is saved at once, and a notice says how many values were converted. With conflicts a dialog opens; nothing is saved before its last button, and Cancel changes nothing. It has:

- **The files**: each with its old value and the new one in the control of the new type, filled in where the old value itself says it (`suggestValue`: "35 mm" is 35, what is left of a multiple choice, yes / no as text). A control that is emptied clears the value.
- **Rules** (`changeRules`): from multiple to single choice, keep the first, the last or the one that comes first in the options; from several files to one, keep the first or the last; from text to number, take the first number in the text. A rule leaves the files changed by hand alone.
- **Old values to new ones** (`conflictGroups`): every old value that several files share, once, with the new value for all of them (yes to "Day", no to "Night"); single options and yes / no always. A removed option is moved to another here.
- **New options**: a property that becomes a choice starts without options; typing a new one makes it, and files whose text equals it take it.
- **Clear the rest**, with the count, for the files that have no new value yet. The change is made only when none is left.

A conflict only the server sees (a file in the recycle bin, a value set meanwhile) opens the same step with those files. There is no undo.

**Edit with AI** (`AiEdit.tsx`): three steps. Ask: the mode (add properties, or change and add) and the request; the prompt is built live from the request, the catalogue (with ids) and the answer format, and copied with one click. Paste the answer (a code fence is accepted). Review: new properties drawn as the inputs they will be; changed ones now and after, with what each change costs from the project's values ("6 files use 'Idea' and lose the value", "2 files have a value that does not fit and lose it"; what converts is converted, without the migration step); a proposed deletion never selected; entries that cannot be used, with the reason. Options keep their ids by label, so values survive. Nothing is saved before "Apply".

**Naming patterns** (`Naming.tsx`): a pattern and its digits per file type, the tokens drawn as boxes behind the text (red and underlined when unknown or not for this type, with the reason; such a pattern is not used), the name a file would get, and tokens put in at the caret by clicking them. Saved when the field is left or on Enter; Esc puts the stored pattern back, and so does an empty one. "Edit with AI" runs the same three steps with a now-and-after review of each changed pattern.

## In the Studio: the file browser (`apps/studio/src/apps/FilesApp.tsx`)

- **The properties panel** shows a file's project properties in their sections, below its facts, each with the control of its field type (`propertyEditors.tsx`): text and long text committed when left, a number with its unit, yes / no, a single choice (only what a dependent choice's parent allows), a multiple choice as coloured tags, a date typed or picked from a calendar (`DateInput`, [dates and times](../design.md#dates-and-times)), a reference as the named files plus a picker of the files it may point at, a position as "latitude, longitude" or a pasted map link, a light as one of its five values or Any time, an ID read only (with a lock; "No ID" when its parts are empty). Every value is saved at once; one that is typed when its field is left or on Enter, and Esc puts the stored one back. A number emptied is cleared.
- **Bulk edit**: with several files selected, the panel shows the properties all of their types carry; a value set there goes to every selected file (`POST /api/properties/set`), values that differ read "Mixed".
- **Search** looks at names and property values (choices by label, references by name), every word, case, accents and ß folded.
- **Filter** (toolbar): the builder above the list (`FilterBuilder.tsx`) with nested all/any groups and the operators of each field's kind, dates with the date picker; the list follows as it is built, across the whole project. "Save as a filter" makes a filter file (with the search text and types); a filter file opens in the browser, lists what matches now, and its changes are saved with "Save". The sidebar lists the project's filters.
- **Board** (the third view): lanes by a single-choice property the listed files carry, plus "No value"; dragging a file, or the selected ones, to a lane sets it (a dependent choice refuses a lane its parent does not allow). Lanes as columns or rows, in S · M · L or Fit, remembered per entry. Files that do not carry the property are counted, not shown. Without a single choice on the listed files it says so and points at Properties.
- **Shots** (quick access in Files): the browser set to shots, the shot list as a table with the shot properties as columns, new shots from New or the context menu (named by the pattern), the board, filters in the sidebar. A shot opens in a window of its own (double-click; [shots](shots.md)); its card shows its cover through its frame. Files also makes shots (New, Shot).

## On the phone

A photo's page (and a shot's form in Shots) lists its properties with touch controls (a light in a sheet of its five values, an ID read only) and keeps edits made offline until they are sent ([phone app](phone-app.md#media-srcappsmediatsx-srcmedialibraryts)). New photos are named by the server.
