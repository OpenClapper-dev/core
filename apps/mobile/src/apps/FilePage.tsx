import { useState } from "react";
import { BREAKDOWN_TYPES, isBreakdownType } from "@openclapper/model";
import { canCall, type FileRec } from "../api";
import { photosIn } from "../browse/listing";
import type { Shelf } from "../browse/parts";
import { useLibrary } from "../media/library";
import { useBack } from "../shell/back";
import { toast } from "../ui";
import { BoardPage, BoardWeb } from "./BoardView";
import { SketchPage, SketchWeb, EditorWeb } from "./SketchView";
import { PhotoPage } from "./PhotoPage";
import { PropertiesPage } from "./PropertiesPage";
import { PlaceForm } from "./PlaceForm";

/** The types with a page on the phone. */
export const PAGES: readonly string[] = ["photo", "sketch", "board", "shot", "set", "location", ...BREAKDOWN_TYPES];
export const hasPage = (type: string) => PAGES.includes(type);

/**
 * One file opened over a list, in its type's own page (#597): the same from Files and from the app of the type.
 * `list` and `go`: the photos to step through (#557), and going to one of them; `open`: another file the page names;
 * `editing`: it starts in its editor (a new board).
 */
export function FilePage({ f, shelf, active, back, list, go, open, editing = false }: { f: FileRec; shelf: Shelf; active: boolean; back: () => void; list?: string[]; go: (id: string) => void; open: (f: FileRec) => void; editing?: boolean }) {
  const lib = useLibrary();
  const [drawing, setDrawing] = useState(editing);
  // The editors in a web view and the form of a shot take Android's back themselves.
  useBack(["photo", "sketch", "board"].includes(f.type) && !drawing ? back : null, active);
  if (f.type === "sketch") return drawing ? <SketchWeb active={active} id={f.id} name={shelf.names.label(f)} onClose={() => setDrawing(false)} /> : <SketchPage sketch={f} back={back} onEdit={() => setDrawing(true)} />;
  if (f.type === "board") return drawing ? <BoardWeb board={f} shelf={shelf} active={active} onClose={() => setDrawing(false)} />
    : <BoardPage board={f} shelf={shelf} back={back} onEdit={() => { if (canCall()) setDrawing(true); else toast("Editing a board needs a connection", "danger"); }} />;
  if (isBreakdownType(f.type)) return <PropertiesPage f={f} shelf={shelf} active={active} back={back} />;
  if (f.type !== "photo") return <PlaceForm key={f.id} f={f} files={shelf.map} active={active} back={back} open={open} />;
  const photo = lib.photos.find((p) => p.id === f.id);
  if (!photo) return null;
  if (drawing) return <EditorWeb type="photo" active={active} id={f.id} name={shelf.names.label(f)} onClose={() => setDrawing(false)} />;
  // Opened without a list (a link from elsewhere): what lies beside it, the newest first.
  const beside = list ?? (f.container ? photosIn(shelf.files, f.container) : shelf.files.filter((x) => x.type === "photo" && !x.container)).map((x) => x.id).reverse();
  return <PhotoPage photo={photo} holders={lib.holders} back={back} list={beside.filter((id) => shelf.map.has(id))} go={go} onFrames={() => setDrawing(true)} />;
}
