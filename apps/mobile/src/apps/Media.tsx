import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FlatList, Pressable, Text, TextInput, useWindowDimensions, View } from "react-native";
import { Image } from "expo-image";
import { showMoment } from "@openclapper/model";
import * as DocumentPicker from "expo-document-picker";
import { device } from "../device";
import { log } from "../log";
import { usePrefs, type Prefs } from "../prefs";
import { useProject } from "../projects";
import { imageSource } from "../media/cache";
import { binPhoto, loadLibrary, useCanvases, useHolds, usePresets, type MediaCanvas, makeCollection, onLoading, photoFile, placePhotos, renamePhoto, useLibrary, type Holder, type MediaPhoto } from "../media/library";
import { useNames } from "../media/values";
import { addImports } from "../media/pipeline";
import { discard, queue, queuedUri, retry } from "../media/queue";
import { useBack } from "../shell/back";
import { onOpen } from "../shell/nav";
import { persisted } from "../store";
import { Banner, Block, Button, catColor, confirm, Empty, FieldRow, FIXED, Header, Hint, Icon, Layers, ListRow, makeStyles, num, RADIUS, Screen, SectionLabel, Seg, Sheet, toast, type, useRefreshControl, useTheme } from "../ui";
import { authHeaders, canvasImageUrl, imageUrl } from "../api";
import { CanvasPage, CanvasWeb } from "./CanvasView";
import { PhotoProperties } from "./PhotoProperties";
import { FullPhoto, SwipePhoto } from "./PhotoViewer";
import { registerApp } from "./registry";

/**
 * Media on the phone (docs/rewrite/ux-5-phone.md): every photo of the project, or its folders with
 * the photos at the top level below them. Collections as stacks in their colour, or spread out with
 * each photo carrying its collection's mark (the account's preference, as in the Studio). A badge on
 * what is still uploading or stuck. Import from the phone runs through the camera's pipeline; the
 * long-press on a photo starts choosing photos to make a collection.
 */
const view = persisted<"photos" | "folders">("mediaView.v1", "photos");
const spreadOut = persisted<boolean>("mediaSpread.v1", false);

/** A photo is opened with the list the grid showed, in its order, to step through (#557). */
type Open = { kind: "photo" | "collection" | "folder" | "canvas" | "edit"; id: string; list?: string[] };

function Media({ active }: { active: boolean }) {
  const project = useProject();
  const lib = useLibrary();
  const canvases = useCanvases(), names = useNames();
  const presets = usePresets();
  const [stack, setStack] = useState<Open[]>([]);
  const [picked, setPicked] = useState<string[] | null>(null);
  const top = stack[stack.length - 1] ?? null;
  const push = (o: Open) => setStack((st) => [...st, o]);
  const pop = () => setStack((st) => st.slice(0, -1));
  useBack(picked ? () => setPicked(null) : stack.length ? pop : null, active);
  useEffect(() => onOpen("media", (id) => { setPicked(null); setStack([{ kind: "photo", id }]); }), []);
  useEffect(() => { if (active) void loadLibrary(); }, [active, project?.id]);
  const seen = useRef(project?.id);
  useEffect(() => { if (seen.current !== project?.id) { seen.current = project?.id; setStack([]); setPicked(null); } }, [project?.id]);

  /** The photo or canvas on top; null when a list is. */
  const page = ((): ReactNode => {
    if (top?.kind === "canvas" || top?.kind === "edit") {
      const c = canvases.find((x) => x.id === top.id);
      if (c && top.kind === "edit") return <CanvasWeb id={c.id} name={names.label(c)} onClose={pop} />;
      if (c) return <CanvasPage canvas={c.file} presets={presets} back={pop} onEdit={() => push({ kind: "edit", id: c.id })} />;
    }
    if (top?.kind === "photo") {
      const p = lib.photos.find((x) => x.id === top.id);
      // Opened without a list (a link from elsewhere): its collection's photos, else its folder's, newest first.
      const list = (top.list ?? lib.photos.filter((x) => x.container === p?.container).reverse().map((x) => x.id)).filter((id) => lib.photos.some((x) => x.id === id));
      const go = (id: string) => setStack((st) => [...st.slice(0, -1), { ...top, id, list }]);
      if (p) return <PhotoPage photo={p} holders={lib.holders} back={pop} list={list} go={go} />;
    }
    return null;
  })();
  // Every folder and collection opened on the way stays below, each where it was scrolled.
  const holders = stack.flatMap((o) => (o.kind === "folder" || o.kind === "collection" ? lib.holders.filter((h) => h.id === o.id) : []));
  return (
    <Layers>
      {[null, ...holders].map((holder, i, all) => <Browser key={holder?.id ?? "root"} holder={holder} lib={lib} canvases={canvases} picked={i === all.length - 1 ? picked : null} setPicked={setPicked} open={push} back={stack.length ? pop : undefined} />)}
      {page}
    </Layers>
  );
}

