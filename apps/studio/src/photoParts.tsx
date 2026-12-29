import { Button, ColorChooser, CollectionTag, colorCss, PropertyRow, PropertySection, Segmented } from "@openclapper/design";
import { describePhotoFrame, framesOf, isCompositionType, pictureView, TAKEN, type Drawing, type PhotoFrame } from "@openclapper/model";
import { usePending } from "./saving";
import { renderUrl, type FileRec } from "./api";
import { bodyOf, collectionOf, photosOf, setColor, setOrder, tintOf } from "./collections";
import { readerIn } from "./composition/read";
import { imageUrl } from "./media";
import { openFraming } from "./fileOps";
import { see, small } from "./shots/picture";
import { coverOf } from "./shots/progression";
import { labelOf } from "./props";

const bytes = (n: number | null) => (n == null ? "not yet" : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`);
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const deg = (n: number) => `${n.toFixed(1)}°`;
const kindName: Record<string, string> = { "image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WebP", "image/heic": "HEIC" };

/**
 * A photo's facts (docs/rewrite/01-media.md): read-only properties, with its frames and the raw EXIF folded away.
 * `frames`: how they are listed, else as they are stored with a button to the framing mode; null leaves them out,
 * where the window lists them itself.
 */
export function PhotoFactsSections({ f, map, frames }: { f: FileRec; map: ReadonlyMap<string, FileRec>; frames?: { list: readonly PhotoFrame[]; open: () => void } | null }) {
  const p = f.photo;
  if (!p) return null;
  const readout = (f.body?.readout ?? {}) as { make?: string; model?: string; lens?: string };
  const exif = Object.entries((f.body?.exif ?? {}) as Record<string, unknown>);
  const coll = collectionOf(f, map);
  return (
    <>
      <PropertySection title="Photo" icon="image">
        <PropertyRow label="Taken" value={when(p.taken_at)} />
        <PropertyRow label="Size" value={`${p.width} × ${p.height}`} unit="px" numeric />
        <PropertyRow label="Angle of view" value={p.angle_of_view ? `${deg(p.angle_of_view.horizontal)} × ${deg(p.angle_of_view.vertical)}` : "unknown"} numeric={!!p.angle_of_view} />
        {p.angle_of_view && <PropertyRow label="From" value={p.angle_of_view.source === "exif-35mm" ? "EXIF, 35 mm equivalent" : "EXIF, focal length and sensor"} />}
        {coll && <PropertyRow label="Collection"><CollectionTag tint={tintOf(coll)!}>{labelOf(coll)}</CollectionTag></PropertyRow>}
      </PropertySection>
      {frames !== null && <FramesSection f={f} map={map} list={frames?.list ?? framesOf(p)} open={frames?.open ?? (() => openFraming(f))} />}
      <PropertySection title="Device" icon="camera">
        <PropertyRow label="Camera" value={[readout.make, readout.model].filter(Boolean).join(" ") || "unknown"} />
        {readout.lens && <PropertyRow label="Lens" value={readout.lens} />}
        <PropertyRow label="Came in by" value={p.origin === "capture" ? "the camera" : "an import"} />
      </PropertySection>
      <PropertySection title="Stored" icon="database" defaultOpen={false}>
        <PropertyRow label="Original" value={`${kindName[p.media_type] ?? p.media_type} · ${bytes(p.stored.original)}`} />
        <PropertyRow label="Preview" value={bytes(p.stored.preview)} />
        <PropertyRow label="Thumbnail" value={bytes(p.stored.thumbnail)} />
      </PropertySection>
      {exif.length > 0 && (
        <PropertySection title={`EXIF · ${exif.length}`} icon="file-text" defaultOpen={false}>
          {exif.map(([k, v]) => <PropertyRow key={k} label={k} value={Array.isArray(v) ? v.map((x) => +Number(x).toFixed(4)).join(", ") : typeof v === "number" ? String(+v.toFixed(6)) : String(v)} overflow="truncate" />)}
        </PropertySection>
      )}
    </>
  );
}

const FRAME_KINDS: Record<PhotoFrame["kind"], string> = { preset: "Optics preset", free: "Free-form optics", aspect: "Aspect ratio", rect: "Rectangle" };
/** A photo's frames to read (docs/features/media.md, "Framing"): what each stands for; they are changed in the Photo app. */
function FramesSection({ f, map, list, open }: { f: FileRec; map: ReadonlyMap<string, FileRec>; list: readonly PhotoFrame[]; open: () => void }) {
  return (
    <PropertySection title={`Frames · ${list.length}`} icon="frame">
      {list.map((x) => { const what = describePhotoFrame(x, f.photo!, (id) => map.get(id)?.name); return (
        <PropertyRow key={x.id} label={x.id === TAKEN ? "When taken" : <span className="st-framename"><i style={{ background: colorCss(x.color) }} />{x.name}</span>} value={`${x.id === TAKEN ? x.name : what === x.name ? FRAME_KINDS[x.kind] : what}${x.visible ? "" : " · hidden"}`} />
      ); })}
      <div className="st-pad"><Button size="sm" variant="quiet" icon="frame" onClick={open}>Open in framing</Button></div>
    </PropertySection>
  );
}

/** A collection's own settings: how many it holds, its colour, its order. */
export function CollectionSections({ c, files }: { c: FileRec; files: readonly FileRec[] }) {
  const b = bodyOf(c);
  const [color, change] = usePending(b.color);
  return (
    <>
      <PropertySection title="Collection" icon="collection">
        <PropertyRow label="Photos" value={String(photosOf(c, files).length)} numeric />
        <PropertyRow label="Order"><Segmented label="Order" value={b.order} onChange={(v) => void setOrder(c, files, v as "time" | "manual")} options={[{ value: "time", label: "By time" }, { value: "manual", label: "By hand" }]} /></PropertyRow>
      </PropertySection>
      <PropertySection title="Colour" icon="palette">
        <div className="st-pad"><ColorChooser value={color} label="Collection colour" onChange={(col) => void change(() => col, () => setColor(c, col))} /></div>
      </PropertySection>
    </>
  );
}

/** The picture that stands for a file: a photo's own thumbnail, a collection's first photo; null for anything else. */
export function thumbOf(f: FileRec, files: readonly FileRec[], map: ReadonlyMap<string, FileRec> = new Map(files.map((x) => [x.id, x]))): string | null {
  if (f.type === "photo") return f.photo?.stored.thumbnail ? imageUrl(f.id, "thumbnail") : null;
  if (f.type === "collection") { const first = photosOf(f, files).find((x) => x.photo?.stored.thumbnail); return first ? imageUrl(first.id, "thumbnail") : null; }
  // A sketch shows its thumbnail once it was saved (the editor uploads it with every save).
  if (f.type === "sketch") {
    if (f.rendered) return renderUrl(f, "thumbnail");
    // Never saved in the editor (made from a photo, not opened yet): its base photo stands in.
    const base = f.refs?.find((r) => r.kind === "base")?.to, photo = base ? map.get(base) : undefined;
    return photo ? thumbOf(photo, files, map) : null;
  }
  // A composition or a template once it was drawn; with nothing in it, none.
  if (isCompositionType(f.type)) return f.rendered && hasPicture(readerIn(map).of(f.id)) ? renderUrl(f, "thumbnail") : null;
  // A board once it was saved; one with nothing on it has no picture.
  if (f.type === "board") return f.rendered && (f.body as { objects?: unknown[] } | undefined)?.objects?.length ? renderUrl(f, "thumbnail") : null;
  // A progression or a timeline: the stage at its start, once it was drawn; until then the first picture on it.
  if (f.type === "progression" || f.type === "timeline") return small(see(f.id, map)).src ?? null;
  // A shot list: the first of its shots that has a picture.
  if (f.type === "shotlist") { for (const r of f.refs ?? []) { const shot = r.kind === "item" ? map.get(r.to) : undefined, pic = shot && thumbOf(shot, files, map); if (pic) return pic; } return null; }
  // A shot, a set or a location: its cover's own thumbnail (cards draw it whole, CoverArt).
  const c = coverOf(f, map);
  const to = c ? map.get(c.to) : undefined;
  return to && to.type !== f.type ? thumbOf(to, files, map) : null;
}
const hasPicture = (d: Drawing | null) => !!d && !!pictureView(d);
