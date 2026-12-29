import type { ReactNode } from "react";
import type { FileRec } from "../api";
import { kindOf } from "../browse/kinds";
import type { Shelf } from "../browse/parts";
import { rename } from "../media/library";
import { useBack } from "../shell/back";
import { Block, Header, NameField, Screen } from "../ui";
import { PhotoProperties } from "./PhotoProperties";

/**
 * The page of a file that is its name and its properties and nothing else (#619): a scene, a character, a prop and what
 * else a script's breakdown makes. `head`: what a type with something to look at shows above them (a composition).
 */
export function PropertiesPage({ f, shelf, active, back, head }: { f: FileRec; shelf: Shelf; active: boolean; back: () => void; head?: ReactNode }) {
  useBack(back, active);
  return (
    <Screen header={<Header title={shelf.names.label(f)} sub={shelf.names.line(f, kindOf(f.type).label)} onBack={back} />}>
      {head}
      <Block><NameField key={f.id} name={f.name} onRename={(n) => rename(f.id, n)} /></Block>
      <PhotoProperties fileId={f.id} type={f.type} />
    </Screen>
  );
}
