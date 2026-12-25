// Text review (#538): the proposed changes to the design system's default texts. Only texts to reword or remove are listed;
// `to: null` means the text goes. Ids are stable: new rows are appended.
import type { TextChange } from "./types";

export const DESIGN: TextChange[] = [
  {"id":"D-001","area":"Windows","where":"More menu of every app window (AppFrame's default)","file":"packages/design/src/layouts/AppFrame.tsx:56","kind":"label","old":"Panels back to their places","to":"Reset panels","why":"Name of an action: a verb and a noun (see S-006)"},
  {"id":"D-002","area":"Panels","where":"Tooltip of a docked panel's tab","file":"packages/design/src/layout/Dock.tsx:100","kind":"tooltip","old":"{Panel}: drag to put this panel elsewhere, or use the arrow keys; Alt with an arrow moves it among its tabs","to":"Drag to move the panel","why":"Three instructions on every hover; the keys are in Settings › Shortcuts"},
  {"id":"D-003","area":"Panels","where":"Tooltip of the splitter between docked panels","file":"packages/design/src/layout/Dock.tsx:185","kind":"tooltip","old":"Drag to share the room","to":"Drag to resize","why":"The same handle says “Drag to resize” elsewhere"},
  {"id":"D-004","area":"Panels","where":"Tooltip of a collapsed side panel","file":"packages/design/src/layout/ResizablePanel.tsx:34","kind":"tooltip","old":"Open the panel (click, or drag)","to":"Open the panel","why":"How to press a button needs no saying"},
  {"id":"D-005","area":"Editing","where":"Tooltip of Stop editing","file":"packages/design/src/layouts/LockControl.tsx:19","kind":"tooltip","old":"Save, let the {file} go and keep watching it: someone else can edit it now","to":"Saves it; someone else can edit it then","why":"Consequence in the user's words (“let go”, “watching” are the lock's)"},
  {"id":"D-006","area":"Sign-in","where":"Project picker › line under the title","file":"packages/design/src/os/ProjectPicker.tsx:23","kind":"hint","old":"Open a project to start the desktop","to":null,"why":"Narration: the list of projects is the instruction"},
  {"id":"D-007","area":"Task view","where":"Hint line at the bottom","file":"packages/design/src/os/TaskView.tsx:119","kind":"hint","old":"Drag a window onto a desktop to move it · double-click a name to rename · Esc to leave","to":"Drag a window onto a desktop to move it · Esc to leave","why":"The name has its own tooltip “Double-click to rename”"},
];
