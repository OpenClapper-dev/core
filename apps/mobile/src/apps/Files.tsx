import { TYPE_GLYPHS } from "@openclapper/design/glyphs";
import { contentOwner, fileType, isContentFolder, isDefaultFolder } from "@openclapper/model";
import { useEffect, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import type { FileRec } from "../api";
import { countOf, kindOf } from "../browse/kinds";
import { listed } from "../browse/listing";
import { Listing, useLibraryRefresh, useSearch, useShelf, viewAction, type Shelf } from "../browse/parts";
import { useListView, useMode, type Mode } from "../browse/views";
import { importPictures } from "../media/importPictures";
import { loadLibrary } from "../media/library";
import { isHome } from "../place";
import { usePlace } from "../projects";
import { useBack } from "../shell/back";
import { onOpen, openApp } from "../shell/nav";
import { usePlaceHead } from "../shell/places";
import { Block, Chip, Empty, Header, Layers, Screen, Seg, toast } from "../ui";
import { FilePage } from "./FilePage";
import { hasPage } from "./pages";
import { appOf, registerApp } from "./registry";

/** What Files can be filtered to, wherever it lies in the place: the types that open on the phone, at home those a home has. */
const TYPES = ["photo", "shot", "set", "location", "person", "sketch", "composition", "template", "board", "shotlist"];

/** A folder, a collection or a file opened over the list; a photo with the photos it was among. */
interface Open { id: string; list?: string[] }

/**
 * Files on the phone (#597, docs/features/phone-app.md): the project's folders with every type in them, or narrowed to
 * a type, then with only the folders that hold it, or all of it without folders. Everything opened on the way lies over
 * what it was opened from. A tab of its own, or over an app's start screen (`onClose`) where Files is no tab.
 */
export function FilesScreen({ active, type: first = null, onClose }: { active: boolean; type?: string | null; onClose?: () => void }) {
  const project = usePlace();
  const shelf = useShelf();
  // `seq`: asked for again from an app, the list starts anew.
  const [at, setAt] = useState<{ type: string | null; seq: number }>({ type: first, seq: 0 });
  const [stack, setStack] = useState<Open[]>([]);
  const start = (type: string | null) => { setStack([]); setAt((x) => ({ type, seq: x.seq + 1 })); };
  // Asked for a type, or for a folder with a file to see in it ("in:<folder>").
  useEffect(() => (onClose ? undefined : onOpen("files", (arg) => { const folder = arg.startsWith("in:") ? arg.slice(3) : null; start(folder ? null : arg); if (folder) setStack([{ id: folder }]); })), []);
  useEffect(() => { if (active) void loadLibrary(); }, [active, project?.id]);
  const of = useRef(project?.id);
  useEffect(() => { if (of.current !== project?.id) { of.current = project?.id; start(null); } }, [project?.id]);

  const push = (o: Open) => setStack((st) => [...st, o]);
  const pop = () => setStack((st) => st.slice(0, -1));
  const open = (f: FileRec, list?: string[]) => {
    if (f.type === "shortcut") { const to = f.refs?.find((r) => r.kind === "target")?.to, target = to ? shelf.map.get(to) : undefined, at = isContentFolder(target) ? contentOwner(target, (id) => shelf.map.get(id)) : target; if (at) { open(at); return; } }
    if (f.type === "folder" || f.type === "collection" || hasPage(f.type)) { push({ id: f.id, list }); return; }
    // A shot list opens in its tab, or over Files where it is none.
    if (f.type === "shotlist") { if (!openApp("shotlist", f.id)) push({ id: f.id }); return; }
    const app = { flow: "flows" }[f.type];
    if (!app) toast(`“${shelf.names.label(f)}” opens in the Studio`, "neutral");
    else if (!openApp(app, f.id)) toast(`${appOf(app)?.label ?? kindOf(f.type).plural} is not a tab on this device (Settings › Tabs)`, "danger");
  };
  // What was deleted meanwhile is passed over.
  const over = stack.flatMap((o) => { const f = shelf.map.get(o.id); return f && !f.deleted_at ? [{ o, f }] : []; });
  const ShotList = appOf("shotlist")?.Screen;
  const front = (i: number) => active && i === over.length - 1;
  return (
    <Layers>
      <Place key={at.seq} shelf={shelf} active={front(-1)} type={at.type} onType={(type) => setAt((x) => ({ ...x, type }))} here={null} back={onClose} open={open} />
      {over.map(({ o, f }, i) => (f.type === "shotlist" && ShotList ? <ShotList key={i} active={front(i)} over={{ id: f.id, back: pop }} />
        : hasPage(f.type) ? <FilePage key={i} f={f} shelf={shelf} active={front(i)} back={pop} list={o.list} go={(id) => setStack((st) => st.map((x) => (x === o ? { ...o, id } : x)))} open={open} />
        : <Place key={i} shelf={shelf} active={front(i)} type={at.type} here={f} back={pop} open={open} />))}
    </Layers>
  );
}

/** The choice of a type. The chips are wider than a phone: the one chosen, also from an app's Browse in Files, is brought into view. */
function TypeChips({ type, onType }: { type: string | null; onType: (t: string | null) => void }) {
  const home = isHome(usePlace()?.id), types = TYPES.filter((t) => !home || fileType(t)?.roots.includes("home"));
  const row = useRef<ScrollView>(null), places = useRef(new Map<string | null, number>());
  const reveal = () => { const x = places.current.get(type); if (x !== undefined) row.current?.scrollTo({ x: Math.max(0, x - 56), animated: false }); };
  useEffect(reveal, [type]);
  return (
    <ScrollView ref={row} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" onContentSizeChange={reveal} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 12 }}>
      {[null, ...types].map((t) => (
        <View key={t ?? "all"} onLayout={(e) => { places.current.set(t, e.nativeEvent.layout.x); if (t === type) reveal(); }}>
          <Chip label={t ? kindOf(t).plural : "All files"} icon={t ? kindOf(t).glyph : "folder"} check={false} selected={type === t} onPress={() => onType(t)} />
        </View>
      ))}
    </ScrollView>
  );
}

/** One place: the top level (with the choice of a type), a folder or a collection. */
function Place({ shelf, active, type, onType, here, back, open }: { shelf: Shelf; active: boolean; type: string | null; onType?: (t: string | null) => void; here: FileRec | null; back?: () => void; open: (f: FileRec, list?: string[]) => void }) {
  const project = usePlace();
  const [view, setView] = useListView("files");
  const [mode, setMode] = useMode(type);
  const refresh = useLibraryRefresh();
  const kind = type ? kindOf(type) : null, plural = kind?.plural.toLowerCase() ?? "files";
  const search = useSearch(plural);
  useBack(search.open ? search.close : back, active);
  const flat = mode === "all" && !here;
  const items = listed(shelf.files, { folder: here?.id ?? null, type, flat, matches: search.q ? shelf.matches(search.q) : null, order: shelf.names.order });
  const photos = items.filter((f) => f.type === "photo").map((f) => f.id);
  const head = usePlaceHead(), sub = !here ? undefined : shelf.names.line(here, here.type === "collection" ? `Collection · ${countOf(shelf.photos(here.id).length, "photo")}` : kind ? `Folder · ${kind.plural}` : isDefaultFolder(here.fixed) ? "Default folder" : "Folder");
  return (
    <Screen scroll={false} header={<Header title={here ? shelf.names.label(here) : "Files"} sub={sub} place={here ? undefined : head} onBack={back}
      actions={[(!type || type === "photo") && { icon: "upload", label: "Import from the phone", onPress: () => { if (project) void importPictures(project.id, here?.id); } }, search.action, viewAction(view, setView)]} />}>
      {search.field}
      <Listing items={items} shelf={shelf} view={view} query={search.q} typed={!type || type === "photo"} where={flat || !!search.q} here={here?.id} refresh={refresh}
        head={onType && <>
          <TypeChips type={type} onType={onType} />
          {kind && !search.q && <Block style={{ paddingTop: 0 }}><Seg<Mode> block options={[{ id: "folders", label: "Folders" }, { id: "all", label: `All ${plural}` }]} value={mode} onChange={setMode} accessibilityLabel={`${kind.plural} by folder or all`} /></Block>}
        </>}
        onPress={(f) => open(f, f.type === "photo" ? photos : undefined)}
        empty={search.q ? <Empty icon="search" title="Nothing matches" body={here ? `Searched in “${shelf.names.label(here)}” and below.` : undefined} />
          : <Empty icon={kind?.glyph ?? "folder-open"} title={here ? "Nothing in here yet" : `No ${plural} yet`} />} />
    </Screen>
  );
}

registerApp({ id: "files", label: "Files", icon: TYPE_GLYPHS.folder, lives: "place", Screen: FilesScreen });
