import { useEffect, useRef, useState } from "react";
import { FlatList, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { emptyCanvas, itemAt, shotCover, type FrameValues, type Ref } from "@openclapper/model";
import { ApiError, binFiles, canCall, getFile, purgeFiles, putFile, type FileRec } from "../api";
import { signedInUserId } from "../auth";
import { log } from "../log";
import { loadLibrary, takeFile, useDefinitions, useLibraryMap, usePlaces, usePresets } from "../media/library";
import { useNames } from "../media/values";
import { lockedWhy, makeListed } from "../places/editing";
import { MapWeb } from "../places/MapWeb";
import { Picture, useFrameIds, useSeen, type PicRef } from "../places/picture";
import { FrameThumb, ProgressionControls, progressionOf, useProgression } from "../places/progression";
import { useProject } from "../projects";
import { useBack } from "../shell/back";
import { onOpen, openApp } from "../shell/nav";
import { Banner, Block, Button, Empty, FIXED, Header, Hint, Icon, Layers, ListRow, makeStyles, RADIUS, Screen, SectionLabel, Seg, Sheet, SheetList, toast, type, usePullRefresh, useTheme, type IconName } from "../ui";
import { CanvasWeb } from "./CanvasView";
import { PhotoProperties } from "./PhotoProperties";
import { registerApp } from "./registry";

/**
 * Shots, Sets and Locations on the phone (docs/features/shots.md, docs/rewrite/ux-5-phone.md): a list with
 * each one's picture, and one touch form for all three: the picture, a shot's progression played back, the
 * content (added, reordered, removed; a canvas opens in the editor), the properties as in Media. A set lists
 * the shots that play there, a location the sets filmed there; Locations also shows a map. Changes need a
 * connection, as a new canvas does.
 */
type Kind = "shot" | "set" | "location";
const KINDS: Record<Kind, { app: string; label: string; plural: string; icon: IconName }> = {
  shot: { app: "shots", label: "Shot", plural: "Shots", icon: "slate" },
  set: { app: "sets", label: "Set", plural: "Sets", icon: "home" },
  location: { app: "locations", label: "Location", plural: "Locations", icon: "location" },
};
const isPos = (v: unknown): v is { lat: number; lng: number } => !!v && typeof v === "object" && typeof (v as { lat: unknown }).lat === "number";

const live = (files: ReadonlyMap<string, FileRec>, id: string) => { const x = files.get(id); return x && !x.deleted_at ? x : undefined; };
const contentOf = (f: FileRec) => (f.refs ?? []).filter((r) => r.kind === "content").map((r) => r.to);

/**
 * The picture a shot, set or location is shown by (#426 feedback 4): the first photo, canvas or progression of its
 * content; a progression through its first item and its default frame. `progression` is that progression's id.
 */
function coverRef(f: FileRec, files: ReadonlyMap<string, FileRec>, frameIds: (id: string) => string[]): { ref: PicRef; def: FrameValues | null; progression: string | null } | null {
  const c = shotCover((f.refs ?? []) as Ref[], (id) => live(files, id)?.type ?? null, (id) => (live(files, id)?.refs ?? []) as Ref[]);
  if (!c) return null;
  if (!c.progression) return { ref: { to: c.to }, def: null, progression: null };
  const a = itemAt(c.data ?? { ms: 1000 }, frameIds(c.to), 0);
  return { ref: { to: c.to, frame: a.frame, move: a.move }, def: progressionOf(live(files, c.progression)).frame, progression: c.progression };
}

function Tile({ f, files, onPress }: { f: FileRec; files: ReadonlyMap<string, FileRec>; onPress: () => void }) {
  const s = useStyles();
  const names = useNames(), label = names.label(f), own = names.own(f);
  const { width } = useWindowDimensions();
  const presets = usePresets();
  const cover = coverRef(f, files, useFrameIds(files));
  const seen = useSeen(cover?.ref ?? null, files, presets, cover?.def ?? null);
  const cols = Math.max(2, Math.floor(width / 200)), w = width / cols - 2;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={own ? `${label}, ${own}` : label} style={s.tile}>
      {cover ? <Picture seen={seen} width={w} height={(w * 3) / 4} /> : <View style={[s.none, { width: w, height: (w * 3) / 4 }]}><Icon name={KINDS[f.type as Kind].icon} size={32} color={FIXED.white} /></View>}
      <View style={s.nameBar}><Text style={s.nameText} numberOfLines={1}>{label}</Text>{own && <Text style={s.ownText} numberOfLines={1}>{own}</Text>}</View>
    </Pressable>
  );
}

