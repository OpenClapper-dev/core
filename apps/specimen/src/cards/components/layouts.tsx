// The form of a settings window, inside the frame every window has (window-frame.tsx).
import type { ComponentChildren } from "preact";
import { AppIcon, AppWindow, FormField, SettingsGroup, SettingsLayout, Switch, TextInput, type IconName } from "@openclapper/design";

const Win = ({ t, g, c, children }: { t: string; g: IconName; c: number; children?: ComponentChildren }) => <div style={{ position: "relative", height: 190 }}><AppWindow title={t} icon={<AppIcon kind="app" glyph={g} color={c} size={16} />} focused resizable={false} style={{ inset: 0, minWidth: 0 }}>{children}</AppWindow></div>;
const nav: { items: { id: string; label: string; icon: IconName }[] }[] = [{ items: [{ id: "a", label: "Section A", icon: "folder" }, { id: "b", label: "Section B", icon: "folder" }] }];

export default function Card() {
  return (
    <div className="one" style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 10, background: "var(--bg-desktop)" }}>
      <Win t="Settings" g="settings" c={0}><SettingsLayout navWidth={96} value="a" sections={nav} style={{ fontSize: 12 }}><SettingsGroup title="Group"><FormField label="Field"><TextInput defaultValue="Value" /></FormField><Switch checked onChange={() => {}}>Setting</Switch></SettingsGroup></SettingsLayout></Win>
    </div>
  );
}
