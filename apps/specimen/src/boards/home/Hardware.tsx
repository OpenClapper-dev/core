// Hardware reached from a project (#748): devices and remotes are the account's and live in Home, a flow in a project
// refers to them, and a remote is used beside it. The recommended way in full, the two others small; and the same
// for camera layouts.
import type { ComponentChildren } from "preact";
import { AppFrame, Badge, Button, DeviceBadge, Icon, ListRow, Slider, Switch, type IconName } from "@openclapper/design";
import { Desk, DeskWindow } from "./Desk";
import { FromHome, HomeMark, Page, Variant } from "./kit";

const NO_BAR = { first: [], choice: {}, onChange: () => {} };
const TRACKS: [string, IconName, number, number[]][] = [["Aputure MC · Key", "light-fixture", 13, [4, 22, 48, 71]], ["Aputure MC · Fill", "light-fixture", 13, [4, 35, 60]], ["NEEWER FS150B · Window", "light-fixture", 1, [4, 50, 82]], ["URSA Cine 12K", "camera", 6, [4, 12, 90]]];
/** A flow, as much of it as says what it is: its tracks each name a device of the account. */
export function FlowBody({ lock, panel }: { lock?: ComponentChildren; panel?: ComponentChildren }) {
  return (
    <AppFrame slate={{ kind: "file", glyph: "keyframes", color: 11 }} name="Car chase, night" lock={lock} menus={[{ id: "file", label: "File", entries: [] }, { id: "view", label: "View", entries: [] }, { id: "lights", label: "Lights", entries: [] }]} toolbar={NO_BAR} status={<>4 tracks · 2:10 · in Flows</>}>
      <div className="hm-flow">
        <div className="hm-flow__lanes">
          {TRACKS.map(([name, icon, color, keys]) => (
            <div key={name} className="hm-flow__track">
              <span className="hm-flow__label"><DeviceBadge icon={icon} color={color} size={20} /><span>{name}</span><HomeMark size={12} /></span>
              <span className="hm-flow__lane">{keys.map((k) => <i key={k} style={{ left: `${k}%` }} />)}</span>
            </div>
          ))}
        </div>
        {panel}
      </div>
    </AppFrame>
  );
}
const Control = ({ label, children }: { label: string; children: ComponentChildren }) => <div className="hm-remote__row"><span>{label}</span>{children}</div>;
/** A remote: panes of chosen controls of one's devices. */
export function RemotePanes() {
  return (
    <div className="hm-remote">
      <section><h5><DeviceBadge icon="camera" color={6} size={20} />URSA Cine 12K</h5>
        <Control label="Record"><Button size="sm" icon="record">Record</Button></Control>
        <Control label="ISO"><strong>800</strong></Control>
        <Control label="Shutter angle"><strong>172.8°</strong></Control>
        <Control label="False colour"><Switch checked onChange={() => {}} aria-label="False colour" /></Control>
      </section>
      <section><h5><DeviceBadge icon="light-fixture" color={13} size={20} />Aputure MC · Fill</h5>
        <Control label="Intensity"><Slider value={40} style={{ width: 120 }} aria-label="Intensity" /></Control>
        <Control label="White"><strong>4300 K</strong></Control>
      </section>
    </div>
  );
}
function RemotesBody({ chip = true }: { chip?: boolean }) {
  return (
    <AppFrame slate={{ kind: "file", glyph: "device-remote", color: 9 }} name="Camera, exposure" lock={chip ? <FromHome /> : undefined} menus={[{ id: "file", label: "File", entries: [] }, { id: "view", label: "View", entries: [] }]} toolbar={NO_BAR} status={<>2 panes · yours, the same in every project</>}>
      <RemotePanes />
    </AppFrame>
  );
}
const WINS = [{ id: "fl", title: "Car chase, night", app: "flows", file: "flow" }, { id: "re", title: "Camera, exposure", app: "remotes", file: "remote", active: true }];

/** (a) Recommended: the project's launcher offers the account's apps in a group of their own; their windows say where their files are from. */
export function Reached() {
  return (
    <Desk place="project" grant flows launcher wins={WINS}>
      <DeskWindow title="Flows" focused={false} at={{ left: 392, top: 20, right: 20, height: 430 }}><FlowBody /></DeskWindow>
      <DeskWindow title="Remotes" at={{ left: 560, top: 380, right: 60, bottom: 24 }}><RemotesBody /></DeskWindow>
    </Desk>
  );
}

