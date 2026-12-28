import { useEffect } from "react";
import { Text, View } from "react-native";
import { showMoment } from "@openclapper/model";
import { useCanCall } from "../api";
import { kindOf } from "../browse/kinds";
import { useNames, usePropertyReader } from "../media/values";
import { useLibraryMap } from "../media/library";
import { again, answer, flush, mine, notices, outbox, undo, type Notice } from "../outbox/outbox";
import type { Op, Remove } from "../outbox/ops";
import { opLine, replacedLine, type Look } from "../outbox/words";
import { persisted } from "../store";
import { Banner, Block, Button, confirm, Header, Hint, ListRow, makeStyles, Screen, SectionLabel, Sheet, type } from "../ui";
import { addSetupPage, addSetupRow, openSetup } from "./Setup";

/**
 * Settings › Changes (docs/features/offline.md, "The outbox"): what is not on the server yet, what the server refused, and
 * what was replaced where the same thing was changed elsewhere. The sheet brings the last up by itself once it happens.
 */
const more: ((id: string) => string | undefined)[] = [];
/** Names of files that are not the project's (devices). */
export const addNames = (nameOf: (id: string) => string | undefined) => { more.push(nameOf); };

function useLook(): Look {
  const files = useLibraryMap(), names = useNames(), { defs } = usePropertyReader();
  return { defs, nameOf: (id) => { const f = files.get(id); if (f) return names.label(f); for (const m of more) { const n = m(id); if (n) return n; } return undefined; } };
}

const asked = (o: Op): o is Remove => o.kind === "remove" && !!o.asks;

/** A file deleted here that was changed elsewhere meanwhile: the person says which counts. */
function Question({ o }: { o: Remove }) {
  return <Banner kind="warn" icon="warning" title={`“${o.name}” was changed elsewhere after you deleted it here`} meta="Delete it anyway? It goes to the recycle bin."
    action={<View style={{ flexDirection: "row", gap: 8 }}><Button kind="danger" label="Delete" onPress={() => answer(o.n, true)} /><Button kind="secondary" label="Keep it" onPress={() => answer(o.n, false)} /></View>} />;
}

const SAYS: Record<Notice["kind"], (n: Notice) => string> = {
  overwritten: () => "Changed elsewhere too; this device's change counts",
  gone: () => "It is gone; the change was not saved",
  row: () => "The row is no longer in the list; the change was not saved",
  place: () => "The folder it was moved into is gone; it stays where it was",
  copied: (n) => `Changed elsewhere too; this device's version is saved as “${n.as}”`,
  top: () => "The folder it was made in is gone; it is at the top level",
};
function NoticeLines({ n, look }: { n: Notice; look: Look }) {
  const s = useStyles();
  return (
    <Block style={{ paddingVertical: 8, gap: 2 }}>
      <Text style={s.name}>{look.nameOf(n.id) ?? n.name} <Text style={s.when}>{`· ${kindOf(n.type).label} · ${showMoment(n.at)}`}</Text></Text>
      <Text style={s.line}>{SAYS[n.kind](n)}</Text>
      {n.kind === "overwritten" && n.lines.map((x) => <Text key={x.field} style={s.line}>{replacedLine(x, look)}</Text>)}
      {(n.kind === "gone" || n.kind === "row") && n.lines.length > 0 && <Text style={s.line}>{opLine({ kind: "edit", type: n.type, fields: Object.fromEntries(n.lines.map((x) => [x.field, 1])) }, look)}</Text>}
    </Block>
  );
}

