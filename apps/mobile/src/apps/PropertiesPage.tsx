import { useState, type ReactNode } from "react";
import { holdsContent } from "@openclapper/model";
import type { FileRec } from "../api";
import { kindOf } from "../browse/kinds";
import type { Shelf } from "../browse/parts";
import { ContentSection, useMayChange } from "../content/Content";
import { refreshLibrary, rename } from "../media/library";
import { useBack } from "../shell/back";
import { Block, Header, NameField, Screen, useDragScroll } from "../ui";
import { PhotoProperties } from "./PhotoProperties";

/**
 * The page of a file that is its name, its properties and its content (#619, #774): a scene, a character, a prop and what
 * else a script's breakdown makes. `head`: what a type with something to look at shows above them (a composition). `open`: another file.
 */
export function PropertiesPage({ f, shelf, active, back, head, open }: { f: FileRec; shelf: Shelf; active: boolean; back: () => void; head?: ReactNode; open?: (f: FileRec) => void }) {
  const [arrange, setArrange] = useState(false), scroll = useDragScroll(), may = useMayChange(f);
  useBack(arrange ? () => setArrange(false) : back, active);
  return (
    <Screen header={<Header title={shelf.names.label(f)} sub={shelf.names.line(f, kindOf(f.type).label)} onBack={back} />} drag={scroll} onRefresh={arrange ? undefined : refreshLibrary}>
      {head}
      <Block><NameField key={f.id} name={f.name} onRename={(n) => rename(f.id, n)} editable={may} /></Block>
      {holdsContent(f.type) && open && <ContentSection f={f} files={shelf.map} arrange={arrange} onArrange={setArrange} scroll={scroll} pick={open} open={open} />}
      <PhotoProperties fileId={f.id} type={f.type} />
    </Screen>
  );
}
