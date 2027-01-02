import { useState } from "react";
import { isBreakdownType, isCompositionType } from "@openclapper/model";
import type { FileRec } from "../api";
import { photosIn } from "../browse/listing";
import type { Shelf } from "../browse/parts";
import { useLibrary } from "../media/library";
import { useBack } from "../shell/back";
import { BoardPage, BoardWeb } from "./BoardView";
import { CompositionPage } from "./CompositionPage";
import { SketchPage, SketchWeb, EditorWeb } from "./SketchView";
import { PhotoPage } from "./PhotoPage";
import { PropertiesPage } from "./PropertiesPage";
import { PlaceForm } from "./PlaceForm";
import { PersonPage } from "../team/PersonPage";

/**
 * One file opened over a list, in its type's own page (#597): the same from Files and from the app of the type.
 * `list` and `go`: the photos to step through (#557), and going to one of them; `open`: another file the page names;
 * `editing`: it starts in its editor (a new board, a new person).
 */
export function FilePage({ f, shelf, active, back: asked, list, go, open, editing = false }: { f: FileRec; shelf: Shelf; active: boolean; /** Absent where the page stands beside its list (a person on a tablet). */ back?: () => void; list?: string[]; go: (id: string) => void; open: (f: FileRec) => void; editing?: boolean }) {
  const lib = useLibrary(), back = asked ?? (() => undefined);
  const [drawing, setDrawing] = useState(editing);
  // The editors in a web view and the form of a shot take Android's back themselves.
  useBack(["photo", "sketch", "board"].includes(f.type) && !drawing ? back : null, active);
  if (f.type === "sketch") return drawing ? <SketchWeb active={active} id={f.id} name={shelf.names.label(f)} onClose={() => setDrawing(false)} /> : <SketchPage sketch={f} back={back} onEdit={() => setDrawing(true)} />;
  if (f.type === "board") return drawing ? <BoardWeb Page={FilePage} board={f} shelf={shelf} active={active} onClose={() => setDrawing(false)} />
    : <BoardPage board={f} shelf={shelf} back={back} onEdit={() => setDrawing(true)} />;
  if (isCompositionType(f.type)) return <CompositionPage f={f} shelf={shelf} active={active} back={back} open={open} />;
  if (isBreakdownType(f.type)) return <PropertiesPage key={f.id} f={f} shelf={shelf} active={active} back={back} open={open} />;
  if (f.type === "person" && !drawing) return <PersonPage f={f} files={shelf.map} active={active} back={asked} open={open} onEdit={() => setDrawing(true)} />;
  if (f.type === "person") return <PlaceForm key={f.id} f={f} files={shelf.map} active={active} back={() => setDrawing(false)} open={open} />;
  if (f.type !== "photo") return <PlaceForm key={f.id} f={f} files={shelf.map} active={active} back={back} open={open} />;
  const photo = lib.photos.find((p) => p.id === f.id);
  if (!photo) return null;
  if (drawing) return <EditorWeb type="photo" active={active} id={f.id} name={shelf.names.label(f)} onClose={() => setDrawing(false)} />;
  // Opened without a list (a link from elsewhere): what lies beside it, the newest first.
  const beside = list ?? (f.container ? photosIn(shelf.files, f.container) : shelf.files.filter((x) => x.type === "photo" && !x.container)).map((x) => x.id).reverse();
  return <PhotoPage photo={photo} holders={lib.holders} back={back} list={beside.filter((id) => shelf.map.has(id))} go={go} onFrames={() => setDrawing(true)} />;
}
