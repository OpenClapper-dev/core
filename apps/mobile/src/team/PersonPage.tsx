// A person on the phone (docs/features/team.md, "On the phone"): who it is, a call and a mail at once, then everything the
// project says about them. Read first; the pencil opens the touch form (`PlaceForm`), where the name, the photos and the properties change.
import { useState } from "react";
import { Text, View } from "react-native";
import { inOrder, shownOn, showPeriod, type Period } from "@openclapper/model";
import type { FileRec } from "../api";
import { kindOf } from "../browse/kinds";
import { refreshLibrary } from "../media/library";
import { useNames, usePropertyReader } from "../media/values";
import { useBack } from "../shell/back";
import { Block, Button, FieldRow, Header, Hint, Icon, makeStyles, Screen, SectionHeading, type } from "../ui";
import { reachOut } from "./contact";
import { Face } from "./Face";
import { useTeam } from "./team";

export function PersonPage({ f, files, active, back, open, onEdit }: { f: FileRec; files: ReadonlyMap<string, FileRec>; active: boolean; /** Absent beside the list on a tablet: there is nowhere to go back to. */ back?: () => void; open: (f: FileRec) => void; onEdit: () => void }) {
  const s = useStyles(), names = useNames(), read = usePropertyReader(), team = useTeam();
  const [all, setAll] = useState(false);
  useBack(back ?? null, active);
  const text = (k: "phone" | "email" | "department") => { const d = team.def(k); return d ? read.text(f, d) : ""; };
  const phone = text("phone"), email = text("email");
  const defs = read.defs.filter((d) => shownOn(d.def, "person")), filled = defs.filter((d) => read.value(f, d) !== undefined), shown = all ? defs : filled;
  const sections = [...new Set(shown.map((d) => d.def.section ?? ""))];
  const row = (d: (typeof defs)[number]) => {
    const v = read.value(f, d), field = d.def.field;
    if ((field === "phone" || field === "email") && v !== undefined) return <FieldRow key={d.id} label={d.name} value={String(v)} trailing={<Icon name={field === "phone" ? "phone" : "mail"} />} onPress={() => void reachOut(field, String(v))} />;
    if (field === "periods" && v !== undefined) return <FieldRow key={d.id} label={d.name} lines={40} value={inOrder(v as Period[]).map((p) => showPeriod(p) + (p.note ? `\n${p.note}` : "")).join("\n")} />;
    // One file named leads to it; several are chosen in the form.
    const one = field === "reference" && Array.isArray(v) && v.length === 1 ? files.get(String(v[0])) : undefined;
    return <FieldRow key={d.id} label={d.name} lines={field === "long" ? 40 : 3} value={read.text(f, d)} onPress={one && (() => open(one))} />;
  };
  return (
    <Screen header={<Header title={names.label(f)} sub={names.line(f, kindOf(f.type).label)} onBack={back} actions={[{ icon: "edit", label: "Edit", onPress: onEdit }]} />} onRefresh={refreshLibrary}>
      <View style={s.hero}>
        <Face f={f} files={files} size={112} />
        <Text style={s.name}>{names.label(f)}</Text>
        <Text style={s.role}>{[team.position(f), text("department")].filter(Boolean).join(" · ") || "No position yet"}</Text>
      </View>
      {(!!phone || !!email) && (
        <Block style={{ flexDirection: "row", gap: 8 }}>
          {!!phone && <View style={{ flex: 1 }}><Button icon="phone" label="Call" onPress={() => void reachOut("phone", phone)} /></View>}
          {!!email && <View style={{ flex: 1 }}><Button kind={phone ? "secondary" : "primary"} icon="mail" label="E-mail" onPress={() => void reachOut("email", email)} /></View>}
        </Block>
      )}
      {sections.map((x) => <View key={x || "none"}><SectionHeading>{x || "Properties"}</SectionHeading>{shown.filter((d) => (d.def.section ?? "") === x).map(row)}</View>)}
      {!defs.length && <Block><Hint>People have no properties in this project yet. The Team app in the Studio adds them.</Hint></Block>}
      {filled.length < defs.length && <Block style={{ paddingTop: 12 }}><Button kind="ghost" label={all ? "Hide what is not set" : `Show ${defs.length - filled.length} more, not set`} onPress={() => setAll(!all)} /></Block>}
    </Screen>
  );
}
const useStyles = makeStyles((c) => ({
  hero: { alignItems: "center", gap: 4, paddingHorizontal: 16, paddingTop: 20, paddingBottom: 12 },
  name: { ...type("title", "bold"), color: c.text, textAlign: "center", marginTop: 8 },
  role: { ...type("body"), color: c.textDim, textAlign: "center" },
}));
