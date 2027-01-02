import { useEffect, useRef, useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import { contentFiles, contentList, emptySketch, hasClips, pointingAt } from "@openclapper/model";
import { canCall, getFile, useCanCall, type FileRec } from "../api";
import { signedInUserId } from "../auth";
import { kindOf } from "../browse/kinds";
import { ContentSection, useMayChange } from "../content/Content";
import { change } from "../content/edit";
import { log } from "../log";
import { loadLibrary, refreshLibrary, rename, takeFile, useDefinitions } from "../media/library";
import { make, sent } from "../outbox/outbox";
import { useNames } from "../media/values";
import { coverOf, live } from "../places/cover";
import { lockedWhy } from "../places/editing";
import { Picture, useSeen } from "../places/picture";
import { PlaceMap } from "../places/PlaceMap";
import { ProgressionControls, ProgressionPicture, useProgression } from "../places/progression";
import { useBack } from "../shell/back";
import { Banner, Block, Button, FIXED, Header, Hint, Icon, ListRow, makeStyles, NameField, Screen, SectionLabel, toast, type, useDragScroll } from "../ui";
import { SketchWeb } from "./SketchView";
import { PhotoProperties } from "./PhotoProperties";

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
    // Nobody else can have a file that is not on the server yet, and offline nobody can be asked.
    if (!canCall() || latest.current.unsent) { setLock(null); return; }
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
  return { lock };
}

/**
 * The touch form of one shot, set, location or person (docs/features/shots.md, team.md): the picture, a shot's progression played back,
 * the content (added, reordered, removed; a sketch opens in the editor), who refers to it, a location's position on a
 * small map, the properties as in Media. `open` shows another file named in it. Everything but drawing works offline.
 */
