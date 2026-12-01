import { useState } from "react";
import { Share } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { formatRemoteFile } from "@openclapper/ext-hardware";
import { log } from "../../../log";
import { Block, Button, ErrorText, Hint, Input, SectionLabel, toast } from "../../../ui";
import { useDevices } from "../library";
import { importRemote, type PhoneRemote } from "../remotes";

/**
 * A remote as a file (#522, docs/features/hardware.md "Remotes"): the chosen one shared as JSON text through the
 * system's share sheet; a new one taken from a file or pasted. A pane whose device this account lacks is kept and
 * shows the device as gone.
 */
export function RemoteFile({ remote, imported }: { remote: PhoneRemote | null; imported: (r: PhoneRemote) => void }) {
  const devices = useDevices();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const share = async () => {
    if (!remote) return;
    try { await Share.share({ message: formatRemoteFile(remote.name, remote.body), title: `${remote.name}.json` }); } catch (e) { log("warn", "remote export: not shared", { error: e }); setError((e as Error).message); }
  };
  const take = async (t: string) => {
    setError(null);
    setBusy(true);
    try {
      const r = await importRemote(t);
      setText("");
      const gone = r.body.panes.filter((p) => p.device && !devices.some((d) => d.id === p.device)).length;
      toast(gone ? `Imported as “${r.name}”; ${gone} ${gone === 1 ? "pane names" : "panes name"} a device this account does not have` : `Imported as “${r.name}”`, gone ? "neutral" : "ok");
      imported(r);
    } catch (e) { setError(`Not imported: ${(e as Error).message}`); } finally { setBusy(false); }
  };
  const pick = async () => {
    setError(null);
    try {
      const r = await DocumentPicker.getDocumentAsync({ type: ["application/json", "text/plain", "*/*"], multiple: false, copyToCacheDirectory: true });
      if (r.canceled || !r.assets[0]) return;
      await take(new File(r.assets[0].uri).textSync());
    } catch (e) { log("warn", "remote import: file not read", { error: e }); setError("The file could not be read."); }
  };

  return (
    <Block>
      <SectionLabel>As a file</SectionLabel>
      {remote ? <Button kind="secondary" icon="share" label={`Export “${remote.name}”`} disabled={busy} onPress={() => void share()} /> : <Hint>Choose a remote above to export it.</Hint>}
      <Button kind="secondary" icon="file" label="Import from a file" busy={busy} disabled={busy} onPress={() => void pick()} />
      <Input value={text} onChangeText={setText} editable={!busy} placeholder="…or paste an exported remote here" multiline autoCapitalize="none" autoCorrect={false} />
      {text.trim() !== "" && <Button icon="download" label="Import the pasted remote" busy={busy} disabled={busy} onPress={() => void take(text)} />}
      {error && <ErrorText>{error}</ErrorText>}
    </Block>
  );
}
