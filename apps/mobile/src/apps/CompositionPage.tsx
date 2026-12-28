import { useMemo } from "react";
import { useWindowDimensions, View } from "react-native";
import { isInstance, type TemplateBody } from "@openclapper/model";
import type { FileRec } from "../api";
import { kindOf } from "../browse/kinds";
import type { Shelf } from "../browse/parts";
import { Picture, useSeen } from "../places/picture";
import { Block, Hint, ListRow, SectionLabel } from "../ui";
import { PropertiesPage } from "./PropertiesPage";

/**
 * A composition or a template on the phone (docs/features/compositions.md, "On the phone"): its picture, its name and
 * properties, the template an instance is made from, and the instances of a template. It is drawn in the Studio.
 */
export function CompositionPage({ f, shelf, active, back, open }: { f: FileRec; shelf: Shelf; active: boolean; back: () => void; open: (f: FileRec) => void }) {
  const { width, height } = useWindowDimensions();
  const seen = useSeen(f.id, shelf.map), aspect = seen?.aspect ?? 4 / 3, w = Math.min(width - 32, height * 0.5 * aspect);
  const of = isInstance(f.body) ? f.body.of : null, template = of ? shelf.map.get(of) : undefined;
  const instances = useMemo(() => (f.type === "template" ? shelf.files.filter((x) => x.type === "composition" && isInstance(x.body) && x.body.of === f.id) : []), [shelf.files, f.id]);
  const exposed = f.type === "template" ? ((f.body as Partial<TemplateBody> | undefined)?.exposed ?? []).map((e) => e.name) : [];
  const row = (x: FileRec) => <ListRow key={x.id} icon={kindOf(x.type).glyph} title={shelf.names.label(x)} onPress={() => open(x)} />;
  return (
    <PropertiesPage f={f} shelf={shelf} active={active} back={back} head={<>
      <View style={{ alignItems: "center", paddingVertical: 16 }}><Picture seen={seen} width={w} height={w / aspect} /></View>
      {isInstance(f.body) && <Block><SectionLabel>Instance of</SectionLabel>{template ? row(template) : <Hint>Its template is missing, so there is nothing to show.</Hint>}</Block>}
      {f.type === "template" && <Block><SectionLabel>{`Instances · ${instances.length}`}</SectionLabel>{instances.map(row)}<Hint>{exposed.length ? `Each sets: ${exposed.join(", ")}` : "The template exposes nothing."}</Hint></Block>}
    </>} />
  );
}
