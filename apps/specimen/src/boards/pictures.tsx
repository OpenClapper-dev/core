// File icons with pictures (#578): a file that has a picture keeps its type's slate, with the picture on the board
// below the clapstick. This board compares that at three row sizes with today's plain thumbnail, and the card
// variants. The pictures are drawn stand-ins (the specimen has no photos); judge the sizes, not their beauty.
// Removed once decided.
import "./pictures.css";
import type { ComponentChildren } from "preact";
import { AppIcon, FileCard, type IconName } from "@openclapper/design";
import { defineBoard } from "../board";

/** A stand-in photo: sky, ground and one shape, different enough to be told apart when small. */
const pic = (sky: string, ground: string, shape: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 107"><rect width="160" height="107" fill="${sky}"/><rect y="66" width="160" height="41" fill="${ground}"/>${shape}</svg>`)}`;
const PICS = {
  hall: pic("#2b2f3a", "#15171c", '<rect x="20" y="18" width="26" height="60" fill="#e8d9a8"/><rect x="66" y="18" width="26" height="60" fill="#e8d9a8"/><rect x="112" y="18" width="26" height="60" fill="#e8d9a8"/>'),
  yard: pic("#8ec5ee", "#5d7a3a", '<circle cx="124" cy="26" r="13" fill="#fff3b0"/><rect x="18" y="40" width="52" height="34" fill="#b5533c"/>'),
  stairs: pic("#3a3330", "#1e1a18", '<path d="M10 100h30V84h30V68h30V52h30V36h30v64z" fill="#9a8f86"/>'),
  dusk: pic("#f08a5d", "#2a1f33", '<circle cx="80" cy="66" r="22" fill="#ffd27a"/>'),
  door: pic("#d8d2c4", "#8a8273", '<rect x="58" y="14" width="44" height="80" fill="#3d5a80"/><circle cx="94" cy="56" r="3" fill="#e8d9a8"/>'),
  roof: pic("#b9c6d3", "#4a4f57", '<path d="M0 66l80-44 80 44z" fill="#7a2e2e"/>'),
  sketch: pic("#ffffff", "#ffffff", '<path d="M20 80c30-50 60 20 120-40" fill="none" stroke="#1b1b1c" stroke-width="3"/><circle cx="46" cy="38" r="9" fill="none" stroke="#d33" stroke-width="3"/>'),
  blank: pic("#ffffff", "#ffffff", ""),
};
interface F { name: string; glyph: IconName; color: number; src?: string; meta: string }
const FILES: F[] = [
  { name: "Scouting", glyph: "folder", color: 5, meta: "Folder" },
  { name: "A1 Wide, hall", glyph: "slate", color: 1, src: PICS.hall, meta: "Shot" },
  { name: "A2 Stairs, up", glyph: "slate", color: 1, src: PICS.stairs, meta: "Shot" },
  { name: "A3 Sketch only", glyph: "slate", color: 1, src: PICS.sketch, meta: "Shot" },
  { name: "A4 White canvas", glyph: "slate", color: 1, src: PICS.blank, meta: "Shot" },
  { name: "A5 No picture yet", glyph: "slate", color: 1, meta: "Shot" },
  { name: "IMG_2041", glyph: "image", color: 4, src: PICS.yard, meta: "Photo" },
  { name: "IMG_2042", glyph: "image", color: 4, src: PICS.dusk, meta: "Photo" },
  { name: "IMG_2043", glyph: "image", color: 4, src: PICS.roof, meta: "Photo" },
  { name: "Floor plan", glyph: "brush", color: 7, src: PICS.sketch, meta: "Canvas" },
  { name: "Hall", glyph: "home", color: 2, src: PICS.hall, meta: "Set" },
  { name: "Old mill", glyph: "location", color: 3, src: PICS.door, meta: "Location" },
];

/** The file's slate with its picture on the board below the stick (the proposal). Without a picture: the plain slate. */
function PicSlate({ f, size }: { f: F; size: number }) {
  if (!f.src) return <AppIcon kind="file" glyph={f.glyph} color={f.color} size={size} />;
  // No dark rim: the tile is the stick on top and the picture below, nothing else (owner, #578).
  const stick = (size * 9) / 32, r = (size * 7) / 32, rim = 0;
  return (
    <span className="pi-slate" style={{ width: size, height: size, borderRadius: r, "--pi-stick": `var(--app-${f.color})` }}>
      <i style={{ height: stick }} />
      <img src={f.src} alt="" draggable={false} style={{ top: stick, left: rim, right: rim, bottom: rim, width: size - 2 * rim, height: size - stick - rim, borderRadius: `0 0 ${r - rim}px ${r - rim}px` }} />
    </span>
  );
}
const Thumb = ({ f }: { f: F }) => (f.src ? <img className="pi-mini" src={f.src} alt="" /> : <AppIcon kind="file" glyph={f.glyph} color={f.color} size={20} />);

function List({ title, note, icon, row }: { title: string; note: string; icon: (f: F) => ComponentChildren; row: number }) {
  return (
    <div className="pi-pad">
      <h4>{title}</h4><p className="pi-hint">{note}</p>
      <div className="pi-list">{FILES.map((f) => <div key={f.name} className="pi-row" style={{ height: row }}>{icon(f)}<span className="pi-name">{f.name}</span><span className="pi-meta">{f.meta}</span></div>)}</div>
    </div>
  );
}
const lists: [string, string, string, (f: F) => ComponentChildren, number][] = [
  ["today", "Today", "The picture replaces the icon (22 × 16). A3 and A4 no longer say what they are; photos and shots look alike.", (f) => <Thumb f={f} />, 28],
  ["s20", "Slate, 20 px", "Today's row height. The picture is 18 × 13.", (f) => <PicSlate f={f} size={20} />, 28],
  ["s24", "Slate, 24 px", "Rows 4 px taller. The picture is 22 × 16: as large as today's thumbnail.", (f) => <PicSlate f={f} size={24} />, 32],
  ["s28", "Slate, 28 px", "Rows 8 px taller. The picture is 26 × 19.", (f) => <PicSlate f={f} size={28} />, 36],
  ["icon", "Icon only (the setting)", "Pictures off: every file by its type.", (f) => <AppIcon kind="file" glyph={f.glyph} color={f.color} size={20} />, 28],
];

function Cards() {
  const withPic = FILES.filter((f) => f.src).slice(0, 5);
  const row = (title: string, card: (f: F) => ComponentChildren) => <><h5>{title}</h5><div className="pi-grid">{withPic.map(card)}</div></>;
  return (
    <div className="pi-pad">
      {row("Picture with the type's mark (today, stays the default)", (f) => <FileCard key={f.name} name={f.name} meta={f.meta} picture art={<img src={f.src} alt="" />} badge={<AppIcon kind="file" glyph={f.glyph} color={f.color} size={20} />} />)}
      {row("Picture in the type's slate", (f) => <FileCard key={f.name} name={f.name} meta={f.meta} art={<PicSlate f={f} size={72} />} />)}
      {row("Icon only", (f) => <FileCard key={f.name} name={f.name} meta={f.meta} art={<AppIcon kind="file" glyph={f.glyph} color={f.color} size={48} />} />)}
    </div>
  );
}

export default defineBoard({
  name: "Pictures in file icons",
  issue: 578,
  rows: [
    {
      heading: "A file with a picture keeps its type",
      note: <>
        <p>In list rows a picture replaces the type's icon today, so a shot whose picture is a white canvas says nothing about being a shot. Proposed: the file's slate stays (plain stick in the type's colour, as decided in #536) and the picture sits on its board. Photos get the slate too.</p>
        <p><strong>To pick:</strong> the row size. Compare how well you can tell the pictures apart in each column, and how much the taller rows cost. The pictures here are drawn stand-ins, simpler than real photos: real ones are harder to tell apart at these sizes.</p>
      </>,
      frames: lists.map(([id, title, note, icon, row]) => ({ id, title, size: { w: 300, h: 520 }, Component: () => <List title={title} note={note} icon={icon} row={row} /> })),
    },
    {
      heading: "Cards",
      note: <p>The default stays the picture with the type's mark in the corner. The other two are what the setting offers.</p>,
      frames: [{ id: "cards", title: "The three card looks", size: { w: 860, h: 640 }, Component: Cards }],
    },
    {
      heading: "To settle",
      note: <ol>
        <li><strong>Row size:</strong> 20, 24 or 28 px (the row grows with it).</li>
        <li><strong>The setting</strong> (Settings › Appearance, with the account): rows "Picture in the type's slate" (default) / "Icon only"; cards "Picture with the type's mark" (default) / "Picture in the type's slate" / "Icon only".</li>
        <li><strong>Where:</strong> Files, start screens, Add files, the Timeline's Files panel, desktop shortcuts: one function decides, so they cannot drift apart.</li>
        <li><strong>A collection</strong> in a row: its slate with the first photo. <strong>A folder</strong> never has a picture.</li>
      </ol>,
    },
  ],
});
