import { useEffect, useState, type ReactNode } from "react";
import { TextInput } from "react-native";
import type { FileRec } from "../api";
import { kindOf } from "../browse/kinds";
import type { Shelf } from "../browse/parts";
import { rename } from "../media/library";
import { useBack } from "../shell/back";
import { BORDER, Block, Header, makeStyles, RADIUS, Screen, SIZE, type, useTheme } from "../ui";
import { PhotoProperties } from "./PhotoProperties";

/**
 * The page of a file that is its name and its properties and nothing else (#619): a scene, a character, a prop and what
 * else a script's breakdown makes. `head`: what a type with something to look at shows above them (a composition).
 */
export function PropertiesPage({ f, shelf, active, back, head }: { f: FileRec; shelf: Shelf; active: boolean; back: () => void; head?: ReactNode }) {
  const s = useStyles(), { c } = useTheme();
  const [name, setName] = useState(f.name);
  useEffect(() => setName(f.name), [f.name]);
  useBack(back, active);
  return (
    <Screen header={<Header title={shelf.names.label(f)} sub={shelf.names.line(f, kindOf(f.type).label)} onBack={back} />}>
      {head}
      <Block><TextInput value={name} onChangeText={setName} onEndEditing={() => { if (name.trim()) rename(f.id, name); else setName(f.name); }} returnKeyType="done" maxLength={120} accessibilityLabel="Name" style={[s.input, { color: c.text }]} /></Block>
      <PhotoProperties fileId={f.id} type={f.type} />
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  input: { minHeight: SIZE.touchMin, paddingHorizontal: 14, borderWidth: BORDER.control, borderColor: c.border, borderRadius: RADIUS.sm, backgroundColor: c.surface, ...type("body") },
}));
