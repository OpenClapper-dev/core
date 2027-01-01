// A shot opened from its list (docs/features/shot-list.md, "The shot's sheet"): on a phone the whole screen, on a tablet
// nearly so. Its pictures large (a progression plays), when it happens, how long it takes, everything it holds, and at the
// foot the shot before, the two marks and the shot after. Skipped is set here only.
import { useRef, useState, type ReactNode } from "react";
import { Modal, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fileType, shotFacts, shotRows, STATE_LABELS, type PropertyReader, type ShotListDoc, type ShotRow, type ShotState } from "@openclapper/model";
import type { FileRec } from "../api";
import { kindOf } from "../browse/kinds";
import { useNames } from "../media/values";
import { coverOf } from "../places/cover";
import { ProgressionControls, ProgressionPicture, useProgression } from "../places/progression";
import { openApp } from "../shell/nav";
import { useTeam } from "../team/team";
import { BORDER, Button, FIXED, Icon, IconButton, makeStyles, RADIUS, toast, type, useTheme } from "../ui";
import { live, STATE_ICON, Thumb } from "./rows";
import { IdPill, Stepper } from "./timing";

/** The tab a file of a shot's content opens in, with the file open. */
const OPENS: Record<string, { app: string; tab: string }> = {
  flow: { app: "flows", tab: "Flows" }, sketch: { app: "sketch", tab: "Sketch" }, photo: { app: "media", tab: "Media" },
  shot: { app: "shots", tab: "Shots" }, set: { app: "sets", tab: "Sets" }, location: { app: "locations", tab: "Locations" },
};
const PICTURES = ["photo", "sketch", "progression"];

