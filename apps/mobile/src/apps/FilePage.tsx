import { useState } from "react";
import type { FileRec } from "../api";
import { photosIn } from "../browse/listing";
import type { Shelf } from "../browse/parts";
import { useLibrary, usePresets } from "../media/library";
import { useBack } from "../shell/back";
import { SketchPage, SketchWeb, EditorWeb } from "./SketchView";
import { PhotoPage } from "./PhotoPage";
import { PlaceForm } from "./PlaceForm";

/** The types with a page on the phone. */
export const hasPage = (type: string) => ["photo", "sketch", "shot", "set", "location"].includes(type);

/**
 * One file opened over a list, in its type's own page (#597): the same from Files and from the app of the type.
 * `list` and `go`: the photos to step through (#557), and going to one of them; `open`: another file the page names.
 */
export function FilePage({ f, shelf, active, back, list, go, open }: { f: FileRec; shelf: Shelf; active: boolean; back: () => void; list?: string[]; go: (id: string) => void; open: (f: FileRec) => void }) {
  const lib = useLibrary(), presets = usePresets();
  const [drawing, setDrawing] = useState(false);
  // The editors in a web view and the form of a shot take Android's back themselves.
  useBack((f.type === "photo" || f.type === "sketch") && !drawing ? back : null, active);
  if (f.type === "sketch") return drawing ? <SketchWeb active={active} id={f.id} name={shelf.names.label(f)} onClose={() => setDrawing(false)} /> : <SketchPage sketch={f} presets={presets} back={back} onEdit={() => setDrawing(true)} />;
  if (f.type !== "photo") return <PlaceForm key={f.id} f={f} files={shelf.map} active={active} back={back} open={open} />;
  const photo = lib.photos.find((p) => p.id === f.id);
  if (!photo) return null;
  if (drawing) return <EditorWeb type="photo" active={active} id={f.id} name={shelf.names.label(f)} onClose={() => setDrawing(false)} />;
  // Opened without a list (a link from elsewhere): what lies beside it, the newest first.
  const beside = list ?? (f.container ? photosIn(shelf.files, f.container) : shelf.files.filter((x) => x.type === "photo" && !x.container)).map((x) => x.id).reverse();
  return <PhotoPage photo={photo} holders={lib.holders} back={back} list={beside.filter((id) => shelf.map.has(id))} go={go} onFrames={() => setDrawing(true)} />;
}