function Browser({ holder, lib, canvases, picked, setPicked, open, back }: { holder: Holder | null; lib: ReturnType<typeof useLibrary>; canvases: MediaCanvas[]; picked: string[] | null; setPicked: (p: string[] | null) => void; open: (o: Open) => void; back?: () => void }) {
  const s = useStyles();
  const project = useProject();
  const mode = view.use();
  const holds = useHolds(), names = useNames();
  const spread = spreadOut.use();
  const [refreshing, setRefreshing] = useState(false);
  useEffect(() => onLoading(setRefreshing), []);
  const refresh = useRefreshControl(refreshing, () => void loadLibrary());
  const colls = lib.holders.filter((h) => h.type === "collection");
  const inColl = holder?.type === "collection";
  // What this level shows: a collection its photos; a folder (or the folders view's top) what sits in it; else every photo.
  const level = holder ? holder.id : null;
  const byFolder = mode === "folders" || holder?.type === "folder";
  const photoFolder = (p: MediaPhoto) => { const c = colls.find((x) => x.id === p.container); return c ? c.container : p.container; };
  const photos = inColl ? lib.photos.filter((p) => p.container === holder.id) : byFolder ? lib.photos.filter((p) => photoFolder(p) === level) : lib.photos;
  const folders = byFolder && !inColl ? lib.holders.filter((h) => h.type === "folder" && h.container === level) : [];
  const stacked = !spread && !picked && !inColl;
  const stacks = stacked ? colls.filter((c) => (byFolder ? c.container === level : true)).map((c) => ({ c, list: lib.photos.filter((p) => p.container === c.id) })).filter((x) => x.list.length) : [];
  const loose = stacked ? photos.filter((p) => !colls.some((c) => c.id === p.container)) : photos;

  const importPictures = async () => {
    if (!project) return;
    try {
      const r = await DocumentPicker.getDocumentAsync({ type: ["image/*"], multiple: true, copyToCacheDirectory: true });
      if (r.canceled || !r.assets.length) return;
      toast(`Importing ${r.assets.length}…`, "neutral");
      const { added, failed } = await addImports(project.id, r.assets, holder?.id ?? null);
      toast(failed.length ? `${added} imported; ${failed.length} could not be read` : `${added} imported`, failed.length ? "danger" : "ok");
    } catch (e) { log("warn", "import picker failed", e); toast("The pictures could not be imported", "danger"); }
  };
  // The server names it from the project's pattern (#548): unique, whatever was renamed or deleted.
  const make = async () => {
    if (!picked?.length) return;
    try { const name = await makeCollection(picked, holder?.type === "folder" ? holder.id : null); setPicked(null); toast(`${name} made`); }
    catch (e) { toast(`Not made: ${(e as Error).message}`, "danger"); }
  };

  const title = picked ? `${picked.length} selected` : holder ? names.label(holder) : "Media";
  const sub = picked ? "Tap photos to select them" : holder ? names.line(holder, inColl ? `Collection · ${holds(holder.id)}` : "Folder") : project?.name;
  const stackSwitch = <Seg options={[{ id: "stacked", icon: "layers" }, { id: "spread", icon: "grid" }]} value={spread ? "spread" : "stacked"} onChange={(v) => spreadOut.set(v === "spread")} accessibilityLabel="Collections stacked or spread out" />;
  return (
    <Screen scroll={false}
      header={<Header title={title} sub={sub} onBack={picked ? () => setPicked(null) : back}
        actions={picked ? [] : [{ icon: "upload", label: "Import from the phone", onPress: () => void importPictures() }]} />}
      footer={picked ? <><Button style={{ flex: 1 }} kind="secondary" label="Cancel" onPress={() => setPicked(null)} /><Button style={{ flex: 1 }} icon="layers" label="New collection" disabled={!picked.length} onPress={() => void make()} /></> : undefined}>
      <Grid
        head={<>
          {!picked && !inColl && <View style={[s.bar, s.barRow]}>
            {!holder && <View style={{ flex: 1 }}><Seg block options={[{ id: "photos", label: "All photos", icon: "image" }, { id: "folders", label: "Folders", icon: "folder" }]} value={mode} onChange={(v) => view.set(v)} accessibilityLabel="Show" /></View>}
            {!holder && <View style={{ flex: 0 }}>{stackSwitch}</View>}
            {holder && <><View style={{ flex: 1 }} />{stackSwitch}</>}
          </View>}
          {folders.map((f) => <ListRow key={f.id} icon="folder" title={names.label(f)} meta={names.line(f, holds(f.id))} onPress={() => open({ kind: "folder", id: f.id })} />)}
          {byFolder && !inColl && folders.length > 0 && (stacks.length || loose.length) ? <Block><SectionLabel>{holder ? "In this folder" : "At the top level"}</SectionLabel></Block> : null}
        </>}
        stacks={stacks} photos={loose} holders={lib.holders} picked={picked} refresh={refresh}
        canvases={picked || inColl ? [] : canvases.filter((c) => (byFolder ? c.container === level : true))} onCanvas={(c) => open({ kind: "canvas", id: c.id })}
        onPhoto={(p) => (picked ? setPicked(picked.includes(p.id) ? picked.filter((x) => x !== p.id) : [...picked, p.id]) : open({ kind: "photo", id: p.id, list: loose.slice().reverse().map((x) => x.id) }))}
        onPhotoLong={picked ? undefined : (p) => setPicked([p.id])}
        onStack={(c) => open({ kind: "collection", id: c.id })}
        empty={<Empty icon="image" title={holder ? "Nothing in here yet" : "No photos yet"} body={holder ? undefined : "Take one with the camera, or import pictures from the phone with the upload button."} />}
      />
    </Screen>
  );
}