export function ShotSheet({ doc, shotId, files, read, wide, name, pending, planLine, onMinutes, onState, onGo, onClose }: {
  doc: ShotListDoc; shotId: string; files: ReadonlyMap<string, FileRec>; read: PropertyReader; wide: boolean;
  /** What names a shot of the list: its ID, and its running number. */
  name: (shot: string) => { no: number; id: { text: string; repeated: boolean } | null };
  pending: boolean; planLine: ReactNode; onMinutes: (m: number | null) => void; onState: (s: ShotState) => void; onGo: (shot: string) => void; onClose: () => void;
}) {
  const s = useStyles();
  const { c } = useTheme();
  const { width, height } = useWindowDimensions(), portrait = height > width;
  // The sheet is drawn under the status and navigation bars (translucent): keep it clear of both.
  const ins = useSafeAreaInsets(), margin = wide ? 16 : 0;
  const [pic, setPic] = useState(0);
  const body = useRef<ScrollView>(null);
  const shots = shotRows(doc.rows), at = shots.findIndex((r) => r.shot === shotId), r: ShotRow = shots[at];
  const shot = live(files, shotId), facts = shotFacts(shot, read, (id) => files.get(id)), called = name(shotId);
  const team = useTeam(), needs = shot ? team.needs(shot) : { cast: [], extras: [] };
  const prev = shots[at - 1], next = shots[at + 1];
  // The shot's content in order; its photos, sketches and progressions are its pictures. A progression is shown by its
  // stage and plays as the big picture.
  const content = shot ? (shot.refs ?? []).filter((x) => x.kind === "content").map((x) => x.to) : [];
  const entryPic = (id: string) => coverOf({ refs: [{ kind: "content", to: id, data: null }] }, files)?.to ?? null;
  const pics = content.flatMap((id) => { const x = live(files, id), p = x && PICTURES.includes(x.type) ? entryPic(id) : null; return p ? [{ id, pic: p, prog: x!.type === "progression" ? x : undefined }] : []; });
  const shown = pics[Math.min(pic, pics.length - 1)];
  const play = useProgression(shown?.prog, files);
  const go = (to: ShotRow | undefined) => { if (to) { setPic(0); body.current?.scrollTo({ y: 0, animated: false }); onGo(to.shot); } };
  /** A content entry tapped: a progression plays here, another file opens in its own tab. */
  const openEntry = (x: FileRec) => {
    const k = pics.findIndex((q) => q.id === x.id);
    if (x.type === "progression") { if (k >= 0) { setPic(k); body.current?.scrollTo({ y: 0, animated: true }); } return; }
    const o = OPENS[x.type];
    if (!o) return;
    if (openApp(o.app, x.id)) onClose(); else toast(`${o.tab} is not a tab on this device (Settings › Tabs)`, "danger");
  };
  const edit = () => { if (openApp("shots", shotId)) onClose(); else toast("Shots is not a tab on this device (Settings › Tabs)", "danger"); };
  const own = shot && read.ownName(shot);
  const panelW = width - 2 * margin - ins.left - ins.right, twoCols = !portrait && panelW > 700, pad = wide ? 24 : 14;
  const bodyW = twoCols ? ((panelW - 3 * pad) * 3) / 5 : wide ? panelW - 2 * pad : panelW;
  const picH = Math.min((bodyW * 9) / 16, (height - ins.top - ins.bottom) * (twoCols ? 0.5 : 0.4));
  const label = (x: ShotRow | undefined) => (x ? name(x.shot).id?.text ?? `#${name(x.shot).no}` : null);
  const mark = (to: ShotState) => onState(r.state === to ? "left" : to);
  const word = r.state !== "left" && (
    <View style={[s.state, r.state === "done" ? { backgroundColor: c.ok } : { backgroundColor: c.surfaceSunken, borderBottomWidth: 2, borderStyle: "dashed", borderColor: c.textDim }]}>
      <Icon name={STATE_ICON[r.state]} size={22} color={r.state === "done" ? c.onOk : c.text} />
      <Text style={[s.stateText, r.state === "done" && { color: c.onOk }]}>{STATE_LABELS[r.state]}{pending ? " · not sent yet" : ""}</Text>
    </View>
  );
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={[s.scrim, { paddingTop: margin + ins.top, paddingBottom: margin + ins.bottom, paddingLeft: margin + ins.left, paddingRight: margin + ins.right }, !wide && { backgroundColor: c.surface }]} onPress={wide ? onClose : undefined} accessible={false}>
        <Pressable style={[s.panel, wide && s.panelWide]} onPress={() => undefined} accessible={false}>
          <View style={s.head}>
            <IdPill id={called.id} no={called.no} state={r.state} big />
            <View style={s.main}>
              <Text style={s.name} numberOfLines={2}>{shot ? read.label(shot) : "A shot that is gone"}</Text>
              <Text style={s.sub} numberOfLines={1}>{own && `${own} · `}{called.no} of {shots.length} · {facts.set ?? "No set"}</Text>
            </View>
            {wide && shot && <Button kind="secondary" icon="film-frame" label="Edit in Shots" onPress={edit} />}
            <IconButton plain icon="close" label="Close" onPress={onClose} />
          </View>
          {word}
          <ScrollView ref={body} style={{ flex: 1 }} contentContainerStyle={[{ gap: wide ? 24 : 0, padding: wide ? pad : 0 }, twoCols && { flexDirection: "row" }]}>
            <View style={{ width: bodyW, gap: 8 }}>
              {shown?.prog ? <View style={[s.pic, { width: bodyW, height: picH }]}><ProgressionPicture p={play} width={bodyW} height={picH} /></View>
                : <Thumb shot={shot} files={files} w={bodyW} h={shown ? picH : picH / 2} pic={shown?.pic} />}
              {shown?.prog && <ProgressionControls p={play} title={shown.prog.name} on inset={wide ? 0 : pad} />}
              {pics.length > 1 && (
                <ScrollView horizontal style={s.strip} contentContainerStyle={{ gap: 6, paddingHorizontal: wide ? 0 : pad }}>
                  {pics.map((p, k) => (
                    <Pressable key={p.id} onPress={() => setPic(k)} accessibilityRole="button" accessibilityLabel={`Picture ${k + 1}${p.prog ? `, progression ${p.prog.name}` : ""}`} style={[s.stripItem, k === Math.min(pic, pics.length - 1) && { borderColor: c.accent }]}>
                      <Thumb shot={shot} files={files} w={wide ? 104 : 80} h={wide ? 58 : 45} pic={p.pic} />
                      {p.prog && <View style={s.stripPlay}><Icon name="play" size={14} color={FIXED.white} /></View>}
                    </Pressable>
                  ))}
                </ScrollView>
              )}
            </View>
            <View style={{ flex: twoCols ? 1 : undefined, gap: 14, minWidth: 0, padding: wide ? 0 : pad }}>
              {planLine}
              <View style={s.takes}><Text style={s.factName}>Takes</Text><Stepper value={r.minutes} onSet={onMinutes} /></View>
              <View style={s.facts}>
                <View style={s.fact}><Text style={s.factName}>Set</Text><Text style={s.factValue}>{facts.set ?? "–"}</Text></View>
                {facts.all.map((x) => <View key={x.name} style={s.fact}><Text style={s.factName}>{x.name}</Text><Text style={s.factValue}>{x.text}</Text></View>)}
              </View>
              {(needs.cast.length > 0 || needs.extras.length > 0) && (
                <View style={s.facts}>
                  {needs.cast.map((x) => <View key={x.character.id} style={s.fact}><Text style={s.factName}>{read.label(x.character)}</Text><Text style={s.factValue}>{x.people.map((p) => read.label(p)).join(", ") || "Nobody yet"}</Text></View>)}
                  {needs.extras.map((x) => <View key={x.extra.id} style={s.fact}><Text style={s.factName}>{read.label(x.extra)}</Text><Text style={s.factValue}>{[x.count !== null && `${x.count} extras`, x.people.map((p) => read.label(p)).join(", ")].filter(Boolean).join(" · ") || "Extras"}</Text></View>)}
                </View>
              )}
              {facts.notes.map((x) => <View key={x.name} style={s.note}><Text style={s.factName}>{x.name}</Text><Text style={s.noteText}>{x.text}</Text></View>)}
              {content.length > 0 && (
                <View>
                  <Text style={s.factName}>Content · {content.length}</Text>
                  {content.map((id, k) => <ContentRow key={id + k} id={id} files={files} shot={shot} pic={live(files, id) && PICTURES.includes(live(files, id)!.type) ? entryPic(id) : null} on={!!shown?.prog && shown.id === id} onPress={openEntry} />)}
                </View>
              )}
              {!wide && shot && <Button kind="secondary" icon="film-frame" label="Edit in Shots" onPress={edit} />}
            </View>
          </ScrollView>
          <View style={s.foot}>
            <IconButton plain icon="chevron-left" label={prev ? `Previous: ${label(prev)}` : "No shot before this one"} disabled={!prev} onPress={() => go(prev)} />
            <FootMark state="skipped" on={r.state === "skipped"} onPress={() => mark("skipped")} />
            <FootMark state="done" on={r.state === "done"} onPress={() => mark("done")} />
            <IconButton plain icon="chevron-right" label={next ? `Next: ${label(next)}` : "No shot after this one"} disabled={!next} onPress={() => go(next)} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** One of the two marks at the foot, a switch: filled while it is on. */
function FootMark({ state, on, onPress }: { state: "done" | "skipped"; on: boolean; onPress: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const done = state === "done", bg = !on ? c.surface : done ? c.ok : c.text, fg = !on ? c.text : done ? c.onOk : c.surface;
  return (
    <Pressable onPress={onPress} accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={STATE_LABELS[state]}
      style={({ pressed }) => [s.footMark, { flex: done ? 1.15 : 1, borderColor: on ? bg : c.border, backgroundColor: pressed ? (on && done ? c.okPressed : on ? c.textDim : c.surfaceSunken) : bg }]}>
      <Icon name={done && !on ? "circle" : STATE_ICON[state]} size={26} color={fg} />
      <Text style={[s.footText, { color: fg }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{STATE_LABELS[state]}</Text>
    </Pressable>
  );
}

/**
 * One entry of the shot's content: its picture or glyph, name and type. A tap opens it in its own tab (a progression plays
 * in the sheet); a type no tab here opens, or a file that is gone, is only listed.
 */
function ContentRow({ id, files, shot, pic, on, onPress }: { id: string; files: ReadonlyMap<string, FileRec>; shot: FileRec | undefined; pic: string | null; on: boolean; onPress: (x: FileRec) => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const x = live(files, id), names = useNames(), name = x ? names.label(x) : "A file that is gone";
  const opens = !!x && (x.type === "progression" ? !!pic : !!OPENS[x.type]);
  const label = x ? fileType(x.type)?.label ?? x.type : null;
  const meta = !x ? "Deleted, or not kept on this device" : x.type === "progression" ? (on ? "Progression · in the picture" : "Progression · plays in the picture") : OPENS[x.type] ? `${label} · opens in ${OPENS[x.type].tab}` : `${label} · opens in the Studio`;
  return (
    <Pressable onPress={() => x && onPress(x)} disabled={!opens} accessibilityRole="button" accessibilityLabel={`${name}, ${meta}`}
      style={({ pressed }) => [s.entry, on && { backgroundColor: c.accentTint }, pressed && { backgroundColor: c.surfaceSunken }]}>
      {pic ? <Thumb shot={shot} files={files} w={64} h={48} pic={pic} />
        : <View style={s.entryGlyph}><Icon name={x ? kindOf(x.type).glyph : "alert"} color={x ? c.text : c.textDim} /></View>}
      <View style={s.main}>
        <Text style={[s.entryName, !x && { color: c.textDim }]} numberOfLines={1}>{name}</Text>
        <Text style={s.sub} numberOfLines={1}>{x ? names.line(x, meta) : meta}</Text>
      </View>
      {opens && <Icon name={x!.type === "progression" ? "play" : "chevron-right"} color={c.textDim} />}
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  scrim: { flex: 1, backgroundColor: c.scrim },
  panel: { flex: 1, overflow: "hidden", backgroundColor: c.surface },
  panelWide: { borderRadius: RADIUS.lg, borderWidth: 2, borderColor: c.border },
  head: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 64, paddingLeft: 14, paddingRight: 4, paddingVertical: 6, borderBottomWidth: 2, borderBottomColor: c.border },
  main: { flex: 1, minWidth: 0, gap: 2 },
  name: { ...type("title", "bold"), color: c.text },
  sub: { ...type("small"), color: c.textDim },
  state: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 40, paddingHorizontal: 14, paddingVertical: 4 },
  stateText: { ...type("body", "bold"), color: c.text },
  pic: { alignItems: "center", justifyContent: "center", backgroundColor: FIXED.photoBg, overflow: "hidden" },
  // A scroll view grows by default: next to a longer facts column (landscape) the strip grew tall.
  strip: { flexGrow: 0 },
  stripItem: { padding: 2, borderWidth: BORDER.selected, borderColor: "transparent", borderRadius: RADIUS.sm },
  stripPlay: { position: "absolute", right: 5, bottom: 5, width: 22, height: 22, borderRadius: RADIUS.pill, alignItems: "center", justifyContent: "center", backgroundColor: FIXED.mask },
  takes: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, paddingVertical: 6, borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.borderSubtle },
  facts: { flexDirection: "row", flexWrap: "wrap", rowGap: 10, columnGap: 14 },
  fact: { minWidth: 140, flexGrow: 1, flexBasis: "40%", gap: 2 },
  factName: { ...type("small"), color: c.textDim },
  factValue: { ...type("body", "bold"), color: c.text },
  note: { gap: 4, paddingLeft: 12, borderLeftWidth: 3, borderLeftColor: c.border },
  noteText: { ...type("body"), color: c.text },
  entry: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  entryGlyph: { width: 64, height: 48, alignItems: "center", justifyContent: "center", borderRadius: RADIUS.xs, backgroundColor: c.surfaceSunken },
  entryName: { ...type("body", "semibold"), color: c.text },
  foot: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 8, paddingHorizontal: 6, borderTopWidth: 2, borderTopColor: c.border, backgroundColor: c.surface },
  footMark: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 60, paddingHorizontal: 8, borderWidth: BORDER.control, borderRadius: RADIUS.md },
  footText: { ...type("body", "bold"), flexShrink: 1 },
}));
