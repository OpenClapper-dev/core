import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from "react";
import { FlatList, Pressable, Text, useWindowDimensions, View } from "react-native";
import { Image } from "expo-image";
import { isCompositionType, isInstance, holdsText, localDate, matchesSearch, matchingValue, readShotList, setsThroughScene, showDate } from "@openclapper/model";
import type { FileRec } from "../api";
import { imageSource, renderSource, useSource } from "../media/cache";
import { onLoading, refreshLibrary, useProjectFiles } from "../media/library";
import { queue, queuedUri } from "../media/queue";
import { stateOf, type QueueState } from "../media/steps";
import { useNames, usePropertyReader } from "../media/values";
import { coverOf } from "../places/cover";
import { Picture, useSeen } from "../places/picture";
import { usePrefs, type Prefs } from "../prefs";
import { BORDER, catColor, FIXED, FolderIcon, Highlight, Icon, ListRow, makeStyles, num, RADIUS, SearchStrip, type, useLayoutSize, useRefreshControl, useTheme, type HeadAction } from "../ui";
import { countOf, kindOf } from "./kinds";
import { browsable, cardLines, folderArt, photosIn, takenOf } from "./listing";
import { UPLOAD_STATE } from "./uploads";
import type { View as ListView } from "./views";

/**
 * How the phone lists files (#597): the same rows and cards in Files and on every app's start screen. What is listed
 * is the caller's; here is what a file looks like and says of itself.
 */

