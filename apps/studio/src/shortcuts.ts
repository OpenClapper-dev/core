/**
 * Every keyboard shortcut of the Studio, in one place. Apps bind handlers to these
 * entries (`bind` in keys.ts) instead of writing key strings, so a key's meaning is visible here and
 * `shortcuts.test.ts` can assert that no key does two things where scopes are live together. The `?`
 * sheet, Settings › Shortcuts and docs/shortcuts.md are all rendered from this list.
 *
 * Keys use keys.ts names: `e.key` with modifier prefixes ("Mod+s", "Alt+ArrowUp", "Shift+N"). A
 * `chord: "g"` entry fires only right after G (G S, G T, …); every other plain letter is held back
 * then, so a page's own letter never swallows a section jump.
 */

export type ScopeId = "global" | "wm" | "taskbar" | "files" | "panel" | "desktop" | "bin" | "photo" | "framing" | "sketch" | "composition" | "board" | "script" | "start" | "tracks" | "shot" | "shotlist" | "properties" | "flows" | "tasks";

export interface Scope {
  label: string;
  /** Scopes that can be live at the same time as this one (global always is). */
  with: readonly ScopeId[];
}

/**
 * Modal scopes own the keys while they are open: the page's map is disabled (the draw and re-frame
 * editors on the timeline stage, the rig editor). They are therefore not listed in each other's `with`.
 */
export const SCOPES: Record<ScopeId, Scope> = {
  global: { label: "Everywhere", with: [] },
  wm: { label: "Windows (always live, like Everywhere)", with: [] },
  taskbar: { label: "Taskbar, and the lists of windows that open from it", with: [] },
  files: { label: "Files", with: [] },
  shotlist: { label: "Shot list", with: [] },
  panel: { label: "Files panel in a shot, set, location, timeline, sketch, composition, board or shot list (after a click in it)", with: [] },
  tasks: { label: "Task manager", with: [] },
  desktop: { label: "Desktop icons", with: [] },
  bin: { label: "Recycle bin", with: [] },
  photo: { label: "Photo", with: ["framing"] },
  framing: { label: "Photo · framing", with: ["photo"] },
  sketch: { label: "Sketch", with: [] },
  composition: { label: "Compositions and templates", with: [] },
  board: { label: "Board", with: [] },
  script: { label: "Script", with: [] },
  start: { label: "Start screens (an app opened without a file)", with: [] },
  tracks: { label: "Timeline and progression (play and the zoom also in the Master timeline)", with: ["shot"] },
  shot: { label: "The content of a file (a shot, a set, a location, a person, a scene, a prop …)", with: ["tracks"] },
  properties: { label: "Properties (Settings, as a graph)", with: [] },
  flows: { label: "Flows (extension)", with: [] },
};

export interface Shortcut {
  scope: ScopeId;
  /** The handler name a page binds (unique within its scope). */
  action: string;
  keys: readonly string[];
  label: string;
  /** Only right after G. */
  chord?: "g";
  /** How the keys read when listed, when the plain rendering would be noisy (1–9, arrows); written like a key ("Mod+Alt+1–9"). */
  display?: string;
  /** Handled by the element itself (grid, list box, text field) or a gesture: listed, never bound. */
  info?: true;
  /** The handler returns false when it does not apply, so another live entry may share the key. */
  pass?: true;
}

