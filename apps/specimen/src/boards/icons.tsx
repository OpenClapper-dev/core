// Icon workshop (#536): one rule for the slate icons. Today there is one drawing whose stripes vanish below 24 px, so
// "striped or filled" depends on the size. Proposed: striped = an app, filled = a file, at every size; and something
// else for device types. The proposed icon is drawn here (Slate), beside today's AppIcon. Removed once decided.
import "./icons.css";
import type { ComponentChildren } from "preact";
import { AppIcon, Icon, type IconName } from "@openclapper/design";
import { defineBoard, useParam } from "../board";

type Small = "three" | "two" | "one";
// The tile on AppIcon's 32-unit grid.
const TILE = "M7 0h18a7 7 0 0 1 7 7v18a7 7 0 0 1-7 7H7a7 7 0 0 1-7-7V7a7 7 0 0 1 7-7z";
const STICK = "M0 9V7a7 7 0 0 1 7-7h18a7 7 0 0 1 7 7v2z";
const STRIPES: Record<Small, string> = {
  three: "M7 0h4.5l-3 9H4zM14.5 0H19l-3 9h-4.5zM22 0h4.5l-3 9H19z",
  two: "M8 0h6.5l-3 9H5zM20.5 0H27l-3 9h-6.5z",
  one: "M13 0h9l-3 9h-9z",
};

/** The proposed slate: an app's stick is striped at every size (fewer, wider stripes when small), a file's is plain. */
function Slate({ kind, glyph, color, size, small = "two" }: { kind: "app" | "file"; glyph: IconName; color: number; size: number; small?: Small }) {
  const g = size <= 16 ? 10 : size <= 20 ? 12 : (() => { const e = 2 * Math.round((size * 0.53) / 2); return (size - e) % 2 === 0 ? e : e - 1; })();
  const stick = (size * 9) / 32, top = Math.round(stick + (size - stick - g) / 2);
  return (
    <span className="oc-appicon" style={{ width: size, height: size, "--oc-stick": `var(--app-${color})` }}>
      <svg className="oc-appicon__tile" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <path d={TILE} fill="var(--app-body)" /><path d={STICK} fill="var(--oc-stick)" />
        {kind === "app" && <path d={STRIPES[size >= 24 ? "three" : small]} fill="var(--app-body)" />}
        <rect x={16 / size} y={16 / size} width={32 - 32 / size} height={32 - 32 / size} rx={7 - 16 / size} fill="none" stroke="var(--app-rim)" stroke-width={32 / size} />
      </svg>
      <Icon className="oc-appicon__glyph" name={glyph} size={g} style={{ left: (size - g) / 2, top }} />
    </span>
  );
}

const APPS: [string, IconName, number][] = [["Files", "folder", 5], ["Photo", "image", 4], ["Shot", "slate", 1], ["Set", "home", 2], ["Location", "location", 3], ["Canvas", "brush", 7], ["Timeline", "timeline", 6], ["Camera layouts", "camera-layout", 10], ["Devices", "mobile", 9], ["Optics presets", "lens", 8], ["Shot list", "list", 11], ["Recycle bin", "trash", 12], ["Settings", "settings", 0]];
const FILES: [string, IconName, number][] = [["Folder", "folder", 5], ["Photo", "image", 4], ["Collection", "layers", 4], ["Shot", "slate", 1], ["Progression", "slideshow", 10], ["Set", "home", 2], ["Location", "location", 3], ["Canvas", "brush", 7], ["Timeline", "timeline", 6], ["Layout", "camera-layout", 10], ["Preset", "lens", 8], ["Filter", "filter", 8], ["Property", "tag", 0]];
const SIZES = [16, 20, 24, 32, 48];
const Pad = ({ children }: { children: ComponentChildren }) => <div className="ic-pad">{children}</div>;
const useSmall = () => useParam("small", "two") as unknown as [Small, (v: string | null) => void];

