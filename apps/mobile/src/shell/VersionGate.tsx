import { useState } from "react";
import { Linking, ScrollView, Text, View } from "react-native";
import { log } from "../log";
import { queue } from "../media/queue";
import { checkServer, isBlocked } from "../net";
import { mine, outbox } from "../outbox/outbox";
import { behind, type OtherRelease } from "../release";
import { ActionBar, Banner, Button, FieldRow, Hint, makeStyles, Mark, type } from "../ui";
import { APP_RELEASE, PACKAGE } from "../version";

/** Opens this build's own page in Google Play, in its app or else in the browser. */
async function openPlay() {
  try { await Linking.openURL(`market://details?id=${PACKAGE}`); } catch (e) {
    log("info", "Google Play not opened", e);
    await Linking.openURL(`https://play.google.com/store/apps/details?id=${PACKAGE}`);
  }
}
const some = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * In place of the whole app while the server is on another release (net.ts, "The version guard"; #709): the two do not
 * understand each other for certain, so nothing is read or sent until both are the same. It goes by itself as soon as
 * the server answers with the app's version.
 */
export function VersionGate({ other }: { other: OtherRelease }) {
  const s = useStyles(), [busy, setBusy] = useState(false), [said, setSaid] = useState<string | null>(null);
  const photos = queue.use().length, changes = mine(outbox.use()).length, late = behind(other.server, APP_RELEASE);
  const waiting = [photos && some(photos, "photo"), changes && some(changes, "change")].filter(Boolean).join(" and ");
  const again = async () => {
    setBusy(true); setSaid(null);
    const before = Date.now();
    await checkServer(true);
    // Too quick an answer looks like none.
    await new Promise((r) => setTimeout(r, Math.max(0, 400 - (Date.now() - before))));
    if (isBlocked()) setSaid("Still not on the same release, or the server cannot be reached.");
    setBusy(false);
  };
  return (
    <View style={s.root}>
      <ScrollView contentContainerStyle={s.body}>
        <View style={s.brandRow}><Mark size={32} /><Text style={s.brand}>OpenClapper</Text></View>
        <Text style={s.title}>The app and the server are not on the same release</Text>
        <Text style={s.text}>{late === "server" ? "The server is on an older one. The app works again once the server is updated." : "Update the app to go on."}</Text>
        <View style={s.rows}>
          <FieldRow label="This app" value={APP_RELEASE} />
          <FieldRow label="The server" value={other.server} />
        </View>
        {!!waiting && <Banner kind="info" title={`${waiting} not sent yet`} meta="Kept on this device and sent once both are on the same release." />}
        {said && <Banner kind="warn" title={said} />}
      </ScrollView>
      <ActionBar style={{ flexDirection: "column" }}>
        <Button icon="download" label="Update" onPress={() => { void openPlay().catch((e) => { log("warn", "no page to update from", e); setSaid("Google Play could not be opened."); }); }} />
        <Button kind="secondary" icon="refresh" label={busy ? "Checking…" : "Check again"} busy={busy} disabled={busy} onPress={() => void again()} />
        <Hint>Update opens Google Play.</Hint>
      </ActionBar>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.bg },
  body: { paddingHorizontal: 16, paddingTop: 24, paddingBottom: 16, gap: 12 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 },
  brand: { ...type("title", "heavy"), color: c.text },
  title: { ...type("heading", "heavy"), color: c.text },
  text: { ...type("body"), color: c.textDim },
  rows: { marginHorizontal: -16 },
}));