/** Between two facts; it stays with the one before it, so no line starts with the dot. */
const DOT = "\u00a0· ";
const joined = (parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(DOT);

/** What every row and card of a list reads of the project; asked for once per list, and the same until a file or an upload changed, so that rows and cards are drawn again only then. */
export function useShelf() {
  const all = useProjectFiles(), read = usePropertyReader(), names = useNames();
  const waiting = queue.use();
  const files = useMemo(() => browsable(all), [all]);
  const map = useMemo(() => new Map(all.map((f) => [f.id, f])), [all]);
  const uploads = useMemo(() => new Map(waiting.map((q) => [q.id, { state: stateOf(q), uri: queuedUri(q) }])), [waiting]);
  const photos = useMemo(() => { const known = new Map<string, FileRec[]>(); return (id: string) => { let list = known.get(id); if (!list) known.set(id, (list = photosIn(files, id))); return list; }; }, [files]);
  const holds = useMemo(() => { const known = new Map<string, string>(); return (id: string) => { let text = known.get(id); if (text === undefined) known.set(id, (text = holdsText(files, id))); return text; }; }, [files]);
  return useMemo(() => {
    const holder = (f: FileRec) => (f.container ? map.get(f.container) : undefined);
    const collection = (f: FileRec) => { const h = holder(f); return f.type === "photo" && h?.type === "collection" ? h : undefined; };
    /** What a search reads of a file, as the Studio's does: its name, its values, the collection a photo is in. */
    const values = (f: FileRec) => { const c = collection(f); return [...read.texts(f), ...(c ? [{ id: "collection", label: "Collection", text: names.label(c) }] : [])]; };
    const matches = (q: string) => (f: FileRec) => matchesSearch(q, [f.name, ...values(f).map((v) => v.text)]);
    /** The line of facts. `typed`: say what kind of file it is, where a list has several. */
    const facts = (f: FileRec, typed = false): string => {
      if (f.type === "folder") return joined(holds(f.id).replace(/(\d) /g, "$1\u00a0").split(" · "));
      if (f.type === "collection") return countOf(photos(f.id).length, "photo");
      if (f.type === "composition" && isInstance(f.body)) { const t = f.body.of ? map.get(f.body.of) : undefined; return joined([typed && kindOf(f.type).label, `Instance of “${t ? names.label(t) : "Missing file"}”`]); }
      if (f.type === "shotlist") return joined([typed && kindOf(f.type).label, showDate(readShotList(f.body, f.refs).date)]);
      const day = (iso: string) => showDate(localDate(new Date(iso)));
      const up = uploads.get(f.id);
      // What it belongs to next: a shot its set (its own, else its scene's), a set its locations.
      const above = f.type === "shot" ? "set" : f.type === "set" ? "location" : null;
      const owner = above && read.defs.filter((d) => d.def.field === "reference" && d.def.targets?.includes(above)).map((d) => read.text(f, d)).find(Boolean) || setsThroughScene(f, read.defs, (id) => map.get(id)).map((x) => { const s = map.get(x.set); return s && names.label(s); }).find(Boolean);
      return joined([typed && kindOf(f.type).label, owner, up && UPLOAD_STATE[up.state], f.type === "photo" ? day(takenOf(f)) : `Changed ${day(f.updated_at ?? f.created_at)}`]);
    };
    /** The value a search found where the row shows none of it; `tag`: what else stands in the row. */
    const found = (f: FileRec, q: string, tag = "") => (q ? matchingValue(q, `${f.name}\n${names.label(f)}\n${tag}`, values(f)) : null);
    return { files, map, names, uploads, photos, holder, collection, matches, facts, found };
  }, [files, map, names, read, uploads, photos, holds]);
}
export type Shelf = ReturnType<typeof useShelf>;

/** The spinner of the library's own loading, also when it loads by itself, and pulling down to load again. */
export function useLibraryRefresh() {
  const [busy, setBusy] = useState(false);
  useEffect(() => onLoading(setBusy), []);
  return useRefreshControl(busy, () => void refreshLibrary());
}

/** The header's search button, the field it opens under the header, and what is typed. */
export function useSearch(what: string) {
  const [q, setQ] = useState<string | null>(null);
  const close = () => setQ(null);
  const action: HeadAction = q === null ? { icon: "search", label: "Search", onPress: () => setQ("") } : { icon: "close", label: "Close the search", onPress: close };
  const field = q === null ? null : <SearchStrip value={q} onChangeText={setQ} placeholder={`Search ${what}`} autoFocus autoCorrect={false} returnKeyType="search" />;
  return { q: q?.trim() ?? "", open: q !== null, close, action, field };
}

/** The header's button that changes between a list and a grid: it names what it changes to. */
export const viewAction = (view: ListView, set: (v: ListView) => void): HeadAction => (view === "list" ? { icon: "grid", label: "Grid", onPress: () => set("grid") } : { icon: "list", label: "List", onPress: () => set("list") });

function PlaceArt({ f, shelf, w, h }: { f: FileRec; shelf: Shelf; w: number; h: number }) {
  const cover = coverOf(f, shelf.map);
  const seen = useSeen(cover?.to ?? null, shelf.map);
  return cover ? <Picture seen={seen} width={w} height={h} /> : <Glyph f={f} w={w} h={h} />;
}
/** Without a picture: the type's glyph, a folder its icon; on a card in its upper part, clear of the name. */
function Glyph({ f, w, h }: { f: FileRec; w: number; h: number }) {
  const s = useStyles();
  return <View style={[s.none, { width: w, height: h }, h > THUMB.h && { justifyContent: "flex-start", paddingTop: f.type === "folder" ? folderArt(h).top : h * 0.16 }]}>{f.type === "folder" ? <FolderIcon fixed={f.fixed} size={folderArt(h).size} /> : <Icon name={kindOf(f.type).glyph} size={28} color={FIXED.white} />}</View>;
}

/** A file's picture filling a box: its own, a collection's first, a shot's cover; the type's glyph without one. */
function Art({ f, shelf, w, h }: { f: FileRec; shelf: Shelf; w: number; h: number }) {
  const { c } = useTheme();
  const photo = f.type === "photo" ? f : f.type === "collection" ? shelf.photos(f.id)[0] : undefined;
  const local = photo && shelf.uploads.get(photo.id)?.uri, drawn = f.type === "sketch" || ((f.type === "board" || f.type === "timeline" || isCompositionType(f.type)) && f.rendered);
  const { source, away, onError } = useSource(photo ? (local ? { uri: local } : imageSource(photo.id, "thumbnail")) : drawn ? renderSource(f, "thumbnail") : null);
  if (photo && !away) return <Image source={source} onError={onError} style={{ width: w, height: h }} contentFit="cover" recyclingKey={photo.id} cachePolicy="disk" />;
  // On transparent paper a drawing needs a ground to be seen on.
  if (drawn && !away) return <Image source={source} style={{ width: w, height: h, backgroundColor: c.surface }} contentFit={isCompositionType(f.type) ? "contain" : "cover"} recyclingKey={f.id} cachePolicy="disk" onError={onError} />;
  if (["shot", "set", "location", "person"].includes(f.type)) return <PlaceArt f={f} shelf={shelf} w={w} h={h} />;
  return <Glyph f={f} w={w} h={h} />;
}

const STATE_ICON: Record<QueueState, "warning" | "cloud-upload" | "clock"> = { stuck: "warning", preview: "cloud-upload", waiting: "clock" };
const Upload = ({ state }: { state: QueueState }) => { const s = useStyles(); return <View style={[s.badge, state === "stuck" && { backgroundColor: FIXED.record }]}><Icon name={STATE_ICON[state]} size={14} color={FIXED.white} /></View>; };

/** How a photo shows its collection: a bar below or at the left, a dot, or a frame (the account's preference). */
function Mark({ mark, color }: { mark: Prefs["collectionMark"]; color: string }) {
  const st = mark === "bar" ? { left: 0, right: 0, bottom: 0, height: 5 } : mark === "barleft" ? { left: 0, top: 0, bottom: 0, width: 5 } : mark === "dot" ? { right: 6, bottom: 6, width: 12, height: 12, borderRadius: 6, borderWidth: BORDER.badge, borderColor: FIXED.white } : null;
  return <View pointerEvents="none" style={[{ position: "absolute" }, st ? { backgroundColor: color, ...st } : { top: 0, left: 0, right: 0, bottom: 0, borderWidth: 4, borderColor: color }]} />;
}
const colorOf = (f: FileRec) => (f.body?.color as number | string | undefined) ?? 1;

/** What a file goes by beside its name, before it in a row: a shot's ID in a shot list. */
export type Tag = (f: FileRec) => { text: string; body: (query: string) => ReactNode } | null;

interface ItemProps {
  f: FileRec; shelf: Shelf; query: string;
  /** Several types in one list: each says which it is. */
  typed: boolean;
  /** Files of several places in one list: each says where it is, but not of the place one is in (`here`). */
  where: boolean; here?: string;
  /** Selected or not, while files are being selected. */
  picked: boolean | null;
  tag?: Tag;
  onPress: (f: FileRec) => void; onLongPress?: (f: FileRec) => void;
}

const Row = memo(function Row({ f, shelf, query, typed, where, here, picked, tag, onPress, onLongPress }: ItemProps) {
  const s = useStyles();
  const { c } = useTheme();
  const own = shelf.names.own(f), by = tag?.(f), found = shelf.found(f, query, by?.text), at = where && f.container !== here ? shelf.holder(f) : undefined, up = shelf.uploads.get(f.id);
  const color = f.type === "collection" ? catColor(c, colorOf(f)) : null;
  return (
    <ListRow tag={by?.body(query)} title={shelf.names.label(f)} query={query} onPress={() => onPress(f)} onLongPress={onLongPress && (() => onLongPress(f))} selected={picked ?? undefined}
      art={f.type === "folder" ? <View style={s.folder}><FolderIcon fixed={f.fixed} size={36} /></View> : <View style={s.thumb}><Art key={f.updated_at} f={f} shelf={shelf} w={THUMB.w} h={THUMB.h} /><View style={[s.frame, s.edge, color ? { borderWidth: BORDER.control, borderColor: color } : null]} />{up && <Upload state={up.state} />}</View>}
      meta={<>{own && <><Highlight text={own} query={query} />{DOT}</>}{found && <>{found.label}: <Highlight text={found.text} query={query} />{DOT}</>}{shelf.facts(f, typed)}{at && `${DOT}in “${shelf.names.label(at)}”`}</>}
      trailing={picked === null ? undefined : null} />
  );
});
const THUMB = { w: 72, h: 54 };

const Card = memo(function Card({ f, shelf, query, typed, picked, onPress, onLongPress, w, h }: Omit<ItemProps, "where" | "here" | "tag"> & { w: number; h: number }) {
  const s = useStyles();
  const { c } = useTheme();
  const mark = usePrefs().collectionMark;
  const label = shelf.names.label(f), own = shelf.names.own(f), kind = kindOf(f.type), up = shelf.uploads.get(f.id), found = shelf.found(f, query);
  const coll = shelf.collection(f), color = f.type === "collection" ? catColor(c, colorOf(f)) : null;
  // A photo speaks for itself; its name shows once it was searched for.
  const named = f.type !== "photo" || !!query, second = found ? null : own ?? (f.type === "folder" ? shelf.facts(f) : null);
  // A folder's text keeps clear of its icon, whatever the device's font size.
  const { fontScale } = useWindowDimensions(), line = (step: "small" | "caption") => (type(step).lineHeight ?? 18) * fontScale;
  const lines = f.type === "folder" ? cardLines(h, line("small"), line("caption")) : { name: 2, count: 1 };
  const n = f.type === "collection" ? shelf.photos(f.id).length : null;
  return (
    <Pressable onPress={() => onPress(f)} onLongPress={onLongPress && (() => onLongPress(f))} accessibilityRole="button" accessibilityState={{ selected: !!picked }} accessibilityHint={onLongPress && picked === null ? "Press and hold to select photos for a collection" : undefined}
      accessibilityLabel={[typed && kind.label, label, own, coll && `in ${shelf.names.label(coll)}`, n !== null && countOf(n, "photo"), up && UPLOAD_STATE[up.state]].filter(Boolean).join(", ")}
      style={[s.card, { width: w, height: h }]}>
      <Art key={f.updated_at} f={f} shelf={shelf} w={w} h={h} />
      {coll && !named && <Mark mark={mark} color={catColor(c, colorOf(coll))} />}
      {named && (
        <View style={s.nameBar}>
          {typed && f.type !== "folder" && <Icon name={kind.glyph} size={14} color={FIXED.white} />}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.nameText} numberOfLines={lines.name}><Highlight text={label} query={query} /></Text>
            {found ? <Text style={s.ownText} numberOfLines={1}>{found.label}: <Highlight text={found.text} query={query} /></Text> : second && lines.count > 0 && <Text style={s.ownText} numberOfLines={lines.count}><Highlight text={second} query={own ? query : ""} /></Text>}
          </View>
        </View>
      )}
      {(color || picked) && <View pointerEvents="none" style={[s.frame, { borderColor: picked ? c.accent : color! }]} />}
      {n !== null && <View style={[s.count, { backgroundColor: color! }]}><Text style={s.countText}>{n}</Text></View>}
      {up && <Upload state={up.state} />}
      {picked !== null && <View style={[s.tick, picked && { backgroundColor: c.accent, borderColor: c.accent }]}>{picked && <Icon name="check" size={14} color={c.onAccent} />}</View>}
    </Pressable>
  );
});