function Today() {
  return (
    <Pad>
      <p className="ic-hint">Today's one drawing (<code>AppIcon</code>) at the sizes the Studio uses. Left of the line the stripes are left out, so the same Shot is "filled" in a list row and "striped" in a toolbar. An app and its file are the same icon.</p>
      <table className="ic-table"><thead><tr><th />{SIZES.map((s) => <th key={s} className={s === 24 ? "ic-cut" : ""}>{s} px</th>)}</tr></thead>
        <tbody>{APPS.slice(0, 7).map(([n, g, c]) => <tr key={n}><th>{n}</th>{SIZES.map((s) => <td key={s} className={s === 24 ? "ic-cut" : ""}><AppIcon glyph={g} color={c} size={s} /></td>)}</tr>)}</tbody></table>
    </Pad>
  );
}
function Rule() {
  const [small, setSmall] = useSmall();
  return (
    <Pad>
      <p className="ic-hint">Proposed. <strong>An app is striped, a file is plain</strong>, at every size. Below 24 px three stripes turn to mush, so a small app icon gets fewer, wider ones: pick how many.</p>
      <p className="ic-pick">Small stripes: {(["two", "one", "three"] as Small[]).map((v) => <button key={v} type="button" className={small === v ? "is-on" : ""} onClick={() => setSmall(v === "two" ? null : v)}>{v === "two" ? "Two" : v === "one" ? "One band" : "Three, as large"}</button>)}</p>
      <table className="ic-table"><thead><tr><th />{SIZES.map((s) => <th key={s} colSpan={2}>{s} px</th>)}</tr><tr><th />{SIZES.map((s) => <><th key={`a${s}`}>app</th><th key={`f${s}`}>file</th></>)}</tr></thead>
        <tbody>{[["Shot", "slate", 1], ["Canvas", "brush", 7], ["Timeline", "timeline", 6], ["Files / Folder", "folder", 5], ["Photo", "image", 4], ["Settings", "settings", 0], ["Recycle bin", "trash", 12]].map(([n, g, c]) => <tr key={n as string}><th>{n}</th>{SIZES.map((s) => <><td key={`a${s}`}><Slate kind="app" glyph={g as IconName} color={c as number} size={s} small={small} /></td><td key={`f${s}`}><Slate kind="file" glyph={g as IconName} color={c as number} size={s} /></td></>)}</tr>)}</tbody></table>
    </Pad>
  );
}
function Places() {
  const [small] = useSmall();
  const A = (p: { g: IconName; c: number; s: number }) => <Slate kind="app" glyph={p.g} color={p.c} size={p.s} small={small} />;
  const F = (p: { g: IconName; c: number; s: number }) => <Slate kind="file" glyph={p.g} color={p.c} size={p.s} />;
  return (
    <Pad>
      <p className="ic-hint">The rule where the icons live. Everything that <em>launches or is a program</em> is striped; everything that <em>is a thing you made</em> is plain.</p>
      <h5>Launcher (apps, 32 px)</h5>
      <div className="ic-row">{APPS.slice(0, 8).map(([n, g, c]) => <span key={n} className="ic-tile"><A g={g} c={c} s={32} />{n}</span>)}</div>
      <h5>Taskbar (pinned apps and open windows, 20 px)</h5>
      <div className="ic-bar">{APPS.slice(0, 6).map(([n, g, c]) => <span key={n} title={n}><A g={g} c={c} s={20} /></span>)}<i /><span className="ic-task"><A g="slate" c={1} s={20} />Shot 012</span><span className="ic-task"><A g="brush" c={7} s={20} />Canvas 019</span></div>
      <h5>A window: its title bar is the app (16 px), its toolbar the open file (24 px)</h5>
      <div className="ic-win"><div className="ic-win__bar"><A g="slate" c={1} s={16} />Shot</div><div className="ic-win__tool"><F g="slate" c={1} s={24} /><strong>Shot 012</strong></div></div>
      <div className="ic-win"><div className="ic-win__bar"><A g="slate" c={1} s={16} />Shot</div><div className="ic-win__tool"><A g="slate" c={1} s={24} /><strong>Shots</strong><em>no file open: the app itself</em></div></div>
      <h5>Files, list rows (20 px) and a reference chip (16 px)</h5>
      <div className="ic-list">{FILES.slice(0, 7).map(([n, g, c]) => <span key={n}><F g={g} c={c} s={20} />{n === "Folder" ? "Scouting" : `${n} 0${g.length}`}</span>)}</div>
      <p className="ic-chips"><span><F g="home" c={2} s={16} />Hall</span><span><F g="location" c={3} s={16} />Old mill</span></p>
      <h5>Desktop (36 px): files are plain, a shortcut to an app is striped</h5>
      <div className="ic-row"><span className="ic-tile"><F g="folder" c={5} s={36} />Scouting</span><span className="ic-tile"><F g="slate" c={1} s={36} />Shot 012</span><span className="ic-tile"><A g="timeline" c={6} s={36} />Timeline</span><span className="ic-tile"><A g="trash" c={12} s={36} />Recycle bin</span></div>
    </Pad>
  );
}
const DEVICES: [string, IconName, number][] = [["Phone", "mobile", 6], ["Tablet", "tablet", 6], ["Light", "light-fixture", 3], ["Battery", "battery", 4], ["Camera", "video", 8]];
function Devices() {
  const variants: [string, string, (g: IconName, c: number, s: number) => ComponentChildren][] = [
    ["Today", "the slate, in the type's colour: reads as an app", (g, c, s) => <AppIcon glyph={g} color={c} size={s} />],
    ["A · Neutral tile", "the dark tile without a clapstick; the type's colour is gone", (g, _c, s) => <span className="ic-dev ic-dev--tile" style={{ width: s, height: s }}><Icon name={g} size={Math.round(s * 0.6)} /></span>],
    ["B · Round badge", "a circle in the type's colour: clearly not a slate, keeps the colour", (g, c, s) => <span className="ic-dev ic-dev--round" style={{ width: s, height: s, background: `var(--app-${c})` }}><Icon name={g} size={Math.round(s * 0.6)} /></span>],
    ["C · Plain glyph", "no tile at all, as glyphs elsewhere in the interface", (g, _c, s) => <span className="ic-dev" style={{ width: s, height: s }}><Icon name={g} size={Math.round(s * 0.8)} /></span>],
  ];
  return (
    <Pad>
      <p className="ic-hint">Device types are hardware, not apps and not files. Each row is one way to draw them, as a card's head (32 px), a table cell (16 px) and a filter tab (20 px).</p>
      {variants.map(([name, why, draw]) => (
        <section key={name} className="ic-devrow">
          <h5>{name} <em>{why}</em></h5>
          <div className="ic-row">{DEVICES.map(([n, g, c]) => <span key={n} className="ic-card">{draw(g, c, 32)}<span><strong>{n === "Light" ? "Aputure MC 3" : n === "Battery" ? "V-mount 2" : n === "Camera" ? "A-cam" : `Owner's ${n.toLowerCase()}`}</strong><small>{n}</small></span></span>)}</div>
          <div className="ic-row ic-row--small">{DEVICES.map(([n, g, c]) => <span key={n} className="ic-cell">{draw(g, c, 16)}{n}</span>)}<i />{DEVICES.slice(2).map(([n, g, c]) => <span key={n} className="ic-tab">{draw(g, c, 20)}{n === "Battery" ? "Batteries" : `${n}s`}</span>)}</div>
        </section>
      ))}
    </Pad>
  );
}

