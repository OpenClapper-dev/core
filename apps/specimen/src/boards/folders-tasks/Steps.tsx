// Where a new file goes (#746), as moments: made from an app, imported, taken with the phone; and the phone's Files
// tab and the desktop with the default folders.
import type { ComponentChildren } from "preact";
import { AppFrame, AppWindow, BottomTabs, Button, Desktop, Dialog, FileCard, FileTile, HeaderAction, Icon, Kbd, List, ListRow, Screen, ScreenHeader, Switch, Toast } from "@openclapper/design";
import { BREAKDOWN, FLOWS, TOP, homeOf, type Def } from "./data";
import { DefIcon, OwnIcon, both } from "./Icons";

const TABS = [{ id: "camera", label: "Camera", icon: "camera" as const }, { id: "files", label: "Files", icon: "folder" as const }, { id: "shots", label: "Shots", icon: "film-frame" as const }, { id: "list", label: "Shot list", icon: "list" as const }, { id: "settings", label: "Settings", icon: "settings" as const }];
const tabs = (value = "files") => <BottomTabs value={value} tabs={TABS} />;
const COUNTS: Record<string, string> = { "d-photo": "3", "d-shot": "2", "d-location": "1", "d-breakdown": "11 folders" };
const row = (x: Def, meta?: string) => <ListRow key={x.id} size="touch" leading={<DefIcon def={x} size={28} />} meta={meta ?? COUNTS[x.id]} chevron>{x.name}</ListRow>;

/** The phone's Files tab at the top of a project: the same folders in the same order. */
export const phone = (p: { inside?: "breakdown"; cards?: boolean; toast?: ComponentChildren } = {}) => function Phone() {
  const list = p.inside ? BREAKDOWN : [...TOP, FLOWS];
  return (
    <Screen header={<ScreenHeader title={p.inside ? "Breakdown" : "Files"} subtitle={p.inside ? "Default folder" : "Ruinenlust"} onBack={p.inside ? () => {} : undefined} actions={<><HeaderAction icon="search" label="Search" /><HeaderAction icon={p.cards ? "list" : "grid"} label="Shown as" /></>} />} footer={tabs()}>
      {p.cards
        ? <div className="ft-mcards">{list.map((x) => <FileCard key={x.id} name={x.name} meta={COUNTS[x.id] ?? "Empty"} art={<DefIcon def={x} size={64} />} />)}</div>
        : <List>{list.map((x) => row(x))}{!p.inside && <><div className="ft-mgap" /><ListRow size="touch" leading={<OwnIcon size={28} />} meta="1" chevron>Day 1</ListRow><ListRow size="touch" leading={<OwnIcon size={28} />} meta="1" chevron>Scouting, May</ListRow></>}</List>}
      {p.toast && <div className="ft-mtoast"><Toast tone="success" action={{ label: "Show" }}>{p.toast}</Toast></div>}
    </Screen>
  );
};

/** The desktop of a new project: it shows the Desktop folder, so no default folder stands on it; a shortcut to one can. */
export function Desk() {
  const shots = homeOf("shot")!, photos = homeOf("photo")!;
  return (
    <div className="ft-fill">
      <Desktop style={{ position: "absolute", inset: 0 }} icons={<>
        <FileTile name="Recycle bin" kind="bin" />
        <FileTile name="Shots" shortcut icon={<DefIcon def={shots} size={36} />} />
        <FileTile name="Photos" shortcut icon={<DefIcon def={photos} size={36} />} selected />
        <FileTile name="Day 1" icon={<OwnIcon size={36} />} />
      </>} />
    </div>
  );
}

const MENUS = [{ id: "file", label: "File", entries: [{ id: "move", label: "Move to…", icon: "folder" as const }] }];
/** A shot made from the Shot app: it is in Shots, and the window says so once. */
export function FromApp() {
  return (
    <div className="ft-fill">
      <AppWindow title="Shot" focused resizable={false} onClose={() => {}} onMinimize={() => {}} onMaximize={() => {}} style={{ inset: "24px 24px 64px 24px", minWidth: 0 }}>
        <AppFrame slate={{ kind: "file", glyph: "film-frame", color: 1 }} name="15 · New shot" menus={MENUS} toolbar={{ first: [], choice: {}, onChange: () => {} }} status={<span className="ft-name"><DefIcon def={homeOf("shot")!} size={16} />In Shots</span>}>
          <div className="ft-quiet">The shot: no photo yet</div>
        </AppFrame>
      </AppWindow>
      <div className="ft-toast"><Toast tone="success" action={{ label: "Show in Files" }} onDismiss={() => {}}>15 · New shot is in Shots</Toast></div>
    </div>
  );
}

