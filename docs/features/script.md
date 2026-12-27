# Script

> Built in [#619](https://github.com/OpenClapper-dev/core/issues/619): part A, writing, and the file types of the breakdown. The breakdown itself (tagging in the text, "Break down" on a checkpoint, its review) is part B and not there yet.

A **script** is a screenplay written in the Studio: its own app and file type. Writing never changes the project. What a script's breakdown makes (scenes, characters, props and so on) are files of their own, [below](#the-types-of-a-breakdown).

There is no export, and nothing on the phone but the list and the properties of a breakdown's files.

## The file (`packages/model/src/script.ts`, file type `script`)

A body `{ title?, elements }`:

| Part | What |
| --- | --- |
| `title` | The title page: `title`, `credit`, `author`, `source`, `draft`, `contact`, each a text of at most 500 characters; what is empty is left out |
| `elements` | The screenplay, one element per paragraph: `{ id, type, text, number?, tags? }`, 1 to 20,000 of them, a text of at most 10,000 characters without a line break |

| Type | On the page |
| --- | --- |
| `scene` | A scene heading, in capitals, its number in the margin |
| `action`, `dialogue`, `parenthetical` | As usual; a parenthetical's brackets are part of its text |
| `character`, `transition`, `shot` | In capitals |
| `section`, `synopsis`, `note` | The writer's own: an act or a sequence, one line on what a scene is about, a remark. On no page, not counted |

- **Capitals are how it is shown**, not what is stored: a cue typed `anna` reads ANNA, and is `anna` again as action. Copied as plain text it is in capitals.
- **`number`** is a scene's fixed number. While no scene has one they are counted 1, 2, 3 by their order. Once some have (an import brought them; later, numbers are locked) those stay: a scene between 12 and 13 is 12A, one before the first A1, after the last the count goes on (`sceneNumbers`).
- **`tags`** are pieces of the text that stand for something of the breakdown: `{ from, to, as, file }` (`as`: the file type, `file`: the file it is linked to, or null), in order, never over one another. Nothing makes them yet; every edit keeps them on their words.
- **References**: one `target` reference per file the tags are linked to, in the order of the text; the Worker checks that they fit and what they point at. A file gone for good leaves its tags linked to nothing.
- A script of 120 pages is about 0.3 to 0.4 MB, far from the limit of a body.

### An element's id

What a breakdown links hangs on the ids, so they follow fixed rules (`packages/model/src/scriptEdit.ts`, with tests):

| What happens | The ids |
| --- | --- |
| Enter inside a paragraph | The first part keeps the id, the second is new. At the very start the text keeps it and the empty line above is new |
| Two are joined (Backspace, Delete, a deletion across paragraphs) | The upper one keeps its id and type; if nothing is left of the upper one, the lower one stays as it is |
| Cut and pasted in the same script | Whole paragraphs come back with their ids. The empty line a cut leaves is new |
| Copied and pasted, or pasted into another script | New ids; into another script also without fixed numbers and tags |
| Part of a paragraph pasted into another | The paragraph it goes into keeps its id |
| A scene moved in the navigator, a type changed | They stay |
| Undo, redo | They are as they were |
| A checkpoint, a roll back, a copy of the file | The same as in the script |

## Writing (`apps/studio/src/apps/ScriptApp.tsx`, `script/`)

One flowing page in the usual layout, 60 characters of action to a line, in the design system's mono font. No page breaks are drawn; the count of pages in the status bar is an approximation (54 lines to a page).

**Enter and Tab** go from one element type to the next, as in Final Draft and Fade In:

| In | Enter | Enter on an empty line | Tab | Tab on an empty line |
| --- | --- | --- | --- | --- |
| Scene heading | Action | Action | Action | Action |
| Action | Action | Scene heading | Character | Character |
| Character | Dialogue | Action | Parenthetical | Transition |
| Dialogue | Character | Action | Parenthetical | Parenthetical |
| Parenthetical | Dialogue | Dialogue | Dialogue | Dialogue |
| Transition | Scene heading | Action | Scene heading | Scene heading |
| Shot | Action | Action | Character | Action |
| Section | Scene heading | Action | Action | Action |
| Synopsis, note | Action | Action | Action | Action |

- So a conversation goes on with Enter alone, and Enter twice after a speech ends it.
- **Enter in the middle** splits: the rest of an action or a speech stays that, the rest of a cue is dialogue, of a heading action. **Shift + Enter** starts another paragraph of the same type.
- **Tab in the middle of a speech** puts a parenthetical there, the rest is said after it. **Shift + Tab** goes the types backwards.
- **By itself**: `INT.`, `EXT.`, `I/E`, `INNEN.`, `AUSSEN.` at the start of an action line make it a scene heading (without the full stop only in capitals); a line of action in capitals that ends in `TO:`, and FADE IN, FADE OUT and their like, become a transition on Enter.
- **The type** is also chosen in the toolbar, or with Alt + 1 to 0, for every paragraph the selection touches ([shortcuts](../shortcuts.md)).
- **What is offered at the caret**: on a cue the script's characters, the one who spoke before the last first; on a heading INT and EXT, then the places used so far, then the times of day. Once something is typed the first is marked: Enter takes it (and goes on, after a character or a time), Tab takes it and stays, the arrows go through them, Esc closes them for that line. A new name that begins like a known one needs Esc before Enter.
- **Copy, cut and paste** work across elements and between scripts. Plain text from elsewhere is read as a screenplay ([import](#import)); one line goes in as text.
- **Find** (Ctrl + F) marks every match, case and accents aside; Enter and Shift + Enter go through them, Esc goes back into the text with the match selected.
- **Undo** goes back 300 steps; keys typed without a pause are one. The spell check is the browser's.

**Scenes**, the panel at the left, lists the headings with number, place, INT/EXT and time; the one with the caret is marked. A click goes there. Dragging one (or Alt with an arrow) moves the scene: its heading with everything up to the next.

**The title page** is written in a dialog (⋯, Title page) and stands above the text.

**Properties** shows the counts, the characters with how often they speak, and the script's properties.

### Scene headings (`packages/model/src/heading.ts`)

`parseHeading` reads INT/EXT, the place and the time of day from a heading and never changes it. English and German, whatever the case: `INT.`, `EXT.`, `INT./EXT.`, `I/E`, `EST.`, `INNEN`, `AUSSEN`, `INNEN/AUSSEN`, `I/A`; pieces apart by `-`, `–` or `—`, or a comma before the time; the German order too (`KÜCHE – INNEN/TAG`). The time is the last piece, if it is a word for one: DAWN, MORNING, DAY, AFTERNOON, EVENING, DUSK, NIGHT, CONTINUOUS, LATER, SAME and their like, TAG, NACHT, MORGEN, ABEND, ABENDDÄMMERUNG, SPÄTER and theirs. Every other piece is the place (`HOUSE - KITCHEN`). What it cannot read is left empty.

### Saving, the lock, watching

As a [board](board.md): one window edits at a time and holds the lock, the others watch, at once in a project set to realtime (a long script once a second). It saves by itself 1.2 s after the last key, and at least every 8 s while one goes on typing. Ctrl + S saves at once. None of that makes a version.

### How the editor is built

**One `contenteditable` region for the whole script, driven by our own model** (`script/surface.ts`), one `<p>` per element. An editable block per element was the alternative; in it a selection cannot reach over two blocks, so selecting, copying and deleting across paragraphs would have to be drawn and handled by hand.

- Every input is taken before the browser acts (`beforeinput`), worked out on the elements by a pure function, and only the paragraphs that changed are written back. So the page never holds anything the model did not make.
- Composition (dead keys, input methods) cannot be taken over: there the browser writes into the one paragraph, which is read when it is done.
- Matches of a search are drawn with the CSS highlight API, scene numbers with generated content: neither touches the text.
- All paragraphs are in the page. `content-visibility` was tried and made keys and scrolling slower.
- Measured with 4,300 elements (188 scenes, about 140 pages; development build, Chrome without a graphics card): a key is on the screen after 27 ms (median; 95 % within 35 ms), Enter 32 ms, undo 37 ms; scrolling 60 frames a second.

## Checkpoints

A **checkpoint** is the script as it was at a moment, set by its writer: "Set a checkpoint" (Ctrl + Shift + S) makes one at once and opens its name, which may stay empty. The panel lists them, the newest first.

- **Look at one**: a click shows it in the text's place, read-only; the scenes and Find follow it.
- **Roll back**: the script becomes what the checkpoint holds. What was there before is kept as a checkpoint first ("Before a roll back"), so nothing is lost, unless a checkpoint has that very state already. Undo takes the roll back back, too.
- **Rename, delete**: in its menu. Deleting is for good; the script stays as it is.
- At most 100 that a person set; of the app's own the newest 20 stay, and naming one makes it the writer's. They go with the file; a copy of a script starts without any.
- Setting one and rolling back need the edit lock; naming and deleting do not.

Kept in the table `checkpoints` ([data model](../data-model.md), [API](../api.md#checkpoints-checkpointsts)). Only a checkpoint will be broken down.

## Import

A `.fountain` or `.txt` file becomes a script: Import on the Script app's start screen and in Files (also in Files › Scripts), or dropped into Files. Its name is the title, else the file's. A summary says what was read, and what differs from the file.

[Fountain](https://fountain.io/syntax) guides the element types and is not a standard kept to (`packages/model/src/fountain.ts`):

| In the file | Becomes |
| --- | --- |
| Scene heading (also forced with `.`, also German), number `#12A#` | Scene heading with that number fixed; printed numbers in front (`12  INT. …  12`) too |
| Character (`@` too), dialogue, `(parenthetical)`, transition (`TO:`, `>`), action (`!` too) | The same |
| `# Section`, `= Synopsis`, `[[note]]` | The same |
| Title page | The title page; other keys become notes, counted |
| `/* taken out */` | A note, counted |
| Bold, italic, underline | The text without them, counted |
| Side by side dialogue `^` | One speech after the other, counted |
| `~lyrics`, `>centred<` | Dialogue or action, counted |
| `===` | Left out, counted |

Lines of a paragraph are paragraphs of their own, as Fountain has it; in a text where no line is over 80 characters, a long line is taken to be broken for its width and goes on. Text is read as UTF-8, else as Windows-1252; at most 5 MB.

## The types of a breakdown

Scene, Character, Extra, Prop, Vehicle, Costume, Make-up, Animal, Sound, Special effect, Set dressing (`packages/model/src/breakdown.ts`). For now each is a file with [properties](properties.md) only: no window of its own; opening one shows it in Files with its properties, on the phone on a page with its name and properties. They are made with New, named by patterns, listed (Files, Breakdown), searched, filtered, put in lanes, and placed on boards, where they stand by their icon. Sets are not among them: a set exists already and will come from the headings' places.

The app brings the properties a breakdown fills, as [properties of its own](properties.md#the-apps-own-properties):

| On | Property | Is |
| --- | --- | --- |
| Scene | Scene number | Text |
| | INT/EXT | INT, EXT, INT/EXT |
| | Time of day | Dawn, Morning, Day, Afternoon, Evening, Dusk, Night, Continuous, Later, Same time |
| | Plays in | A set |
| | Synopsis | Text |
| | Script | The script it comes from |
| | Characters, Extras, Props, Vehicles, Costumes, Make-up, Animals, Sounds, Special effects, Set dressing | Files of that type, several |
| Shot | Scene | A scene, set by hand |

**Belongs to**: a shot belongs to its scene, a scene to its set, and what a scene names (a prop, a character) to that scene ([filters](properties.md#filters-packagesmodelsrcfiltersts)).
