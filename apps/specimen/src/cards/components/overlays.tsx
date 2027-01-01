// Port of components/overlays/overlays.card.html.
import { Banner, Button, CommandPalette, Confirm, ContextMenu, DateInput, DropdownMenu, Menu, NumberInput, Popover, Select, Toast, type MenuItemData } from "@openclapper/design";
import { useState } from "preact/hooks";
import { L, Pair } from "../../kit";

const ITEMS: MenuItemData[] = [{ id: "open", label: "Open", icon: "external", kbd: "Enter" }, { id: "ren", label: "Rename", icon: "edit", kbd: "F2" }, { id: "grid", label: "Show grid", checked: true }, { separator: true }, { id: "del", label: "Move to the recycle bin", icon: "trash", kbd: "Del", danger: true }, { id: "x", label: "Share", disabled: true }];

/** A menu with submenus, two steps deep: the pointer, a click and the keys. */
const NESTED: MenuItemData[] = [
  { id: "import", label: "Import photos…", icon: "upload" },
  { id: "new", label: "New", icon: "plus", items: [
    { id: "folder", label: "Folder", icon: "folder-plus", kbd: "Shift + N" }, { id: "shot", label: "Shot", icon: "film-frame" }, { id: "sketch", label: "Sketch", icon: "brush" },
    { id: "breakdown", label: "Breakdown", icon: "script", items: [{ id: "scene", label: "Scene", icon: "scene" }, { id: "character", label: "Character", icon: "character" }, { id: "prop", label: "Prop", icon: "key" }] },
  ] },
  { id: "sort", label: "Order", icon: "arrow-up", items: [{ id: "name", label: "By name", checked: true }, { id: "date", label: "By date", checked: false }] },
  { id: "none", label: "Send to", icon: "external", disabled: true, items: [] },
  { separator: true },
  { id: "all", label: "Select everything listed", icon: "check", kbd: "Ctrl + A" },
];
function Submenus() {
  const [said, setSaid] = useState("nothing chosen"), [at, setAt] = useState<{ x: number; y: number } | null>(null);
  return (
    <>
      <div className="r">
        <DropdownMenu label="New" icon="plus" size="sm" variant="primary" items={NESTED} onSelect={setSaid} />
        <Button size="sm" onContextMenu={(e) => { e.preventDefault(); setAt({ x: e.clientX, y: e.clientY }); }}>Right-click</Button>
        <span style={{ color: "var(--text-secondary)" }}>{said}</span>
      </div>
      {at && <ContextMenu x={at.x} y={at.y} items={NESTED} onClose={() => setAt(null)} onSelect={(id) => { setAt(null); setSaid(id); }} style={{ position: "fixed", left: at.x, top: at.y }} />}
    </>
  );
}

/** Fields that open something of their own: the popover stays while one is used, a press outside both closes it, Esc closes the innermost. */
function Nested() {
  const [field, setField] = useState("set");
  const [picked, setPicked] = useState<string[]>([]);
  const [date, setDate] = useState<string | null>(null);
  return (
    <Popover maxWidth={420} trigger={<Button size="sm" icon="filter">With menus inside</Button>}>
      <div className="r" style={{ margin: 0 }}>
        <Select size="sm" aria-label="Field" value={field} onChange={setField} options={[{ value: "set", label: "Set" }, { value: "created", label: "Created" }]} />
        {field === "set"
          ? <DropdownMenu size="sm" label={picked.join(", ") || "Choose…"} items={["Harbour", "Pier"].map((x) => ({ id: x, label: x, checked: picked.includes(x) }))} onSelect={(id) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id])} />
          : <DateInput size="sm" aria-label="Date" value={date} onCommit={setDate} />}
      </div>
    </Popover>
  );
}

function Demo() {
  return (
    <div>
      <L>banner · info, warning, danger</L>
      <div style={{ display: "grid", gap: 6, marginBottom: 10 }}>
        <Banner tone="info" title="Read only" action={<Button size="sm">Request access</Button>}>You can view this project.</Banner>
        <Banner tone="warning" onDismiss={() => {}}>Offline. Changes sync when you reconnect.</Banner>
        <Banner tone="danger">Upload failed · 2 files</Banner>
      </div>
      <L>menu (cursor on Rename) · dropdown · popover</L>
      <div className="r" style={{ alignItems: "flex-start", gap: 12, marginBottom: 10 }}>
        <Menu items={ITEMS} cursor="ren" />
        <div style={{ display: "grid", gap: 8 }}>
          <DropdownMenu label="Sort" size="sm" items={[{ id: "n", label: "Name", checked: true }, { id: "d", label: "Date" }]} />
          <Popover trigger={<Button size="sm" icon="filter">Filter</Button>}><NumberInput value={24} unit="mm" /></Popover>
          <Nested />
          <Toast tone="success" action={{ label: "Undo" }}>2 photos moved</Toast>
          <Toast loading>Uploading 3 of 12</Toast>
          <Toast loading progress={{ value: 3, max: 12, label: "Photos uploaded" }} onDismiss={() => {}}>Uploading photos · 3 of 12</Toast>
        </div>
      </div>
      <L>submenus · beside the entry, at the other side where the page ends</L>
      <Submenus />
      <L>dialog · command palette (shown in a frame)</L>
      <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 8 }}>
        <div style={{ position: "relative", height: 250, border: "1px solid var(--border-window)" }}><Confirm danger title="Delete 2 photos?" message="They move to the recycle bin." confirmLabel="Delete" onCancel={() => {}} /></div>
        <div style={{ position: "relative", height: 250, border: "1px solid var(--border-window)", overflow: "hidden" }}><CommandPalette defaultQuery="" items={[{ id: "a", label: "Open files", icon: "folder", group: "Apps" }, { id: "b", label: "New window", icon: "window", kbd: "Ctrl + N", group: "Commands" }, { id: "c", label: "Switch to Dark", icon: "moon", group: "Commands" }]} /></div>
      </div>
    </div>
  );
}

export default function Card() { return <Pair Demo={Demo} />; }