function ChangesPage({ back }: { back: () => void }) {
  const ops = mine(outbox.use()), told = notices.use(), look = useLook(), online = useCanCall();
  const questions = ops.filter(asked), refused = ops.filter((o) => o.error), waiting = ops.filter((o) => !o.error && !asked(o));
  const drop = async (o: Op) => {
    const made = o.kind === "make";
    if ((await confirm({ title: made ? `Delete “${o.name}”?` : `Undo this change of “${o.name}”?`, body: made ? "It is not on the server: it is deleted from this device for good." : "It is not on the server; the file is as it was before.", confirmLabel: made ? "Delete" : "Undo", danger: true, ...(made ? {} : { icon: "undo" as const }) })) === true) undo(o.n);
  };
  const row = (o: Op) => <ListRow key={o.n} icon={kindOf(o.type).glyph} title={look.nameOf(o.id) ?? o.name} meta={o.error ? `${opLine(o, look)}. Refused: ${o.error}` : opLine(o, look)}
    trailing={<View style={{ flexDirection: "row" }}>{o.error && <Button kind="secondary" label="Retry" onPress={() => again(o.n)} />}<Button kind="ghost" label={o.kind === "make" ? "Delete" : "Undo"} onPress={() => void drop(o)} /></View>} />;
  return (
    <Screen header={<Header title="Changes" sub={ops.length ? `${ops.length} not on the server yet` : "All sent"} onBack={back} />}
      footer={waiting.length ? <Button style={{ flex: 1 }} icon="refresh" label={online ? "Send now" : "Sending needs a connection"} disabled={!online} onPress={() => void flush()} /> : undefined}>
      {questions.length > 0 && <Block><SectionLabel>To decide</SectionLabel>{questions.map((o) => <Question key={o.n} o={o} />)}</Block>}
      {refused.length > 0 && <><Block style={{ paddingBottom: 0 }}><SectionLabel>Refused by the server</SectionLabel></Block>{refused.map(row)}</>}
      {waiting.length > 0 && <><Block style={{ paddingBottom: 0 }}><SectionLabel>Not sent yet</SectionLabel></Block>{waiting.map(row)}</>}
      {!ops.length && <Block><Hint>Everything is on the server.</Hint></Block>}
      {told.length > 0 && <>
        <Block style={{ paddingBottom: 0 }}><SectionLabel>What came of the last ones</SectionLabel></Block>
        {[...told].reverse().map((n) => <NoticeLines key={n.n} n={n} look={look} />)}
        <Block><Button kind="secondary" label="Clear this list" onPress={() => notices.set([])} /></Block>
      </>}
    </Screen>
  );
}

/** The last notice that was looked at. */
const seen = persisted<number>("outbox.seen.v1", 0, (v) => typeof v === "number");
/** Comes up when changes made here met others: what was replaced, and what is to be decided. `off`: not now (the camera is in front). */
export function ChangesHost({ off }: { off: boolean }) {
  const last = seen.use(), told = notices.use(), fresh = told.filter((n) => n.n > last), questions = mine(outbox.use()).filter(asked), look = useLook();
  // Put off without an answer: the questions stay in Settings › Changes, and come up again with the next one.
  const [put, setPut] = usePut(questions.map((o) => o.n).join());
  const open = !off && (fresh.length > 0 || (questions.length > 0 && !put));
  const close = () => { seen.set(Math.max(last, ...told.map((n) => n.n))); setPut(); };
  // A list that was cleared counts from the start again.
  useEffect(() => { if (!told.length && last) seen.set(0); }, [told.length, last]);
  return (
    <Sheet visible={open} title="Changed elsewhere too" onClose={close}>
      {questions.map((o) => <Question key={o.n} o={o} />)}
      {fresh.map((n) => <NoticeLines key={n.n} n={n} look={look} />)}
      <Hint>Also under Settings › Changes.</Hint>
    </Sheet>
  );
}
const putOff = persisted<string>("outbox.putOff.v1", "");
const usePut = (key: string): [boolean, () => void] => [putOff.use() === key, () => putOff.set(key)];

const useStyles = makeStyles((c) => ({
  name: { ...type("body", "semibold"), color: c.text },
  when: { ...type("small"), color: c.textDim },
  line: { ...type("small"), color: c.text },
}));

addSetupRow({ id: "changes", icon: "edit", label: "Changes", useMeta: () => {
  const ops = mine(outbox.use()), refused = ops.filter((o) => o.error || asked(o)).length;
  return refused ? `${refused} to look at, ${ops.length} not sent` : ops.length ? `${ops.length} not sent yet` : "All sent";
}, open: () => openSetup("changes") });
addSetupPage("changes", (back) => <ChangesPage back={back} />);
