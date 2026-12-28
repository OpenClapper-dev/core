// The Shot list tab (docs/features/shot-list.md, "Phone and tablet"): on a shooting day it opens on that day's list, else on
// the project's lists, coming and past. A list opened from Files where this is no tab stands over Files (`over`).
import { useEffect, useState } from "react";
import { randomUUID } from "expo-crypto";
import { AppState, ScrollView, View } from "react-native";
import { comingAndPast, fmtAhead, fmtDate, lastLocation, listOfDay, localDate, matchesSearch, showDate, shotRows, stateCounts, type ShotListDoc } from "@openclapper/model";
import { canCall, putFile, type FileRec } from "../api";
import { BrowseRow, useLibraryRefresh, useSearch } from "../browse/parts";
import { loadLibrary, takeFile, useLibraryMap } from "../media/library";
import { useLiveProject } from "../media/live";
import { useNames, usePropertyReader } from "../media/values";
import { isOfflineMode, useOnline } from "../net";
import { coverOf } from "../places/cover";
import { useProject } from "../projects";
import { useBack } from "../shell/back";
import { onOpen, openApp } from "../shell/nav";
import { EditSheet, type ListHead } from "../shotlist/EditSheet";
import { ListScreen } from "../shotlist/ListScreen";
import { live, Thumb } from "../shotlist/rows";
import { docOf, keepOpened, useOpenedLists, usePendingMarks } from "../shotlist/store";
import { Button, Empty, Header, Highlight, Layers, ListRow, Screen, SectionHeading, toast, useTheme } from "../ui";
import { FilesScreen } from "./Files";
import { registerApp } from "./registry";

interface Listed { f: FileRec; doc: ShotListDoc; date: string }

