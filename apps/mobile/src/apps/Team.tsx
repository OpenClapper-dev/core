// The Team tab (docs/features/team.md, "On the phone"): the project's people as a contact list by department, with a call
// in every row. On a phone a person opens over the list, on a tablet beside it.
import { TYPE_GLYPHS } from "@openclapper/design/glyphs";
import { useEffect, useMemo, useState } from "react";
import { SectionList, useWindowDimensions, View } from "react-native";
import { groupFiles, NO_VALUE } from "@openclapper/model";
import type { FileRec } from "../api";
import { useLibraryRefresh, useSearch, useShelf } from "../browse/parts";
import { loadLibrary, edit } from "../media/library";
import { useLiveProject } from "../media/live";
import { usePropertyReader } from "../media/values";
import { make as makeFile } from "../outbox/outbox";
import { rootAt } from "../place";
import { usePlace } from "../projects";
import { useBack } from "../shell/back";
import { onOpen, openApp } from "../shell/nav";
import { usePlaceHead } from "../shell/places";
import { reachOut } from "../team/contact";
import { Face } from "../team/Face";
import { roleLine, useTeam } from "../team/team";
import { Block, Button, Empty, Header, IconButton, Layers, ListRow, makeStyles, Screen, SectionHeading, Seg, toast } from "../ui";
import { FilePage } from "./FilePage";
import { registerApp } from "./registry";

const ALL = "all";
function TeamApp({ active }: { active: boolean }) {
  const s = useStyles(), project = usePlace(), head = usePlaceHead(), shelf = useShelf(), read = usePropertyReader(), team = useTeam();
  const { width, height } = useWindowDimensions(), wide = Math.min(width, height) >= 600;
  const [open, setOpen] = useState<string | null>(null), [made, setMade] = useState<string | null>(null), [group, setGroup] = useState(ALL);
  const search = useSearch("names, positions"), refresh = useLibraryRefresh();
  const asked = open ? shelf.map.get(open) : undefined, page = asked?.type === "person" && !asked.deleted_at ? asked : undefined, over = !!page && !wide;
  useLiveProject(active);
  useEffect(() => { if (active) void loadLibrary(); }, [active, project?.id]);
  useEffect(() => { setOpen(null); setMade(null); setGroup(ALL); }, [project?.id]);
  useEffect(() => onOpen("team", (id) => { setMade(null); setOpen(id); }), []);
  useBack(search.open ? search.close : null, active && !over);

  const groupDef = team.def("group"), department = team.def("department"), phone = team.def("phone"), groups = groupDef?.def.options ?? [], shown = groups.some((g) => g.id === group) ? group : ALL;
  const people = team.people.filter((f) => (shown === ALL || team.groupOf(f) === shown) && (!search.q || shelf.matches(search.q)(f)));
  const sections = useMemo(() => (department ? groupFiles(people, department, read).map((g) => ({ key: g.id, title: g.id === NO_VALUE ? "No department" : g.label, data: g.files })) : people.length ? [{ key: "all", title: "", data: people }] : []), [read, department, people.map((f) => f.id).join()]);
  const make = () => {
    if (!project) return;
    const f = makeFile(rootAt(project.id), "person", {});
    if (groupDef && shown !== ALL) edit(f.id, { [`value:${groupDef.id}`]: shown });
    setMade(f.id); setOpen(f.id);
  };
  const close = () => { setOpen(null); setMade(null); };
  const row = (f: FileRec) => {
    const number = phone ? read.value(f, phone) : undefined, found = shelf.found(f, search.q, roleLine(team, f));
    return (
      <ListRow title={shelf.names.label(f)} query={search.q} selected={wide && page?.id === f.id} art={<Face f={f} files={shelf.map} size={44} />} meta={found ? `${found.label}: ${found.text}` : roleLine(team, f) || "No position yet"} onPress={() => { setMade(null); setOpen(f.id); }}
        trailing={typeof number === "string" ? <IconButton plain icon="phone" label={`Call ${shelf.names.label(f)}`} onPress={() => void reachOut("phone", number)} /> : null} />
    );
  };
  const list = (
    <Screen scroll={false} header={<Header title="Team" place={head} actions={[team.people.length > 0 && search.action, { icon: "plus", label: "New person", onPress: make }]} />}>
      {search.field}
      {groups.length > 0 && team.people.length > 0 && <Block style={{ paddingVertical: 8 }}><Seg block accessibilityLabel="Group" value={shown} onChange={setGroup} options={[{ id: ALL, label: "Everyone" }, ...groups.map((g) => ({ id: g.id, label: g.label === "Extra" ? "Extras" : g.label }))]} /></Block>}
      <SectionList sections={sections} keyExtractor={(f) => f.id} renderItem={({ item }) => row(item)} renderSectionHeader={({ section }) => (section.title ? <SectionHeading>{section.title}</SectionHeading> : null)} stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled" refreshControl={refresh} contentContainerStyle={{ paddingBottom: 24 }}
        ListEmptyComponent={team.people.length ? <Empty icon="search" title="Nobody found"><Button kind="secondary" label="Show everyone" onPress={() => { search.close(); setGroup(ALL); }} /></Empty> : <Empty icon={TYPE_GLYPHS.person} title="Nobody in the team yet" body="The crew and the cast of this project, to call and to write to."><Button icon="plus" label="New person" onPress={make} /></Empty>} />
    </Screen>
  );
  const person = page && <FilePage key={page.id} editing={made === page.id} f={page} shelf={shelf} active={active} back={wide ? undefined : close} go={setOpen}
    open={(f) => { if (!openApp("files", `in:${f.container ?? f.id}`)) toast("Files is not a tab on this device (Settings › Tabs)", "neutral"); }} />;
  if (wide) return <View style={s.both}><View style={s.list}>{list}</View><View style={{ flex: 1 }}>{person ?? <Empty icon={TYPE_GLYPHS.person} title="Nobody chosen" body="Tap somebody in the list." />}</View></View>;
  return <Layers>{list}{person}</Layers>;
}
registerApp({ id: "team", label: "Team", icon: TYPE_GLYPHS.person, lives: "project", Screen: TeamApp });
const useStyles = makeStyles((c) => ({ both: { flex: 1, flexDirection: "row", backgroundColor: c.bg }, list: { width: 360, borderRightWidth: 1, borderColor: c.borderSubtle } }));