/** The size of a grid's cards: at least this wide, at least so many beside each other, and their shape. */
export interface CardSize { min: number; cols: number; ratio: number }
const CARDS: CardSize = { min: 200, cols: 2, ratio: 4 / 3 };
/** Photos stand closer: more of them at once. */
export const PHOTO_CARDS: CardSize = { min: 132, cols: 3, ratio: 1 };
const GAP = 2;

/** Files as rows or as a grid of cards, measured by the room it has, so it is right beside the tab bar too. */
export function Listing({ items, shelf, view, cards = CARDS, query = "", typed = false, where = false, here, picked = null, tag, onPress, onLongPress, head, foot, empty, refresh }: {
  items: FileRec[]; shelf: Shelf; view: ListView; cards?: CardSize; query?: string; typed?: boolean; where?: boolean; here?: string;
  /** The files selected, while files are being selected. */
  picked?: string[] | null;
  /** In rows only. */
  tag?: Tag;
  onPress: (f: FileRec) => void; onLongPress?: (f: FileRec) => void;
  head?: ReactNode; foot?: ReactNode; empty: ReactElement; refresh: ReturnType<typeof useRefreshControl>;
}) {
  const s = useStyles();
  const [box, onLayout] = useLayoutSize();
  const { width } = useWindowDimensions();
  const room = box.width || width;
  const cols = view === "list" ? 1 : Math.max(cards.cols, Math.floor(room / cards.min));
  const w = Math.floor((room - GAP * (cols + 1)) / cols), h = Math.round(w / cards.ratio);
  // The same two functions each time, or every card of a long list would be drawn again whenever its screen is.
  const act = useRef({ onPress, onLongPress });
  act.current = { onPress, onLongPress };
  const press = useCallback((f: FileRec) => act.current.onPress(f), []), hold = useCallback((f: FileRec) => act.current.onLongPress?.(f), []);
  const item = (f: FileRec): ItemProps => ({ f, shelf, query, typed, where, here, picked: picked ? picked.includes(f.id) : null, tag, onPress: press, onLongPress: onLongPress && hold });
  return (
    <View style={{ flex: 1 }} onLayout={onLayout}>
      <FlatList key={cols} data={items} numColumns={cols} windowSize={7} keyExtractor={(f) => f.id} refreshControl={refresh} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 24 }}
        columnWrapperStyle={cols > 1 ? { gap: GAP, paddingHorizontal: GAP, marginBottom: GAP } : undefined}
        ListHeaderComponent={<>{head}</>} ListFooterComponent={<>{foot}</>} ListEmptyComponent={empty}
        // A line between the fixed folders and what people made.
        renderItem={({ item: f, index }) => (view !== "list" ? <Card {...item(f)} w={w} h={h} /> : !f.fixed && items[index - 1]?.fixed ? <><View style={s.gap} /><Row {...item(f)} /></> : <Row {...item(f)} />)} />
    </View>
  );
}

