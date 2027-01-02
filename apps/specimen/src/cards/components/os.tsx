// Port of components/os/os.card.html.
import { AppIcon, AppWindow, Banner, BootPanel, BootText, BootTitle, Button, EnvMarker, FileTile, folderLook, Launcher, Link, ProjectPicker, SignIn, SnapGrip, StatusBar, TaskView, Taskbar, TaskbarClock, type Task, type TaskbarRule, Toolbar, ToolbarSpacer, type IconName } from "@openclapper/design";
import { Fragment } from "preact";
import { L, Pair } from "../../kit";

const SIZES = [16, 20, 24, 32, 48];
/** Apps, and what each opens: the same glyph and colour, striped and plain. */
const KINDS: [string, string, IconName, number][] = [["Files", "Folder", "folder", 5], ["Shot", "Shot 012", "film-frame", 1], ["Sketch", "Sketch 019", "brush", 7], ["Timeline", "Day 1", "tracks", 6], ["Settings", "Naming", "settings", 0], ["Recycle bin", "", "trash", 12]];

const ai = (g: IconName, c: number, s?: number) => <AppIcon kind="app" glyph={g} color={c} size={s || 16} />;

const MANY: Task[] = [["First cut", "Timeline", "tracks", 6], ["12A, wide", "Shot", "film-frame", 1], ["12B, over the shoulder", "Shot", "film-frame", 1], ["Scouting", "Files", "folder", 5], ["Harbour", "Files", "folder", 5], ["13, the gate closes", "Shot", "film-frame", 1]].map(([title, app, g, c], i) => ({ id: `m${i}`, title: title as string, app: app as string, appName: app as string, used: i, opened: i, icon: ai(g as IconName, c as number, 20), state: i === 1 ? "active" : i === 3 ? "minimized" : "running" }));

