import { useEffect, useState, type ReactNode } from "react";
import { TextInput } from "react-native";
import { canCall, putFile, type FileRec } from "../api";
import { kindOf } from "../browse/kinds";
import type { Shelf } from "../browse/parts";
import { takeFile } from "../media/library";
import { useBack } from "../shell/back";
import { BORDER, Block, Header, makeStyles, RADIUS, Screen, SIZE, toast, type, useTheme } from "../ui";
import { PhotoProperties } from "./PhotoProperties";

/**
 * The page of a file that is its name and its properties and nothing else (#619): a scene, a character, a prop and what
 * else a script's breakdown makes. `head`: what a type with something to look at shows above them (a composition). Properties are kept until they are sent, as on a photo; the name needs a connection.
 */
export function PropertiesPage({ f, shelf, active, back, head }: { f: FileRec; shelf: Shelf; active: boolean; back: () => void; head?: ReactNode }) {
  const s = useStyles(), { c } = useTheme();
  const [name, setName] = useState(f.name);
  useEffect(() => setName(f.name), [f.name]);
  useBack(back, active);
  const rename = async () => {
    const n = name.trim();
    if (!n || n === f.name) { setName(f.name); return; }
    if (!canCall()) { toast("Renaming needs a connection", "danger"); setName(f.name); return; }
    try { takeFile(await putFile(f.id, { type: f.type, project_id: f.project_id!, name: n })); } catch (e) { toast(`Not renamed: ${(e as Error).message}`, "danger"); setName(f.name); }
  };
  return (
    <Screen header={<Header title={shelf.names.label(f)} sub={shelf.names.line(f, kindOf(f.type).label)} onBack={back} />}>
      {head}
      <Block><TextInput value={name} onChangeText={setName} onEndEditing={() => void rename()} returnKeyType="done" maxLength={120} accessibilityLabel="Name" style={[s.input, { color: c.text }]} /></Block>
      <PhotoProperties fileId={f.id} type={f.type} />
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  input: { minHeight: SIZE.touchMin, paddingHorizontal: 14, borderWidth: BORDER.control, borderColor: c.border, borderRadius: RADIUS.sm, backgroundColor: c.surface, ...type("body") },
}));