/** The last row of a start screen (#597): the way to all files of the type, in their folders. */
export const BrowseRow = ({ n, type: t, onPress }: { n: number; type: string; onPress: () => void }) => (n ? <ListRow icon="folder-open" title="Browse in Files" meta={`${n > 2 ? "All " : ""}${countOf(n, t)}`} onPress={onPress} /> : null);

const useStyles = makeStyles((c) => ({
  none: { alignItems: "center", justifyContent: "center", backgroundColor: FIXED.photoBg },
  thumb: { width: THUMB.w, height: THUMB.h, borderRadius: RADIUS.xs, overflow: "hidden", backgroundColor: c.surfaceSunken },
  gap: { height: 8, backgroundColor: c.surfaceSunken, borderBottomWidth: 1, borderColor: c.borderSubtle },
  folder: { width: THUMB.w, height: THUMB.h, alignItems: "center", justifyContent: "center" },
  card: { overflow: "hidden", backgroundColor: c.surfaceSunken },
  frame: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderWidth: BORDER.selected },
  /** A white picture on a white row still has an edge. */
  edge: { borderWidth: 1, borderColor: c.borderSubtle, borderRadius: RADIUS.xs },
  badge: { position: "absolute", top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: FIXED.glass, alignItems: "center", justifyContent: "center" },
  tick: { position: "absolute", top: 6, left: 6, width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: FIXED.white, backgroundColor: FIXED.glass, alignItems: "center", justifyContent: "center" },
  count: { position: "absolute", top: 6, right: 6, minWidth: 24, minHeight: 24, paddingHorizontal: 6, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  countText: { ...type("caption", "heavy"), color: FIXED.white, ...num },
  nameBar: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: FIXED.glass },
  nameText: { ...type("small", "semibold"), color: FIXED.white },
  ownText: { ...type("caption"), color: FIXED.white },
}));