function Demo() {
  return (
    <div>
      <L>window · focused and unfocused, with toolbar and status bar</L>
      <div style={{ position: "relative", height: 150, background: "var(--bg-desktop)", marginBottom: 10 }}>
        <AppWindow title="Inspector" icon={ai("lens", 6)} onClose={() => {}} style={{ left: 140, top: 8, width: 150, height: 100 }} />
        <AppWindow title="Files · Scouting" icon={ai("folder", 5)} focused onMinimize={() => {}} onMaximize={() => {}} onClose={() => {}} style={{ left: 8, top: 28, width: 220, height: 114 }}
          toolbar={<Toolbar><Button variant="quiet" size="sm" icon="chevron-left" label="Back" /><ToolbarSpacer /><Button size="sm" variant="primary" icon="plus">Import</Button></Toolbar>}
          statusBar={<StatusBar>24 items</StatusBar>} />
      </div>
      <L>taskbar · pinned apps, pinned files apart with the shortcut's arrow, windows (active, running, minimised), system area</L>
      <div style={{ position: "relative", height: "var(--taskbar-h)", marginBottom: 10 }}>
        <Taskbar style={{ position: "absolute" }} pinned={[{ id: "pf", title: "Files", icon: <AppIcon kind="app" glyph="folder" color={5} size={20} /> }]} files={[{ id: "f1", title: "Harbour", icon: <AppIcon kind="folder" glyph="folder" color={5} size={20} /> }, { id: "f2", title: "First cut", icon: <AppIcon kind="file" glyph="tracks" color={6} size={20} /> }]} tasks={[{ id: "f", title: "Files", icon: ai("folder", 5), state: "active" }, { id: "i", title: "Inspector", icon: ai("lens", 6), state: "running" }, { id: "t", title: "Timeline", icon: ai("tracks", 8), state: "minimized" }]}>
          <EnvMarker env="staging" /><TaskbarClock>14:32</TaskbarClock>
        </Taskbar>
      </div>
      <L>taskbar · more windows than room: the names shrink, then icons, then the rest behind » (click it); a button with the windows of one app</L>
      {([[700, {}], [460, {}], [330, {}], [330, { combine: "always" }], [330, { names: "always", count: "text" }]] as [number, Partial<TaskbarRule>][]).map(([w, rule], i) => (
        <div key={i} style={{ position: "relative", width: w, maxWidth: "100%", height: "var(--taskbar-h)", marginBottom: 6 }}>
          <Taskbar style={{ position: "absolute" }} rule={rule} pinned={[{ id: "pf", title: "Files", icon: ai("folder", 5, 20) }]} tasks={MANY}><TaskbarClock>14:32</TaskbarClock></Taskbar>
        </div>
      ))}
      <L>app icons at 16, 20, 24, 32, 48 px · an app is striped (two stripes under 24 px), its file plain</L>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, max-content)", gap: "4px 32px", marginBottom: 10, fontSize: 12 }}>
        {KINDS.map(([app, file, g, c]) => (
          <Fragment key={app}>
            <div className="r">{SIZES.map((s) => <AppIcon key={s} kind="app" glyph={g} color={c} size={s} />)}{app}</div>
            <div className="r">{file && <>{SIZES.map((s) => <AppIcon key={s} kind="file" glyph={g} color={c} size={s} />)}{file}</>}</div>
          </Fragment>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 12 }}>
        <div>
          <L>file tiles · icon size: selected, shortcut, drop target, image</L>
          <div className="r" style={{ alignItems: "flex-start", gap: 2 }}><FileTile kind="folder" name="Scouting" selected /><FileTile kind="folder" name="Day 2" dropTarget /><FileTile kind="file" name="Notes.md" shortcut /><FileTile kind="image" name="Ref_04.jpg" /></div>
          <L>icon labels · two lines then ellipsis · selected shows up to four · shortcut badge bottom-left</L>
          <div className="r" style={{ alignItems: "flex-start", gap: 2, minHeight: 112 }}><FileTile kind="file" name="Call sheet day 2 harbour exteriors final.md" /><FileTile kind="file" name="Call sheet day 2 harbour exteriors final.md" selected /><FileTile kind="file" name="Call sheet.md" shortcut /><FileTile kind="folder" name="Scouting" shortcut selected /></div>
          <L>list size</L>
          <FileTile kind="folder" view="list" name="Scouting" meta="24 items" /><FileTile kind="image" view="list" name="Ref_04.jpg" meta="4.2 MB" selected />
          <L>environment</L>
          <div className="r"><EnvMarker /><EnvMarker env="staging" /><EnvMarker env="development" /></div>
          <L>a collection: the photo's colour, its own is a dot beside it · an extension that is off</L>
          <div className="r">{SIZES.map((s) => <AppIcon key={s} kind="file" glyph="collection" color={4} size={s} />)}<AppIcon kind="app" glyph="sun" size={32} off /></div>
          <L>a folder of one's own is plain; a glyph on it means a fixed one: a default folder in its type's colour, the Desktop and Settings in grey</L>
          <div className="r">{SIZES.map((s) => <AppIcon key={s} kind="folder" {...folderLook(null)} size={s} />)}{SIZES.map((s) => <AppIcon key={`s${s}`} kind="folder" {...folderLook("shot")} size={s} />)}</div>
          <div className="r">{["photo", "set", "location", "sketch", "board", "shotlist", "timeline", "script", "breakdown", "character", "flow", "desktop", "settings"].map((k) => <AppIcon key={k} kind="folder" {...folderLook(k)} size={32} label={k} />)}</div>
          <L>app icon colours 0 to 12</L>
          <div className="r">{Array.from({ length: 14 }, (_, i) => <AppIcon key={i} kind="app" glyph="camera" color={i} size={32} label={`colour ${i}`} />)}</div>
        </div>
        <div style={{ position: "relative" }}>
          <Launcher style={{ position: "static", width: "100%" }} apps={[{ id: "f", label: "Files", glyph: "folder", color: 5 }, { id: "c", label: "Camera", glyph: "camera", color: 1 }, { id: "m", label: "Map", glyph: "map", color: 3 }, { id: "t", label: "Timeline", glyph: "tracks", color: 8 }, { id: "s", label: "Settings", glyph: "sliders" }]} extensions={[{ id: "l", label: "Lights", glyph: "sun", color: 2 }, { id: "x", label: "Flows", glyph: "keyframes", enabled: false }]} />
        </div>
      </div>
      <L>snap grip · between two snapped windows (hover it)</L>
      <div style={{ position: "relative", height: 110, background: "var(--bg-desktop)", marginBottom: 10 }}>
        <AppWindow title="Files" icon={ai("folder", 5)} focused state="snap-left" />
        <AppWindow title="Inspector" icon={ai("lens", 6)} state="snap-right" />
        <SnapGrip />
      </div>
      <L>task view · desktops as tiles, the windows of the one under the pointer as cards</L>
      <div style={{ position: "relative", height: 260, marginBottom: 10, overflow: "hidden" }}>
        <TaskView current="d1" onDesk={() => {}} onWindow={() => {}} onAdd={() => {}}
          desks={[{ id: "d1", label: "Prep", windows: [{ id: "f", title: "Files", icon: ai("folder", 5), box: { x: 0.05, y: 0.08, w: 0.55, h: 0.6 } }, { id: "i", title: "Inspector", icon: ai("lens", 6), box: { x: 0.64, y: 0.08, w: 0.3, h: 0.8 } }] }, { id: "d2", label: "Edit", windows: [{ id: "t", title: "Timeline", icon: ai("tracks", 8) }] }]} />
      </div>
      <L>boot screens · what signing in answered, and where else to go; a page that only says something</L>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 12, marginBottom: 10 }}>
        <div style={{ position: "relative", height: 470 }}><SignIn notice={<Banner tone="info" icon="hourglass" title="Waiting for approval">An administrator has not decided on your account yet. A mail tells you when you can sign in.</Banner>} links={<><Link href="#">Create an account</Link><Link href="#">Forgot password?</Link></>} onSubmit={() => {}} /></div>
        <div style={{ position: "relative", height: 470 }}><BootPanel links={<Link href="#">Sign in</Link>}><BootTitle icon="mail">Check your mail</BootTitle><BootText>We sent a mail to <strong>ada@example.com</strong>. Open the link in it to confirm your address.</BootText><Button icon="send">Send again</Button></BootPanel></div>
      </div>
      <L>boot screens · a passkey beside the form, and first in a browser that made one</L>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 12, marginBottom: 10 }}>
        <div style={{ position: "relative", height: 420 }}><SignIn passkey={{ onUse: () => {} }} onSubmit={() => {}} /></div>
        <div style={{ position: "relative", height: 420 }}><SignIn passkey={{ first: true, onUse: () => {} }} onSubmit={() => {}} /></div>
      </div>
      <L>boot screens · sign in, then the project picker</L>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 12 }}>
        <div style={{ position: "relative", height: 330 }}><SignIn env="staging" onSubmit={() => {}} /></div>
        <div style={{ position: "relative", height: 330 }}>
          <ProjectPicker env="staging" user="Ada Okafor" onPick={() => {}} onNew={() => {}} onSignOut={() => {}}
            projects={[{ id: "a", name: "Harbour film", meta: "12 Nov" }, { id: "b", name: "Night shoot tests", meta: "3 Nov" }]} />
        </div>
      </div>
    </div>
  );
}

export default function Card() { return <Pair Demo={Demo} />; }
