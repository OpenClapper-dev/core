// The Shots tab on a phone and a tablet (#574, #597): web stand-ins for the phone app's screens, on the design system's
// `Screen`, `ScreenHeader` and `BottomTabs`, with a row and a tile measured after `apps/mobile/src/ui` (a row: 64 dp,
// 16 dp at the sides, 17/24 semibold over 15/20; a tile: flush, the name on the picture, as Media's).
import { useState } from "preact/hooks";
import { BottomTabs, HeaderAction, Highlight, Icon, Screen, ScreenHeader, SearchInput, Segmented, cx } from "@openclapper/design";
import { matchesSearch } from "@openclapper/model";
import { PROJECT } from "../fixtures/project";
import { ALL_SHOTS, SHOTS, labelOf, namesOf, ownOf, pic, type F } from "./data";

const TABS = [
  { id: "camera", label: "Camera", icon: "camera" as const }, { id: "media", label: "Media", icon: "image" as const }, { id: "shots", label: "Shots", icon: "slate" as const },
  { id: "shotlist", label: "Shot list", icon: "list" as const }, { id: "setup", label: "Settings", icon: "settings" as const },
];
const FOLDERS = [["Night pier", 14], ["Warehouse", 11], ["Quay", 9], ["Harbour office", 8]] as const;

export function PhoneShots({ view: first = "list", tablet, files }: { view?: "list" | "grid"; tablet?: boolean; /** Opened on Files, narrowed to shots. */ files?: boolean }) {
  const [view, setView] = useState(first);
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [inFiles, setInFiles] = useState(!!files);
  const [flat, setFlat] = useState("folders");
  const [said, setSaid] = useState("");
  const list = SHOTS.filter((s) => matchesSearch(q, namesOf(s))).sort((a, b) => a.age - b.age);
  const facts = (s: F) => [s.set, s.changed].filter(Boolean).join(" · ");
  const tabs = <BottomTabs tabs={TABS} value="shots" />;

  const row = (s: F) => (
    <button key={s.id} type="button" className="fp-mrow" onClick={() => setSaid(labelOf(s))}>
      <img className="fp-mrow__art" src={pic(s.scene)} alt="" />
      <span className="fp-mrow__text"><strong><Highlight text={labelOf(s)} query={q} /></strong><span>{ownOf(s) && <><Highlight text={ownOf(s)!} query={q} /> · </>}{facts(s)}</span></span>
      <Icon name="chevron-right" size={24} />
    </button>
  );
  const tile = (s: F) => (
    <button key={s.id} type="button" className="fp-mtile" onClick={() => setSaid(labelOf(s))}>
      <img src={pic(s.scene)} alt="" />
      <span className="fp-mtile__name"><strong><Highlight text={labelOf(s)} query={q} /></strong>{ownOf(s) && <span><Highlight text={ownOf(s)!} query={q} /></span>}</span>
    </button>
  );
  const shots = !list.length ? <p className="fp-mnote">Nothing matches.</p>
    : view === "list" ? <div>{list.map(row)}</div>
    : <div className={cx("fp-mgrid", tablet && "fp-mgrid--tablet")}>{list.map(tile)}</div>;

  if (inFiles) return (
    <Screen footer={tabs} header={<ScreenHeader title="Files" subtitle="Shots" onBack={() => setInFiles(false)} actions={<><HeaderAction icon="search" label="Search" /><HeaderAction icon={view === "list" ? "grid" : "list"} label={view === "list" ? "Grid" : "List"} onClick={() => setView(view === "list" ? "grid" : "list")} /></>} />}>
      <div className="fp-mblock"><Segmented className="fp-mseg" label="Shots by" value={flat} onChange={setFlat} options={[{ value: "folders", label: "Folders" }, { value: "all", label: "All shots" }]} /></div>
      {flat === "folders"
        ? FOLDERS.map(([name, n]) => <button key={name} type="button" className="fp-mrow"><Icon name="folder" size={24} /><span className="fp-mrow__text"><strong>{name}</strong><span>{n} shots</span></span><Icon name="chevron-right" size={24} /></button>)
        : shots}
    </Screen>
  );
  return (
    <Screen footer={tabs} header={<ScreenHeader title="Shots" subtitle={PROJECT.name} actions={<>
      <HeaderAction icon="search" label="Search" onClick={() => { setSearching(!searching); setQ(""); }} />
      <HeaderAction icon={view === "list" ? "grid" : "list"} label={view === "list" ? "Grid" : "List"} onClick={() => setView(view === "list" ? "grid" : "list")} />
      <HeaderAction icon="plus" label="New shot" />
    </>} />}>
      {searching && <div className="fp-mblock"><SearchInput size="lg" placeholder="Search shots" value={q} onChange={setQ} autoFocus /></div>}
      {shots}
      {!q && <button type="button" className="fp-mrow fp-mrow--browse" onClick={() => setInFiles(true)}>
        <Icon name="folder-open" size={24} />
        <span className="fp-mrow__text"><strong>Browse in Files</strong><span>All {ALL_SHOTS} shots, by folder</span></span>
        <Icon name="chevron-right" size={24} />
      </button>}
      {said && <p className="fp-mnote" role="status">“{said}” opens.</p>}
    </Screen>
  );
}