export default defineBoard({
  name: "Icon workshop",
  issue: 536,
  rows: [
    {
      heading: "Slate icons: one rule",
      note: <>
        <p><strong>Found:</strong> there is no "filled" slate. There is one drawing, and it drops its stripes below 24 px because they turn to mush. So whether an icon is striped depends only on its size, and an app and its files share one icon. The decision "striped = app, filled = file" was never built. The phone app and the admin board use no slates at all, only plain glyphs, so the rule is a Studio rule.</p>
        <p>Light and Dark: the switch in the board's bar. The slate itself is the same in both themes.</p>
      </>,
      frames: [{ id: "today", title: "Today: stripes depend on the size", size: { w: 620, h: 430 }, Component: Today }],
    },
    {
      heading: "Proposed rule: striped = app, plain = file",
      note: <p>The choice of small stripes is kept in the link and applies to the next frame too.</p>,
      frames: [
        { id: "rule", title: "App and file at every size", size: { w: 860, h: 520 }, Component: Rule },
        { id: "places", title: "The rule in place", size: { w: 760, h: 900 }, Component: Places },
      ],
    },
    {
      heading: "Device types",
      frames: [{ id: "devices", title: "Four ways to draw a device type", size: { w: 980, h: 760 }, Component: Devices }],
    },
    {
      heading: "To settle",
      note: <ol>
        <li><strong>The rule.</strong> Striped = an app: the launcher, taskbar pins and tasks, a window's title bar, the task view, a shortcut to an app, an app's start screen. Plain = a file: list rows, cards' marks, reference chips, desktop files, the slate before the name in a window's toolbar when a file is open.</li>
        <li><strong>Small stripes:</strong> two, one band, or three as large.</li>
        <li><strong>Colour:</strong> a file type has the colour of the app that opens it (Shot and a shot are both orange). Types no app of their own opens keep theirs: folder and Files (blue), collection with Photo (teal), progression (cyan), filter (pink).</li>
        <li><strong>Things that are neither</strong> and use a slate today, proposed:
          <ul>
            <li>The Recycle bin: an app (striped), also on the desktop.</li>
            <li>The Master timeline (a film glyph on the Shot app's orange today): the Timeline app's own icon, striped, since it is a view of that app.</li>
            <li>A collection's tinted "layers" tile (the slate with its background overridden): a plain file slate with the collection's colour as its stick.</li>
            <li>Project, property, naming pattern, settings: files (plain).</li>
            <li>An extension that is off: the dashed outline stays.</li>
          </ul></li>
        <li><strong>Device types:</strong> A, B or C.</li>
        <li><strong>In code:</strong> <code>AppIcon</code> gets <code>kind: "app" | "file"</code> with no default, so every use has to say which it is; the rule goes into <code>docs/design.md</code>.</li>
      </ol>,
    },
  ],
});