function PlacesApp({ kind, active }: { kind: Kind; active: boolean }) {
  const project = useProject();
  const list = usePlaces(kind);
  const files = useLibraryMap();
  const defs = useDefinitions(), names = useNames();
  const { width } = useWindowDimensions();
  const [open, setOpen] = useState<string | null>(null);
  const [map, setMap] = useState(kind === "location");
  const cols = Math.max(2, Math.floor(width / 200));
  const refresh = usePullRefresh(loadLibrary);
  useEffect(() => { if (active) void loadLibrary(); }, [active, project?.id]);
  useEffect(() => onOpen(KINDS[kind].app, setOpen), []);
  useBack(open ? () => setOpen(null) : null, active);
  const current = open ? files.get(open) : undefined;
  const k = KINDS[kind];
  const make = async () => {
    if (!project || !canCall()) { toast(`A new ${k.label.toLowerCase()} needs a connection`, "danger"); return; }
    try { const id = randomUUID(); takeFile(await putFile(id, { type: kind, project_id: project.id })); setOpen(id); }
    catch (e) { toast(`Not made: ${(e as Error).message}`, "danger"); }
  };
  const posDefs = defs.filter((d) => d.def.field === "position");
  const pins = list.flatMap((f) => { for (const d of posDefs) { const v = f.values?.[d.id]; if (isPos(v)) return [{ id: f.id, name: names.label(f), lat: v.lat, lng: v.lng }]; } return []; });
  return (
    <Layers>
      <Screen scroll={false} header={<Header title={k.plural} sub={project?.name} actions={[{ icon: "plus", label: `New ${k.label.toLowerCase()}`, onPress: () => void make() }]} />}>
        {kind === "location" && <Block style={{ paddingVertical: 8 }}><Seg block options={[{ id: "map", label: "Map" }, { id: "list", label: "List" }]} value={map ? "map" : "list"} onChange={(v) => setMap(v === "map")} accessibilityLabel="View" /></Block>}
        {kind === "location" && map ? (
          <View style={{ flex: 1 }}>
            <MapWeb pins={pins} onPick={setOpen} />
            {pins.length < list.length && <Block style={{ paddingVertical: 6 }}><Hint>{list.length - pins.length} of {list.length} without a position: {posDefs.length ? `give one in a location's ${posDefs[0].name}.` : "add a Position property in the Studio (its map offers it)."}</Hint></Block>}
          </View>
        ) : (
          <FlatList key={cols} data={list} numColumns={cols} keyExtractor={(f) => f.id} contentContainerStyle={{ paddingBottom: 24 }} refreshControl={refresh}
            columnWrapperStyle={{ gap: 2, paddingHorizontal: 1 }} ItemSeparatorComponent={() => <View style={{ height: 2 }} />}
            ListEmptyComponent={<Empty icon={k.icon} title={`No ${k.plural.toLowerCase()} yet`} body="Make one with the plus." />}
            renderItem={({ item }) => <View style={{ flex: 1 / cols }}><Tile f={item} files={files} onPress={() => setOpen(item.id)} /></View>} />
        )}
      </Screen>
      {current && <Form key={current.id} f={current} files={files} active={active} back={() => setOpen(null)} />}
    </Layers>
  );
}

/** How often an open shot is asked who edits it: as often as a Studio window that watches without a live connection. */
const LOOK_MS = 5000;
/**
 * Who edits a shot now (#595). The library's copy can be old, so the open form asks the server; a shot that changed
 * meanwhile is taken in with it, so an edit here starts from the content as it is.
 */
function useShotLock(f: FileRec, active: boolean) {
  const [lock, setLock] = useState(f.lock ?? null);
  const latest = useRef(f);
  latest.current = f;
  const look = async () => {
    if (!canCall()) return;
    try {
      const now = await getFile(f.id);
      setLock(now.lock ?? null);
      if ((now.updated_at ?? "") > (latest.current.updated_at ?? "")) takeFile(now);
    } catch (e) { log("debug", "asking who edits the shot failed", e); }
  };
  useEffect(() => {
    if (f.type !== "shot" || !active) return;
    void look();
    const h = setInterval(() => void look(), LOOK_MS);
    return () => clearInterval(h);
  }, [f.id, active]);
  return { lock, look };
}

