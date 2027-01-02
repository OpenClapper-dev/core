// The board's pages of text (#774): what a drop says at every target, the menus, the icon of a content folder,
// every default with the setting that changes it, and the questions only the owner can answer.
import type { ComponentChildren } from "preact";
import { DragLabel, Menu, Segmented, type MenuItemData } from "@openclapper/design";
import { LANTERN, PROJECT, PROPS, file } from "./data";
import { ContentFolder, FileArt, LOOKS, Page, ProjectFolder, Rec, Veto, useLook, type Look } from "./kit";

type Says = string | null;
const all = (says: Says): [Says, Says, Says] => [says, says, says];
/** What is dragged, and for each place it can be over what a drop says: plain, with Ctrl, with Alt. null: “Not here”. */
const LABELS: [string, [string, Says, Says, Says][]][] = [
  ["A file of the content: a row or a card in the window", [
    ["A folder of the same content", "Move to Brainstorming", "Add to Brainstorming", "Add to Brainstorming"],
    ["Between two rows of its own folder", "Move here", null, null],
    ["Where it lies already", "Stays here", null, null],
    ["Between two rows of another folder", "Move to Shapes", "Add to Shapes", "Add to Shapes"],
    ["A folder that has it already", ...all(null)],
    ["A track or the stage of a progression (a shot)", ...all("Place on the stage")],
  ]],
  ["A file from Files, the Files panel or the desktop", [
    ["A folder of a content: its row, its heading, its area", ...all("Add to Brainstorming")],
    ["The content itself, or the file's area", ...all(`Add to ${LANTERN.name}`)],
    ["A content that does not take its type (a board over a shot)", ...all(null)],
    ["A folder or a content that has it already", ...all(null)],
  ]],
  ["A folder of a content", [
    ["Another folder of the same content", ...all("Move to Final design")],
    ["Itself, or a folder inside it", ...all(null)],
    ["The content of another file: its window or its area", `Move to ${PROPS[1].name}`, `Copy to ${PROPS[1].name}`, null],
    ["A board", ...all("Place on the board")],
    ["The project, a folder of it or the desktop, in Files", ...all(`Make a folder of shortcuts in ${PROJECT}`)],
    ["The recycle bin, the taskbar", ...all(null)],
  ]],
];
/** Every drop target of the feature with its sentence, for the keys as they are. */
export function Labels() {
  return (
    <Page>
      <h3>What a drop says</h3>
      <p>Under what follows the pointer hangs the sentence of the place it is over. <strong>Plain moves inside one content, Ctrl adds the file to a second folder</strong>; from outside every key adds, since a content only links. A place that can do one thing says that with any key.</p>
      <table className="cf-labels">
        <thead><tr><th>Over</th><th>Plain</th><th>Ctrl</th><th>Alt</th></tr></thead>
        {LABELS.map(([what, list]) => <tbody key={what}><tr className="cf-labels__what"><th colSpan={4}>{what}</th></tr>{list.map(([over, plain, ctrl, alt]) => <tr key={over}><td>{over}</td><td><DragLabel says={plain} /></td><td><DragLabel says={ctrl} /></td><td><DragLabel says={alt} /></td></tr>)}</tbody>)}
      </table>
      <p><strong>On a board there is no label</strong>, as for everything that moves on a drawing surface: the file or the area itself shows where it goes, the area that takes it lights up, and the toast after the drop says what changed, with Undo. A file dragged in from the Files panel has its card and label as everywhere.</p>
    </Page>
  );
}