type Item = { kind: "stack"; c: Holder; list: MediaPhoto[] } | { kind: "photo"; p: MediaPhoto } | { kind: "canvas"; v: MediaCanvas };

function Grid({ head, stacks, photos, canvases, holders, picked, refresh, onPhoto, onPhotoLong, onStack, onCanvas, empty }: { head: ReactNode; stacks: { c: Holder; list: MediaPhoto[] }[]; photos: MediaPhoto[]; canvases: MediaCanvas[]; holders: Holder[]; picked: string[] | null; refresh: ReturnType<typeof useRefreshControl>; onPhoto: (p: MediaPhoto) => void; onPhotoLong?: (p: MediaPhoto) => void; onStack: (c: Holder) => void; onCanvas: (c: MediaCanvas) => void; empty: ReactNode }) {
  const { width } = useWindowDimensions();
  const cols = Math.max(3, Math.floor(width / 132));
  const items: Item[] = useMemo(() => [...stacks.map((x) => ({ kind: "stack" as const, ...x })), ...canvases.map((v) => ({ kind: "canvas" as const, v })), ...photos.slice().reverse().map((p) => ({ kind: "photo" as const, p }))], [stacks, photos, canvases]);
  return (
    <FlatList key={cols} data={items} numColumns={cols} refreshControl={refresh}
      keyExtractor={(it) => (it.kind === "stack" ? `c-${it.c.id}` : it.kind === "canvas" ? `v-${it.v.id}` : it.p.id)}
      ListHeaderComponent={<>{head}</>}
      ListEmptyComponent={<>{empty}</>}
      contentContainerStyle={{ paddingBottom: 24 }}
      columnWrapperStyle={{ gap: 2, paddingHorizontal: 2 }}
      ItemSeparatorComponent={() => <View style={{ height: 2 }} />}
      renderItem={({ item }) => <View style={{ flex: 1 / cols, aspectRatio: 1 }}>
        {item.kind === "stack" ? <StackTile c={item.c} list={item.list} onPress={() => onStack(item.c)} /> : item.kind === "canvas" ? <CanvasTile v={item.v} onPress={() => onCanvas(item.v)} /> : <PhotoTile p={item.p} coll={holders.find((h) => h.id === item.p.container && h.type === "collection") ?? null} chosen={picked?.includes(item.p.id) ?? null} onPress={() => onPhoto(item.p)} onLongPress={onPhotoLong && (() => onPhotoLong(item.p))} />}
      </View>}
    />
  );
}

