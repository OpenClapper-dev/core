import { useEffect, useState } from "react";
import { TextInput, useWindowDimensions, View } from "react-native";
import { photoAspect, showMoment } from "@openclapper/model";
import { authHeaders, imageUrl } from "../api";
import { UPLOAD_STATE } from "../browse/uploads";
import { device } from "../device";
import { imageSource } from "../media/cache";
import { binPhoto, photoFile, placePhotos, renamePhoto, type Holder, type MediaPhoto } from "../media/library";
import { discard, queue, queuedUri, retry } from "../media/queue";
import { useNames } from "../media/values";
import { Banner, Block, Button, catColor, confirm, FieldRow, FIXED, Header, Hint, ListRow, makeStyles, RADIUS, Screen, SectionLabel, Sheet, toast, type, useTheme } from "../ui";
import { FramedPicture, PhotoFrames, usePhotoThrough } from "./PhotoFrames";
import { PhotoProperties } from "./PhotoProperties";
import { FullPhoto, SwipePhoto } from "./PhotoViewer";

const aovText = (a: { horizontal: number; vertical: number } | null | undefined) => (a ? `${Math.round(a.horizontal)}° × ${Math.round(a.vertical)}°` : null);
const when = (iso: string | null) => (iso ? showMoment(iso) : null);

/** A photo's page: the picture to step through the list it was opened from (`list`), its name, facts, place and properties. */
export function PhotoPage({ photo: p, holders, back, list, go, onFrames }: { photo: MediaPhoto; holders: Holder[]; back: () => void; list: string[]; go: (id: string) => void; /** Opens the framing mode for this photo. */ onFrames: () => void }) {
  const s = useStyles();
  const { width, height } = useWindowDimensions();
  const dev = device.use(), names = useNames();
  const q = queue.use().find((x) => x.id === p.id) ?? null;
  const [name, setName] = useState(p.name);
  const [readout, setReadout] = useState<Record<string, string> | null>(q ? (q.meta.readout ?? null) : null);
  const [sheet, setSheet] = useState(false);
  const [full, setFull] = useState(false);
  const look = usePhotoThrough(p.photo);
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
    <Screen header={<Header title={names.label(p)} sub={[place_, names.own(p), p.queued ? UPLOAD_STATE[p.queued.state] : when(p.taken)].filter(Boolean).join(" · ") || undefined} onBack={back} actions={[{ icon: "trash", label: "Move to the recycle bin", onPress: () => void bin() }]} />}
      footer={<Button style={{ flex: 1 }} kind="secondary" icon="layers" label={coll ? `Collection: ${names.label(coll)}` : "Add to a collection"} onPress={() => setSheet(true)} />}>
      <SwipePhoto key={p.id} preview={preview} onPrev={prev} onNext={next} onTap={() => setFull(true)} style={[s.pic, { height: Math.min(height * 0.5, width * 0.9) }]}>
        {look.through && look.mode !== "full" && p.photo ? <FramedPicture src={preview} aspect={photoAspect(p.photo)} through={look.through} mode={look.mode} /> : null}
      </SwipePhoto>
      <FullPhoto visible={full} preview={preview} original={original} label={place_ ?? undefined} onClose={() => setFull(false)} onPrev={prev} onNext={next} />
      {p.queued?.state === "stuck" && <Block><Banner kind="danger" title="The server refused this photo" meta={`${p.queued.error ?? ""} It stays on this device until it is sent or deleted.`}
        action={<View style={{ flexDirection: "row", gap: 8 }}><Button kind="secondary" label="Retry" onPress={() => retry(p.id)} /><Button kind="danger" label="Delete" onPress={() => void confirm({ title: "Delete this photo?", body: "It is deleted from this device for good.", confirmLabel: "Delete", danger: true, icon: "trash" }).then((ok) => { if (ok === true) { discard(p.id); back(); } })} /></View>} /></Block>}
      <Block>
        <SectionLabel>Name</SectionLabel>
        <TextInput value={name} onChangeText={setName} onEndEditing={() => { if (name.trim() && name !== p.name) void renamePhoto(p.id, name).catch((e) => toast(`Not renamed: ${(e as Error).message}`, "danger")); }} style={s.input} returnKeyType="done" />
      </Block>
      {p.photo && <PhotoFrames photo={p.photo} look={look} onEdit={p.queued ? undefined : onFrames} />}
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
  pic: { backgroundColor: FIXED.photoBg },
  input: { ...type("body"), minHeight: 52, backgroundColor: c.surface, color: c.text, borderWidth: 2, borderColor: c.border, borderRadius: RADIUS.sm, paddingHorizontal: 14 },
}));