const line: MenuItemData = { separator: true };
const MENUS: [string, MenuItemData[]][] = [
  ["A folder in the content", [{ id: "a", label: "New folder inside", icon: "folder-plus" }, { id: "b", label: "Add files to it", icon: "plus" }, line, { id: "c", label: "Rename", icon: "edit", kbd: "F2" }, { id: "d", label: "Move to", icon: "arrow-right", items: [] }, { id: "e", label: "Make a folder of shortcuts in Files", icon: "shortcut" }, line, { id: "f", label: "Delete", icon: "trash", danger: true, kbd: "Del" }]],
  ["A file in the content", [{ id: "a", label: "Open", icon: "external" }, { id: "b", label: "Show in Files", icon: "folder-open" }, line, { id: "c", label: "Move to", icon: "arrow-right", items: [] }, { id: "d", label: "Also add to", icon: "plus", items: [] }, line, { id: "e", label: "Remove", icon: "close", kbd: "Del" }]],
  ["The empty part of the content", [{ id: "a", label: "New folder", icon: "folder-plus" }, { id: "b", label: "Add files", icon: "plus" }, line, { id: "c", label: "Fold all", icon: "collapse" }, { id: "d", label: "Unfold all", icon: "expand" }]],
  ["A file's or a folder's area on a board", [{ id: "a", label: "New folder", icon: "folder-plus" }, { id: "b", label: "Place what is not placed", icon: "plus" }, line, { id: "c", label: "Open", icon: "external" }, { id: "d", label: "Show in Files", icon: "folder-open" }, line, { id: "e", label: "Remove from the board", icon: "close" }]],
  ["Several placed files with a content", [{ id: "a", label: "Make areas of them", icon: "window" }, line, { id: "b", label: "Group", icon: "group" }, { id: "c", label: "Duplicate", icon: "copy" }, { id: "d", label: "Lock", icon: "lock" }, line, { id: "e", label: "Remove from the board", icon: "close" }]],
  ["Somebody who can only look", [{ id: "a", label: "Open", icon: "external" }, { id: "b", label: "Show in Files", icon: "folder-open" }, { id: "c", label: "Go to the next place", icon: "arrow-right", kbd: "N" }]],
];
/** The context menus, each as it opens. */
export function Menus() {
  return (
    <Page>
      <h3>The menus</h3>
      <p><strong>Delete</strong> is for the folder, which then is gone (its files stay in Files); <strong>Remove</strong> for a file, which leaves this place and still exists. “Remove from the board” takes an area off the board and changes nothing in the files.</p>
      <div className="cf-menus">{MENUS.map(([title, items]) => <section key={title}><h4>{title}</h4><Menu items={items} /></section>)}</div>
    </Page>
  );
}

const Sizes = ({ look }: { look: Look }) => (
  <div className="cf-sizes">
    <span>{[16, 20, 24, 32, 48].map((s) => <ContentFolder key={s} size={s} look={look} />)}</span>
    <span className="cf-name"><ContentFolder size={24} look={look} />Brainstorming</span>
    <span className="cf-name"><FileArt f={file("p1")} />Pasted image 1</span>
  </div>
);
const SAYS: Record<Look, string> = {
  owner: "It is the file's own, so it has the file's colour: a prop's folder has the Script app's, a shot's the Shot app's. Plain, since a glyph on a folder means a fixed one. Its area on a board has the colour of the file's area around it.",
  blue: "A folder is a folder. In a content it cannot be mistaken for one of the project's, since those never stand there; with the setting that lists content folders in the tree of Files, the two look alike.",
};
/** How a content folder is told from a folder of the project. */
export function Glyph() {
  const { value, pick } = useLook();
  return (
    <Page>
      <h3>The icon of a folder in a content</h3>
      <p>The project's folders today: <strong>one's own</strong> is plain blue, a <strong>default folder</strong> has its type's colour and glyph. A content folder belongs to one file and lies in no folder of the project.</p>
      <div className="cf-sizes"><span className="cf-name"><ProjectFolder size={24} />Art department<span className="cf-quiet">one's own</span></span><span className="cf-name"><ProjectFolder fixed="prop" size={24} />Props<span className="cf-quiet">a default folder</span></span><span className="cf-name"><ProjectFolder fixed="photo" size={24} />Photos<span className="cf-quiet">a default folder</span></span></div>
      <p className="cf-switchline"><span>The board draws with</span><Segmented label="The icon the board draws with" value={value} onChange={pick} options={(Object.keys(LOOKS) as Look[]).map((k) => ({ value: k, label: LOOKS[k] }))} /></p>
      <div className="cf-variants">
        {(Object.keys(LOOKS) as Look[]).map((k) => (
          <section key={k} className={k === "owner" ? "cf-variant is-pick" : "cf-variant"}>
            <h4>{LOOKS[k]}{k === "owner" && <Rec />}</h4>
            <p>{SAYS[k]}</p>
            <div className="cf-swatch" data-theme="light"><Sizes look={k} /></div>
            <div className="cf-swatch" data-theme="dark"><Sizes look={k} /></div>
          </section>
        ))}
      </div>
    </Page>
  );
}

