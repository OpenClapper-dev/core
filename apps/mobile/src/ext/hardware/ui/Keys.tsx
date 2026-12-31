import { useEffect, useState } from "react";
import { Share } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { showMoment } from "@openclapper/model";
import { exportKeyFile, importKeyFile, parseKeyFile } from "../keyFile";
import { reconnectAll } from "../proxy";
import { getMeshNetworks, hasKeys, heldElsewhere, syncMeshNetworks, type MeshNetwork } from "../meshNetworks";
import { log } from "../../../log";
import { Block, Button, confirm, ErrorText, Header, Hint, Input, ListRow, Screen, SectionLabel, toast } from "../../../ui";

/**
 * Hardware › Settings (docs/features/hardware.md): the way to the light parameters, where each mesh network's keys are, and moving them to another
 * installation as a file (#516). The passphrase backup on the server is gone (#546).
 */
export function Keys({ back, openParams }: { back: () => void; openParams: () => void }) {
  const [, setTick] = useState(0);
  const refresh = () => setTick((t) => t + 1);
  useEffect(() => { void syncMeshNetworks().then(refresh); }, []);
  const networks = getMeshNetworks();
  return (
    <Screen header={<Header title="Hardware settings" onBack={back} />}>
      <Block>
        <SectionLabel>Lights</SectionLabel>
        <ListRow icon="sliders" title="Light parameters" meta="What shows of each light model, on its cards and in flows" onPress={openParams} />
      </Block>
      <Block>
        <SectionLabel>Mesh networks</SectionLabel>
        {networks.length === 0 ? <Hint>No mesh network yet: it is made when the first Aputure light is paired.</Hint> : networks.map((n) => <Hint key={n.id}>{`${n.name}: ${where(n)}`}</Hint>)}
      </Block>
      <KeyFileBlock onChange={refresh} />
    </Screen>
  );
}

/** Where a network's keys stand, as one line: an import of a key file is the only way to take a network over. */
const where = (n: MeshNetwork) => (!hasKeys(n.id) ? "the keys are not on this device; import a key file exported where they are."
  : heldElsewhere(n) ? "in use on another device, which imported the keys. Import a key file exported there to control the lights from here again."
    : "this device controls the lights.");

/**
 * The keys as a file (#516, keyFile.ts): out of this installation and into another (production, staging, a local
 * build), which then controls the same lights without pairing them again. Shared as text, so it goes wherever the
 * device can send text (a file, a note, the clipboard); taken back from a file or pasted.
 */
function KeyFileBlock({ onChange }: { onChange: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const exportNow = async () => {
    setError(null);
    const out = exportKeyFile();
    if (!out) { setError("This installation has no light keys yet."); return; }
    const ok = await confirm({ title: "Export the keys?", body: "The file is not protected: whoever has it can control these lights. Export right before you switch: the installation that used the lights last must be the one that exports.", confirmLabel: "Export" });
    if (!ok) return;
    try { await Share.share({ message: out, title: "OpenClapper mesh keys" }); } catch (e) { log("warn", "mesh key file: not shared", { error: e }); setError((e as Error).message); }
  };

  const take = async (raw: string) => {
    setError(null);
    const r = parseKeyFile(raw);
    if ("error" in r) { setError(r.error); return; }
    const n = r.file.devices.length;
    const ok = await confirm({
      title: "Control these lights from this installation?",
      body: `${n} ${n === 1 ? "light" : "lights"}, exported ${showMoment(r.file.exportedAt)}. The installation that exported them is ignored by the lights from now on, until it imports a newer file from here.`,
      confirmLabel: "Import",
    });
    if (!ok) return;
    setBusy(true);
    try {
      const done = await importKeyFile(r.file);
      setText("");
      reconnectAll();
      toast(done.devices === n ? `Keys imported: ${n} ${n === 1 ? "light" : "lights"}` : `Keys imported; ${done.devices} of ${n} lights taken over (see the debug log)`, done.devices === n ? "ok" : "neutral");
      onChange();
    } catch (e) {
      log("warn", "mesh key file: import failed", { error: e });
      setError(`${(e as Error).message} The keys may be stored already: import again once the server answers.`);
    } finally { setBusy(false); }
  };

  const pick = async () => {
    setError(null);
    try {
      const r = await DocumentPicker.getDocumentAsync({ type: ["*/*"], multiple: false, copyToCacheDirectory: true });
      if (r.canceled || !r.assets[0]) return;
      await take(new File(r.assets[0].uri).textSync());
    } catch (e) { log("warn", "mesh key file: not read", { error: e }); setError("The file could not be read."); }
  };

  return (
    <Block>
      <SectionLabel>Move to another installation</SectionLabel>
      <Hint>Export the keys as a file and import it in another installation: it controls the same lights without pairing them again. Only one at a time: always export from the installation you used last.</Hint>
      <Button kind="secondary" icon="share" label="Export keys" disabled={busy} onPress={() => void exportNow()} />
      <Button kind="secondary" icon="file" label="Import from a file" busy={busy} disabled={busy} onPress={() => void pick()} />
      <Input value={text} onChangeText={setText} editable={!busy} placeholder="…or paste an export here" multiline autoCapitalize="none" autoCorrect={false} />
      {text.trim() !== "" && <Button icon="download" label="Import the pasted keys" busy={busy} disabled={busy} onPress={() => void take(text)} />}
      {error && <ErrorText>{error}</ErrorText>}
    </Block>
  );
}