export function PlaceForm({ f, files, active, back, open }: { f: FileRec; files: ReadonlyMap<string, FileRec>; active: boolean; back: () => void; open: (f: FileRec) => void }) {
  const s = useStyles();
  const { width, height } = useWindowDimensions();
  const defs = useDefinitions(), names = useNames();
  const kind = f.type, k = kindOf(kind);
  /** Every file the content links, with what lies in its folders; and the list at its top, where a progression stands. */
  const content = contentFiles(f, (id) => files.get(id)), top = contentList(f);
  // A shot's progressions (files inside it, in its content); the one played is the thumbnail's, unless another is chosen.
  const progs = kind === "shot" ? content.map((id) => live(files, id)).filter((x): x is FileRec => x?.type === "progression") : [];
  const cover = coverOf(f, files);
  /** Whether an item becomes the thumbnail at the top: a progression with something on it goes before every picture. */
  const canStand = (id: string) => { const x = live(files, id); if (kind === "person") return x?.type === "photo"; return x?.type === "progression" ? hasClips(x.body) : cover?.type !== "progression" && (x?.type === "photo" || x?.type === "sketch"); };
  const [chosen, setChosen] = useState<string | null>(null);
  const progFile = progs.find((p) => p.id === chosen) ?? progs.find((p) => p.id === cover?.to) ?? progs[0];
  const play = useProgression(progFile, files);
  const [pick, setPick] = useState<{ list: "prog" } | { list: "content"; id: string } | null>(null);
  const [arrange, setArrange] = useState(false), scroll = useDragScroll();
  const [editing, setEditing] = useState<string | null>(null);
  useBack(editing ? null : arrange ? () => setArrange(false) : back, active);
  const { lock } = useShotLock(f, active), online = useCanCall();
  const locked = lockedWhy(lock, signedInUserId()), may = useMayChange(f);
  const sel = (pick?.list === "content" && !content.includes(pick.id) ? null : pick) ?? (play.total ? { list: "prog" as const } : content.length ? { list: "content" as const, id: content[0] } : null);
  /** The progression's stage is shown, or an item of the content. */
  const onStage = sel?.list === "prog", shown = !sel ? null : sel.list === "prog" ? (play.step < 0 ? null : play.steps[play.step].file ?? "") : sel.id;
  const seen = useSeen(shown, files);

  /** First in the content, also one that lies in a folder of it: what it is shown by. */
  const toTop = (id: string) => change([top.includes(id) ? { op: "move", from: f.id, to: f.id, files: [id], before: top.find((x) => x !== id) ?? null } : { op: "add", to: f.id, files: [id], before: top[0] ?? null }]);
  const drawSketch = async () => {
    const s = make({ project_id: f.project_id! }, "sketch", { internal_of: f.id, body: emptySketch() as unknown as Record<string, unknown> });
    change([{ op: "add", to: f.id, files: [s.id] }]);
    try { await sent(s.id); setEditing(s.id); } catch (e) { toast(`The editor cannot open yet: ${(e as Error).message}`, "danger"); }
  };

  if (editing) return <SketchWeb active={active} id={editing} name={files.has(editing) ? names.label(files.get(editing)!) : "Sketch"} onClose={() => { setEditing(null); void loadLibrary(); }} />;
  const stageH = Math.min(height * 0.42, (width * 3) / 4);
  // Who points here: the shots of a set (their scene's set too), the sets of a location.
  const pointing = kind === "shot" || kind === "person" ? [] : pointingAt(f, kind === "set" ? "shot" : "set", defs, files);
  const thumbW = 96;
  return (
    <Screen header={<Header title={names.label(f)} sub={names.line(f, k.label)} onBack={back} />} drag={scroll} onRefresh={arrange ? undefined : refreshLibrary}>
      <View style={{ alignItems: "center", paddingTop: 8 }}>
        {onStage ? <ProgressionPicture p={play} width={width - 16} height={stageH} /> : shown ? <Picture seen={seen} width={width - 16} height={stageH} />
          : <View style={[s.none, { width: width - 16, height: stageH / 2 }]}><Icon name={k.glyph} size={36} color={FIXED.white} /></View>}
        {/* A step whose file is gone says so too: a line that goes and comes would move the controls. */}
        {shown !== null && <Text style={s.caption} numberOfLines={1}>{seen ? names.label(seen.file) : "Missing file"}</Text>}
      </View>
      <ProgressionControls p={play} title={`${progFile?.name}${progFile && progFile.id === cover?.to ? " (thumbnail)" : ""}`} thumbW={thumbW}
        on={onStage} onShow={() => setPick({ list: "prog" })} />
      {locked && <Block style={{ paddingTop: 12 }}><Banner kind="info" icon="lock" title={`This ${k.label.toLowerCase()} is being edited`} meta={locked} /></Block>}
      <Block style={{ paddingTop: 12 }}>
        <Text style={s.label}>Name</Text>
        <NameField key={f.id} name={f.name} onRename={(n) => rename(f.id, n)} editable={!locked && may} />
      </Block>
      <ContentSection f={f} files={files} locked={!!locked} arrange={arrange} onArrange={setArrange} scroll={scroll} open={open}
        current={onStage ? (progFile?.id ?? null) : shown} badge={(id) => (id === cover?.to ? (kind === "person" ? "Portrait" : "Thumbnail") : null)}
        pick={(x) => { play.clock.pause(); if (x.type === "progression") { setChosen(x.id); setPick({ list: "prog" }); } else setPick({ list: "content", id: x.id }); }}
        more={(x, close) => <>
          {x.id !== cover?.to && canStand(x.id) && <ListRow icon="image" title={kind === "person" ? "Use as the portrait" : "Use as thumbnail"} trailing={null} onPress={() => { close(); toTop(x.id); }} />}
          {x.type === "sketch" && <ListRow icon="brush" title="Draw on it" meta={online ? undefined : "Needs a connection"} disabled={!online} onPress={() => { close(); setEditing(x.id); }} />}
        </>} />
      {may && <Block style={{ paddingTop: 8 }}><Button kind="secondary" icon="brush" label="Draw a sketch" disabled={!!locked || !online} onPress={() => void drawSketch()} /></Block>}
      {may && !online && <Block style={{ paddingTop: 0 }}><Hint>Drawing needs a connection.</Hint></Block>}
      {pointing.length > 0 && (
        <>
          <Block style={{ paddingTop: 12 }}><SectionLabel>{kind === "set" ? "Shots that play here" : "Sets filmed here"}</SectionLabel></Block>
          {pointing.map((x) => <ListRow key={x.id} icon={kindOf(x.type).glyph} title={names.label(x)} meta={names.own(x)} onPress={() => open(x)} />)}
        </>
      )}
      {kind === "location" && <PlaceMap f={f} />}
      <PhotoProperties fileId={f.id} type={f.type} />
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  none: { alignItems: "center", justifyContent: "center", backgroundColor: FIXED.photoBg },
  caption: { ...type("small"), color: c.textDim, marginTop: 4, paddingHorizontal: 16 },
  label: { ...type("small", "semibold"), fontSize: 14, color: c.textDim, marginBottom: 6 },
}));
