import { useState } from "react";
import { Share } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { formatRemoteFile, importChoices, mapPanes, modelName, modelOf, parseRemoteFile, type ImportDevice, type RemoteBody } from "@openclapper/ext-hardware";
import { log } from "../../../log";
import { Block, Button, Chip, ChipRow, ErrorText, Hint, Input, SectionLabel, toast } from "../../../ui";
import { useDevices } from "../library";
import { importRemote, type PhoneRemote } from "../remotes";

/**
 * A remote as JSON (#522, docs/features/hardware.md "Remotes"): the chosen one shared as text through the system's
 * share sheet, each pane with its device's model; a new one taken from a file or pasted, then each pane given a device
 * of this account of that model (its controls come along) or none yet.
 */
export function RemoteFile({ remote, imported }: { remote: PhoneRemote | null; imported: (r: PhoneRemote) => void }) {
  const devices = useDevices();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [read, setRead] = useState<{ name: string; body: RemoteBody } | null>(null);
  const [picked, setPicked] = useState<Record<string, string | null>>({});
  const all: ImportDevice[] = devices.map((d) => ({ id: d.id, name: d.name, model: d.body.model }));

  const share = async () => {
    if (!remote) return;
    try { await Share.share({ message: formatRemoteFile(remote.name, remote.body, (id) => devices.find((d) => d.id === id)?.body.model), title: `${remote.name}.json` }); } catch (e) { log("warn", "remote export: not shared", { error: e }); setError((e as Error).message); }
  };
  // Read first: then each pane gets a device before anything is made.
  const take = (t: string) => {
    const r = parseRemoteFile(t);
    if (!r.ok) { setError(`Not imported: ${r.error}`); return; }
    setError(null); setRead({ name: r.name, body: r.body });
    setPicked(Object.fromEntries(importChoices(r.body, all).map((c) => [c.pane, c.picked])));
  };
  const save = async () => {
    if (!read) return;
    setBusy(true);
    try {
      const r = await importRemote({ name: read.name, body: mapPanes(read.body, picked, all) });
      setText(""); setRead(null);
      const open = r.body.panes.filter((p) => !p.device).length;
      toast(open ? `Imported as “${r.name}”; ${open} ${open === 1 ? "pane has" : "panes have"} no device yet` : `Imported as “${r.name}”`, open ? "neutral" : "ok");
      imported(r);
    } catch (e) { setError(`Not imported: ${(e as Error).message}`); } finally { setBusy(false); }
  };
  const pick = async () => {
    setError(null);
    try {
      const r = await DocumentPicker.getDocumentAsync({ type: ["application/json", "text/plain", "*/*"], multiple: false, copyToCacheDirectory: true });
      if (r.canceled || !r.assets[0]) return;
      take(new File(r.assets[0].uri).textSync());
    } catch (e) { log("warn", "remote import: file not read", { error: e }); setError("The file could not be read."); }
  };

  if (read) {
    const choices = importChoices(read.body, all);
    return (
      <Block>
        <SectionLabel>{`Import “${read.name}”`}</SectionLabel>
        <Hint>Give each pane a device of yours. Only devices of the model the pane was made for are offered; its controls come along. A pane can stay without one for now.</Hint>
        {read.body.panes.map((p, i) => {
          const c = choices[i], m = c.model ? modelOf(c.model) : undefined;
          return (
            <Block key={p.id}>
              <SectionLabel>{`${p.title ?? `Pane ${i + 1}`} · ${m ? modelName(m) : c.model ?? "any device"}`}</SectionLabel>
              <ChipRow>
                <Chip label="None yet" selected={!picked[p.id]} onPress={() => setPicked((x) => ({ ...x, [p.id]: null }))} />
                {c.options.map((d) => <Chip key={d.id} label={d.name} selected={picked[p.id] === d.id} onPress={() => setPicked((x) => ({ ...x, [p.id]: d.id }))} />)}
              </ChipRow>
              {!c.options.length && m && <Hint>{`You have no ${modelName(m)}.`}</Hint>}
            </Block>
          );
        })}
        <Button icon="download" label="Import" busy={busy} disabled={busy} onPress={() => void save()} />
        <Button kind="secondary" label="Back" disabled={busy} onPress={() => setRead(null)} />
        {error && <ErrorText>{error}</ErrorText>}
      </Block>
    );
  }
  return (
    <Block>
      <SectionLabel>As JSON</SectionLabel>
      {remote ? <Button kind="secondary" icon="share" label={`Export “${remote.name}”`} disabled={busy} onPress={() => void share()} /> : <Hint>Choose a remote above to export it.</Hint>}
      <Button kind="secondary" icon="file" label="Import from a file" busy={busy} disabled={busy} onPress={() => void pick()} />
      <Input value={text} onChangeText={setText} editable={!busy} placeholder="…or paste an exported remote here" multiline autoCapitalize="none" autoCorrect={false} />
      {text.trim() !== "" && <Button icon="download" label="Next: the devices" busy={busy} disabled={busy} onPress={() => take(text)} />}
      {error && <ErrorText>{error}</ErrorText>}
    </Block>
  );
}
