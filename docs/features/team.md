# Team

The people of a production (#743): crew, cast and extras, how to reach them, and who plays whom. In one sentence: **every person is a file of a project**, and everything said about them is a property like any other. The rules are `packages/model/src/people.ts`, the same for the Worker and both clients.

## A person

A file of the type `person` ("Person", "People"), **in a project only**: there is no address book, and none at Home. New ones start in the default folder **Team**. It has properties, a content list (photos and other files; **the first photo is the portrait**, as a shot's first picture is its cover) and, at most, the account it is linked to.

- **Crew, cast or extra is a property**, not a type, so somebody can change from one to the other and a project can name its groups differently.
- **Contact details are seen by everyone who can open the project**, viewers too.
- **Somebody who works on another project too** is copied there: [Copy to a project](files.md#at-home). The pictures in their content go along, and their values as far as the other project has the same properties; the starters it lacks are made there. Plays, the account, files that are no pictures, and values of a property the other project does not have stay behind; the dialog names the properties and the account before the copy is made.

## The starter properties

A project starts without any (as for [every property](properties.md)); the Team app offers them together (`TEAM_STARTERS`), and afterwards they are edited, renamed and deleted like one's own.

| Property | Field type | On |
| --- | --- | --- |
| Group | Single choice: Crew, Cast, Extra | Person |
| Department | Single choice, depends on Group | Person |
| Position | Single choice, depends on Department | Person |
| Phone, Agency's phone | [Phone](properties.md#phone-e-mail-and-periods) | Person |
| E-mail | [E-mail](properties.md#phone-e-mail-and-periods) | Person |
| Agency | Text | Person |
| Plays | Reference to characters, several | Person |
| Not available | [Periods](properties.md#phone-e-mail-and-periods) | Person, Location |
| Head count | Number | Extra (of the breakdown) |
| People | Reference to people, several | Extra (of the breakdown) |

- **The job list** (`JOBS`): 17 departments with 79 positions. The cast and the extras are departments of their own group, so Group → Department → Position is one chain: changing one clears what no longer fits below it, down to the end.
- **They are found by where they came from**, not by their name: a definition made from a starter carries its key (`starter`). The Team app, "Played by" and the crew list go on working after a rename. One that was deleted, or became another field type, is simply not there, and offered again.
- "Not available" is one property: added for locations where people have it already, it is put on locations too.

**Nothing plans with "Not available".** It is entered, shown, sorted and filtered, and that is all: no check, no warning, nothing in a shot list reads it. Planning against it is a production calendar, and a later step.

## Who is needed

`teamOf` reads it from the people's **Plays** and the breakdown's lists; nothing is stored a second time.

- **Played by**: the people whose Plays names a character. Several are possible (a child and a grown-up, a double).
- **A scene** needs the characters and extras it names, **a shot** those of its scene, unless a property of the shot's own that refers to characters (or extras) has a value: then those count. **A shot list** needs those of its shots, without the ones skipped that day.
- **The crew of a day** is everyone of the group Crew, or, where the project has a property on shot lists that refers to people, those it names.
- **An extra** keeps its head count and may name people; those not named are only counted.

## The account

A person may be linked to an account that reaches the project (`account` in the file's body, [data model](../data-model.md)). The link says that the two are the same human and **grants nothing**: who may open the project is set in Settings › Members. It stays when the account loses its access.

In the Studio it is the section **Account** of a person's Properties (`team/Account.tsx`): an account with the person's own e-mail address is offered, with one click to link them, and never linked by itself; any other member of the project can be picked. An account that is somebody else's already is not offered; where none is left, the section says so. The phone does not show it.

## In the Studio: the Team app (`apps/studio/src/apps/TeamApp.tsx`)

- **The list** has everyone, grouped by **Department** in the job list's order (the cast and the extras last), with position, phone, e-mail, the roles and how many periods of "Not available" there are. It is a [start screen](desktop.md) on the file browser: search, filters, columns, sorting, grouping, List, Cards (with the portrait and what somebody is) and **Lanes** (by department until another property is picked; empty ones left out; a drop sets the value).
- **Everyone · Crew · Cast · Extras** beside the search, with their numbers, are the options of Group; a new person gets the one that is shown.
- **A project without the properties** has a line above the list that adds all of them at once. Single ones that are missing are under "Add a property" at the end of a person's Properties; the same is there for a location ("Not available") and an extra of the breakdown.
- **Phone and e-mail are links** wherever a list shows them and have a button beside their field: the system's own app calls or writes.
- **A person's window** is their content, as cards or rows, with the Properties beside it and the Files panel to gather from. The first photo is marked as the portrait; "Use as the portrait" in a photo's menu moves it to the front.
- **Periods** read as lines with a small calendar; "Edit the periods" opens the rows. Settings › Properties says per property what its periods mean and whether they can have times.
- **Copy to a project…** in a person's menus says what goes along and what stays.

Where it shows (`team/Needs.tsx`):

- **A character's Properties** have "Played by": add somebody of the team, take somebody out, or type a name nobody has, which makes a person of the cast. It changes that person's Plays.
- **A scene's and a shot's Properties** have "Cast": each character with who plays it ("nobody yet"), each extra with its head count and who is named.
- **A shot list** has the panel **People** (the cast with the shots they are needed for, "Not cast" where nobody plays a role; the extras; the crew, folded) and the column **Cast**, a face per role. The column is there once somebody is cast, in place of the shots' first property; the header row's menu and View › Columns show and hide it. The status bar counts both.

## The crew list

**File › Print the crew list…** in the Team app (also the button "Crew list", and a person's File menu) shows the list as it prints, page by page, and hands it to the browser's print dialog, which also saves a PDF (`team/CrewList.tsx`; what stands on it and where its pages break: `packages/model/src/crewList.ts`, tested). It is a view, not a file.

- **The crew** by department in the job list's order (or by name) with position, name, phone and e-mail; **the cast** on a page of its own with role, name, contact, the agency and its phone; **the extras** under it if they are asked for. The project, the title and the day stand on top of every page, its number and "Confidential: for the team of this production only." below. A department stays whole where a page can hold it, and one or two people alone on the last page get the department before them along. Paper is white in both themes.
- **Options**: which groups, which columns, portraits, the title, A4 or Letter, the order. They are kept for the project, in the body of its settings page "General" (`crewList`), so everybody prints the same list; who may only look at the project changes them for the moment.
- Who is in no group is on no list; the dialog says how many that are.

## On the phone and the tablet: the Team tab (`apps/mobile/src/apps/Team.tsx`, `src/team/`)

A tab a device can be given (Settings › Tabs on the device, or Devices in the Studio); a new device does not have it. It works in a project only.

- **A contact list** by department with the portrait, what somebody is, and a **call button in every row**. The filter of the groups stands above it, a search looks through names and every value. The plus makes a person, in the group that is shown, and opens the form.
- **A person**: the portrait, the position, **Call** and **E-mail**, then what is filled in, in its sections; "Show … more, not set" adds the rest. A tap on a number opens the dialler with it, on an address the mail app: nothing is called or sent by itself. A device without such an app says so.
- **The pencil** opens the touch form that shots, sets and locations have too: the name, the photos (the first one is the portrait) and the properties. Periods are entered in a sheet, with the phone's date and time pickers. Changing the group or the department clears what no longer fits below it at once, as the server does.
- **A tablet** shows the list and the person side by side.
- **Without a connection** all of it works: the list is the project's own copy, every change goes through the [outbox](offline.md).
- **A shot's sheet** in a [shot list](shot-list.md) names its characters with who plays them, and its extras.

The properties for people are added in the Studio; the crew list is printed there.
