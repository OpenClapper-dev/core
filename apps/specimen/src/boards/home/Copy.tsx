// Optics presets in both places, and the way from Home into a project (#748): "Copy to a project…", a detached copy.
import { AppFrame, Button, Dialog, Icon, ListRow, Toast, type MenuItemData } from "@openclapper/design";
import { homeOf } from "../folders-tasks/data";
import { PROJECTS, type Place } from "./data";
import { DeskWindow } from "./Desk";
import { FilesBody } from "./Files";
import { DefFolder, FileArt, HomeGlyph, Over, Page, sep } from "./kit";

const YOURS: [string, string][] = [["Alexa 35 · Signature Primes", "Super 35 · 6 primes"], ["FX3 · 24–70", "Full frame · zoom 24–70"]];
const THEIRS: [string, string][] = [["A-cam · Cooke S4", "Super 35 · 5 primes · 212 frames"], ["B-cam · 24–70", "Full frame · zoom · 38 frames"], ["Alexa 35 · Signature Primes", "Super 35 · 6 primes · copied from Ida Marek's"]];
/** The Optics presets app in a place: it lists the presets of that place and makes new ones there. */
export const presets = (place: Place) => function Presets() {
  const list = place === "home" ? YOURS : THEIRS;
  return (
    <div className="hm-fill">
      <DeskWindow title="Optics presets" at={{ left: 0, top: 0, right: 0, bottom: 0 }}>
        <AppFrame slate={{ kind: "app", glyph: "lens", color: 8 }} name="Optics presets"
          menus={[{ id: "file", label: "File", entries: [{ id: "new", label: "New preset", icon: "plus", button: { text: "New preset", primary: true } }, ...(place === "home" ? [{ id: "copy", label: "Copy to a project…", icon: "copy" as const, button: { text: "Copy to a project…" } }] : [])] }, { id: "view", label: "View", entries: [] }]}
          toolbar={{ first: ["new", "copy"], choice: {}, onChange: () => {} }}
          status={<span className="hm-name">{place === "home" ? <HomeGlyph /> : <Icon name="reel" />}{list.length} presets · {place === "home" ? "yours" : "this project's"}</span>}>
          <div className="hm-split">
            <ul className="oc-list hm-split__list hm-split__list--wide">{list.map(([n, meta], i) => <ListRow key={n} size="lg" leading={<FileArt type="preset" />} selected={i === 0}>{n}<br /><span className="hm-quiet hm-small">{meta}</span></ListRow>)}</ul>
            <div className="hm-split__main hm-split__main--text">
              <h5>{list[0][0]}</h5>
              <dl><dt>Format</dt><dd>Super 35 · 27.99 × 19.22 mm</dd><dt>Lenses</dt><dd>{place === "home" ? "18, 25, 35, 47, 75, 125 mm" : "18, 25, 32, 50, 75 mm"}</dd><dt>Belongs to</dt><dd className="hm-name">{place === "home" ? <><HomeGlyph />Your Home</> : <><Icon name="reel" />Ruinenlust</>}</dd></dl>
            </div>
          </div>
        </AppFrame>
      </DeskWindow>
    </div>
  );
};

const FILE_MENU: MenuItemData[] = [
  { id: "open", label: "Open", icon: "external" }, sep,
  { id: "copyto", label: "Copy to a project…", icon: "reel" }, { id: "link", label: "Shortcut on the desktop", icon: "shortcut" }, sep,
  { id: "rename", label: "Rename", icon: "edit" }, { id: "dup", label: "Duplicate", icon: "copy" }, { id: "move", label: "Move to…", icon: "folder" }, sep,
  { id: "bin", label: "Move to the recycle bin", icon: "trash", danger: true },
];
const HomeFiles = ({ children }: { children?: preact.ComponentChildren }) => <div className="hm-fill"><DeskWindow title="Files" at={{ left: 0, top: 0, right: 0, bottom: 0 }}><FilesBody place="home" grant at="h-script" sel={["sc1"]} /></DeskWindow>{children}</div>;
/** A home file's menu. */
export function CopyMenu() { return <HomeFiles><Over x={330} y={158} items={FILE_MENU} cursor="copyto" /></HomeFiles>; }
/** Which project, and where in it. Projects one may only look at are listed and off. */
export function CopyPick() {
  const role = (id: string) => (id === "hafen" ? "Viewer" : "Owner");
  return (
    <div className="hm-fill">
      <Dialog title="Copy to a project" onClose={() => {}} footer={<><Button>Cancel</Button><Button variant="primary" icon="copy">Copy</Button></>}>
        <div className="hm-copy">
          <span className="hm-name"><FileArt type="script" /><strong>Harbour, draft 2</strong></span>
          <ul role="listbox" className="oc-list">{PROJECTS.map((p, i) => <ListRow key={p.id} size="lg" icon="reel" selected={i === 0} disabled={role(p.id) === "Viewer"} meta={role(p.id) === "Viewer" ? "You can only look" : undefined}>{p.name}</ListRow>)}</ul>
          <div className="hm-copy__facts">
            <span>Into</span><span className="hm-name"><DefFolder def={homeOf("script")!} size={20} /><strong>Scripts</strong><Button size="sm">Change…</Button></span>
            <span>With it</span><span>Its 3 checkpoints and its tags</span>
          </div>
          <p className="hm-quiet hm-small">The copy belongs to Ruinenlust. It does not follow this file, and this file stays in your Home.</p>
        </div>
      </Dialog>
    </div>
  );
}
/** Done: the file is still here, and the toast leads to the copy. */
export function CopyDone() { return <HomeFiles><div className="hm-toast"><Toast tone="success" action={{ label: "Show in the project" }} onDismiss={() => {}}>“Harbour, draft 2” copied to Ruinenlust</Toast></div></HomeFiles>; }

/** What a copy takes along, type by type. */
export function Carries() {
  const row = (type: string, name: string, carries: string, not: string) => <tr><th><span className="hm-name"><FileArt type={type} />{name}</span></th><td>{carries}</td><td>{not}</td></tr>;
  return (
    <Page>
      <h3>What the copy carries</h3>
      <p>Everything the file needs to be whole in the project, and nothing that ties it back: <strong>the copy is detached</strong>. Changing either one later changes only that one; copying again makes a second copy.</p>
      <table>
        <thead><tr><th>A home file</th><th>Goes along</th><th>Does not</th></tr></thead>
        <tbody>
          {row("script", "Script", "Its text, checkpoints and tags", "A breakdown: there is none at home. It is made in the project")}
          {row("board", "Board", "Its drawings and areas, its picture, and a copy of every home file placed on it (listed before the copy is made)", "An area's link to a property: a project's properties are its own")}
          {row("sketch", "Sketch", "Its drawing and picture, the photo under it, compositions placed in it", "")}
          {row("composition", "Composition, template", "Its drawing, what is placed in it, a template's instances only when selected too", "Lights' devices stay named: they are the account's")}
          {row("photo", "Photo, collection", "The picture with its facts; a collection with its photos", "")}
          {row("preset", "Optics preset", "Format and lenses", "Frames that use it at home")}
        </tbody>
      </table>
      <h4>Where it lands</h4>
      <p>In the type's default folder of the project (#746), or the folder picked in the dialog. Listed are the projects one may change; a project one can only look at is shown and off.</p>
      <h4>Not on this board</h4>
      <p>The way back (“Copy to Home…” on a project's file) and sharing a home file with other people: later, with chat and meetings.</p>
    </Page>
  );
}
