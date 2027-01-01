// The frame every app window is built on (docs/design.md, "Windows"), with the two marks that have a fixed place in it.
import { useState } from "preact/hooks";
import { AppFrame, AppWindow, BAR_GAP, LockControl, PropertyList, PropertyRow, PropertySection, RENAME, SavedMark, SearchInput, SidebarNav, ToolRail, type BarChoice, type CommandMenu, type DockLayout } from "@openclapper/design";
import { L, Pair } from "../../kit";

const PANELS: DockLayout = { left: { tabs: ["list"] }, right: { tabs: ["props"] } };
const box = { position: "relative" as const, display: "flex", border: "1px solid var(--border-window)", borderRadius: 6, overflow: "hidden", marginBottom: 12 };
const fill = { padding: 12, color: "var(--text-secondary)" };

function Demo() {
  const [layout, setLayout] = useState(PANELS);
  const [small, setSmall] = useState<DockLayout>({ left: { tabs: ["tools"] }, bottom: { tabs: ["files", "props"], active: "props" } });
  const [name, setName] = useState("Hall, night");
  const [editing, setEditing] = useState(false);
  const [view, setView] = useState("a");
  const [q, setQ] = useState("");
  const [choice, setChoice] = useState<BarChoice>({}), [marks, setMarks] = useState(true);
  const menus: CommandMenu[] = [
    { id: "file", label: "File", entries: [{ id: "new", label: "New", icon: "plus", items: [{ id: "new-shot", label: "Shot", icon: "film-frame" }, { id: "new-set", label: "Set", icon: "home" }] }, "-", { id: RENAME, label: "Rename", icon: "edit" }, { id: "copy", label: "Duplicate", icon: "copy" }, "-", { id: "bin", label: "Move to the recycle bin", icon: "trash", danger: true }] },
    { id: "edit", label: "Edit", entries: [{ id: "undo", label: "Undo", icon: "undo", kbd: "Ctrl + Z", disabled: true }] },
    { id: "view", label: "View", entries: [{ id: "view", label: "Shown as", inline: true, value: view, pick: setView, options: [{ value: "a", label: "Cards", icon: "grid" }, { value: "b", label: "List", icon: "list" }] }, "-", { id: "marks", label: "Marks", icon: "flag", checked: marks, run: () => setMarks(!marks) }] },
    { id: "clip", label: "Clip", entries: [{ id: "add", label: "Add a clip", icon: "plus", button: { text: "Add", primary: true } }] },
  ];
  return (
    <div>
      <L>window frame · in the title bar the slate, the name, the menus, saved and lock · below it the bar with the chosen buttons (View › Toolbar) · panels one can hide (Panels) · status bar · too narrow here for the row of menus beside the lock: they are behind one button</L>
      <div style={{ ...box, height: 320 }}>
        <AppWindow title="Shot" focused resizable={false} onClose={() => {}} onMinimize={() => {}} onMaximize={() => {}} closeKey="Ctrl + Alt + W" style={{ inset: 0, minWidth: 0 }}>
          <AppFrame slate={{ kind: "file", glyph: "film-frame", color: 1 }} name={name} onRename={editing ? setName : undefined} menus={menus} toolbar={{ first: ["add", BAR_GAP, "view"], choice, onChange: setChoice }}
            lock={<LockControl what="shot" editing={editing} by={null} onEdit={() => setEditing(true)} onStop={() => setEditing(false)} />}
            saved={editing && <SavedMark state="saved" />}
            search={<SearchInput size="sm" value={q} onChange={setQ} placeholder="Names" style={{ width: 140 }} />}
            dock={{ layout, onLayoutChange: setLayout, onReset: () => setLayout(PANELS), zoneSizes: { left: 110, right: 160 }, panels: [
              { id: "list", title: "Files", icon: "folder", body: <SidebarNav value="a" sections={[{ items: [{ id: "a", label: "Hall, night" }, { id: "b", label: "Yard" }] }]} /> },
              { id: "props", title: "Properties", icon: "info", body: <PropertyList><PropertySection title="Shot" icon="film-frame"><PropertyRow label="Takes" value="4" numeric /></PropertySection></PropertyList> },
            ] }}
            status={<>12 files · <strong>1 selected</strong></>}>
            <div style={fill}>What the window is about</div>
          </AppFrame>
        </AppWindow>
      </div>
      <L>the row of menus · no button chosen: no bar</L>
      <div style={{ ...box, height: 130, width: 340 }}>
        <AppWindow title="Shot" focused resizable={false} onClose={() => {}} style={{ inset: 0, minWidth: 0 }}><AppFrame slate={{ kind: "app", glyph: "film-frame", color: 1 }} name="Shot" menus={menus} toolbar={{ first: [], choice: {}, onChange: () => {} }} status="0 files"><div style={fill}>The list</div></AppFrame></AppWindow>
      </div>
      <L>on a small screen, in the phone app, where there is no title bar · the menus behind the bar's first button, one list at a time · tools as a strip, one panel at a time as a sheet that is pulled by its head</L>
      <div style={{ ...box, width: 390, height: 460 }}>
        <AppFrame slate={{ kind: "file", glyph: "board", color: 13 }} name="Board" lock={<LockControl what="board" editing />} saved={<SavedMark state="saved" />} menus={menus} toolbar={{ first: ["add"], choice: {}, onChange: () => {} }}
          dock={{ sheets: "below", layout: small, onLayoutChange: setSmall, onReset: () => {}, panels: [
            { id: "tools", title: "Tools", slim: true, body: <ToolRail value="select" tools={[{ id: "select", icon: "cursor", label: "Move" }, { id: "pen", icon: "pencil", label: "Pen" }, { id: "text", icon: "text", label: "Text" }]} /> },
            { id: "files", title: "Files", icon: "folder", tall: true, body: <div style={fill}>A list</div> },
            { id: "props", title: "Properties", icon: "info", body: <div style={fill}>What is selected</div> },
          ] }}
          status="6 files">
          <div style={fill}>The surface</div>
        </AppFrame>
      </div>
      <L>edit lock · you edit · nobody · someone else · another window of yours</L>
      <div style={{ display: "grid", justifyItems: "start", gap: 8, marginBottom: 12 }}>
        <LockControl what="shot" editing />
        <LockControl what="shot" editing={false} by={null} />
        <LockControl what="shot" editing={false} by="Mara" />
        <LockControl what="shot" editing={false} by="You" onTakeOver={() => {}} />
      </div>
      <L>saved by itself · stored · about to be · being · not possible</L>
      <div style={{ display: "flex", gap: 16 }}><SavedMark state="saved" /><SavedMark state="changed" /><SavedMark state="saving" /><SavedMark state="unsaved" /></div>
    </div>
  );
}

export default function Card() { return <Pair Demo={Demo} />; }
