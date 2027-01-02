# Script

A **script** is a screenplay written in the Studio ([#619](https://github.com/OpenClapper-dev/core/issues/619)): its own app and file type. Writing never changes the project. A [breakdown](#the-breakdown) of a checkpoint does, after a review; what it makes (scenes, characters, props and so on) are files of their own, [below](#the-types-of-a-breakdown).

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
- **`number`** is a scene's fixed number. While no scene has one they are counted 1, 2, 3 by their order. Once some have (an import brought them, or they were [locked](#locking-the-scene-numbers)) those stay: a scene between 12 and 13 is 12A, one before the first A1, after the last the count goes on (`sceneNumbers`).
- **`tags`** are pieces of the text that stand for something of the breakdown: `{ from, to, as, file }` (`as`: the file type, `file`: the file it is linked to, or null), in order, never over one another ([tagging](#tagging-packagesmodelsrcscripttagsts-scripttagstsx)); every edit keeps them on their words. A breakdown writes nothing into them: `file` is a link made by hand.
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
- **The type** is also chosen in the bar and in Format › Element, or with Alt + 1 to 0, for every paragraph the selection touches ([shortcuts](../shortcuts.md)).
- **What is offered at the caret**: on a cue the script's characters, the one who spoke before the last first; on a heading INT and EXT, then the places used so far, then the times of day. Once something is typed the first is marked: Enter takes it (and goes on, after a character or a time), Tab takes it and stays, the arrows go through them, Esc closes them for that line. A new name that begins like a known one needs Esc before Enter.
- **Copy, cut and paste** work across elements and between scripts. Plain text from elsewhere is read as a screenplay ([import](#import)); one line goes in as text.
- **Find** (Ctrl + F) marks every match, case and accents aside, in the colour chosen in Settings for matched text; the current one has a box around it. Enter and Shift + Enter, the two buttons beside the count, or F3 and Shift + F3 go through them, Esc goes back into the text with the match selected ([design](../design.md#search)).
- **Undo** goes back 300 steps; keys typed without a pause are one. The spell check is the browser's.

**Scenes**, the panel at the left, lists the headings with number, place, INT/EXT and time; the one with the caret is marked. A click goes there. Dragging one (or Alt with an arrow) moves the scene: its heading with everything up to the next.

**The paper** is white in both themes (View › Paper › White always; the page then takes the light theme's colours, its tags and matches included), or follows the theme. The choice is kept with the account and holds for a checkpoint and a breakdown's review too (#709).

**The title page** is written in a dialog (File › Title page…) and stands above the text.

**Properties** shows the counts, the characters with how often they speak, and the script's properties.

### Scene headings (`packages/model/src/heading.ts`)

`parseHeading` reads INT/EXT, the place and the time of day from a heading and never changes it. English and German, whatever the case: `INT.`, `EXT.`, `INT./EXT.`, `I/E`, `EST.`, `INNEN`, `AUSSEN`, `INNEN/AUSSEN`, `I/A`; pieces apart by `-`, `–` or `—`, or a comma before the time; the German order too (`KÜCHE – INNEN/TAG`). The time is the last piece, if it is a word for one: DAWN, MORNING, DAY, AFTERNOON, EVENING, DUSK, NIGHT, CONTINUOUS, LATER, SAME and their like, TAG, NACHT, MORGEN, ABEND, ABENDDÄMMERUNG, SPÄTER and theirs. Every other piece is the place (`HOUSE - KITCHEN`). What it cannot read is left empty.

### Saving, the lock, watching

As a [board](board.md): one window edits at a time and holds the lock, the others watch, at once in a project set to realtime (a long script once a second). It saves by itself 1.2 s after the last key, and at least every 8 s while one goes on typing. Ctrl + S saves at once. None of that makes a version.

A browser tab closed right after a key sends the last words on its way out. A request that outlives its page carries at most 64 KiB (about 15 pages); a longer script's text, or one written after a pause in which the lock may have run out (#775), stays in this browser and is saved when the script is opened here again, unless it was changed since, which a toast says (`script/rescue.ts`).

The text is read with the script alone: a project's list of files leaves it out.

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

Kept in the table `checkpoints` ([data model](../data-model.md), [API](../api.md#checkpoints-checkpointsts)). Only a checkpoint can be [broken down](#the-breakdown).

## Tagging (`packages/model/src/scriptTags.ts`, `script/Tags.tsx`)

A **tag** says that words of the text are a prop, a vehicle, an extra. A place in a heading is a set and a cue a character by itself; everything else is tagged, a character that is only mentioned too.

- **Select words**: ten buttons stand over them, one per category; or Alt + Shift + 1 to 0, which also tags the word at the caret ([shortcuts](../shortcuts.md)). Spaces, marks and a possessive s at the edges are left out. Action, dialogue, parentheticals and shots can be tagged, within one paragraph.
- **On the page** a tag has its category's ground and underline (dotted where two share a colour). It is drawn over the text and is no part of it (`markTags`, the CSS highlight API).
- **A click on a tag**, or Alt + T with the caret in it, opens its card: what it stands for, another category, a file to link it to by hand (then the words do not matter), "Tag 4 more places" for the same words elsewhere, and Remove the tag. A change goes to every tag on the same words unless the tick is taken away.
- **One over another** is not possible: a new tag takes the place of those it touches. Two side by side stay two.
- Tagging is a step of the undo history and part of a checkpoint. New text is never tagged by itself; the card offers the places that came.
- **A character in the action** that has no tag is offered one: a known name (of a cue, a tag, a character's file), as a whole word with a capital, has a thin dashed line, and a click on it, or Alt + T, opens a card with Tag it and Tag all of its places. In Elements a character has a button with the number of such places, which tags them all. One undo takes it back (`mentionsOf`, `packages/model/src/scriptNames.ts`).

**Elements**, a panel at the left, lists what the script names by category, with how often: a click goes from place to place, a dashed icon means there is no file yet, a folder shows the file.

## The breakdown

Writing never changes the project, and a breakdown never changes the text. The loop:

1. **Write**, tag, and **set a checkpoint**.
2. **Break down** a checkpoint: the button beside the newest, in the menu of any, or while looking at one.
3. **Review** what it would change. Nothing has happened yet.
4. **Apply.** All of it is done, or nothing.
5. Go on writing. The next breakdown shows only what changed since.

### What is compared (`packages/model/src/breakdownReview.ts`, pure, with tests)

The checkpoint's scenes (by their heading's id) and names (by type and words) against **what the last breakdown settled**, the text it was made from, and the project as it is now. For each property the script owns on a scene, the script's value and the file's are remembered as they were when last settled, so three sides can be told apart:

| The script | The file | Is |
| --- | --- | --- |
| Changed | As it was | A change |
| As it was | Changed by hand | A conflict, "changed in the project only" |
| Changed | Changed by hand | A conflict, "both changed" |
| Says what the file has | | Nothing |
| Never said anything | Filled in by hand | Nothing |

**The script owns** Scene number, INT/EXT, Time of day, Plays in, Synopsis, Script and what it put into a scene's lists (characters, props …). In the lists only its own entries come and go: what a person added stays, what a person took out is not put back. **It does not own** other properties, and the name of a file once a person gave it another. A conflict that was settled is not asked again until one side changes again.

### The proposals

| Case | Default | Instead |
| --- | --- | --- |
| A new scene | A new file, named as its heading, with everything the script says | Link to a scene file, not now |
| A scene file of the same name, of no other script | Linked; what differs on it is a conflict | New file, another file, not now |
| A scene changed (heading, synopsis, who and what is in it) | Changed, and renamed while it has the name of its old heading | Not now |
| Scenes that count differently | All renumbered, in one row | Not now. With [locked numbers](#locking-the-scene-numbers) there is nothing to do |
| A conflict | Keep the project's | Take the script's, not now |
| A scene cut from the script | Its file to the recycle bin; **if shots name it**, kept and marked **Omitted** | The other one, not now |
| A cut scene that is back (a roll back) | Restored, or no longer omitted | New file, not now |
| A place, character or tag with a file of that name | Linked | New file, another file, the same as another name, not now |
| One without | A new file | Link to a file, the same as another name, not now |
| One nearly like a file or a name before it ("HALL", "MAIN HALL") | A new file, with a button "The same as “MAIN HALL”?" | As above |
| A new name where another one stood that the script has no more | A character, or a similar name: the file is renamed; if a person renamed it, linked and left so. Else a new file | Rename, new file, link, not now |
| A character or a tag the script names no more | Its file stays, and leaves the scenes' lists | To the recycle bin, not now |
| A set no heading names any more | Nothing, no row | |
| A file a person deleted | Not made again | Restore, new file, link |

- What is **merged** ("the same as") or linked is remembered by its words, for later breakdowns too. A known name can be given another file under Everything.
- **Not now** is asked again next time, and is skipped by default then.
- A scene that was split, or whose text is in another one now, says so.

### The review (`script/Review.tsx`, `reviewText.ts`)

It takes the text's place in the script's window: the rows at the left, the checkpoint's text at the right. Rows are grouped by Scenes, Sets, Characters and each category; each says what will happen with what is chosen. A click shows the place in the text. Shown are Changes, Conflicts or Everything; a group folds and has Skip all; the line above says what Apply does. A change of the project meanwhile is compared at once, the choices stay. In a narrow window the text keeps 300 px and each row's choice stands below it.

### Applying (`apps/worker/src/breakdowns.ts`)

One request with the reviewed plan, done in one D1 batch: **all of it or nothing**. The server checks the plan against the project as it is now; what changed since the review is named ("“BEN” was renamed meanwhile"), nothing is applied, and the review compares again. So no half-done state exists that would need a repair. Sent twice (its answer was lost) it is done once. It needs no edit lock, since the text is not touched.

New files go into their types' [default folders](files.md#default-folders): Breakdown › Scenes, Characters, Props and so on, a set into Sets. They can be moved anywhere.

**Undo**, in the line after applying and in the checkpoint's menu while it is the last one broken down: what was made goes to the recycle bin, what was binned comes back, names and values are as before. What a person changed since stays, and so does **what is in use by now**: a file it made that another one points at (a scene a shot names, a prop on a board), with what that one names in turn (its set, its characters). The next breakdown finds those by their names, in the folder they lie in. The breakdown before it is the last again.

### What is remembered, and where

In the table `breakdowns` ([data model](../data-model.md)), beside the script and not in its text: the file of each scene and name, what was settled, what was skipped. So editing, undo and a **roll back** leave it alone: after rolling back to an older checkpoint, breaking that one down shows the way back from the last breakdown. A copy of a script starts without any. The checkpoint broken down last cannot be deleted, since the next is compared with it.

### What the script is linked to

- **The scenes' list** shows after the first breakdown where each scene stands: broken down (a tick), changed since (a pencil: a breakdown would read something else, other words of dialogue do not count), without a scene file (a star: new, or the file was deleted). Its menu shows the scene in Files, makes a new shot of it and opens the set.
- **On the page**, with the caret in a heading, the scene's file and its set stand above it. A tag's card names its file.

### Renaming a character

A character's file renamed in Files offers to rename its cues too: those a breakdown linked to the file, whatever they say, and those written as the file was called, in every script of the project. What stands in brackets (V.O.) stays; words of the action are left alone. The change is one step of the script's undo where a window writes it, else it is saved under the script's lock; the toast's Undo takes it back either way, but for cues changed since. (`cueRenames`, `packages/model/src/scriptNames.ts`; `script/cues.ts`)

### Locking the scene numbers

Format › Lock the scene numbers, also offered after a breakdown, writes each counted number into its heading: a scene put between 12 and 13 is then 12A, and no other changes. The entry is ticked while every scene has its number fixed; choosing it then counts them again.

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

Scene, Character, Extra, Prop, Vehicle, Costume, Make-up, Animal, Sound, Special effect, Set dressing (`packages/model/src/breakdown.ts`). Each is a file with [properties](properties.md) and a [content](files.md#content) (#774): links to photos, sketches, boards and other files, in folders where that helps. Opening one (a double click in Files, Open in the script's Elements) shows its window, app "Breakdown" (`ShotApp.tsx`, not in the launcher): the content in the middle, as rows or cards, Properties beside it with a scene's shots, needs and cast. They have no thumbnail of their own. On the phone it is a page with its name, its [content](shots.md#on-the-phone-and-tablet-appsmobilesrcappsstartscreentsx-placeformtsx-srcplaces) and its properties. They are made with New, named by patterns, listed (Files, Breakdown), searched, filtered, put in lanes, and placed on boards, where they stand by their icon. Sets are not among them: a set exists already and comes from the headings' places.

The app brings the properties a breakdown fills, as [properties of its own](properties.md#the-apps-own-properties):

| On | Property | Is |
| --- | --- | --- |
| Scene | Scene number | Text |
| | INT/EXT | INT, EXT, INT/EXT |
| | Time of day | Dawn, Morning, Day, Afternoon, Evening, Dusk, Night, Continuous, Later, Same time |
| | Plays in | A set |
| | Synopsis | Text |
| | Script | The script it comes from |
| | Omitted | Yes: cut from the script and kept |
| | Characters, Extras, Props, Vehicles, Costumes, Make-up, Animals, Sounds, Special effects, Set dressing | Files of that type, several |
| Shot | Scene | A scene, set by hand |

**New shot**, in the menu of a scene in Files, under **Shots** in its properties and in the script's list of scenes, makes a shot with its Scene set and opens it (`newShotIn`). Scenes are called by number and name, and stand by number ([shown as](properties.md#shown-as)); a shot plays in its scene's set ([shots](shots.md#the-files-packagesmodelsrcshotts-typests)).

**Belongs to**: a shot belongs to its scene, a scene to its set, and what a scene names (a prop, a character) to that scene ([filters](properties.md#filters-packagesmodelsrcfiltersts)).

Who plays a character is set on its file ("Played by") or on the person: [Team](team.md#who-is-needed).
