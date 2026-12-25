// The window templates beside the frame every window moves onto (window-frame.tsx): settings stay a form, browser and
// editor go once the windows that use them (Files, Shot list, Canvas) are rebuilt.
import type { ComponentChildren } from "preact";
import { AppIcon, AppWindow, BrowserLayout, Button, EditorLayout, FormField, SettingsGroup, SettingsLayout, SidebarNav, Switch, TextInput, ThumbnailTile, ToolRail, Toolbar, ToolbarSpacer, type IconName } from "@openclapper/design";

const Ph = () => <span style={{ position: "absolute", inset: 0, background: "linear-gradient(160deg,#6a6a6a,#262626 70%)" }} />;
const Win = ({ t, g, c, children }: { t: string; g: IconName; c: number; children?: ComponentChildren }) => <div style={{ position: "relative", height: 190 }}><AppWindow title={t} icon={<AppIcon kind="app" glyph={g} color={c} size={16} />} focused resizable={false} style={{ inset: 0, minWidth: 0 }}>{children}</AppWindow></div>;
const nav: { items: { id: string; label: string; icon: IconName }[] }[] = [{ items: [{ id: "a", label: "Section A", icon: "folder" }, { id: "b", label: "Section B", icon: "folder" }] }];

export default function Card() {
  return (
    <div className="one" style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 10, background: "var(--bg-desktop)" }}>
      <Win t="Browser" g="files" c={5}><BrowserLayout sidebarWidth={80} sidebar={<SidebarNav value="a" sections={nav} />} toolbar={<Toolbar><ToolbarSpacer /><Button size="sm" variant="primary" icon="plus" label="New" /></Toolbar>}><div style={{ padding: 6, display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 6 }}>{[1, 2, 3, 4].map((i) => <ThumbnailTile key={i} selected={i === 2}><Ph /></ThumbnailTile>)}</div></BrowserLayout></Win>
      <Win t="Editor" g="brush" c={1}><EditorLayout toolRail={<ToolRail value="s" tools={[{ id: "s", icon: "crosshair", label: "Select" }, { id: "b", icon: "brush", label: "Draw" }, { id: "n", icon: "note", label: "Note" }]} />} canvas={<div style={{ position: "absolute", left: 20, top: 20, width: 80, height: 54, background: "var(--surface)", border: "1px solid var(--border-control)", outline: "2px solid var(--accent)", outlineOffset: 2 }} />} /></Win>
      <Win t="Settings" g="settings" c={0}><SettingsLayout navWidth={96} value="a" sections={nav} style={{ fontSize: 12 }}><SettingsGroup title="Group"><FormField label="Field"><TextInput defaultValue="Value" /></FormField><Switch checked onChange={() => {}}>Setting</Switch></SettingsGroup></SettingsLayout></Win>
    </div>
  );
}
