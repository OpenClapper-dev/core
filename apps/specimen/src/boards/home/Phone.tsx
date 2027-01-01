// The phone and tablet (#748): Home is a place to choose like a project; the tabs follow the place; the camera says
// where a photo goes, and its frame picker has one's own presets beside the project's.
import type { ComponentChildren } from "preact";
import { BottomSheet, BottomTabs, CameraButton, CameraLayout, Icon, List, ListRow, Screen, ScreenHeader, Segmented, Shutter, type IconName } from "@openclapper/design";
import { BREAKDOWN, TOP } from "../folders-tasks/data";
import { HOME_TOP, ME, PROJECTS, type Place } from "./data";
import { DefFolder, FileArt, HomeGlyph, useGlyph } from "./kit";

type Tab = { id: string; label: string; icon: IconName; project?: boolean };
/** What this phone was given as tabs in Devices; those of a project-only app wait while one is in Home. */
const CHOSEN: Tab[] = [{ id: "camera", label: "Camera", icon: "camera" }, { id: "files", label: "Files", icon: "folder" }, { id: "shots", label: "Shots", icon: "film-frame", project: true }, { id: "list", label: "Shot list", icon: "list", project: true }, { id: "settings", label: "Settings", icon: "settings" }];
const tabs = (place: Place, value: string) => <BottomTabs value={value} tabs={CHOSEN.filter((t) => place === "project" || !t.project)} />;
/** The place in a header: tapping it opens the places. */
const Pill = ({ place }: { place: Place }) => <span className="hm-pill">{place === "home" ? <HomeGlyph /> : <Icon name="reel" />}{place === "home" ? "Home" : "Ruinenlust"}<Icon name="chevron-down" size={12} /></span>;

/** The places to choose from: Home, then the projects. `first`: a new account. */
export const gate = ({ first }: { first?: boolean } = {}) => function Gate() {
  return (
    <Screen header={<ScreenHeader title="Where to?" subtitle={ME.name} />}>
      <List>
        <ListRow size="touch" leading={<HomeGlyph size={22} />} meta="Yours alone" selected={first} chevron>Home</ListRow>
        <li className="hm-m-label">Projects</li>
        {!first && PROJECTS.slice(0, 4).map((p) => <ListRow key={p.id} size="touch" leading={<Icon name="reel" size={22} />} meta={p.ws} chevron>{p.name}</ListRow>)}
        {first && <li className="hm-m-none">No project yet. Someone who adds {ME.email} to theirs makes it show here.</li>}
        <ListRow size="touch" leading={<Icon name="plus" size={22} />} meta="Also works offline">New project</ListRow>
      </List>
    </Screen>
  );
};
/** Files in a place, with the tabs the place has. */
export const files = (place: Place) => function Files() {
  const list = place === "home" ? HOME_TOP.slice(0, 6) : TOP.slice(0, 9);
  return (
    <Screen header={<ScreenHeader title="Files" actions={<Pill place={place} />} />} footer={tabs(place, "files")}>
      <List>{list.map((x) => <ListRow key={x.id} size="touch" leading={<DefFolder def={x} size={28} />} chevron>{x.name}</ListRow>)}{place === "project" && <ListRow size="touch" leading={<DefFolder def={{ glyph: "files", color: 14, type: "breakdown" }} size={28} />} meta={`${BREAKDOWN.length} folders`} chevron>Breakdown</ListRow>}</List>
    </Screen>
  );
};
function Viewfinder({ place, children }: { place: Place; children?: ComponentChildren }) {
  const { home } = useGlyph();
  return (
    <CameraLayout barA={<><CameraButton icon={place === "home" ? home : "reel"} label="Place">{place === "home" ? "Home" : "Ruinenlust"}</CameraButton><CameraButton icon="lens" label="Frame">32 mm</CameraButton></>} barB={<><CameraButton icon="image" label="Last photo" /><Shutter /><CameraButton icon="refresh" label="Lens">1×</CameraButton></>}>
      <div className="hm-view"><i /><span>{place === "home" ? "Photos go to Home › Photos" : "Photos go to Ruinenlust › Photos"}</span></div>
      {children}
    </CameraLayout>
  );
}
/** The camera: its readout names the place, in the button that changes it. */
export const camera = (place: Place) => function Camera() { return <Screen scroll={false} footer={tabs(place, "camera")}><Viewfinder place={place} /></Screen>; };
/** The frame picker: one's own presets and the project's; a new one goes to the place one is in. */
export const frame = (place: Place) => function Frame() {
  const row = (n: string, meta: string, sel?: boolean) => <ListRow key={n} size="touch" leading={<FileArt type="preset" size={28} />} meta={meta} selected={sel}>{n}</ListRow>;
  return (
    <Screen scroll={false} footer={tabs(place, "camera")}>
      <Viewfinder place={place}>
        <BottomSheet className="hm-sheet" title="Frame" onClose={() => {}}>
          <div className="hm-m-seg"><Segmented label="Frame" value="preset" options={[{ value: "preset", label: "Preset" }, { value: "free", label: "Free" }, { value: "aspect", label: "Aspect" }]} /></div>
          <List>
            {place === "project" && <><li className="hm-m-label"><Icon name="reel" />This project's</li>{row("A-cam · Cooke S4", "Super 35", true)}{row("B-cam · 24–70", "Full frame")}</>}
            <li className="hm-m-label"><HomeGlyph />Yours</li>
            {row("Alexa 35 · Signature Primes", "Super 35", place === "home")}{row("FX3 · 24–70", "Full frame")}
            <ListRow size="touch" leading={<Icon name="plus" size={22} />} meta={place === "home" ? "Goes to your Home" : "Goes to Ruinenlust"}>New preset</ListRow>
          </List>
        </BottomSheet>
      </Viewfinder>
    </Screen>
  );
};