/** The touch form of one shot, set or location. */
function Form({ f, files, active, back }: { f: FileRec; files: ReadonlyMap<string, FileRec>; active: boolean; back: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const { width, height } = useWindowDimensions();
  const presets = usePresets();
  const defs = useDefinitions(), names = useNames();
  const kind = f.type as Kind, k = KINDS[kind];
  const frameIds = useFrameIds(files);
  const content = contentOf(f);
  // A shot's progressions (files inside it, in its content); the one played is the thumbnail's, unless another is chosen.
  const progs = kind === "shot" ? content.map((id) => live(files, id)).filter((x): x is FileRec => x?.type === "progression") : [];
  const cover = coverRef(f, files, frameIds);
  // The entry the thumbnail comes from: the first photo, canvas or progression of the content.
  const thumbAt = content.findIndex((id) => ["photo", "canvas", "progression"].includes(live(files, id)?.type ?? ""));
  const [chosen, setChosen] = useState<string | null>(null);
  const progFile = progs.find((p) => p.id === chosen) ?? progs.find((p) => p.id === cover?.progression) ?? progs[0];
  const play = useProgression(progFile, files, frameIds);
  const { prog, items, itemRef, setT, playing, raw } = play;
  /** What a content entry shows: a progression its first picture. */
  const entryRef = (id: string): PicRef => { const x = live(files, id); if (x?.type !== "progression") return { to: id }; const c = coverRef({ ...f, refs: [{ kind: "content", to: id, data: null }] }, files, frameIds); return c?.ref ?? { to: id }; };
  const [pick, setPick] = useState<{ list: "prog" | "content"; i: number } | null>(null);
  const [adding, setAdding] = useState(false);
  const [menu, setMenu] = useState<number | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState(f.name);
  useEffect(() => setName(f.name), [f.name]);
  useBack(editing ? () => setEditing(null) : back);
  const { lock, look } = useShotLock(f, active);
  const locked = lockedWhy(lock, signedInUserId());
  /** What went wrong with the last change of the content; stays until the next one goes through or it is closed. */
  const [problem, setProblem] = useState<string | null>(null);
  const failed = (what: string, e: unknown) => {
    // Refused because someone took the shot since the last look: the reason stands in the banner from now on.
    if (e instanceof ApiError && e.status === 423) { setProblem(`${what}: the ${k.label.toLowerCase()} is being edited in the Studio.`); void look(); } else setProblem(`${what}: ${(e as Error).message}`);
  };

  const sel = playing !== null ? { list: "prog" as const, i: playing } : pick ?? (items.length ? { list: "prog" as const, i: 0 } : content.length ? { list: "content" as const, i: 0 } : null);
  const item = sel?.list === "prog" ? items[sel.i] : null;
  const at = item ? itemRef(item, raw) : null;
  const ref: PicRef | null = !sel ? null : at ? at.ref : entryRef(content[sel.i]);
  const seen = useSeen(ref, files, presets, item ? prog!.frame : null, at?.u ?? 0);

  /** Saves the content list (a shot keeps nothing else; its progressions are files of their own). */
  const putContent = async (next: string[]) => takeFile(await putFile(f.id, { type: f.type, project_id: f.project_id!, refs: next.map((to) => ({ kind: "content", to })) }));
  const saveContent = async (next: string[]) => {
    if (!canCall()) { toast("Changing the content needs a connection", "danger"); return; }
    try { await putContent(next); setProblem(null); } catch (e) { failed("Not saved", e); }
  };
  const rename = async () => {
    const n = name.trim().slice(0, 120);
    if (!n || n === f.name) { setName(f.name); return; }
    if (!canCall()) { toast("Renaming needs a connection", "danger"); setName(f.name); return; }
    try { takeFile(await putFile(f.id, { type: f.type, project_id: f.project_id!, name: n })); } catch (e) { toast(`Not renamed: ${(e as Error).message}`, "danger"); setName(f.name); }
  };
  const drawCanvas = async () => {
    if (!canCall()) { toast("A new canvas needs a connection", "danger"); return; }
    try {
      const id = randomUUID();
      const made = await makeListed({
        make: () => putFile(id, { type: "canvas", project_id: f.project_id!, internal_of: f.id, body: emptyCanvas() as unknown as Record<string, unknown> }),
        list: () => putContent([...content, id]),
        // Nothing is drawn on it yet: it goes for good instead of waiting in the recycle bin.
        remove: async () => { await binFiles([id]); await purgeFiles([id]); },
      });
      takeFile(made);
      setProblem(null); setEditing(id);
    } catch (e) { failed("No canvas made", e); }
  };

  if (editing) return <CanvasWeb id={editing} name={files.has(editing) ? names.label(files.get(editing)!) : "Canvas"} onClose={() => { setEditing(null); void loadLibrary(); }} />;
  const stageH = Math.min(height * 0.42, (width * 3) / 4);
  // Who points here: the shots of a set, the sets of a location (their reference properties).
  const refDefs = defs.filter((d) => d.def.field === "reference" && (d.def.targets ?? []).includes(kind));
  const pointing = kind === "shot" ? [] : [...files.values()].filter((x) => x.type === (kind === "set" ? "shot" : "set") && !x.internal_of && refDefs.some((d) => { const v = x.values?.[d.id]; return (Array.isArray(v) ? v : [v]).includes(f.id); }));
  const thumbW = 96;
  return (
    <Screen header={<Header title={names.label(f)} sub={names.line(f, k.label)} onBack={back} />} onRefresh={loadLibrary}>
      <View style={{ alignItems: "center", paddingTop: 8 }}>
        {ref ? <Picture seen={seen} width={width - 16} height={stageH} overlay={item ? play.overlaySrc : null} />
          : <View style={[s.none, { width: width - 16, height: stageH / 2 }]}><Icon name={k.icon} size={36} color={FIXED.white} /></View>}
        {seen?.file && <Text style={s.caption} numberOfLines={1}>{names.label(seen.file)}</Text>}
      </View>
      <ProgressionControls p={play} title={`${progFile?.name}${progFile?.id === cover?.progression ? " (thumbnail)" : ""}`} files={files} thumbW={thumbW}
        on={sel?.list === "prog" ? sel.i : null} onPick={(i) => setPick({ list: "prog", i })} />
      {locked && <Block style={{ paddingTop: 12 }}><Banner kind="info" icon="lock" title={`This ${k.label.toLowerCase()} is being edited`} meta={locked} /></Block>}
      {problem && <Block style={{ paddingTop: 12 }}><Banner kind="danger" title={problem} action={<Button kind="secondary" label="Close" onPress={() => setProblem(null)} />} /></Block>}
      <Block style={{ paddingTop: 12 }}>
        <Text style={s.label}>Name</Text>
        <TextInput value={name} onChangeText={setName} onEndEditing={() => void rename()} editable={!locked} returnKeyType="done" maxLength={120} style={[s.input, { color: c.text }]} />
      </Block>
      <Block style={{ paddingTop: 12 }}><SectionLabel>{`Content · ${content.length}`}</SectionLabel></Block>
      {content.length ? (
        <ScrollView horizontal contentContainerStyle={{ gap: 4, paddingHorizontal: 8 }}>
          {content.map((id, i) => { const x = files.get(id); return <FrameThumb key={id + i} r={entryRef(id)} def={x?.type === "progression" ? progressionOf(x).frame : null} files={files} w={thumbW} on={sel?.list === "content" && sel.i === i} label={`${x ? names.label(x) : "Missing file"}${i === thumbAt ? " · thumbnail" : ""}`} onPress={() => { setT(null); if (x?.type === "progression") { setChosen(id); setPick({ list: "prog", i: 0 }); } else setPick({ list: "content", i }); }} onLongPress={() => setMenu(i)} />; })}
        </ScrollView>
      ) : <Block><Hint>Nothing yet. Add photos and canvases of the project; press and hold one for more.</Hint></Block>}
      <Block style={{ paddingTop: 8, flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}><Button kind="secondary" icon="plus" label="Add files" disabled={!!locked} onPress={() => setAdding(true)} /></View>
        <View style={{ flex: 1 }}><Button kind="secondary" icon="brush" label="Draw a canvas" disabled={!!locked} onPress={() => void drawCanvas()} /></View>
      </Block>
      {pointing.length > 0 && (
        <>
          <Block style={{ paddingTop: 12 }}><SectionLabel>{kind === "set" ? "Shots that play here" : "Sets filmed here"}</SectionLabel></Block>
          {pointing.map((x) => <ListRow key={x.id} icon={KINDS[x.type as Kind].icon} title={names.label(x)} meta={names.own(x)} onPress={() => openApp(KINDS[x.type as Kind].app, x.id)} />)}
        </>
      )}
      <PhotoProperties fileId={f.id} type={f.type} />
      {menu !== null && (
        <Sheet visible title={files.has(content[menu]) ? names.label(files.get(content[menu])!) : "Missing file"} onClose={() => setMenu(null)}>
          <SheetList>
            {files.get(content[menu])?.type === "canvas" && <ListRow icon="brush" title="Draw on it" onPress={() => { const id = content[menu]; setMenu(null); setEditing(id); }} />}
            {menu !== thumbAt && live(files, content[menu]) && ["photo", "canvas", "progression"].includes(live(files, content[menu])!.type) && <ListRow disabled={!!locked} icon="image" title="Use as thumbnail" trailing={null} onPress={() => { const n = [content[menu], ...content.filter((_, i) => i !== menu)]; setMenu(null); void saveContent(n); }} />}
            {menu > 0 && <ListRow disabled={!!locked} icon="arrow-left" title="Earlier" trailing={null} onPress={() => { const n = [...content]; [n[menu - 1], n[menu]] = [n[menu], n[menu - 1]]; setMenu(null); void saveContent(n); }} />}
            {menu < content.length - 1 && <ListRow disabled={!!locked} icon="arrow-right" title="Later" trailing={null} onPress={() => { const n = [...content]; [n[menu + 1], n[menu]] = [n[menu], n[menu + 1]]; setMenu(null); void saveContent(n); }} />}
            {files.get(content[menu])?.type !== "progression" && <ListRow icon="close" title="Remove from the content" trailing={null} disabled={!!locked} titleColor={locked ? undefined : c.danger} onPress={() => { const n = content.filter((_, i) => i !== menu); setMenu(null); setPick(null); void saveContent(n); }} />}
          </SheetList>
        </Sheet>
      )}
      {adding && <AddSheet files={files} self={f.id} have={content} onClose={() => setAdding(false)} onAdd={(ids) => { setAdding(false); void saveContent([...content, ...ids.filter((x) => !content.includes(x))]); }} />}
    </Screen>
  );
}

/** Files of the project to add: photos, canvases and other files; nothing internal, none of the project's settings. */
function AddSheet({ files, self, have, onClose, onAdd }: { files: ReadonlyMap<string, FileRec>; self: string; have: string[]; onClose: () => void; onAdd: (ids: string[]) => void }) {
  const names = useNames();
  const [chosen, setChosen] = useState<string[]>([]);
  const offered = [...files.values()].filter((x) => x.id !== self && !x.internal_of && !x.fixed && !x.deleted_at && !have.includes(x.id) && ["photo", "canvas", "shot", "set", "location"].includes(x.type))
    .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name, undefined, { numeric: true }));
  const icon = (t: string): IconName => (t === "photo" ? "image" : t === "canvas" ? "brush" : KINDS[t as Kind]?.icon ?? "file");
  return (
    <Sheet visible title="Add files" sub={chosen.length ? `${chosen.length} selected` : "Pick several"} onClose={onClose} doneLabel="Add" onDone={() => onAdd(chosen)}>
      <SheetList>
        {!offered.length ? <Block><Hint>Nothing else in the project to add.</Hint></Block>
          : offered.map((x) => <ListRow key={x.id} icon={icon(x.type)} title={names.label(x)} meta={names.own(x)} selected={chosen.includes(x.id)} trailing={null} onPress={() => setChosen(chosen.includes(x.id) ? chosen.filter((y) => y !== x.id) : [...chosen, x.id])} />)}
      </SheetList>
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  tile: { flex: 1, backgroundColor: FIXED.photoBg, overflow: "hidden" },
  none: { alignItems: "center", justifyContent: "center", backgroundColor: FIXED.photoBg },
  nameBar: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: FIXED.mask },
  nameText: { ...type("small", "semibold"), color: FIXED.white },
  ownText: { ...type("caption"), color: FIXED.white },
  caption: { ...type("small"), color: c.textDim, marginTop: 4, paddingHorizontal: 16 },
  label: { ...type("small", "semibold"), fontSize: 14, color: c.textDim, marginBottom: 6 },
  input: { ...type("body"), minHeight: 48, backgroundColor: c.surface, borderWidth: 2, borderColor: c.border, borderRadius: RADIUS.sm, paddingHorizontal: 14 },
}));

const Shots = ({ active }: { active: boolean }) => <PlacesApp kind="shot" active={active} />;
const Sets = ({ active }: { active: boolean }) => <PlacesApp kind="set" active={active} />;
const Locations = ({ active }: { active: boolean }) => <PlacesApp kind="location" active={active} />;
registerApp({ id: "shots", label: "Shots", icon: "slate", needsProject: true, Screen: Shots });
registerApp({ id: "sets", label: "Sets", icon: "home", needsProject: true, Screen: Sets });
registerApp({ id: "locations", label: "Locations", icon: "location", needsProject: true, Screen: Locations });
