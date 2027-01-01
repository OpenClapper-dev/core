// The two places as desktops, the way between them, and the first run (#748).
import { Avatar, Button, EmptyState, Icon, ListRow } from "@openclapper/design";
import { ME, PROJECTS, WORKSPACE } from "./data";
import { Desk, type DeskProps } from "./Desk";
import { FilesWindow } from "./Files";
import { HomeGlyph, useGlyph } from "./kit";

const WIN = { left: 392, top: 20, right: 20, bottom: 20 };
/** Home: its launcher, its icons, its Files. */
export const home = (p: Partial<DeskProps> = {}) => function Home() {
  return <Desk place="home" grant launcher wins={[{ id: "f", title: "Files", app: "files", active: true }, { id: "s", title: "Harbour, draft 2", app: "script", file: "script" }]} {...p}><FilesWindow win={WIN} place="home" grant /></Desk>;
};
/** A project: the same shell with what a production needs. */
export const project = (p: Partial<DeskProps> = {}) => function Project() {
  return <Desk place="project" grant flows launcher wins={[{ id: "f", title: "Files", app: "files", active: true }, { id: "s", title: "12A · Courtyard, wide", app: "shot", file: "shot" }, { id: "l", title: "Day 1", app: "shotlist", file: "shotlist" }]} {...p}><FilesWindow win={WIN} place="project" grant flows /></Desk>;
};

/** The place button's menu, open. */
export const menu = (p: Partial<DeskProps> = {}) => function Menu() {
  return <Desk place="project" grant flows icons="start" menu menuCursor="home" wins={[{ id: "s", title: "12A · Courtyard, wide", app: "shot", file: "shot", active: true }]} {...p} />;
};
/** Arrived: the place's own windows are back, and the Studio says where one is. */
export function Arrived() {
  return <Desk place="home" grant toast="Now in Home" wins={[{ id: "f", title: "Files", app: "files" }, { id: "s", title: "Harbour, draft 2", app: "script", file: "script", active: true }, { id: "b", title: "Mood: fog and sodium light", app: "board", file: "board", min: true }]}><FilesWindow win={{ left: 120, top: 24, right: 40, bottom: 80 }} place="home" grant at="h-script" /></Desk>;
}

/** The places to choose from, as a screen: Home first, then the projects one reaches. On the design system's picker (which lists projects only). */
export const picker = ({ reach = PROJECTS.map((x) => x.id), as = ME.name, first }: { reach?: string[]; as?: string; first?: boolean } = {}) => function Picker() {
  const list = PROJECTS.filter((x) => reach.includes(x.id));
  return (
    <div className="oc-boot hm-boot">
      <div className="oc-boot__panel">
        <div className="oc-boot__head"><span className="oc-boot__brand">Where to?</span></div>
        <ul role="listbox" className="oc-list oc-boot__list">
          <ListRow size="lg" leading={<HomeGlyph />} meta="Yours alone" chevron>Home</ListRow>
          <li className="hm-boot__label">Projects</li>
          {list.map((x) => <ListRow key={x.id} size="lg" icon="reel" meta={x.ws} chevron>{x.name}</ListRow>)}
          {!list.length && <li className="hm-boot__none">No project yet</li>}
        </ul>
        <div className="oc-boot__foot">
          <span style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-3)" }}><Avatar name={as} size="sm" />{as}<Button variant="quiet" size="sm">Sign out</Button></span>
          <Button icon="plus">New project</Button>
        </div>
        {first && <p className="hm-boot__says">Someone who adds {ME.email} to a project makes it show here.</p>}
      </div>
    </div>
  );
};

/** The first run: a new account has no project and lands in Home, which says what it is and how a project starts. */
export function First() {
  const glyph = useGlyph();
  return (
    <Desk place="home" icons="start">
      <div className="hm-first">
        <EmptyState icon={glyph.home} title="This is your Home" action={<Button variant="primary" icon="plus">New project</Button>}>
          What you make here is yours alone: scripts, boards, sketches, photos. A film is planned in a project, with its crew.
        </EmptyState>
        <p className="hm-first__join"><Icon name="users" /><span>To join a project, ask its admin to add <strong>{ME.email}</strong>. It then shows under Projects.</span></p>
      </div>
    </Desk>
  );
}
/** Added to a project meanwhile: Home says so, and the project is in the place menu. */
export function Added() {
  return <Desk place="home" icons="start" menu={["ruin"]} menuCursor="ruin" toast={<>Anna Keller added you to Ruinenlust in {WORKSPACE}</>} toastAction="Open" />;
}
