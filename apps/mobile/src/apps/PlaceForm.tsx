import { useEffect, useRef, useState } from "react";
import { ScrollView, Text, TextInput, useWindowDimensions, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { emptyCanvas } from "@openclapper/model";
import { ApiError, binFiles, canCall, getFile, purgeFiles, putFile, type FileRec } from "../api";
import { signedInUserId } from "../auth";
import { kindOf } from "../browse/kinds";
import { log } from "../log";
import { loadLibrary, takeFile, useDefinitions, usePresets } from "../media/library";
import { useNames } from "../media/values";
import { coverRef, live } from "../places/cover";
import { lockedWhy, makeListed } from "../places/editing";
import { Picture, useFrameIds, useSeen, type PicRef } from "../places/picture";
import { PlaceMap } from "../places/PlaceMap";
import { FrameThumb, ProgressionControls, progressionOf, useProgression } from "../places/progression";
import { useBack } from "../shell/back";
import { Banner, Block, Button, FIXED, Header, Hint, Icon, ListRow, makeStyles, RADIUS, Screen, SectionLabel, Sheet, SheetList, toast, type, useTheme } from "../ui";
import { CanvasWeb } from "./CanvasView";
import { PhotoProperties } from "./PhotoProperties";

const contentOf = (f: FileRec) => (f.refs ?? []).filter((r) => r.kind === "content").map((r) => r.to);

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

/**
 * The touch form of one shot, set or location (docs/features/shots.md): the picture, a shot's progression played back,
 * the content (added, reordered, removed; a canvas opens in the editor), who refers to it, a location's position on a
 * small map, the properties as in Media. `open` shows another file named in it. Changes of the content and the name
 * need a connection.
 */
export function PlaceForm({ f, files, active, back, open }: { f: FileRec; files: ReadonlyMap<string, FileRec>; active: boolean; back: () => void; open: (f: FileRec) => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const { width, height } = useWindowDimensions();
  const presets = usePresets();
  const defs = useDefinitions(), names = useNames();
  const kind = f.type, k = kindOf(kind);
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
  useBack(editing ? null : back, active);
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

  if (editing) return <CanvasWeb active={active} id={editing} name={files.has(editing) ? names.label(files.get(editing)!) : "Canvas"} onClose={() => { setEditing(null); void loadLibrary(); }} />;
  const stageH = Math.min(height * 0.42, (width * 3) / 4);
  // Who points here: the shots of a set, the sets of a location (their reference properties).
  const refDefs = defs.filter((d) => d.def.field === "reference" && (d.def.targets ?? []).includes(kind));
  const pointing = kind === "shot" ? [] : [...files.values()].filter((x) => x.type === (kind === "set" ? "shot" : "set") && !x.internal_of && refDefs.some((d) => { const v = x.values?.[d.id]; return (Array.isArray(v) ? v : [v]).includes(f.id); }));
  const thumbW = 96;
  return (
    <Screen header={<Header title={names.label(f)} sub={names.line(f, k.label)} onBack={back} />} onRefresh={loadLibrary}>
      <View style={{ alignItems: "center", paddingTop: 8 }}>
        {ref ? <Picture seen={seen} width={width - 16} height={stageH} overlay={item ? play.overlaySrc : null} />
          : <View style={[s.none, { width: width - 16, height: stageH / 2 }]}><Icon name={k.glyph} size={36} color={FIXED.white} /></View>}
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
          {pointing.map((x) => <ListRow key={x.id} icon={kindOf(x.type).glyph} title={names.label(x)} meta={names.own(x)} onPress={() => open(x)} />)}
        </>
      )}
      {kind === "location" && <PlaceMap f={f} />}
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
  return (
    <Sheet visible title="Add files" sub={chosen.length ? `${chosen.length} selected` : "Pick several"} onClose={onClose} doneLabel="Add" onDone={() => onAdd(chosen)}>
      <SheetList>
        {!offered.length ? <Block><Hint>Nothing else in the project to add.</Hint></Block>
          : offered.map((x) => <ListRow key={x.id} icon={kindOf(x.type).glyph} title={names.label(x)} meta={names.own(x)} selected={chosen.includes(x.id)} trailing={null} onPress={() => setChosen(chosen.includes(x.id) ? chosen.filter((y) => y !== x.id) : [...chosen, x.id])} />)}
      </SheetList>
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  none: { alignItems: "center", justifyContent: "center", backgroundColor: FIXED.photoBg },
  caption: { ...type("small"), color: c.textDim, marginTop: 4, paddingHorizontal: 16 },
  label: { ...type("small", "semibold"), fontSize: 14, color: c.textDim, marginBottom: 6 },
  input: { ...type("body"), minHeight: 48, backgroundColor: c.surface, borderWidth: 2, borderColor: c.border, borderRadius: RADIUS.sm, paddingHorizontal: 14 },
}));
