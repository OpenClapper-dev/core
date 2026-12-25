// The frame every app window is built on (docs/design.md, "Windows"), with the two marks that have a fixed place in it.
import { useState } from "preact/hooks";
import { AppFrame, Button, LockControl, PropertyList, PropertyRow, PropertySection, SavedMark, SearchInput, Segmented, SidebarNav, type DockLayout } from "@openclapper/design";
import { L, Pair } from "../../kit";

const PANELS: DockLayout = { left: { tabs: ["list"] }, right: { tabs: ["props"] } };
const box = { display: "flex", border: "1px solid var(--border-window)", borderRadius: 6, overflow: "hidden", marginBottom: 12 };
const fill = { padding: 12, color: "var(--text-secondary)" };

function Demo() {
  const [layout, setLayout] = useState(PANELS);
  const [name, setName] = useState("Hall, night");
  const [editing, setEditing] = useState(false);
  const [view, setView] = useState("a");
  const [q, setQ] = useState("");
  return (
    <div>
      <L>window frame · slate, name, lock, saved, tools · views, main action, ⋯ · a second bar · panels · status bar</L>
      <div style={{ ...box, height: 280 }}>
        <AppFrame slate={{ kind: "file", glyph: "slate", color: 1 }} name={name} onRename={editing ? setName : undefined}
          lock={<LockControl what="shot" editing={editing} by={null} onEdit={() => setEditing(true)} onStop={() => setEditing(false)} />}
          saved={editing && <SavedMark state="saved" />}
          views={<Segmented label="View" value={view} onChange={setView} options={[{ value: "a", icon: "grid", title: "Cards" }, { value: "b", icon: "list", title: "Table" }]} />}
          action={<Button size="sm" variant="primary" icon="plus" label="Add" />}
          menu={[{ id: "dup", label: "Duplicate", icon: "copy", run: () => {} }, { id: "delete", label: "Delete…", icon: "trash", danger: true, run: () => {} }]}
          second={<SearchInput size="sm" value={q} onChange={setQ} placeholder="Names" style={{ width: 140 }} />}
          dock={{ layout, onLayoutChange: setLayout, onReset: () => setLayout(PANELS), zoneSizes: { left: 110, right: 160 }, panels: [
            { id: "list", title: "Files", icon: "folder", body: <SidebarNav value="a" sections={[{ items: [{ id: "a", label: "Hall, night" }, { id: "b", label: "Yard" }] }]} /> },
            { id: "props", title: "Properties", icon: "info", body: <PropertyList><PropertySection title="Shot" icon="slate"><PropertyRow label="Takes" value="4" numeric /></PropertySection></PropertyList> },
          ] }}
          status={<>12 entries · <strong>1 chosen</strong></>}>
          <div style={fill}>What the window is about</div>
        </AppFrame>
      </div>
      <L>no panels, a fixed name · ⋯ holds the window's own entries</L>
      <div style={{ ...box, height: 110 }}>
        <AppFrame slate={{ kind: "app", glyph: "trash", color: 12 }} name="Recycle bin" action={<Button size="sm" icon="history" disabled>Restore</Button>} menu={[{ id: "empty", label: "Empty the bin…", icon: "trash", danger: true, run: () => {} }]} status="0 entries"><div style={fill}>The list</div></AppFrame>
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
