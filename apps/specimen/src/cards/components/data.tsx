// Port of components/data/data.card.html.
import { AppIcon, Badge, BatteryBar, Button, ColorChooser, ConnectionMark, DeviceBadge, DeviceCard, Segmented, Slider, Switch, CollectionTag, EmptyState, FileCard, FileGrid, List, ListRow, MapControl, MapPin, QrCode, Table, ThumbnailTile, colorCss, moved, type ChosenColor, type CollectionMark, type IconName } from "@openclapper/design";
import { useState } from "preact/hooks";
import { L, Pair } from "../../kit";

const Ph = () => <span style={{ position: "absolute", inset: 0, background: "linear-gradient(160deg,#6a6a6a,#262626 70%)" }} />;
const ROWS = [{ id: "1", name: "IMG_0142.jpg", lens: "24", size: "4.2" }, { id: "2", name: "IMG_0143.jpg", lens: "35", size: "3.9" }, { id: "3", name: "IMG_0147.jpg", lens: "85", size: "5.1" }];
type Row = (typeof ROWS)[number];

/** A picture made in the page: a gradient with a label, so the card needs no image files. */
const pic = (hue: number, label: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue} 55% 38%)"/><stop offset="1" stop-color="hsl(${hue + 50} 55% 68%)"/></linearGradient></defs><rect width="400" height="300" fill="url(#g)"/><text x="24" y="170" font-family="sans-serif" font-size="56" fill="white">${label}</text></svg>`)}`;

const WHITE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"><rect width="4" height="3" fill="#fff"/></svg>')}`;
/** A name, its type's glyph and colour, and whether it has a picture (-1: a white one, which shows only its stick on white). */
const SLATES: [string, IconName, number, number | null][] = [["Shot", "film-frame", 1, 0], ["Photo", "image", 4, 0], ["Set", "home", 2, 0], ["A white sketch", "brush", 7, -1], ["Shot without a picture", "film-frame", 1, null]];

/** Files with pictures: a collection as a stack that scrubs, its photos with its colour as a mark, the upload badge, and how a colour is chosen. */
function Media() {
  const [mark, setMark] = useState<CollectionMark>("bar");
  const [color, setColor] = useState<ChosenColor>(6);
  const [kept, setKept] = useState<string[]>(["#ff7a00", "#2f9e44", "#1c7ed6"]);
  const tint = colorCss(color);
  const srcs = [pic(20, "24"), pic(120, "35"), pic(220, "50"), pic(300, "85")];
  return (
    <>
      <L>file cards · a collection is a stack: move the pointer across it to scrub · so does what runs over time, by time · its photos carry its colour · marks: {(["bar", "barleft", "dot", "frame"] as CollectionMark[]).map((m) => <button key={m} type="button" className="oc-btn oc-btn--sm oc-btn--quiet" aria-pressed={m === mark} onClick={() => setMark(m)}>{m}</button>)}</L>
      <FileGrid style={{ marginBottom: 12, padding: 0 }}>
        <FileCard name="Morning walk" meta="4 photos" art={<img src={srcs[0]} alt="" />} picture stack={{ srcs, count: 4 }} tint={tint} mark={mark} badge={<AppIcon kind="file" glyph="collection" color={4} size={28} />} />
        <FileCard name="Shot 07" meta="Runs over time" art={<img src={srcs[0]} alt="" />} picture badge={<AppIcon kind="file" glyph="film-frame" color={1} size={28} />} scrub={{ at: (k) => <img src={srcs[Math.min(3, Math.floor(k * 4))]} alt="" />, says: (k) => `${(k * 6).toFixed(1)} s` }} />
        <FileCard name="IMG_0142" meta="Morning walk" art={<img src={srcs[1]} alt="" />} picture tint={tint} mark={mark} />
        <FileCard name="IMG_0143" meta="Preview sent" art={<img src={srcs[2]} alt="" />} picture upload="preview" />
        <FileCard name="IMG_0144" meta="Stuck" art={<img src={srcs[3]} alt="" />} picture upload="stuck" selected />
        <FileCard name="Scouting" meta="12 items" art={<AppIcon kind="folder" glyph="folder" color={5} size={48} />} />
      </FileGrid>
      <L>the type's mark over a card's picture · S 20, M 28 (the default), L 36 px · icon only</L>
      <FileGrid style={{ marginBottom: 12, padding: 0 }}>
        {[20, 28, 36].map((s, i) => <FileCard key={s} name={`Shot 0${i + 1}`} meta={`Mark ${"SML"[i]}`} picture art={<img src={srcs[i]} alt="" />} badge={<AppIcon kind="file" glyph="film-frame" color={1} size={s} />} />)}
        <FileCard name="Shot 04" meta="Icon only" art={<AppIcon kind="file" glyph="film-frame" color={1} size={48} />} />
      </FileGrid>
      <L>a file with a picture in a row · its type's slate at 24, 32, 36, 48 px, no edge around the picture · under 20 px the glyph stays · no picture</L>
      <div style={{ display: "grid", gap: 8, marginBottom: 12, fontSize: 12 }}>
        {SLATES.map(([n, g, c, at], i) => <div key={n} className="r">{[16, 24, 32, 36, 48].map((s) => <AppIcon key={s} kind="file" glyph={g} color={c} size={s} picture={at == null ? undefined : <img src={at < 0 ? WHITE : srcs[i % 4]} alt="" />} />)}{n}</div>)}
      </div>
      <L>colour chooser · eight colours and one of your own · <CollectionTag tint={tint}>Morning walk</CollectionTag></L>
      <div style={{ maxWidth: 260, marginBottom: 12 }}><ColorChooser value={color} onChange={setColor} label="Collection colour" /></div>
      <L>with colours used before (a sketch keeps them) · right-click one to remove it</L>
      <div style={{ maxWidth: 260, marginBottom: 12 }}><ColorChooser value={color} onChange={setColor} label="Stroke colour" kept={kept} onForget={(c) => setKept(kept.filter((x) => x !== c))} /></div>
    </>
  );
}

const TYPES: [string, IconName, number][] = [["Phone", "mobile", 6], ["Tablet", "tablet", 6], ["Light", "light-fixture", 3], ["Battery", "battery", 4], ["Camera", "video", 1], ["Transmitter", "antenna", 8]];

/** Devices (U6): a card across the width with what the device exposes, the coloured connection mark, the battery bar. */
function Devices() {
  const [on, setOn] = useState(true);
  const [level, setLevel] = useState(62);
  const [tab, setTab] = useState("Light");
  return (
    <>
      <L>device badges at 16, 20, 32 px · hardware is neither an app nor a file: a round badge, never a slate · in filter tabs</L>
      <div className="r" style={{ marginBottom: 8, gap: 14, fontSize: 12 }}>{TYPES.map(([n, g, c]) => <span key={n} className="r">{[16, 20, 32].map((s) => <DeviceBadge key={s} icon={g} color={c} size={s} />)}{n}</span>)}</div>
      <div style={{ marginBottom: 12 }}><Segmented label="Show" value={tab} onChange={setTab} options={TYPES.slice(2).map(([n, g, c]) => ({ value: n, label: n, art: <DeviceBadge icon={g} color={c} size={16} /> }))} /></div>
      <L>device cards · connection in colour · battery as a bar</L>
      <div style={{ display: "grid", gap: 8, marginBottom: 12 }}>
        <DeviceCard icon="light-fixture" color={3} name="Key light" sub="NEEWER FS300B" connection={<ConnectionMark tone="ok" label="Connected" />} battery={<BatteryBar charge={74} minutes={95} />}>
          <Switch checked={on} onChange={setOn}>Power</Switch>
          <label style={{ display: "grid", gap: 4, minWidth: 180 }}><small>Intensity {level} %</small><Slider value={level} min={0} max={100} onChange={setLevel} /></label>
        </DeviceCard>
        <DeviceCard icon="battery" color={4} name="V-mount 1" sub="NEEWER PS099S" connection={<ConnectionMark tone="warn" label="Reconnecting (try 2)" />} battery={<BatteryBar charge={22} minutes={31} />}>Powers Key light</DeviceCard>
        <DeviceCard icon="video" color={1} name="A camera" sub="Blackmagic Pocket 6K" off connection={<ConnectionMark tone="off" label="Asleep · not connecting" />} battery={<BatteryBar charge={null} />} />
        <DeviceCard icon="light-fixture" color={3} name="MC 2" sub="Aputure MC" connection={<ConnectionMark tone="danger" label="Cannot connect" />} battery={<BatteryBar charge={9} />} />
      </div>
    </>
  );
}

/** Rows with an order of their own: grips, lines between the rows, a heading across the columns; sorted, the grips are off. */
function Ordered() {
  const [rows, setRows] = useState([{ id: "a", name: "Wide, from the pier", min: 20 }, { id: "b", name: "Close, the rope", min: 15 }, { id: "h", name: "After lunch", min: null }, { id: "c", name: "Gulls lift off", min: 25 }, { id: "d", name: "She waits", min: 40 }]);
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | undefined>();
  const [sel, setSel] = useState<string[]>([]);
  const shown = sort ? [...rows].sort((a, b) => ((a.min ?? 999) - (b.min ?? 999)) * (sort.dir === "asc" ? 1 : -1)) : rows;
  return (
    <>
      <L>table · rows in an order of their own: drag the grip, or Alt ↑ ↓ on it · a line above a row, a heading across the columns · sorted, the grips are off</L>
      <div style={{ marginBottom: 10 }}><Table selectable selected={sel} onSelect={setSel} sort={sort} onSort={(s) => setSort(sort?.dir === "desc" ? undefined : s)}
        order={{ onMove: (from, to) => setRows((r) => moved(r, from, to)), off: sort && "Sorted: the order cannot be changed" }}
        above={(id) => (!sort && id === "c" ? <div style={{ padding: "3px 8px", background: "var(--surface-sunken)", fontSize: 11 }}>Sunset 16:06</div> : null)}
        across={(id) => (id === "h" ? { from: "name", to: "name", body: <strong>After lunch</strong> } : null)}
        columns={[{ key: "name", label: "Name" }, { key: "min", label: "Minutes", numeric: true, sortable: true, width: 120 }]} rows={shown.map((r) => ({ id: r.id, name: r.name, min: r.min ?? "–" }))} /></div>
    </>
  );
}

function Demo() {
  const [sel, setSel] = useState(["2"]);
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" }>({ key: "name", dir: "asc" });
  const [folded, setFolded] = useState<string[]>(["bat"]);
  const fold = (id: string) => setFolded((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));
  const rows = [...ROWS].sort((a, b) => (a[sort.key as keyof Row] > b[sort.key as keyof Row] ? 1 : -1) * (sort.dir === "asc" ? 1 : -1));
  return (
    <div>
      <Media />
      <Devices />
      <L>list · rest, selected, cursor, chevron</L>
      <List style={{ marginBottom: 10 }}><ListRow icon="folder" meta="24">Scouting</ListRow><ListRow icon="folder" meta="18" selected>Day 2</ListRow><ListRow icon="image" meta="4.2 MB" cursor>Ref_04.jpg</ListRow><ListRow icon="user" chevron>Crew</ListRow></List>
      <L>table · sort, select, mono numbers</L>
      <div style={{ marginBottom: 10 }}><Table selectable sort={sort} onSort={setSort} selected={sel} onSelect={setSel} cursor="3" columns={[{ key: "name", label: "Name", sortable: true }, { key: "lens", label: "Lens mm", numeric: true, sortable: true }, { key: "size", label: "MB", numeric: true }]} rows={rows} /></div>
      <L>table · grouped rows, a heading per group with its count and actions; folding (a click on the heading)</L>
      <div style={{ marginBottom: 10 }}><Table selected={sel} onSelect={setSel} columns={[{ key: "name", label: "Name" }, { key: "link", label: "Connection" }]}
        groups={[
          { id: "aputure", collapsed: folded.includes("aputure"), onToggle: () => fold("aputure"), head: <>Aputure lights <Badge>2</Badge><span style={{ flex: 1 }} /><Button size="sm" variant="quiet" icon="moon">Sleep all</Button></>, rows: [{ id: "g1", name: "MC 1", link: <ConnectionMark tone="ok" label="Connected" /> }, { id: "g2", name: "MC 2", link: <ConnectionMark tone="danger" label="Cannot connect" /> }] },
          { id: "bat", collapsed: folded.includes("bat"), onToggle: () => fold("bat"), head: <>Batteries <Badge>1</Badge><span style={{ flex: 1 }} /><Button size="sm" variant="quiet" icon="sun">Wake all</Button></>, rows: [{ id: "g3", name: "V-mount 1", link: <ConnectionMark tone="off" label="Asleep · not connecting" /> }] },
        ]} /></div>
      <Ordered />
      <L>thumbnail tiles · map</L>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr) 1.4fr", gap: 8, alignItems: "start" }}>
        <ThumbnailTile name="IMG_0142.jpg" meta="24 mm · f/2.8" badges={["RAW"]}><Ph /></ThumbnailTile>
        <ThumbnailTile name="IMG_0143.jpg" meta="35 mm · f/4" selected badges={["4K", "★"]}><Ph /></ThumbnailTile>
        <ThumbnailTile name="IMG_0147.jpg" meta="85 mm · f/1.8"><Ph /></ThumbnailTile>
        <div style={{ position: "relative", height: 92, background: "#8a9a7a", overflow: "hidden" }}>
          <div style={{ position: "absolute", inset: 0, background: "repeating-linear-gradient(30deg,transparent 0 18px,#ffffff55 18px 20px)" }} />
          <MapPin style={{ position: "absolute", left: 22, top: 18 }}>1</MapPin><MapPin style={{ position: "absolute", left: 70, top: 8 }} selected label="Day 2">2</MapPin>
          <MapControl style={{ position: "absolute", right: 6, top: 6 }} />
        </div>
      </div>
      <L>QR code · dark on light in both themes</L>
      <QrCode text="https://openclapper.org" label="QR code of openclapper.org" size={120} />
      <L>empty state</L>
      <EmptyState icon="image" title="No photos yet" action={<Button variant="primary" size="sm" icon="upload">Import</Button>} style={{ padding: "8px 0" }}>Photos you import appear here.</EmptyState>
    </div>
  );
}

export default function Card() { return <Pair Demo={Demo} />; }