function ShotListApp({ active, over }: { active: boolean; over?: { id: string; back: () => void } }) {
  const { c } = useTheme();
  const project = useProject(), files = useLibraryMap(), names = useNames(), defs = usePropertyReader().defs;
  const pending = usePendingMarks(), online = useOnline() && !isOfflineMode();
  const today = localDate();
  const lists = [...files.values()].filter((f) => f.type === "shotlist" && !f.deleted_at && f.project_id === project?.id).map((f): Listed => { const doc = docOf(f, pending); return { f, doc, date: doc.date }; }).sort((a, b) => a.f.name.localeCompare(b.f.name, undefined, { numeric: true }));
  // What was opened or left today (null: the lists); until then the day's own list stands open, on a shooting day: of two the one opened last.
  const [picked, setPicked] = useState<{ day: string; id: string | null } | null>(null);
  const opened = useOpenedLists()[project?.id ?? ""];
  const id = over?.id ?? (picked ? picked.id : listOfDay(lists.map((l) => ({ id: l.f.id, name: l.f.name, date: l.date })), today, opened)?.id ?? null);
  const cur = lists.find((l) => l.f.id === id), curToday = cur?.date === today ? cur.f.id : null;
  useEffect(() => { if (active && project && curToday) keepOpened(project.id, today, curToday); }, [active, project?.id, curToday, today]);
  const show = (to: string | null) => setPicked({ day: today, id: to });
  // A new day starts over, when the tab or the app comes to the front. Not before five in the morning: a night's shoot goes on in its list.
  useEffect(() => {
    if (!active) return;
    const look = () => { if (new Date().getHours() >= 5) setPicked((x) => (x && x.day !== localDate() ? null : x)); };
    look();
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") look(); });
    return () => sub.remove();
  }, [active]);
  const [making, setMaking] = useState(false), [browsing, setBrowsing] = useState(false);
  useLiveProject(active);
  const search = useSearch("shot lists"), refresh = useLibraryRefresh();
  useEffect(() => { if (active) void loadLibrary(); }, [active, project?.id]);
  useEffect(() => { setPicked(null); setBrowsing(false); }, [project?.id]);
  useEffect(() => (over ? undefined : onOpen("shotlist", (to) => { setBrowsing(false); setPicked({ day: localDate(), id: to }); })), []);
  useBack(search.open ? search.close : null, active && !cur && !browsing);
  if (over) return cur ? <ListScreen f={cur.f} active={active} back={over.back} onOpened={() => undefined} /> : <Screen header={<Header title="Shot list" onBack={over.back} />}><Empty icon="list" title="This shot list is gone" /></Screen>;

  const make = async ({ name, date, location, call }: ListHead) => {
    setMaking(false);
    if (!project || !canCall()) { toast("A new shot list needs a connection", "danger"); return; }
    try {
      const at = randomUUID();
      takeFile(await putFile(at, { type: "shotlist", project_id: project.id, ...(name ? { name } : {}), body: { date, ...(call ? { call } : {}) }, refs: location ? [{ kind: "target", to: location }] : [] }));
      show(at);
    } catch (e) { toast(`Not made: ${(e as Error).message}`, "danger"); }
  };
  const placeOf = (l: Listed) => { const x = live(files, l.doc.location); return x ? names.label(x) : null; };
  const found = search.q ? lists.filter((l) => matchesSearch(search.q, [l.f.name, showDate(l.date), placeOf(l) ?? ""])) : lists;
  const { coming, past } = comingAndPast(found, today);
  const row = (l: Listed) => {
    const n = stateCounts(l.doc.rows), place = placeOf(l), ahead = fmtAhead(l.date, today);
    const pic = shotRows(l.doc.rows).map((r) => live(files, r.shot)).find((x) => x && coverOf(x, files));
    const count = !n.all ? "No shots" : n.done || n.skipped ? `${n.done} of ${n.all} done${n.skipped ? `, ${n.skipped} skipped` : ""}` : `${n.all} ${n.all === 1 ? "shot" : "shots"}`;
    return (
      <View key={l.f.id}>
        <ListRow title={l.f.name} query={search.q} art={<Thumb fill shot={pic ?? l.f} files={files} w={72} h={40} />} onPress={() => show(l.f.id)}
          meta={<><Highlight text={search.q ? showDate(l.date) : fmtDate(l.date, today)} query={search.q} />{` · ${ahead} · ${count}`}{place && <> · <Highlight text={place} query={search.q} /></>}</>} />
        {l.date === today && <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 6, backgroundColor: c.accent }} />}
      </View>
    );
  };
  const add = online && <Button icon="plus" label="New shot list" onPress={() => setMaking(true)} />;
  return (
    <Layers>
      <Screen scroll={false} header={<Header title="Shot list" sub={project?.name} actions={[lists.length > 0 && search.action, { icon: "plus", label: "New shot list", onPress: () => (online ? setMaking(true) : toast("A new shot list needs a connection", "danger")) }]} />}>
        {search.field}
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 24 }} keyboardShouldPersistTaps="handled" refreshControl={refresh}>
          {coming.length > 0 && <SectionHeading>Coming</SectionHeading>}
          {coming.map(row)}
          {past.length > 0 && <SectionHeading>Past</SectionHeading>}
          {past.map(row)}
          {!found.length && (search.q ? <Empty icon="search" title="Nothing matches" /> : <Empty icon="list" title="No shot lists yet" body="One shooting day: its shots in order, with the day's light and forecast.">{add}</Empty>)}
          {!search.q && <BrowseRow n={lists.length} type="shotlist" onPress={() => { if (!openApp("files", "shotlist")) setBrowsing(true); }} />}
        </ScrollView>
        {making && <EditSheet title="New shot list" start={{ name: "", date: today, location: lastLocation([...files.values()].filter((f) => f.project_id === project?.id)), call: null }} files={files} defs={defs} done="Create" onClose={() => setMaking(false)} onDone={(h) => void make(h)} />}
      </Screen>
      {browsing && <FilesScreen active={active && !cur} type="shotlist" onClose={() => setBrowsing(false)} />}
      {cur && <ListScreen key={cur.f.id} f={cur.f} active={active} back={() => show(null)} onOpened={show} />}
    </Layers>
  );
}

registerApp({ id: "shotlist", label: "Shot list", icon: "list", needsProject: true, Screen: ShotListApp });
