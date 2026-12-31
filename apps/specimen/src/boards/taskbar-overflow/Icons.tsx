// The frames of the glyphs' part: the sheet of candidates, and a candidate where it would stand, beside its neighbour:
// the taskbar, the slates, Files, the phone, and next to the glyphs it could be taken for.
import { FileCard, Icon, List, ListRow, Screen, ScreenHeader, cx } from "@openclapper/design";
import { ABOUT, G, Slate, sourceOf, type Candidate, type GlyphName } from "./glyphs";

/** The glyph of the project and of a shot in one proposal. Today both are "slate". */
export interface Pair { project: GlyphName; shot: GlyphName }
export const TODAY: Pair = { project: "slate", shot: "slate" };

const SIZES = [48, 24, 16, 12];
function Cand({ name, title, why, now }: { name: GlyphName; title: string; why: string; now?: boolean }) {
  return (
    <div className={cx("tb-cand", now && "is-now")}>
      <div className="tb-cand__sizes">{SIZES.map((s) => <G key={s} name={name} size={s} />)}<Slate kind="file" glyph={name} color={1} size={32} /><Slate kind="app" glyph={name} color={1} size={20} /></div>
      <strong>{title}</strong>
      <small>{why}</small>
      <code>{sourceOf(name)}</code>
    </div>
  );
}
const cands = (ids: Candidate[]) => ids.map((id) => { const a = ABOUT[id as keyof typeof ABOUT]; return <Cand key={id} name={id} title={a.name} why={a.why} />; });
function SheetIn() {
  return (
    <div className="tb-page">
      <h4>Today: one glyph for both</h4>
      <div className="tb-sheet"><Cand now name="slate" title="Clapperboard" why="The project and a shot" /></div>
      <h4>A new glyph for the project (shots keep the clapperboard)</h4>
      <div className="tb-sheet">{cands(["p-reel", "p-chair", "p-folder", "p-star"])}</div>
      <h4>A new glyph for shots (the project keeps the clapperboard)</h4>
      <div className="tb-sheet">{cands(["s-take", "s-capture", "s-frame", "s-camera"])}</div>
    </div>
  );
}
/** Every candidate at 48, 24, 16 and 12 px and on a slate, in Sun and in Set. */
export function Sheet() {
  return <div className="tb-halves"><div className="tb-half" data-theme="light"><SheetIn /></div><div className="tb-half" data-theme="dark"><SheetIn /></div></div>;
}

/** The glyphs a project's or a shot's could be taken for, with what they stand for. */
const NEAR: [GlyphName, string][] = [["tracks", "Timeline"], ["image", "Photo"], ["slideshow", "Sequence"], ["list", "Shot list"], ["scene", "Scene"], ["folder", "Folder"], ["camera", "Camera"], ["video", "Video"], ["focus", "Focus"], ["framing", "Framing"], ["frame", "Frame"], ["lens", "Optics"], ["sun", "Theme"], ["search", "Search"]];

const TABS: [string, GlyphName | "shot"][] = [["Camera", "camera"], ["Files", "folder"], ["Shots", "shot"], ["Shot list", "list"], ["Settings", "settings"]];
/** The phone's tab bar, on the design system's classes (`BottomTabs` takes only its own glyph names). */
function Tabs({ shot }: { shot: GlyphName }) {
  return (
    <nav className="oc-m-tabs" role="tablist">
      {TABS.map(([label, g]) => <button key={label} type="button" role="tab" aria-selected={g === "shot"} className="oc-m-tab"><span className={cx("oc-m-tab__pill", g === "shot" && "is-on")}><G name={g === "shot" ? shot : g} size={22} /></span>{label}</button>)}
    </nav>
  );
}
const mrow = (glyph: GlyphName, title: string, meta?: string, selected?: boolean) => <div className={cx("tb-mrow", selected && "is-selected")}><G name={glyph} size={24} /><span>{title}{meta && <small>{meta}</small>}</span>{selected && <Icon name="check" size={20} />}</div>;

function task(glyph: GlyphName, kind: "app" | "file", color: number, title?: string, cls?: string) {
  return <button type="button" className={cx("oc-task", !title && "oc-task--icon", cls)}><Slate kind={kind} glyph={glyph} color={color} size={20} />{title && <span className="oc-task__label">{title}</span>}</button>;
}
const fileRow = (glyph: GlyphName, color: number, name: string, meta: string) => <ListRow key={name} size="lg" leading={<Slate kind="file" glyph={glyph} color={color} size={20} />} meta={meta}>{name}</ListRow>;