const DEFAULTS: [string, ComponentChildren, ComponentChildren][] = [
  ["What it is", <>A folder that <strong>belongs to its file</strong>, as a progression belongs to its shot: in no folder of the project, copied, binned and restored with the file. It holds <strong>links</strong> in an order, and folders. Nothing is moved into it.</>, "None: decided."],
  ["Which files have a content", <>Shots, sets, locations and people as today; new: <strong>scenes and the ten types of a breakdown</strong>. A shot's takes photos and sketches as before, the others any file one makes or imports.</>, "None: decided."],
  ["In the window", <>Rows are a tree that folds; cards stand under their folder's heading. What is folded is remembered per person and file. A new folder is named in place.</>, "View › Content as: Rows · Cards (exists)."],
  ["How deep", <>8 folders, as in Files.</>, "None."],
  ["Names", <>Free text, need not be unique, as in Files.</>, "None."],
  ["One file in several folders", <>Allowed, once per folder; its row says “2 places”. Inside one content a plain drag moves, Ctrl adds it to a second folder.</>, "None."],
  ["In Files", <>Not in the folder tree and not found by the search: they lie in no folder of the project. Reached through the file: its window, its Properties (Content), the Files panel's filter “In this prop”, and “Used in” on a linked file.</>, <>Settings › Files: “Content folders in the folder tree” (off).</>],
  ["Make areas of them", <>For any selection of placed files that have a content. The areas stand in rows, in the order the files stood, each for its file's <strong>content</strong> (On drop offers the rest). One step of Undo.</>, "None."],
  ["A folder as an area", <>“New folder” in the menu of a file's or a folder's area makes one inside and names it in place. An area for a folder inside another one's area is a folder in it. Anywhere else on a board, or on another board, it is still that folder and its title names the file. An area drawn with F stays a section until “On drop” says otherwise.</>, <>The board's View menu: “An area drawn in a content's area is a folder of it” (off).</>],
  ["A pasted picture", <>Pasted with the pointer over a file's or a folder's area, it becomes a <strong>photo in Photos</strong>, linked there. The toast says where it is, with Show in Files. Outside such an area it is a picture of the board, as today.</>, <>Settings › Files: “A picture pasted into a content lies in: Photos · Photos › Pasted · The file itself” (the switch in the frame “pasted”).</>],
  ["Dragged out of a folder's area", <>The link is removed, the file stays where it lies in Files. Let go in the file's area but in no folder, it is in the content without a folder. Each with Undo.</>, "None."],
  ["A folder's area moved", <>Out of its file's area: nothing changes, the title then names the file. Into another folder's area of the same file: it is a folder in that one. Into another file's area: the folder is that file's, with its links.</>, "None."],
  ["Deleting a folder", <>It goes with the folders in it; the files stay in Files. No question first, since nothing is lost: Undo in the toast.</>, "None."],
  ["A shot's progressions", <>They read the whole content, folders included. A progression itself stays at the top of the content, so the thumbnail's rule and the shot's lock are as they are.</>, "None."],
  ["Collections", <>Stay as they are: a collection is where photos lie, a content folder sorts links. A collection added to a content goes in as its photos, as today.</>, <>Settings › Files: “A collection added to a content: as its photos · as a folder with its name”.</>],
  ["A copy of the file", <>Has the same folders with the same links; the linked files are not copied, as with a content today.</>, "None."],
  ["The recycle bin", <>The folders go there with their file and come back with it. The linked files stay. A linked file that is deleted shows as missing in its folder, as in a content today.</>, "None."],
  ["Who can only look", <>Reads, folds, opens, Show in Files. No New folder, no dragging, nothing in the menus that changes something.</>, "None."],
  ["The phone and the tablet", <>The content as a list that folds in place; the plus on a folder adds a photo, a file or a folder into it. Another order and moving between folders are the Studio's (question 2).</>, "None."],
  ["A copied link to an image", <>Still not fetched; the toast says so.</>, "None."],
];
/** What was set without asking, each with the setting that would change it. */
export function Defaults() {
  return (
    <Page>
      <h3>Defaults and settings <Veto /></h3>
      <p>Everything here stands unless you say no. Where a project could want it otherwise, the setting is named; “None” means one way only.</p>
      <table><thead><tr><th>Topic</th><th>Default</th><th>Setting</th></tr></thead><tbody>{DEFAULTS.map(([topic, is, setting]) => <tr key={topic}><th>{topic}</th><td>{is}</td><td>{setting}</td></tr>)}</tbody></table>
    </Page>
  );
}

const QUESTIONS: { q: string; why: ComponentChildren; options: [string, ComponentChildren, boolean?][] }[] = [
  { q: "1 · A folder of a content is dragged onto the project in Files. What happens?", why: <>The issue said: it goes to the top of the project with everything in it. Since then it is decided that these folders move nothing. The frames “to-files” and “to-files-result” show A.</>, options: [
    ["A · A folder of shortcuts, and the content keeps its folder", <>A folder of one's own with the same name and the same folders in it, with a shortcut to each file. Nothing is moved, nothing leaves the prop.</>, true],
    ["B · A folder of shortcuts, and the folder leaves the content", <>As A, but the prop no longer has the folder: a real “move out”. The links in the prop are gone.</>],
    ["C · Not here", <>Files takes no content folder. “Make a folder of shortcuts in Files” in its menu can still do A.</>],
    ["D · A real folder, the files are moved into it", <>The issue's first idea. It pulls the photos out of Photos and the sketches out of Sketches.</>],
  ] },
  { q: "2 · How much of it on the phone and the tablet in this build?", why: <>The Studio gets all of it. The frames “phone”, “phone-add” and “tablet” show B.</>, options: [
    ["A · Read and fold only", <>Adding a photo goes to the top of the content, as today.</>],
    ["B · Read, fold, add into a folder, new folder", <>What one needs on a set or in a workshop: a photo taken straight into “Brainstorming”.</>, true],
    ["C · Everything: also another order and moving between folders", <>The touch form gets grips and “Move to…” for every item. The largest part of the phone's work.</>],
  ] },
  { q: "3 · Which icon has a folder of a content?", why: <>It cannot be a setting. The switch in the frame “glyph” redraws the whole board.</>, options: [
    ["A · The folder's shape, plain, in the colour of its file's type", <>Told from one's own folders (blue) by the colour and from default folders by having no glyph. Its area has the colour of the file's area.</>, true],
    ["B · The folders' blue, like one's own", <>One look for every folder that is not fixed. Where it stands says whose it is.</>],
  ] },
];
/** What a setting cannot answer. */
export function Questions() {
  return (
    <Page>
      <h3>Open questions</h3>
      <p>Three. Everything else is a default in the frame beside this one.</p>
      <div className="cf-questions">
        {QUESTIONS.map(({ q, why, options }) => (
          <section key={q}>
            <h4>{q}</h4>
            <p>{why}</p>
            <ul>{options.map(([name, says, rec]) => <li key={name} className={rec ? "is-pick" : undefined}><strong>{name}</strong>{rec && <Rec />}<br /><span>{says}</span></li>)}</ul>
          </section>
        ))}
      </div>
    </Page>
  );
}