const thumbOf = (p: MediaPhoto) => (p.queued?.uri ? { uri: p.queued.uri } : imageSource(p.id, "thumbnail"));

function PhotoTile({ p, coll, chosen, onPress, onLongPress }: { p: MediaPhoto; coll: Holder | null; chosen: boolean | null; onPress: () => void; onLongPress?: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const prefs = usePrefs(), names = useNames();
  const color = coll ? catColor(c, coll.color) : null;
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} accessibilityRole="button" accessibilityHint={onLongPress ? "Long-press to choose photos for a collection" : undefined} accessibilityLabel={`${names.label(p)}${coll ? `, in ${names.label(coll)}` : ""}${p.queued ? `, ${STATE[p.queued.state]}` : ""}`} style={[s.tile, chosen && { borderColor: c.accent, borderWidth: 3 }]}>
      <Image source={thumbOf(p)} style={s.fill} contentFit="cover" recyclingKey={p.id} cachePolicy="disk" />
      {color && <Mark mark={prefs.collectionMark} color={color} />}
      {p.queued && <View style={[s.badge, p.queued.state === "stuck" && { backgroundColor: FIXED.record }]}><Icon name={p.queued.state === "stuck" ? "warning" : p.queued.state === "preview" ? "cloud-upload" : "clock"} size={14} color={FIXED.white} /></View>}
      {chosen !== null && <View style={[s.tick, chosen && { backgroundColor: c.accent, borderColor: c.accent }]}>{chosen && <Icon name="check" size={14} color={c.onAccent} />}</View>}
    </Pressable>
  );
}

/** A canvas: its thumbnail (cropped to its picture), with a brush to tell it from a photo. */
export function CanvasTile({ v, onPress }: { v: MediaCanvas; onPress: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const [none, setNone] = useState(false);
  const names = useNames(), own = names.own(v);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Canvas ${names.label(v)}${own ? `, ${own}` : ""}`} style={s.tile}>
      {none ? <View style={[s.fill, { alignItems: "center", justifyContent: "center" }]}><Icon name="brush" size={28} color={c.textDim} /></View>
        : <Image source={{ uri: canvasImageUrl(v.file, "thumbnail"), headers: authHeaders() }} style={s.fill} contentFit="cover" recyclingKey={v.id} cachePolicy="disk" onError={() => setNone(true)} />}
      <View style={s.nameBar}><Icon name="brush" size={14} color={FIXED.white} /><Text style={s.nameText} numberOfLines={1}>{names.label(v)}{own && <Text style={s.ownText}>{`  ${own}`}</Text>}</Text></View>
    </Pressable>
  );
}

/** How a photo shows its collection: a bar below or at the left, a dot, or a frame (the account's preference). */
function Mark({ mark, color }: { mark: Prefs["collectionMark"]; color: string }) {
  const st = mark === "bar" ? { left: 0, right: 0, bottom: 0, height: 5 } : mark === "barleft" ? { left: 0, top: 0, bottom: 0, width: 5 } : mark === "dot" ? { right: 6, bottom: 6, width: 12, height: 12, borderRadius: 6, borderWidth: 1.5, borderColor: FIXED.white } : null;
  return st ? <View pointerEvents="none" style={[{ position: "absolute", backgroundColor: color }, st]} /> : <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderWidth: 4, borderColor: color }} />;
}

function StackTile({ c: coll, list, onPress }: { c: Holder; list: MediaPhoto[]; onPress: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const color = catColor(c, coll.color), names = useNames(), own = names.own(coll);
  const cover = list[0];
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Collection ${names.label(coll)}${own ? `, ${own}` : ""}, ${list.length} ${list.length === 1 ? "photo" : "photos"}`} style={[s.tile, { borderColor: color, borderWidth: 3 }]}>
      <Image source={thumbOf(cover)} style={s.fill} contentFit="cover" recyclingKey={cover.id} cachePolicy="disk" />
      <View style={[s.count, { backgroundColor: color }]}><Text style={s.countText}>{list.length}</Text></View>
      <View style={s.nameBar}><Icon name="layers" size={14} color={FIXED.white} /><Text style={s.nameText} numberOfLines={1}>{names.label(coll)}{own && <Text style={s.ownText}>{`  ${own}`}</Text>}</Text></View>
    </Pressable>
  );
}