/** One proposal where the two glyphs meet. */
export function Context({ project, shot, title }: Pair & { title?: string }) {
  return (
    <div className="tb-page">
      {title && <h3>{title}</h3>}
      <div className="tb-ctx">
        <div className="tb-ctx__wide">
          <h4>The taskbar: the app Shot pinned, two shots, a timeline · the project's button</h4>
          <div className="tb-ctx__bar">
            <div className="oc-taskbar oc-taskbar--bottom" role="toolbar" aria-label="Taskbar">
              <button type="button" className="oc-task oc-task--icon" aria-label="Launcher"><Icon name="grid" /></button>
              <span className="oc-taskbar__sep" />
              {task(shot, "app", 1)}
              <span className="oc-taskbar__sep" />
              {task(shot, "file", 1, "12A · Courtyard, wide", "is-active")}{task(shot, "file", 1, "13 · The gate closes", "is-running")}{task("tracks", "file", 6, "First cut", "is-running")}
              <span className="oc-taskbar__spacer" />
              <button type="button" className="oc-task" title="Switch project · Ruinenlust"><G name={project} /><span className="oc-task__label">Ruinenlust</span></button>
              <button type="button" className="oc-task oc-task--icon" aria-label="Search"><Icon name="search" /></button>
              <button type="button" className="oc-task oc-task--icon" aria-label="Sun"><Icon name="sun" /></button>
            </div>
          </div>
        </div>
        <div className="tb-ctx__wide">
          <h4>Slates: the app Shot · a shot · the project</h4>
          <div className="tb-ctx__slates">
            {[48, 32, 20, 16].map((s) => <Slate key={s} kind="app" glyph={shot} color={1} size={s} />)}<span className="tb-gap" />
            {[48, 32, 20, 16].map((s) => <Slate key={s} kind="file" glyph={shot} color={1} size={s} />)}<span className="tb-gap" />
            {[48, 32, 20, 16].map((s) => <Slate key={s} kind="file" glyph={project} color={2} size={s} />)}
          </div>
        </div>
        <div>
          <h4>Files: the project at the tree's root, then its files</h4>
          <div className="tb-ctx__files">
            <List>
              <ListRow size="lg" leading={<G name={project} />}><strong>Ruinenlust</strong></ListRow>
              {fileRow(shot, 1, "12A · Courtyard, wide", "Shot")}
              {fileRow(shot, 1, "13 · The gate closes", "Shot")}
              {fileRow("slideshow", 10, "Courtyard, walk-through", "Sequence")}
              {fileRow("tracks", 6, "First cut", "Timeline")}
              {fileRow("list", 11, "Day 2", "Shot list")}
              {fileRow("image", 4, "Gate, backlit", "Photo")}
            </List>
          </div>
        </div>
        <div>
          <h4>Cards: a shot, a timeline, a project without a picture</h4>
          <div className="tb-ctx__cards">
            <FileCard name="12A · Courtyard, wide" meta="Shot" art={<Slate kind="file" glyph={shot} color={1} size={48} />} />
            <FileCard name="First cut" meta="Timeline" art={<Slate kind="file" glyph="tracks" color={6} size={48} />} />
            <FileCard name="Ruinenlust" meta="Project" art={<Slate kind="file" glyph={project} color={2} size={48} />} />
          </div>
          <h4 style={{ marginTop: "var(--space-5)" }}>The phone: a project in the list, the tab bar</h4>
          <div className="tb-phone">
            {mrow(project, "Ruinenlust", undefined, true)}
            <Tabs shot={shot} />
          </div>
        </div>
        <div className="tb-ctx__wide">
          <h4>Beside what it could be taken for, at 20 and 16 px</h4>
          <div className="tb-ctx__near">
            {([[project, "Project"], [shot, "Shot"]] as [GlyphName, string][]).map(([g, says]) => <span key={says} className="tb-near is-it"><span className="tb-near__pair"><G name={g} size={20} /><G name={g} size={16} /></span><small>{says}</small></span>)}
            {NEAR.map(([g, says]) => <span key={g} className="tb-near"><span className="tb-near__pair"><G name={g} size={20} /><G name={g} size={16} /></span><small>{says}</small></span>)}
          </div>
        </div>
      </div>
    </div>
  );
}
/** A proposal in Sun and in Set. */
export const context = (pair: Partial<Pair>) => function Both() {
  const p = { ...TODAY, ...pair };
  return <div className="tb-halves"><div className="tb-half" data-theme="light"><Context {...p} /></div><div className="tb-half" data-theme="dark"><Context {...p} /></div></div>;
};
/** The two directions side by side, in the board's theme. */
export const directions = (a: Pair, b: Pair) => function Directions() {
  return <div className="tb-dir"><div><Context {...a} title="Project changes · shots keep the clapperboard" /></div><div><Context {...b} title="Shots change · the project keeps the clapperboard" /></div></div>;
};

/** The phone's Settings with the project's row, and the tab bar with Shots. */
export const phone = (pair: Pair) => function Phone() {
  return (
    <Screen header={<ScreenHeader title="Settings" />} footer={<Tabs shot={pair.shot} />}>
      {mrow(pair.project, "Project", "Ruinenlust")}
      {mrow("user", "Account", "dev@localhost")}
      {mrow("mobile", "This device", "Pixel 8")}
      {mrow("apps", "Tabs on this device", "5 tabs")}
      {mrow("camera", "Camera", "Lenses by focal length")}
      {mrow("palette", "Appearance", "Theme follows the device")}
      <div style={{ padding: "var(--space-6) var(--space-6) var(--space-3)", color: "var(--text-secondary)", font: "var(--weight-medium) var(--font-size-m-sm)/1.3 var(--font-sans)" }}>Shots of the project</div>
      {mrow(pair.shot, "12A · Courtyard, wide", "No photo yet")}
      {mrow(pair.shot, "13 · The gate closes", "No photo yet")}
    </Screen>
  );
};