export const SHORTCUTS = [
  // ---- everywhere
  { scope: "global", action: "palette", keys: ["Mod+k"], label: "Search files, apps and windows" },
  { scope: "global", action: "sheet", keys: ["?"], label: "All shortcuts" },
  { scope: "global", action: "goFiles", keys: ["f"], chord: "g", label: "Open Files" },
  { scope: "global", action: "goMedia", keys: ["m"], chord: "g", label: "Open Photos (Files)" },
  { scope: "global", action: "goProject", keys: ["p"], chord: "g", label: "Open the project's settings" },
  { scope: "global", action: "goSettings", keys: [","], chord: "g", label: "Open Settings" },
  { scope: "global", action: "back", keys: ["Escape"], info: true, label: "Close or back out one level; cancel a drag" },
  { scope: "global", action: "openPicker", keys: ["Alt+ArrowDown"], info: true, label: "In a date or time field: open the calendar or the times" },
  { scope: "global", action: "reorder", keys: ["Alt+Arrows"], display: "Alt+← → ↑ ↓", info: true, label: "Move the focused item of a list one place (cards that wrap also a row up or down)" },
  { scope: "global", action: "rowMenu", keys: ["Shift+F10", "ContextMenu"], display: "Shift+F10", info: true, label: "The menu of the selected row, card or icon, as a right-click on it (the menu key too)" },

  // ---- Windows (the desktop shell)
  { scope: "wm", action: "next", keys: ["Mod+`", "Mod+Alt+PageDown"], label: "Next window" },
  { scope: "wm", action: "prev", keys: ["Mod+Alt+PageUp"], label: "Previous window" },
  { scope: "wm", action: "close", keys: ["Mod+Alt+w"], label: "Close the window" },
  { scope: "wm", action: "minimize", keys: ["Mod+Alt+ArrowDown"], label: "Minimise the window" },
  { scope: "wm", action: "maximize", keys: ["Mod+Alt+ArrowUp"], label: "Maximise or restore the window" },
  { scope: "wm", action: "snapLeft", keys: ["Mod+Alt+ArrowLeft"], label: "Snap the window to the left half" },
  { scope: "wm", action: "snapRight", keys: ["Mod+Alt+ArrowRight"], label: "Snap the window to the right half" },
  { scope: "wm", action: "desktop", keys: ["Mod+Alt+d"], label: "Show the desktop (again: bring the windows back)" },
  { scope: "wm", action: "menus", keys: ["Alt", "F10"], info: true, label: "To the window's menus, and back (Alt: pressed and let go alone); arrows, a letter, Enter and Esc from there" },
  // ---- Desktops (virtual desktops)
  { scope: "wm", action: "taskView", keys: ["Mod+Alt+v"], label: "Task view: every desktop and its windows" },
  { scope: "wm", action: "tasks", keys: ["Mod+Alt+t"], label: "Task manager: every window, to go to, move or close" },
  { scope: "wm", action: "deskNext", keys: ["Mod+Alt+Shift+ArrowRight"], label: "Next desktop" },
  { scope: "wm", action: "deskPrev", keys: ["Mod+Alt+Shift+ArrowLeft"], label: "Previous desktop" },
  { scope: "wm", action: "deskNew", keys: ["Mod+Alt+n"], label: "New desktop (and go there)" },
  { scope: "wm", action: "deskGo", keys: ["Mod+Alt+1", "Mod+Alt+2", "Mod+Alt+3", "Mod+Alt+4", "Mod+Alt+5", "Mod+Alt+6", "Mod+Alt+7", "Mod+Alt+8", "Mod+Alt+9"], display: "Mod+Alt+1–9", label: "Go to desktop 1–9" },
  { scope: "wm", action: "deskMove", keys: ["Mod+Alt+Shift+1", "Mod+Alt+Shift+2", "Mod+Alt+Shift+3", "Mod+Alt+Shift+4", "Mod+Alt+Shift+5", "Mod+Alt+Shift+6", "Mod+Alt+Shift+7", "Mod+Alt+Shift+8", "Mod+Alt+Shift+9"], display: "Mod+Alt+Shift+1–9", label: "Move the window to desktop 1–9" },

  // Taskbar: handled by the design system's Taskbar and its TaskList.
  { scope: "taskbar", action: "open", keys: ["ArrowUp", "ArrowDown"], info: true, label: "On “»” or an app's button: open the list (on a bar at the side ← →) · in the list: the window above or below" },
  { scope: "taskbar", action: "letter", keys: ["A letter"], info: true, label: "In the list: the next window whose name starts with it (several typed quickly count together)" },
  { scope: "taskbar", action: "go", keys: ["Enter"], info: true, label: "In the list: go to the window" },
  { scope: "taskbar", action: "close", keys: ["Delete", "Middle-click"], info: true, label: "In the list: close the window (the middle button also on a window's button)" },

  // ---- Files
  { scope: "files", action: "search", keys: ["/"], label: "Focus the search" },
  { scope: "files", action: "down", keys: ["j", "ArrowDown"], label: "Next file" },
  { scope: "files", action: "up", keys: ["k", "ArrowUp"], label: "Previous file" },
  { scope: "files", action: "open", keys: ["Enter"], label: "Open the file (a folder: go into it)" },
  { scope: "files", action: "parent", keys: ["Backspace", "Alt+ArrowUp"], label: "Up to the folder above (without folders: back from a collection)" },
  { scope: "files", action: "rename", keys: ["F2"], label: "Rename in place (or click the name of the selected file, after a pause)" },
  { scope: "files", action: "remove", keys: ["Delete"], label: "Move to the recycle bin" },
  { scope: "files", action: "newFolder", keys: ["Shift+N"], label: "New folder here" },
  { scope: "files", action: "all", keys: ["Mod+a"], label: "Select everything listed (Ctrl + click selects one more file, Shift + click a range)" },
  { scope: "files", action: "clear", keys: ["Escape"], pass: true, label: "Clear the selection" },
  { scope: "files", action: "newWindow", keys: ["Mod+Click", "Middle-click"], info: true, label: "On a folder or a collection: open it in a new window" },
  { scope: "files", action: "drag", keys: ["Drag"], info: true, label: "Onto a folder, a collection, the tree or the path: move there · onto the desktop: into the Desktop folder · onto the recycle bin: delete · onto the taskbar: pin · onto a progression's track: items · image files from the computer: import" },
  { scope: "files", action: "copyDrag", keys: ["Mod+Drag"], info: true, label: "Copy to where it is dropped (also pressed on the way)" },
  { scope: "files", action: "linkDrag", keys: ["Alt+Drag"], info: true, label: "Make a shortcut where it is dropped (also pressed on the way)" },
  { scope: "files", action: "menu", keys: ["Right-click"], info: true, label: "Open, rename, duplicate, collections (group, add to, remove from, ungroup), move, shortcut on the desktop, pin, recycle bin" },
  { scope: "files", action: "headerMenu", keys: ["Right-click", "Shift+F10"], info: true, label: "On the header row of the list (Shift + F10: on a focused header): show and hide columns, sort, size to fit" },

  // ---- Desktop icons
  { scope: "desktop", action: "open", keys: ["Enter"], label: "Open the selected icon (or double-click it)" },
  { scope: "desktop", action: "all", keys: ["Mod+a"], label: "Select every icon" },
  { scope: "desktop", action: "clear", keys: ["Escape"], pass: true, label: "Clear the selection" },
  { scope: "desktop", action: "rename", keys: ["F2"], label: "Rename the selected icon in place (or click its name, after a pause)" },
  { scope: "desktop", action: "remove", keys: ["Delete"], label: "Selected icons to the recycle bin" },
  { scope: "desktop", action: "left", keys: ["ArrowLeft"], label: "Select the icon to the left" },
  { scope: "desktop", action: "right", keys: ["ArrowRight"], label: "Select the icon to the right" },
  { scope: "desktop", action: "up", keys: ["ArrowUp"], label: "Select the icon above" },
  { scope: "desktop", action: "down", keys: ["ArrowDown"], label: "Select the icon below" },
  { scope: "desktop", action: "select", keys: ["Click", "Drag"], info: true, label: "Ctrl + click toggles, Shift + click adds; drag on the empty desktop to select with a rubber band" },
  { scope: "desktop", action: "drag", keys: ["Drag"], info: true, label: "Move the selected icons, each to a free cell · onto a folder icon: into that folder · onto the recycle bin: delete" },
  { scope: "desktop", action: "copyDrag", keys: ["Mod+Drag"], info: true, label: "Copy to where it is dropped" },
  { scope: "desktop", action: "linkDrag", keys: ["Alt+Drag"], info: true, label: "Make a shortcut where it is dropped" },
  { scope: "desktop", action: "menu", keys: ["Right-click"], info: true, label: "On an icon: open, rename, show in Files, recycle bin · on the desktop: new folder, new shortcut, arrange" },

  // ---- Recycle bin
  { scope: "bin", action: "search", keys: ["/"], label: "Focus the search" },
  { scope: "bin", action: "all", keys: ["Mod+a"], label: "Select everything listed" },
  { scope: "bin", action: "restore", keys: ["r"], label: "Restore the selected entries (or double-click one)" },
  { scope: "bin", action: "purge", keys: ["Delete"], label: "Delete the selected entries for good" },
  { scope: "bin", action: "menu", keys: ["Right-click"], info: true, label: "On an entry: restore, delete for good" },

  // ---- Photo
  { scope: "photo", action: "prev", keys: ["ArrowLeft"], label: "Previous photo" },
  { scope: "photo", action: "next", keys: ["ArrowRight"], label: "Next photo" },
  { scope: "photo", action: "framing", keys: ["f"], label: "Framing: try cameras, lenses and aspect ratios on the photo (again: back to the photo)" },
  { scope: "photo", action: "zoomIn", keys: ["+", "="], display: "+", label: "Zoom in" },
  { scope: "photo", action: "zoomOut", keys: ["-"], label: "Zoom out" },
  { scope: "photo", action: "fit", keys: ["0"], label: "Fit the photo into the view" },
  { scope: "photo", action: "full", keys: ["1"], label: "100 %: one pixel of the photo on one of the screen" },
  { scope: "photo", action: "zoomWheel", keys: ["Wheel"], info: true, label: "Zoom at the pointer" },
  { scope: "photo", action: "pan", keys: ["Drag"], info: true, label: "Move the zoomed photo" },
  { scope: "photo", action: "hand", keys: [" "], info: true, label: "Held: drag the view, over a frame too" },
  { scope: "photo", action: "toggleZoom", keys: ["Double-click"], info: true, label: "Fit the photo; when it is fitted, 100 % at the pointer" },

  // ---- The Photo app's framing mode (docs/features/media.md, "Framing"); the photo's own keys stay live
  { scope: "framing", action: "undo", keys: ["Mod+z"], label: "Undo" },
  { scope: "framing", action: "redo", keys: ["Mod+Z", "Mod+y"], display: "Mod+Shift+z", label: "Redo" },
  { scope: "framing", action: "rect", keys: ["r"], label: "Draw a rectangle as a frame" },
  { scope: "framing", action: "compare", keys: ["c"], label: "Compare the shown frames side by side" },
  { scope: "framing", action: "rename", keys: ["F2"], label: "Rename the selected frame in place (or click its name, after a pause)" },
  { scope: "framing", action: "duplicate", keys: ["Mod+d"], label: "Duplicate the selected frame" },
  { scope: "framing", action: "remove", keys: ["Delete", "Backspace"], display: "Delete", label: "Delete the selected frame" },
  { scope: "framing", action: "nudge", keys: ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"], display: "← → ↑ ↓", pass: true, label: "Move the selected frame by 1 px of the photo (none selected: the previous or next photo)" },
  { scope: "framing", action: "nudgeMore", keys: ["Shift+ArrowLeft", "Shift+ArrowRight", "Shift+ArrowUp", "Shift+ArrowDown"], display: "Shift+← → ↑ ↓", pass: true, label: "Move the selected frame by 10 px" },
  { scope: "framing", action: "clear", keys: ["Escape"], pass: true, label: "Stop drawing, then clear the selection" },
  { scope: "framing", action: "fromCentre", keys: ["Alt"], info: true, label: "Held while resizing: from the centre" },
  { scope: "framing", action: "noSnap", keys: ["Mod"], info: true, label: "Held while moving or resizing: no snapping" },

  // ---- Sketch (docs/features/sketch.md); what is drawn with is the drawing module's (packages/draw), the same on a flow's stage
  { scope: "sketch", action: "undo", keys: ["Mod+z"], label: "Undo" },
  { scope: "sketch", action: "redo", keys: ["Mod+Z", "Mod+y"], display: "Mod+Shift+z", label: "Redo" },
  { scope: "sketch", action: "select", keys: ["v"], label: "Move" },
  { scope: "sketch", action: "scale", keys: ["k"], label: "Scale: every handle in proportion, line widths and text too" },
  { scope: "sketch", action: "pen", keys: ["p"], label: "Pen" },
  { scope: "sketch", action: "eraser", keys: ["e"], label: "Eraser" },
  { scope: "sketch", action: "line", keys: ["l"], label: "Line" },
  { scope: "sketch", action: "arrow", keys: ["a"], label: "Arrow" },
  { scope: "sketch", action: "rect", keys: ["r"], label: "Rectangle" },
  { scope: "sketch", action: "ellipse", keys: ["o"], label: "Ellipse" },
  { scope: "sketch", action: "text", keys: ["t"], label: "Text" },
  { scope: "sketch", action: "stencil", keys: ["s"], label: "Stencil" },
  { scope: "sketch", action: "comment", keys: ["c"], label: "Comment" },
  { scope: "sketch", action: "remove", keys: ["Delete", "Backspace"], display: "Delete", label: "Delete the selected objects" },
  { scope: "sketch", action: "nudge", keys: ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"], display: "← → ↑ ↓", pass: true, label: "Move the selected objects by 1 px" },
  { scope: "sketch", action: "nudgeMore", keys: ["Shift+ArrowLeft", "Shift+ArrowRight", "Shift+ArrowUp", "Shift+ArrowDown"], display: "Shift+← → ↑ ↓", pass: true, label: "Move the selected objects by 10 px" },
  { scope: "sketch", action: "forward", keys: ["Mod+ArrowUp"], label: "Bring the selected objects forward, one step" },
  { scope: "sketch", action: "backward", keys: ["Mod+ArrowDown"], label: "Send the selected objects backward, one step" },
  { scope: "sketch", action: "front", keys: ["Mod+Shift+ArrowUp"], label: "Bring the selected objects to the front" },
  { scope: "sketch", action: "back", keys: ["Mod+Shift+ArrowDown"], label: "Send the selected objects to the back" },
  { scope: "sketch", action: "duplicate", keys: ["Mod+d"], label: "Duplicate the selected objects" },
  { scope: "sketch", action: "group", keys: ["Mod+g"], label: "Group the selected objects" },
  { scope: "sketch", action: "ungroup", keys: ["Mod+G"], label: "Ungroup" },
  { scope: "sketch", action: "clear", keys: ["Escape"], pass: true, label: "Clear the selection, back to Move" },
  { scope: "sketch", action: "type", keys: ["Enter"], pass: true, label: "Type in the selected text (or double-click it)" },
  { scope: "sketch", action: "pick", keys: ["Shift+Click"], info: true, label: "Add an object to the selection, or leave it out" },
  { scope: "sketch", action: "copyDrag", keys: ["Alt+Drag"], info: true, label: "Drag a copy" },
  { scope: "sketch", action: "fromCentre", keys: ["Alt"], info: true, label: "Held while resizing: from the centre" },
  { scope: "sketch", action: "noSnap", keys: ["Mod"], info: true, label: "Held while moving or resizing: no snapping" },
  { scope: "sketch", action: "turnSteps", keys: ["Shift"], info: true, label: "Held while rotating: steps of 15°" },
  { scope: "sketch", action: "hand", keys: [" "], info: true, label: "Held: drag the view" },
  { scope: "sketch", action: "zoomWheel", keys: ["Mod+Wheel"], info: true, label: "Zoom at the pointer" },
  { scope: "sketch", action: "zoomIn", keys: ["+", "="], display: "+", label: "Zoom in" },
  { scope: "sketch", action: "zoomOut", keys: ["-"], label: "Zoom out" },
  { scope: "sketch", action: "fit", keys: ["0"], label: "Fit the sketch into the view" },
  // ---- Board (docs/features/board.md); the drawing module's keys as in a sketch
  { scope: "board", action: "undo", keys: ["Mod+z"], label: "Undo" },
  { scope: "board", action: "redo", keys: ["Mod+Z", "Mod+y"], display: "Mod+Shift+z", label: "Redo" },
  { scope: "board", action: "select", keys: ["v"], label: "Move" },
  { scope: "board", action: "scale", keys: ["k"], label: "Scale: every handle in proportion, line widths and text too" },
  { scope: "board", action: "pen", keys: ["p"], label: "Pen" },
  { scope: "board", action: "eraser", keys: ["e"], label: "Eraser" },
  { scope: "board", action: "line", keys: ["l"], label: "Line" },
  { scope: "board", action: "arrow", keys: ["a"], label: "Arrow" },
  { scope: "board", action: "rect", keys: ["r"], label: "Rectangle" },
  { scope: "board", action: "ellipse", keys: ["o"], label: "Ellipse" },
  { scope: "board", action: "text", keys: ["t"], label: "Text" },
  { scope: "board", action: "stencil", keys: ["s"], label: "Stencil" },
  { scope: "board", action: "area", keys: ["f"], label: "Area" },
  { scope: "board", action: "remove", keys: ["Delete", "Backspace"], display: "Delete", label: "Delete the selected objects" },
  { scope: "board", action: "nudge", keys: ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"], display: "← → ↑ ↓", pass: true, label: "Move the selected objects by 1 px" },
  { scope: "board", action: "nudgeMore", keys: ["Shift+ArrowLeft", "Shift+ArrowRight", "Shift+ArrowUp", "Shift+ArrowDown"], display: "Shift+← → ↑ ↓", pass: true, label: "Move the selected objects by 10 px" },
  { scope: "board", action: "forward", keys: ["Mod+ArrowUp"], label: "Bring the selected objects forward, one step" },
  { scope: "board", action: "backward", keys: ["Mod+ArrowDown"], label: "Send the selected objects backward, one step" },
  { scope: "board", action: "front", keys: ["Mod+Shift+ArrowUp"], label: "Bring the selected objects to the front" },
  { scope: "board", action: "back", keys: ["Mod+Shift+ArrowDown"], label: "Send the selected objects to the back" },
  { scope: "board", action: "duplicate", keys: ["Mod+d"], label: "Duplicate the selected objects" },
  { scope: "board", action: "group", keys: ["Mod+g"], label: "Group the selected objects" },
  { scope: "board", action: "ungroup", keys: ["Mod+G"], label: "Ungroup" },
  { scope: "board", action: "clear", keys: ["Escape"], pass: true, label: "Clear the selection, back to Move" },
  { scope: "board", action: "type", keys: ["Enter"], pass: true, label: "Type in the selected text (or double-click it)" },
  { scope: "board", action: "pick", keys: ["Shift+Click"], info: true, label: "Add an object to the selection, or leave it out" },
  { scope: "board", action: "copyDrag", keys: ["Alt+Drag"], info: true, label: "Drag a copy" },
  { scope: "board", action: "fromCentre", keys: ["Alt"], info: true, label: "Held while resizing: from the centre" },
  { scope: "board", action: "noSnap", keys: ["Mod"], info: true, label: "Held while moving or resizing: no snapping" },
  { scope: "board", action: "turnSteps", keys: ["Shift"], info: true, label: "Held while rotating: steps of 15°" },
  { scope: "board", action: "hand", keys: [" "], info: true, label: "Held: drag the view" },
  { scope: "board", action: "zoomWheel", keys: ["Mod+Wheel"], info: true, label: "Zoom at the pointer" },
  { scope: "board", action: "zoomIn", keys: ["+", "="], display: "+", label: "Zoom in" },
  { scope: "board", action: "zoomOut", keys: ["-"], label: "Zoom out" },
  { scope: "board", action: "fit", keys: ["0"], label: "Show everything on the board" },
  { scope: "board", action: "full", keys: ["1"], label: "Zoom to 100 %" },
  { scope: "board", action: "toSelection", keys: ["z"], pass: true, label: "Show the selected objects" },
  { scope: "board", action: "nextPlace", keys: ["n"], pass: true, label: "Go to the next place of the selected file" },
  { scope: "board", action: "open", keys: ["Double-click"], info: true, label: "Open the placed file, or the one an area stands for, in its own window" },
  { scope: "board", action: "paste", keys: ["Mod+v"], info: true, label: "Paste a copied image at the pointer" },

  // ---- Compositions (docs/features/compositions.md); the drawing module's keys as in a sketch
  { scope: "composition", action: "undo", keys: ["Mod+z"], label: "Undo" },
  { scope: "composition", action: "redo", keys: ["Mod+Z", "Mod+y"], display: "Mod+Shift+z", label: "Redo" },
  { scope: "composition", action: "select", keys: ["v"], label: "Move" },
  { scope: "composition", action: "scale", keys: ["k"], label: "Scale: every handle in proportion, line widths and text too" },
  { scope: "composition", action: "pen", keys: ["p"], label: "Pen" },
  { scope: "composition", action: "eraser", keys: ["e"], label: "Eraser" },
  { scope: "composition", action: "line", keys: ["l"], label: "Line" },
  { scope: "composition", action: "arrow", keys: ["a"], label: "Arrow" },
  { scope: "composition", action: "rect", keys: ["r"], label: "Rectangle" },
  { scope: "composition", action: "ellipse", keys: ["o"], label: "Ellipse" },
  { scope: "composition", action: "text", keys: ["t"], label: "Text" },
  { scope: "composition", action: "stencil", keys: ["s"], label: "Stencil" },
  { scope: "composition", action: "remove", keys: ["Delete", "Backspace"], display: "Delete", label: "Delete the selected objects" },
  { scope: "composition", action: "nudge", keys: ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"], display: "← → ↑ ↓", pass: true, label: "Move the selected objects by 1 px" },
  { scope: "composition", action: "nudgeMore", keys: ["Shift+ArrowLeft", "Shift+ArrowRight", "Shift+ArrowUp", "Shift+ArrowDown"], display: "Shift+← → ↑ ↓", pass: true, label: "Move the selected objects by 10 px" },
  { scope: "composition", action: "forward", keys: ["Mod+ArrowUp"], label: "Bring the selected objects forward, one step" },
  { scope: "composition", action: "backward", keys: ["Mod+ArrowDown"], label: "Send the selected objects backward, one step" },
  { scope: "composition", action: "front", keys: ["Mod+Shift+ArrowUp"], label: "Bring the selected objects to the front" },
  { scope: "composition", action: "back", keys: ["Mod+Shift+ArrowDown"], label: "Send the selected objects to the back" },
  { scope: "composition", action: "duplicate", keys: ["Mod+d"], label: "Duplicate the selected objects" },
  { scope: "composition", action: "group", keys: ["Mod+g"], label: "Group the selected objects" },
  { scope: "composition", action: "ungroup", keys: ["Mod+G"], label: "Ungroup" },
  { scope: "composition", action: "clear", keys: ["Escape"], pass: true, label: "Clear the selection, back to Move" },
  { scope: "composition", action: "type", keys: ["Enter"], pass: true, label: "Type in the selected text (or double-click it)" },
  { scope: "composition", action: "pick", keys: ["Shift+Click"], info: true, label: "Add an object to the selection, or leave it out" },
  { scope: "composition", action: "copyDrag", keys: ["Alt+Drag"], info: true, label: "Drag a copy" },
  { scope: "composition", action: "fromCentre", keys: ["Alt"], info: true, label: "Held while resizing: from the centre" },
  { scope: "composition", action: "noSnap", keys: ["Mod"], info: true, label: "Held while moving or resizing: no snapping" },
  { scope: "composition", action: "turnSteps", keys: ["Shift"], info: true, label: "Held while rotating: steps of 15°" },
  { scope: "composition", action: "hand", keys: [" "], info: true, label: "Held: drag the view" },
  { scope: "composition", action: "zoomWheel", keys: ["Mod+Wheel"], info: true, label: "Zoom at the pointer" },
  { scope: "composition", action: "zoomIn", keys: ["+", "="], display: "+", label: "Zoom in" },
  { scope: "composition", action: "zoomOut", keys: ["-"], label: "Zoom out" },
  { scope: "composition", action: "fit", keys: ["0"], label: "Show everything" },
  { scope: "composition", action: "full", keys: ["1"], label: "Zoom to 100 %" },
  { scope: "composition", action: "toSelection", keys: ["z"], pass: true, label: "Show the selected objects" },
  { scope: "composition", action: "open", keys: ["Double-click"], info: true, label: "Open the placed composition in its own window" },

  // ---- Start screens (docs/features/desktop.md)
  // ---- script (docs/features/script.md); what Enter and Tab do is the text's own
  { scope: "script", action: "enter", keys: ["Enter"], info: true, label: "The next element: action after a heading, dialogue after a character; twice after dialogue, action" },
  { scope: "script", action: "same", keys: ["Shift+Enter"], info: true, label: "Another paragraph of the same element" },
  { scope: "script", action: "tab", keys: ["Tab"], info: true, label: "On an empty line the next element type; after action a character, in dialogue a parenthetical" },
  { scope: "script", action: "tabBack", keys: ["Shift+Tab"], info: true, label: "The element type before" },
  { scope: "script", action: "offers", keys: ["ArrowDown", "ArrowUp"], info: true, label: "Through the characters, places and times offered; Enter or Tab takes one, Esc closes them" },
  { scope: "script", action: "all", keys: ["Mod+a"], info: true, label: "Select the whole script" },
  { scope: "script", action: "toScene", keys: ["Alt+1"], label: "Make it a scene heading" },
  { scope: "script", action: "toAction", keys: ["Alt+2"], label: "Make it action" },
  { scope: "script", action: "toCharacter", keys: ["Alt+3"], label: "Make it a character" },
  { scope: "script", action: "toParenthetical", keys: ["Alt+4"], label: "Make it a parenthetical" },
  { scope: "script", action: "toDialogue", keys: ["Alt+5"], label: "Make it dialogue" },
  { scope: "script", action: "toTransition", keys: ["Alt+6"], label: "Make it a transition" },
  { scope: "script", action: "toShot", keys: ["Alt+7"], label: "Make it a shot" },
  { scope: "script", action: "toSection", keys: ["Alt+8"], label: "Make it a section" },
  { scope: "script", action: "toSynopsis", keys: ["Alt+9"], label: "Make it a synopsis" },
  { scope: "script", action: "toNote", keys: ["Alt+0"], label: "Make it a note" },
  { scope: "script", action: "tagCharacter", keys: ["Alt+Shift+1"], label: "Tag the selected words, or the word at the caret, as a character" },
  { scope: "script", action: "tagExtra", keys: ["Alt+Shift+2"], label: "Tag the selected words, or the word at the caret, as an extra" },
  { scope: "script", action: "tagProp", keys: ["Alt+Shift+3"], label: "Tag the selected words, or the word at the caret, as a prop" },
  { scope: "script", action: "tagVehicle", keys: ["Alt+Shift+4"], label: "Tag the selected words, or the word at the caret, as a vehicle" },
  { scope: "script", action: "tagCostume", keys: ["Alt+Shift+5"], label: "Tag the selected words, or the word at the caret, as a costume" },
  { scope: "script", action: "tagMakeup", keys: ["Alt+Shift+6"], label: "Tag the selected words, or the word at the caret, as make-up" },
  { scope: "script", action: "tagAnimal", keys: ["Alt+Shift+7"], label: "Tag the selected words, or the word at the caret, as an animal" },
  { scope: "script", action: "tagSound", keys: ["Alt+Shift+8"], label: "Tag the selected words, or the word at the caret, as a sound" },
  { scope: "script", action: "tagEffect", keys: ["Alt+Shift+9"], label: "Tag the selected words, or the word at the caret, as a special effect" },
  { scope: "script", action: "tagDressing", keys: ["Alt+Shift+0"], label: "Tag the selected words, or the word at the caret, as set dressing" },
  { scope: "script", action: "tagOpen", keys: ["Alt+t"], label: "What the tag at the caret stands for; with words selected, to the buttons that tag them" },
  { scope: "script", action: "prevScene", keys: ["Alt+ArrowUp"], label: "To the scene before" },
  { scope: "script", action: "nextScene", keys: ["Alt+ArrowDown"], label: "To the next scene" },
  { scope: "script", action: "find", keys: ["Mod+f"], label: "Find in the script" },
  { scope: "script", action: "findStep", keys: ["Enter", "Shift+Enter"], info: true, label: "In the Find field: the next match, the one before" },
  { scope: "script", action: "findNext", keys: ["F3", "Mod+g"], label: "Next match" },
  { scope: "script", action: "findPrev", keys: ["Shift+F3", "Mod+G"], display: "Shift+F3", label: "Previous match" },
  { scope: "script", action: "save", keys: ["Mod+s"], label: "Save now (it saves by itself a moment after the last key)" },
  { scope: "script", action: "checkpoint", keys: ["Mod+S"], label: "Set a checkpoint" },
  { scope: "script", action: "undo", keys: ["Mod+z"], label: "Undo" },
  { scope: "script", action: "redo", keys: ["Mod+Z", "Mod+y"], display: "Mod+Shift+z", label: "Redo" },
  { scope: "tasks", action: "search", keys: ["/"], label: "Focus the search" },
  { scope: "tasks", action: "down", keys: ["ArrowDown"], label: "The row below" },
  { scope: "tasks", action: "up", keys: ["ArrowUp"], label: "The row above" },
  { scope: "tasks", action: "more", keys: ["Shift+ArrowDown", "Shift+ArrowUp"], display: "Shift+↑ ↓", label: "Select the next window too" },
  { scope: "tasks", action: "left", keys: ["ArrowLeft"], label: "Fold a desktop or an OS window; on a window, go to what it stands in" },
  { scope: "tasks", action: "right", keys: ["ArrowRight"], label: "Open it again" },
  { scope: "tasks", action: "open", keys: ["Enter"], label: "Go to it (or a double-click): its desktop is shown, its OS window and the window come forward" },
  { scope: "tasks", action: "close", keys: ["Delete"], label: "Close what is selected; a window with changes that are not saved asks first" },
  { scope: "tasks", action: "rename", keys: ["F2"], label: "Rename the selected desktop in its row" },
  { scope: "tasks", action: "all", keys: ["Mod+a"], label: "Select every window in sight (Ctrl + click selects one more, Shift + click a range)" },
  { scope: "tasks", action: "clear", keys: ["Escape"], pass: true, label: "Clear the selection" },
  { scope: "tasks", action: "middle", keys: ["Middle-click"], info: true, label: "Close that window" },
  { scope: "tasks", action: "menu", keys: ["Right-click", "Shift+F10"], info: true, label: "On a row: what can be done with it" },
  { scope: "tasks", action: "drag", keys: ["Drag"], info: true, label: "Windows onto a desktop or an OS window: move them there" },
  { scope: "start", action: "search", keys: ["/"], label: "Focus the search" },
  { scope: "start", action: "down", keys: ["j", "ArrowDown"], label: "Next file" },
  { scope: "start", action: "up", keys: ["k", "ArrowUp"], label: "Previous file" },
  { scope: "start", action: "open", keys: ["Enter"], label: "Open the file in this window" },
  { scope: "start", action: "rename", keys: ["F2"], label: "Rename in place" },
  { scope: "start", action: "remove", keys: ["Delete"], label: "Move to the recycle bin" },
  { scope: "start", action: "all", keys: ["Mod+a"], label: "Select everything listed (Ctrl + click selects one more file, Shift + click a range)" },
  { scope: "start", action: "clear", keys: ["Escape"], pass: true, label: "Clear the selection" },
  { scope: "start", action: "menu", keys: ["Right-click"], info: true, label: "On a file: open, rename, duplicate, move, recycle bin" },

  // ---- Files panel docked in a window (docs/features/files.md)
  { scope: "panel", action: "search", keys: ["/"], label: "Focus the search" },
  { scope: "panel", action: "down", keys: ["j", "ArrowDown"], label: "Next file" },
  { scope: "panel", action: "up", keys: ["k", "ArrowUp"], label: "Previous file" },
  { scope: "panel", action: "add", keys: ["Enter"], label: "Add the selected files (a folder or a collection: go into it)" },
  { scope: "panel", action: "parent", keys: ["Backspace"], label: "Up to the folder above" },
  { scope: "panel", action: "all", keys: ["Mod+a"], label: "Select everything listed" },
  { scope: "panel", action: "clear", keys: ["Escape"], pass: true, label: "Clear the selection" },
  { scope: "panel", action: "drag", keys: ["Drag"], info: true, label: "Onto the content, the progression, the timeline or the stage: add there" },

  // ---- A shot list's window (docs/features/shot-list.md)
  { scope: "shotlist", action: "down", keys: ["j", "ArrowDown"], label: "Next row" },
  { scope: "shotlist", action: "up", keys: ["k", "ArrowUp"], label: "Previous row" },
  { scope: "shotlist", action: "open", keys: ["Enter"], label: "Open the selected shot (a block: rename it)" },
  { scope: "shotlist", action: "rename", keys: ["F2"], label: "Rename the selected block in place" },
  { scope: "shotlist", action: "remove", keys: ["Delete"], label: "Remove the selected rows from the list" },
  { scope: "shotlist", action: "all", keys: ["Mod+a"], label: "Select every row shown (Ctrl + click selects one more, Shift + click a range)" },
  { scope: "shotlist", action: "clear", keys: ["Escape"], pass: true, label: "Clear the selection" },
  { scope: "shotlist", action: "move", keys: ["Alt+ArrowUp", "Alt+ArrowDown"], display: "Alt+↑ ↓", info: true, label: "On a row's grip: move the row" },
  { scope: "shotlist", action: "menu", keys: ["Right-click"], info: true, label: "On a row: state, light, add a block, clear the duration, remove; on the header row: sort, columns" },

  // ---- The editor of a timeline and of a shot's progression (docs/features/timeline.md)
  { scope: "tracks", action: "play", keys: [" "], display: "Space", label: "Play or pause" },
  { scope: "tracks", action: "nudge", keys: ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"], display: "← → ↑ ↓", pass: true, label: "After a press on the stage: move the selected clips by 1 px of it" },
  { scope: "tracks", action: "nudgeMore", keys: ["Shift+ArrowLeft", "Shift+ArrowRight", "Shift+ArrowUp", "Shift+ArrowDown"], display: "Shift+← → ↑ ↓", pass: true, label: "After a press on the stage: move the selected clips by 10 px" },
  { scope: "tracks", action: "stepBack", keys: ["ArrowLeft"], label: "Playhead 0.1 s back" },
  { scope: "tracks", action: "stepOn", keys: ["ArrowRight"], label: "Playhead 0.1 s on" },
  { scope: "tracks", action: "secondBack", keys: ["Shift+ArrowLeft"], display: "Shift+←", label: "Playhead 1 s back" },
  { scope: "tracks", action: "secondOn", keys: ["Shift+ArrowRight"], display: "Shift+→", label: "Playhead 1 s on" },
  { scope: "tracks", action: "prevEdge", keys: ["ArrowUp"], label: "Playhead to the start or end of a clip before it" },
  { scope: "tracks", action: "nextEdge", keys: ["ArrowDown"], label: "Playhead to the next start or end of a clip" },
  { scope: "tracks", action: "prevKey", keys: [","], label: "Playhead to the keyframe before it (of the selected clips)" },
  { scope: "tracks", action: "nextKey", keys: ["."], label: "Playhead to the next keyframe (of the selected clips)" },
  { scope: "tracks", action: "start", keys: ["Home"], label: "Playhead to the start" },
  { scope: "tracks", action: "end", keys: ["End"], label: "Playhead to the end" },
  { scope: "tracks", action: "split", keys: ["b"], label: "Split the selected clips at the playhead, or every clip there" },
  { scope: "tracks", action: "remove", keys: ["Delete", "Backspace"], display: "Delete", label: "Delete the selected keyframes, else the selected clips" },
  { scope: "tracks", action: "cut", keys: ["Mod+x"], label: "Cut the selected clips" },
  { scope: "tracks", action: "copy", keys: ["Mod+c"], label: "Copy the selected clips" },
  { scope: "tracks", action: "paste", keys: ["Mod+v"], label: "Paste at the playhead" },
  { scope: "tracks", action: "duplicate", keys: ["Mod+d"], label: "Duplicate the selected clips: after them, or over them after a press on the stage" },
  { scope: "tracks", action: "all", keys: ["Mod+a"], label: "Select every clip" },
  { scope: "tracks", action: "undo", keys: ["Mod+z"], label: "Undo" },
  { scope: "tracks", action: "redo", keys: ["Mod+Z", "Mod+y"], display: "Mod+Shift+z", label: "Redo" },
  { scope: "tracks", action: "placeholder", keys: ["h"], pass: true, label: "Timeline: a placeholder after the selected clip" },
  { scope: "tracks", action: "chapter", keys: ["c"], pass: true, label: "Timeline: a chapter starts at the selected clip (or no more)" },
  { scope: "tracks", action: "select", keys: ["v"], label: "Move" },
  { scope: "tracks", action: "scale", keys: ["k"], label: "Scale: every handle in proportion, line widths and text too" },
  { scope: "tracks", action: "pen", keys: ["p"], label: "Pen" },
  { scope: "tracks", action: "line", keys: ["l"], label: "Line" },
  { scope: "tracks", action: "arrow", keys: ["a"], label: "Arrow" },
  { scope: "tracks", action: "rect", keys: ["r"], label: "Rectangle" },
  { scope: "tracks", action: "ellipse", keys: ["o"], label: "Ellipse" },
  { scope: "tracks", action: "text", keys: ["t"], label: "Text" },
  { scope: "tracks", action: "stencil", keys: ["s"], label: "Stencil" },
  { scope: "tracks", action: "forward", keys: ["Mod+ArrowUp"], label: "Bring the selected clips forward, one step" },
  { scope: "tracks", action: "backward", keys: ["Mod+ArrowDown"], label: "Send the selected clips backward, one step" },
  { scope: "tracks", action: "front", keys: ["Mod+Shift+ArrowUp"], label: "Bring the selected clips to the front" },
  { scope: "tracks", action: "back", keys: ["Mod+Shift+ArrowDown"], label: "Send the selected clips to the back" },
  { scope: "tracks", action: "type", keys: ["Enter"], pass: true, label: "Type in the selected text (or double-click it)" },
  { scope: "tracks", action: "clear", keys: ["Escape"], pass: true, label: "Clear the selection, back to Move" },
  { scope: "tracks", action: "pick", keys: ["Shift+Click"], info: true, label: "Select several clips: Shift adds a range on the track, Ctrl one more" },
  { scope: "tracks", action: "copyDrag", keys: ["Alt+Drag"], info: true, label: "Drag a copy" },
  { scope: "tracks", action: "fromCentre", keys: ["Alt"], info: true, label: "Held while resizing on the stage: a picture from the opposite side, a drawn object from the centre" },
  { scope: "tracks", action: "noSnap", keys: ["Mod"], info: true, label: "Held while dragging: no snapping" },
  { scope: "tracks", action: "turnSteps", keys: ["Shift"], info: true, label: "Held while rotating: steps of 15°" },
  { scope: "tracks", action: "zoom", keys: ["Mod+Wheel"], info: true, label: "Zoom the tracks, or the stage" },

  // ---- The content of a file (docs/features/files.md, "Content"); all but Rename on the focused row or card itself
  { scope: "shot", action: "rename", keys: ["F2"], label: "Rename the focused item of the content in place (a folder, or a file made inside the file)" },
  { scope: "shot", action: "removeItem", keys: ["Delete"], info: true, label: "Take the focused file out of the content, or delete the focused folder" },
  { scope: "shot", action: "moveItem", keys: ["Alt+ArrowUp", "Alt+ArrowDown"], info: true, label: "Move the focused item among its neighbours (cards also with Alt + ← →)" },
  { scope: "shot", action: "fold", keys: ["ArrowLeft", "ArrowRight"], info: true, label: "Fold or unfold the focused folder" },

  // ---- Settings › Properties, as a graph
  { scope: "properties", action: "rename", keys: ["F2"], label: "Rename the property in place (or double-click it)" },
  { scope: "properties", action: "remove", keys: ["Delete"], label: "Delete the property" },
  { scope: "properties", action: "zoomIn", keys: ["+", "="], display: "+", label: "Zoom in" },
  { scope: "properties", action: "zoomOut", keys: ["-"], label: "Zoom out" },
  { scope: "properties", action: "fit", keys: ["0"], label: "Show everything" },
  { scope: "properties", action: "full", keys: ["1"], label: "Zoom to 100 %" },
  { scope: "properties", action: "zoomWheel", keys: ["Mod+Wheel"], info: true, label: "Zoom at the pointer; the wheel alone moves the view, with Shift sideways" },
  { scope: "properties", action: "walk", keys: ["ArrowUp", "ArrowDown"], info: true, label: "From the head of a file type into its properties, and through them" },
  { scope: "properties", action: "follow", keys: ["ArrowRight"], info: true, label: "On a reference: to the file type it refers to" },
  { scope: "properties", action: "select", keys: ["Enter", " "], info: true, label: "Select the property; on the head of a file type (Enter): only its references, and back" },
  { scope: "properties", action: "place", keys: ["Alt+ArrowUp", "Alt+ArrowDown"], info: true, label: "Move the property up or down among those of its file type" },
  { scope: "properties", action: "nudge", keys: ["Alt+Arrows"], display: "Alt+← → ↑ ↓", info: true, label: "On the head of a file type: move it" },
  { scope: "properties", action: "drag", keys: ["Drag"], info: true, label: "A property: to another place, or onto another file type · the round port of a file type: a new reference · the end of the selected reference: to another file type · a head: move the file type" },
  { scope: "properties", action: "menu", keys: ["Right-click"], info: true, label: "On a property or a file type: everything a drag does, and more" },

  // ---- Flows (docs/features/flows.md)
  { scope: "flows", action: "play", keys: [" "], display: "Space", label: "Play from the playhead; again: stop and go back to where play started" },
  { scope: "flows", action: "stopHere", keys: ["k"], pass: true, label: "While it plays: stop where it is" },
  { scope: "flows", action: "selectMode", keys: ["v"], label: "Select mode: clicks select, never add; on the stage, Move" },
  { scope: "flows", action: "insertMode", keys: ["i"], label: "Insert mode: a click on a lane adds a keyframe" },
  { scope: "flows", action: "marker", keys: ["m"], label: "A marker at the playhead" },
  { scope: "flows", action: "markerRange", keys: ["M"], display: "Shift+m", label: "A range marker: in, then out" },
  { scope: "flows", action: "remove", keys: ["Delete", "Backspace"], display: "Delete", label: "Delete the selected keyframes and markers, or what is selected on the stage" },
  { scope: "flows", action: "undo", keys: ["Mod+z"], label: "Undo (tracks and stage together)" },
  { scope: "flows", action: "redo", keys: ["Mod+Z", "Mod+y"], display: "Mod+Shift+z", label: "Redo" },
  { scope: "flows", action: "stageScale", keys: ["k"], pass: true, label: "Stage: scale, every handle in proportion, line widths and text too" },
  { scope: "flows", action: "stagePen", keys: ["p"], label: "Stage: pen" },
  { scope: "flows", action: "stageLine", keys: ["l"], label: "Stage: line" },
  { scope: "flows", action: "stageArrow", keys: ["a"], label: "Stage: arrow" },
  { scope: "flows", action: "stageRect", keys: ["r"], label: "Stage: rectangle" },
  { scope: "flows", action: "stageEllipse", keys: ["o"], label: "Stage: ellipse" },
  { scope: "flows", action: "stageText", keys: ["t"], label: "Stage: text" },
  { scope: "flows", action: "stageStencil", keys: ["s"], label: "Stage: stencil" },
  { scope: "flows", action: "stageEraser", keys: ["e"], label: "Stage: eraser" },
  { scope: "flows", action: "stageNudge", keys: ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"], display: "← → ↑ ↓", pass: true, label: "Stage: move the selected objects by a fortieth of a square" },
  { scope: "flows", action: "stageNudgeMore", keys: ["Shift+ArrowLeft", "Shift+ArrowRight", "Shift+ArrowUp", "Shift+ArrowDown"], display: "Shift+← → ↑ ↓", pass: true, label: "Stage: move the selected objects by a quarter of a square" },
  { scope: "flows", action: "stageForward", keys: ["Mod+ArrowUp"], label: "Stage: bring the selected objects forward, one step" },
  { scope: "flows", action: "stageBackward", keys: ["Mod+ArrowDown"], label: "Stage: send the selected objects backward, one step" },
  { scope: "flows", action: "stageFront", keys: ["Mod+Shift+ArrowUp"], label: "Stage: bring the selected objects to the front" },
  { scope: "flows", action: "stageBack", keys: ["Mod+Shift+ArrowDown"], label: "Stage: send the selected objects to the back" },
  { scope: "flows", action: "stageDuplicate", keys: ["Mod+d"], label: "Stage: duplicate the selected objects" },
  { scope: "flows", action: "stageGroup", keys: ["Mod+g"], label: "Stage: group the selected objects" },
  { scope: "flows", action: "stageUngroup", keys: ["Mod+G"], label: "Stage: ungroup" },
  { scope: "flows", action: "stageType", keys: ["Enter"], pass: true, label: "Stage: type in the selected text (or double-click it)" },
  { scope: "flows", action: "stageZoomIn", keys: ["+", "="], display: "+", label: "Stage: zoom in" },
  { scope: "flows", action: "stageZoomOut", keys: ["-"], label: "Stage: zoom out" },
  { scope: "flows", action: "stageFit", keys: ["0"], label: "Stage: fit it into the view" },
  { scope: "flows", action: "stageCopyDrag", keys: ["Alt+Drag"], info: true, label: "On the stage: drag a copy" },
  { scope: "flows", action: "pickStage", keys: ["Shift+Click"], info: true, label: "On the stage: adds lights and drawings to the selection" },
  { scope: "flows", action: "stageToggle", keys: ["S"], display: "Shift+s", label: "Show or hide the stage" },
  { scope: "flows", action: "zoomWheel", keys: ["Alt+Wheel"], info: true, label: "Over the tracks: the timeline wider or narrower, at the pointer" },
  { scope: "flows", action: "zoomStage", keys: ["Mod+Wheel"], info: true, label: "Over the stage: zoom" },
  { scope: "flows", action: "fromCentre", keys: ["Alt"], info: true, label: "Held while resizing something on the stage: from the centre" },
  { scope: "flows", action: "noSnap", keys: ["Mod"], info: true, label: "Held while moving or resizing something on the stage: no snapping" },
  { scope: "flows", action: "turnFree", keys: ["Shift"], info: true, label: "Held while turning a light on the stage: no steps" },
  { scope: "flows", action: "turnSteps", keys: ["Shift"], info: true, label: "Held while turning something drawn on the stage: steps of 15°" },
  { scope: "flows", action: "turnQuarter", keys: ["Shift+Click"], info: true, label: "On the buttons that turn the stage: 90° instead of 15°" },
  { scope: "flows", action: "all", keys: ["Mod+a"], label: "Select every keyframe and marker" },
  { scope: "flows", action: "clear", keys: ["Escape"], pass: true, label: "Clear the selection" },
  { scope: "flows", action: "add", keys: ["Alt+Click"], info: true, label: "Add a keyframe in Select mode too" },
  { scope: "flows", action: "pick", keys: ["Shift+Click", "Drag"], info: true, label: "Shift + click adds to the selection; drag over the lanes for a box" },
] as const satisfies readonly Shortcut[];

type Entry = (typeof SHORTCUTS)[number];
/** The actions a scope offers, for type-checked binding. */
export type ActionOf<S extends ScopeId> = Exclude<Extract<Entry, { scope: S }>, { info: true }>["action"];

/** Every action a scope lists, the elements' own and the gestures included: what a tooltip can name. */
export type ListedOf<S extends ScopeId> = Extract<Entry, { scope: S }>["action"];

export const shortcutsOf = (scope: ScopeId): readonly Shortcut[] => SHORTCUTS.filter((s) => s.scope === scope);
export const shortcut = (scope: ScopeId, action: string): Shortcut | undefined => SHORTCUTS.find((s) => s.scope === scope && s.action === action);

const NAMES: Record<string, string> = {
  ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓", Enter: "↵", Escape: "Esc", " ": "Space", Delete: "Del",
  Backspace: "⌫", Mod: "Ctrl",
};
const GESTURES = new Set(["Click", "Drag", "Wheel"]);
/** One key as people read it, the parts joined with spaces: "Mod+s" → "Ctrl + S", "Shift+N" → "Shift + N", "Alt+ArrowUp" → "Alt + ↑". */
export function keyLabel(k: string): string {
  const at = k.length > 1 ? k.lastIndexOf("+", k.length - 2) : -1;
  const key = k.slice(at + 1), mods = at < 0 ? [] : k.slice(0, at).split("+");
  // A shifted letter is named by its upper case in keys.ts ("Mod+Z" is Ctrl + Shift + Z).
  if (key.length === 1 && key !== key.toLowerCase() && !mods.includes("Shift")) mods.push("Shift");
  const name = NAMES[key] ?? (key.length === 1 ? key.toUpperCase() : mods.length && GESTURES.has(key) ? key.toLowerCase() : key);
  return [...mods.map((m) => NAMES[m] ?? m), name].join(" + ");
}
/** How an entry's keys are listed. */
export const keysLabel = (s: Shortcut): string => (s.display ? keyLabel(s.display) : `${s.chord ? "G " : ""}${s.keys.map(keyLabel).join(" / ")}`);
/** The key of one entry, for a tooltip, a menu or a hint: no key is typed by hand in a text. The first one where an entry has several, or the nth (the desktops' digits). */
export function keyFor<S extends ScopeId>(scope: S, action: ListedOf<S>, nth?: number): string {
  const s = shortcut(scope, action)!;
  return keyLabel(nth === undefined ? s.display ?? s.keys[0] : s.keys[nth]);
}
/** A tooltip that names its button, with its key in brackets: "Undo (Ctrl + Z)". */
export const tip = <S extends ScopeId>(label: string, scope: S, action: ListedOf<S>): string => `${label} (${keyFor(scope, action)})`;

/** docs/shortcuts.md, generated so it cannot drift (shortcuts.test.ts compares it). */
export function shortcutsMarkdown(): string {
  const out = [
    "# Keyboard shortcuts (Studio)",
    "",
    "Generated from `apps/studio/src/shortcuts.ts`; `shortcuts.test.ts` fails when this file drifts. Regenerate with `node apps/studio/src/shortcuts.docs.ts > docs/shortcuts.md`.",
    "The same list is in the app: `?`, and Settings › Shortcuts. Single keys never fire while you type in a field, nor do select all, copy, cut, paste, undo and redo (they act on the text); plain letters wait while a G jump is pending.",
    "",
  ];
  for (const id of Object.keys(SCOPES) as ScopeId[]) {
    const list = shortcutsOf(id);
    if (!list.length) continue;
    out.push(`## ${SCOPES[id].label}`, "", "| Keys | What |", "| --- | --- |");
    for (const s of list) out.push(`| ${keysLabel(s).replace(/\|/g, "\\|")} | ${s.label} |`);
    out.push("");
  }
  return out.join("\n");
}