/** An import without a folder under it: the dialog names where the photos go, and lets one change it. */
export function Import() {
  const photos = homeOf("photo")!;
  return (
    <div className="ft-fill">
      <Dialog title="Import 24 photos" onClose={() => {}} footer={<><Button>Cancel</Button><Button variant="primary">Import</Button></>}>
        <div className="ft-form">
          <span>Into</span><span className="ft-name"><DefIcon def={photos} size={20} /><strong>Photos</strong><Button size="sm">Change…</Button></span>
          <span>As a collection</span><span className="ft-name"><Switch checked={false} onChange={() => {}} aria-label="As a collection" /></span>
        </div>
      </Dialog>
    </div>
  );
}

const R = ({ made, goes, says }: { made: ComponentChildren; goes: ComponentChildren; says: ComponentChildren }) => <tr><th>{made}</th><td>{goes}</td><td>{says}</td></tr>;
const to = (type: string, sub?: string) => { const x = homeOf(type)!; return <span className="ft-name"><DefIcon def={x} size={16} />{sub ?? x.name}</span>; };
function RulesIn() {
  return (
    <div className="ft-page">
      <h3>Where a new file goes</h3>
      <p>One rule: <strong>made inside a folder, it stays there; made anywhere else, it starts in its type's default folder.</strong> Nothing keeps it there: it is moved like any file.</p>
      <table>
        <thead><tr><th>Made</th><th>Goes to</th><th>What one sees</th></tr></thead>
        <tbody>
          <R made="In Files, inside a folder: New, the right-click menu" goes="That folder" says="It appears in the list, its name to type over. No toast" />
          <R made="On the desktop: right-click, New" goes={<span className="ft-name"><Icon name="desktop" />Desktop</span>} says="Its icon, the name to type over" />
          <R made="In Files at the top of the project" goes={to("shot")} says="The browser goes into Shots and the new file is selected there, its name to type over" />
          <R made="From its app (start screen, File › New), the launcher, Ctrl + K" goes={to("shot")} says={<>A toast: “15 · New shot is in Shots”, with <strong>Show in Files</strong>. The status bar keeps saying where it lies. File › <strong>Move to…</strong> changes it</>} />
          <R made="An import dropped on a folder" goes="That folder" says="The upload's progress, as today" />
          <R made="An import without a folder: Import… in an app, a drop on a window" goes={to("photo")} says={<>The look before the import has a line <strong>Into: Photos</strong> with Change…</>} />
          <R made="A collection made while importing or by grouping" goes="Where its photos are" says="As today" />
          <R made="A script's breakdown" goes={to("character", "Breakdown › Characters, Props, …")} says="The review lists what is made; no toast per file" />
          <R made="The phone's camera" goes={to("photo")} says={<>The camera's readout as today. In Files: under Photos</>} />
          <R made="The phone: New inside a folder of Files" goes="That folder" says="As in the Studio" />
          <R made="A flow (an extension's type)" goes={to("flow")} says="The folder comes with the extension and stays when it is switched off" />
          <R made="A shot's own sketches, a progression" goes="Inside their owner, in no folder" says="As today" />
        </tbody>
      </table>
      <h4>Would be settings, not questions</h4>
      <p>Settings › Files: “New files made at the top of the project: go to their default folder / stay at the top”. The phone, Settings › Camera: “A folder per day in Photos” (off).</p>
    </div>
  );
}
export const Rules = both(RulesIn);

function FixedIn() {
  const Y = <Icon name="check" size={14} label="Yes" />, N = <Icon name="close" size={14} label="No" />;
  const line = (what: ComponentChildren, d: ComponentChildren, o: ComponentChildren) => <tr><th>{what}</th><td>{d}</td><td>{o}</td></tr>;
  return (
    <div className="ft-page">
      <h3>A default folder and a folder of one's own</h3>
      <table>
        <thead><tr><th /><th>Default folder</th><th>Folder</th></tr></thead>
        <tbody>
          {line("Rename", <>{N} <Kbd keys="F2" /> does nothing; the entry is off</>, Y)}
          {line("Move to the recycle bin", <>{N} <Kbd keys="Del" /> does nothing; the entry is off. Selected with others, the others go</>, Y)}
          {line("Move, Duplicate", <>{N} It stays at the top of the project (Breakdown's in Breakdown)</>, Y)}
          {line("Drag it", "Makes a shortcut where it is dropped, with any key: “Link in Day 1”", "Moves; Ctrl copies, Alt links")}
          {line("Folders inside, files of any type in and out", Y, Y)}
          {line("New files of its type start here", Y, N)}
          {line("Icon", "The folder with its type's glyph", "The plain folder")}
          {line("In a list", "Before the others, in its own order", "By name, or as sorted")}
        </tbody>
      </table>
    </div>
  );
}
export const FixedRules = both(FixedIn);