const STATE = { waiting: "waiting to upload", preview: "preview sent, the original waits", stuck: "stuck: the server refused it" } as const;
const aovText = (a: { horizontal: number; vertical: number } | null | undefined) => (a ? `${Math.round(a.horizontal)}° × ${Math.round(a.vertical)}°` : null);
const when = (iso: string | null) => (iso ? showMoment(iso) : null);

function PhotoPage({ photo: p, holders, back, list, go }: { photo: MediaPhoto; holders: Holder[]; back: () => void; list: string[]; go: (id: string) => void }) {
  const s = useStyles();
  const { width, height } = useWindowDimensions();
  const dev = device.use(), names = useNames();
  const q = queue.use().find((x) => x.id === p.id) ?? null;
  const [name, setName] = useState(p.name);
  const [readout, setReadout] = useState<Record<string, string> | null>(q ? (q.meta.readout ?? null) : null);
  const [sheet, setSheet] = useState(false);
  const [full, setFull] = useState(false);
  useEffect(() => setName(p.name), [p.name]);
  // Previous and next in the list it was opened from (#557); the ends stop.
  const at = list.indexOf(p.id);
  const prev = at > 0 ? () => go(list[at - 1]) : undefined;
  const next = at >= 0 && at < list.length - 1 ? () => go(list[at + 1]) : undefined;
  const place_ = at >= 0 && list.length > 1 ? `${at + 1} / ${list.length}` : null;
  const original = q ? null : { uri: imageUrl(p.id, "original"), headers: authHeaders() };
  useEffect(() => { if (!q) photoFile(p.id).then((f) => setReadout((f.body?.readout as Record<string, string> | undefined) ?? null), () => {}); }, [p.id, !q]);
  const coll = holders.find((h) => h.id === p.container && h.type === "collection") ?? null;
  const folderId = coll ? coll.container : p.container;
  const folder = holders.find((h) => h.id === folderId) ?? null;
  const colls = holders.filter((h) => h.type === "collection");
  const preview = q ? { uri: queuedUri(q, "preview") ?? "" } : imageSource(p.id, "preview");
  const devName = p.photo?.device_id ? (p.photo.device_id === dev.file?.id ? `${dev.file.name} (this device)` : "Another device") : q?.meta.device_id ? dev.file?.name ?? "This device" : p.photo?.origin === "import" || q?.meta.origin === "import" ? "None (imported)" : null;
  const bin = async () => {
    if (q && q.step === "meta") {
      if (!(await confirm({ title: "Delete this photo?", body: "It is not on the server yet: it is deleted from this device for good.", confirmLabel: "Delete", danger: true, icon: "trash" }))) return;
      discard(p.id); back(); return;
    }
    try { await binPhoto(p.id); toast("In the recycle bin"); back(); } catch (e) { toast(`Not moved: ${(e as Error).message}`, "danger"); }
  };
  const place = async (container: string | null) => { setSheet(false); try { await placePhotos([p.id], container); } catch (e) { toast(`Not moved: ${(e as Error).message}`, "danger"); } };
  return (
    <Screen header={<Header title={names.label(p)} sub={[place_, names.own(p), p.queued ? STATE[p.queued.state] : when(p.taken)].filter(Boolean).join(" · ") || undefined} onBack={back} actions={[{ icon: "trash", label: "Move to the recycle bin", onPress: () => void bin() }]} />}
      footer={<Button style={{ flex: 1 }} kind="secondary" icon="layers" label={coll ? `Collection: ${names.label(coll)}` : "Add to a collection"} onPress={() => setSheet(true)} />}>
      <SwipePhoto key={p.id} preview={preview} onPrev={prev} onNext={next} onTap={() => setFull(true)} style={[s.pic, { height: Math.min(height * 0.5, width * 0.9) }]} />
      <FullPhoto visible={full} preview={preview} original={original} label={place_ ?? undefined} onClose={() => setFull(false)} onPrev={prev} onNext={next} />
      {p.queued?.state === "stuck" && <Block><Banner kind="danger" title="The server refused this photo" meta={`${p.queued.error ?? ""} It stays on this device until it is sent or deleted.`}
        action={<View style={{ flexDirection: "row", gap: 8 }}><Button kind="secondary" label="Retry" onPress={() => retry(p.id)} /><Button kind="danger" label="Delete" onPress={() => void confirm({ title: "Delete this photo?", body: "It is deleted from this device for good.", confirmLabel: "Delete", danger: true, icon: "trash" }).then((ok) => { if (ok === true) { discard(p.id); back(); } })} /></View>} /></Block>}
      <Block>
        <SectionLabel>Name</SectionLabel>
        <TextInput value={name} onChangeText={setName} onEndEditing={() => { if (name.trim() && name !== p.name) void renamePhoto(p.id, name).catch((e) => toast(`Not renamed: ${(e as Error).message}`, "danger")); }} style={s.input} returnKeyType="done" />
      </Block>
      <Block><SectionLabel>Photo facts</SectionLabel></Block>
      <FieldRow label="Taken" value={when(p.taken)} placeholder="Not known" />
      <FieldRow label="Size" value={p.width && p.height ? `${p.width} × ${p.height}` : null} />
      <FieldRow label="Lens" value={[readout?.make, readout?.model, readout?.lens].filter(Boolean).join(" · ") || null} placeholder="Not reported" />
      <FieldRow label="Angle of view" value={aovText(p.photo?.angle_of_view)} placeholder={q ? "Computed by the server" : "None: the photo reports no focal length"} />
      {devName && <FieldRow label="Device" value={devName} />}
      <Block><SectionLabel>Where it is</SectionLabel></Block>
      <FieldRow label="Folder" value={folder ? names.label(folder) : "Top level of the project"} />
      <FieldRow label="Collection" value={coll ? names.label(coll) : "None"} />
      <PhotoProperties fileId={p.id} type="photo" />
      <Sheet visible={sheet} title="Collection" onClose={() => setSheet(false)} doneLabel={null}>
        {coll && <ListRow icon="close" title="Remove from its collection" trailing={null} onPress={() => void place(folderId ?? null)} />}
        {colls.filter((c) => c.id !== coll?.id).map((c) => <CollRow key={c.id} c={c} onPress={() => void place(c.id)} />)}
        {!colls.length && <Hint>No collections yet: long-press a photo in Media to choose photos for one.</Hint>}
      </Sheet>
    </Screen>
  );
}