const Mini = ({ children, h = 340 }: { children: ComponentChildren; h?: number }) => <div className="hm-mini" style={{ height: h }}><div className="hm-zoom">{children}</div></div>;
/** The three ways side by side, each at half size. */
export function Ways() {
  return (
    <Page>
      <div className="hm-variants" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
        <Variant pick title="A · In the project's launcher, from your Home" says="Remotes, Devices and Camera layouts stand in a group “From your Home”. They open as windows of the project's desktop, can be pinned and snapped beside the flow, and carry the mark. One rule for the shell: an app says which places offer it and whose files it shows.">
          <Mini><Desk place="project" grant flows launcher icons="none" wins={WINS}><DeskWindow title="Remotes" at={{ left: 400, top: 40, right: 40, bottom: 40 }}><RemotesBody /></DeskWindow></Desk></Mini>
        </Variant>
        <Variant title="B · Home windows over the project" says="The project's launcher has none of them. A remote is opened in Home and its window is kept on top when one goes to the project. Nothing in the project says it is there; two kinds of windows on one desktop, and what the taskbar and the task view do with them needs rules of its own.">
          <Mini><Desk place="project" grant flows icons="none" wins={[WINS[0]]}><DeskWindow title="Flows" focused={false} at={{ left: 30, top: 30, right: 240, bottom: 40 }}><FlowBody /></DeskWindow><div className="hm-homewin"><DeskWindow title="Remotes · Home" at={{ left: 0, top: 0, right: 0, bottom: 0 }}><RemotesBody chip={false} /></DeskWindow></div></Desk></Mini>
        </Variant>
        <Variant title="C · Only a panel inside Flows" says="The flow's window gets a panel “Remotes” (the phone and tablet have that today, as panes). No remote without an open flow, none beside the Camera or a shot list, and devices would still need a way in to be paired.">
          <Mini><Desk place="project" grant flows icons="none" wins={[{ ...WINS[0], active: true }]}><DeskWindow title="Flows" at={{ left: 30, top: 30, right: 30, bottom: 40 }}><FlowBody panel={<aside className="hm-flow__panel"><h5><Icon name="device-remote" />Remotes</h5><RemotePanes /></aside>} /></DeskWindow></Desk></Mini>
        </Variant>
      </div>
      <h4>With A, and later</h4>
      <p>C can come on top of A as a convenience (a remote docked in the flow's window), since both show the same file. B is not needed then.</p>
    </Page>
  );
}

const LAYOUTS: [string, string, boolean?][] = [["Viewfinder", "Built in"], ["Scouting, one hand", "On Pixel 8", true], ["Focus puller", "On Galaxy Tab S9"]];
/** Camera layouts from a project: the same way. The phone's camera uses them in every place. */
export function Layouts() {
  return (
    <Desk place="project" launcher wins={[{ id: "ly", title: "Camera layouts", app: "layouts", active: true }]}>
      <DeskWindow title="Camera layouts" at={{ left: 392, top: 20, right: 20, bottom: 20 }}>
        <AppFrame slate={{ kind: "app", glyph: "camera-layout", color: 10 }} name="Camera layouts" lock={<FromHome />} menus={[{ id: "file", label: "File", entries: [] }, { id: "view", label: "View", entries: [] }]} toolbar={NO_BAR} status={<>3 layouts · yours, the same in every project</>}>
          <div className="hm-split">
            <ul className="oc-list hm-split__list">{LAYOUTS.map(([n, meta, sel]) => <ListRow key={n} size="lg" icon="camera-layout" meta={meta} selected={sel}>{n}</ListRow>)}</ul>
            <div className="hm-split__main"><div className="hm-phone"><span><Badge icon="reel">Ruinenlust</Badge></span><i /><b /></div><p className="hm-quiet">The camera of Pixel 8 shows this layout in Home and in every project.</p></div>
          </div>
        </AppFrame>
      </DeskWindow>
    </Desk>
  );
}
