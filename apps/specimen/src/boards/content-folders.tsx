// Phase 5 of the round #756, to decide on (#774): folders in the content of a file, and folders as areas on a board.
// Decided: such a folder is a real folder that belongs to its file and only structures the content: what is put into
// it is linked and stays where it lies in Files. The parts are in `content-folders/`. Nothing in the Studio, the
// phone, the model or the Worker changes here.
import { defineBoard } from "../board";
import { areas, dragIn, elsewhere, EmptyAreas, fileOut, fileUp, folderOther, folderOut, naming, nested, newFolder, pasted, placedProps, ToFiles, viewer } from "./content-folders/Board";
import { listAlone, propWindow, today } from "./content-folders/Content";
import { TREE } from "./content-folders/data";
import { files, Panel, Shortcuts, UsedIn } from "./content-folders/Files";
import { themed } from "./content-folders/kit";
import { Defaults, Glyph, Labels, Menus, Questions } from "./content-folders/Notes";
import { phone, Tablet } from "./content-folders/Phone";

const WIN = { w: 1000, h: 700 }, DESK = { w: 1280, h: 800 }, PANEL = { w: 400, h: 620 }, LIST = { w: 560, h: 420 };

export default defineBoard({
  name: "Folders in a file's content",
  issue: 774,
  rows: [
    {
      heading: "1 · A prop's window and its content",
      note: <>
        <p><strong>Decided:</strong> a folder in a content is a real folder that <strong>belongs to the file</strong>, and it only structures the content: a file put into it is <strong>linked</strong> and stays where it lies in Files. Props, the other types of a breakdown, scenes and people have a content, besides shots, sets and locations.</p>
        <p><strong>Default, open to a veto:</strong> rows are a tree that folds. The frame “folders” works: drag a row between others or onto a folder (the label says what a drop does; Ctrl adds the file to a second folder), Alt with ↑ ↓ moves it among its neighbours, a right click has the menu, “New folder” is named in place, F2 renames, Del removes. “Lantern, front” is in two folders, “Light” is empty.</p>
        <p><strong>Would be a setting:</strong> View › Content as Rows or Cards (exists for a shot's content).</p>
      </>,
      frames: [
        { id: "today", title: "Today: one flat list", size: WIN, Component: today },
        { id: "folders", title: "With folders, two deep", size: WIN, Component: propWindow({ sel: "shapes" }) },
        { id: "folded", title: "Folded", size: LIST, Component: listAlone({ start: TREE, folded: ["brain", "final"] }) },
        { id: "new-folder", title: "New folder, named in place", size: LIST, Component: listAlone({ start: [{ id: "new0", folder: "New folder", kids: [] }, ...TREE], folded: ["shapes", "final"], sel: "new0", naming: "new0" }) },
        { id: "cards", title: "As cards", size: WIN, Component: propWindow({ view: "cards" }) },
        { id: "folders-set", title: "With folders · Set", size: WIN, Component: themed(propWindow({ sel: "front-b" }), "dark") },
      ],
    },
    {
      heading: "2 · Where these folders are in Files",
      note: <>
        <p><strong>Default:</strong> not in the project's folder tree, since they lie in no folder of the project. One reaches them <strong>through the file</strong>: its window, its Properties in Files (“Content”, to look through), the docked Files panel's ready-made filter “In this prop” (the content by its folders; switch it off in the frame), and “Used in” on a file that is linked in one.</p>
        <p><strong>Would be a setting:</strong> Settings › Files, “Content folders in the folder tree”: a file with folders stands in the tree under its own folder, with its folders below it.</p>
      </>,
      frames: [
        { id: "files", title: "Files: the prop selected", size: DESK, Component: files() },
        { id: "files-panel", title: "The docked Files panel: In this prop", size: PANEL, Component: Panel },
        { id: "used-in", title: "A linked photo: Used in", size: { w: 360, h: 420 }, Component: UsedIn },
        { id: "files-tree", title: "The setting: content folders in the tree", size: DESK, Component: files({ tree: true }) },
      ],
    },
    {
      heading: "3 · The example on a board, step by step",
      note: <>
        <p>After a breakdown: a new board, every prop dragged in from the Files panel, all selected. <strong>Make areas of them</strong> puts an area in each one's place, in rows, each standing for its prop's content. Inside a prop's area <strong>New folder</strong> makes a folder as an area; a picture copied on a web page and pasted over it is linked there at once.</p>
        <p><strong>Default:</strong> the pasted picture becomes a photo in Photos, linked into the folder (today a content refuses it). <strong>Would be a setting:</strong> where it lies; the switch in the frame “pasted” shows the three ways.</p>
        <p>An area for a folder inside another folder's area is a folder in it. On another board, or anywhere outside its file's area, it is still that folder and its title names the file.</p>
      </>,
      frames: [
        { id: "props", title: "1 · All props placed and selected", size: DESK, Component: placedProps },
        { id: "areas", title: "2 · Make areas of them", size: DESK, Component: areas },
        { id: "area-menu", title: "3 · In a prop's area: New folder", size: DESK, Component: newFolder },
        { id: "folder-area", title: "4 · The folder, named in place", size: DESK, Component: naming },
        { id: "pasted", title: "5 · A picture pasted into it", size: DESK, Component: pasted },
        { id: "drag-in", title: "6 · A photo dragged in from Files", size: DESK, Component: dragIn },
        { id: "nested", title: "7 · Folders in folders", size: DESK, Component: nested },
        { id: "elsewhere", title: "8 · The folder on another board", size: DESK, Component: elsewhere },
        { id: "nested-set", title: "7 · Folders in folders · Set", size: DESK, Component: themed(nested, "dark") },
      ],
    },
    {
      heading: "4 · Dragging things out",
      note: <>
        <p><strong>A file out of a folder's area:</strong> the link is removed, the file stays where it lies in Files. Let go in the prop's area but in no folder, it stays in the content without a folder.</p>
        <p><strong>A folder's area out of the prop's area:</strong> nothing changes in the files; it is still the prop's folder, and the title says so. Let go in another prop's area, the folder is that prop's.</p>
        <p><strong>A folder dragged onto the project in Files</strong> (question 1): recommended is a folder of one's own with a shortcut to each file, so nothing moves. Add <code>?tofiles=refuse</code> to the link for “Not here”.</p>
      </>,
      frames: [
        { id: "file-out", title: "A file dragged out onto the board", size: DESK, Component: fileOut },
        { id: "file-up", title: "A file dragged out of the folder, still in the prop", size: DESK, Component: fileUp },
        { id: "folder-out", title: "A folder's area dragged out", size: DESK, Component: folderOut },
        { id: "folder-other", title: "A folder's area into another prop", size: DESK, Component: folderOther },
        { id: "to-files", title: "A folder over the project in Files", size: { w: 420, h: 300 }, Component: ToFiles },
        { id: "to-files-result", title: "What it leaves in Files", size: WIN, Component: Shortcuts },
      ],
    },
    {
      heading: "5 · The phone and the tablet",
      note: <p><strong>Default (question 2):</strong> a prop's page lists its content, folders fold in place (tap one), and the plus on a folder adds a photo, a file of the project or a folder into it. Another order and moving between folders stay in the Studio.</p>,
      frames: [
        { id: "phone", title: "A prop's page", size: "phone", device: true, Component: phone({ folded: ["final"] }) },
        { id: "phone-add", title: "A photo into a folder", size: "phone", device: true, Component: phone({ sheet: "brain", folded: ["shapes", "final"] }) },
        { id: "phone-viewer", title: "Who can only look", size: "phone", device: true, Component: phone({ readOnly: true, folded: ["shapes"] }) },
        { id: "tablet", title: "The tablet", size: "tablet", device: true, Component: Tablet },
      ],
    },
    {
      heading: "6 · Labels, menus, empty states, a viewer",
      frames: [
        { id: "labels", title: "What a drop says", size: { w: 1100, h: 900 }, Component: Labels },
        { id: "menus", title: "The menus", size: { w: 1100, h: 760 }, Component: Menus },
        { id: "empty", title: "A prop without content", size: { w: 760, h: 520 }, Component: propWindow({ start: [] }) },
        { id: "empty-areas", title: "An empty folder, and one that is gone", size: { w: 610, h: 350 }, Component: EmptyAreas },
        { id: "viewer", title: "A viewer: the window", size: WIN, Component: propWindow({ readOnly: true }) },
        { id: "viewer-board", title: "A viewer: the board", size: DESK, Component: viewer },
      ],
    },
    {
      heading: "7 · The icon, defaults, open questions",
      note: <p>What was set without asking, each with the setting that changes it, and the three questions a setting cannot answer. The switch in “glyph” redraws every frame of the board.</p>,
      frames: [
        { id: "glyph", title: "The icon of a content folder", size: { w: 1200, h: 620 }, Component: Glyph },
        { id: "defaults", title: "Defaults and settings", size: { w: 1400, h: 1000 }, Component: Defaults },
        { id: "questions", title: "Open questions", size: { w: 1400, h: 700 }, Component: Questions },
      ],
    },
  ],
});