function CollRow({ c: coll, onPress }: { c: Holder; onPress: () => void }) {
  const { c } = useTheme();
  const names = useNames();
  return <ListRow title={names.label(coll)} meta={names.own(coll)} trailing={<View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: catColor(c, coll.color) }} />} onPress={onPress} />;
}

const useStyles = makeStyles((c) => ({
  bar: { paddingHorizontal: 12, paddingVertical: 8 },
  barRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  tile: { flex: 1, overflow: "hidden", backgroundColor: c.surfaceSunken, borderColor: "transparent" },
  fill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  badge: { position: "absolute", top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: FIXED.glass, alignItems: "center", justifyContent: "center" },
  tick: { position: "absolute", top: 6, left: 6, width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: FIXED.white, backgroundColor: FIXED.glass, alignItems: "center", justifyContent: "center" },
  count: { position: "absolute", top: 4, right: 4, minWidth: 24, height: 24, paddingHorizontal: 6, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  countText: { ...type("caption", "heavy"), color: FIXED.white, ...num },
  nameBar: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 6, paddingVertical: 4, backgroundColor: FIXED.glass },
  nameText: { ...type("caption", "bold"), color: FIXED.white, flexShrink: 1 },
  ownText: { ...type("caption") },
  pic: { backgroundColor: FIXED.photoBg },
  input: { ...type("body"), minHeight: 52, backgroundColor: c.surface, color: c.text, borderWidth: 2, borderColor: c.border, borderRadius: RADIUS.sm, paddingHorizontal: 14 },
}));

registerApp({ id: "media", label: "Media", icon: "image", needsProject: true, Screen: Media });
