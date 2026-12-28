import { useState } from "react";
import { Text, View } from "react-native";
import { useKeepAwake } from "expo-keep-awake";
import { showMoment } from "@openclapper/model";
import { useCanCall } from "../api";
import { availabilityLine, makeAvailable, megabytes, stopMaking, unmake, useAvailability, type Availability } from "../media/available";
import { projects, useProject, type ProjectEntry } from "../projects";
import { Block, Button, confirm, Hint, makeStyles, num, RADIUS, SectionLabel, toast, type } from "../ui";
import { addOfflineSection } from "./Setup";

/**
 * The Offline page's projects (docs/features/offline.md, "Make available offline"): a button per project, how far it is,
 * how much it takes, and what is missing.
 */
const SHOWN = 30;
function ProjectOffline({ p, active }: { p: ProjectEntry; active: boolean }) {
  const s = useStyles(), a = useAvailability(p.id), online = useCanCall(), [open, setOpen] = useState(false);
  const start = async () => { const why = await makeAvailable(p.id); if (why) toast(why, "danger"); };
  const drop = async () => {
    if ((await confirm({ title: `Remove the offline copy of “${p.name}”?`, body: `Its pictures leave this device (${megabytes(a.bytes)}). What waits to be sent stays.`, confirmLabel: "Remove", danger: true })) === true) { unmake(p.id); setOpen(false); }
  };
  const need = online ? null : "Needs a connection";
  return (
    <View style={s.project}>
      <Text style={s.name}>{p.name}{active ? <Text style={s.dim}> · open now</Text> : null}</Text>
      <Text style={s.line} accessibilityLiveRegion="polite">{availabilityLine(a, online)}</Text>
      {a.running && <Bar a={a} />}
      {a.running && <StayOn />}
      {a.asked && !a.running && a.at && <Text style={s.dim}>{`Fetched ${showMoment(a.at)}`}</Text>}
      <View style={s.buttons}>
        {a.running ? <Button kind="secondary" icon="stop" label="Stop" onPress={() => stopMaking(p.id)} />
          : <Button kind={a.asked && !a.missing.length ? "secondary" : "primary"} icon={online ? "download" : "cloud-off"} disabled={!online || !p.synced}
              label={!p.synced ? "Not on the server yet" : need ?? (!a.asked ? "Make available offline" : a.missing.length ? "Fetch what is missing" : "Bring up to date")} onPress={() => void start()} />}
        {a.asked && !a.running && <Button kind="ghost" label="Remove" onPress={() => void drop()} />}
        {a.asked && !a.running && a.missing.length > 0 && <Button kind="ghost" label={open ? "Hide the list" : "What is missing"} onPress={() => setOpen(!open)} />}
      </View>
      {open && a.missing.slice(0, SHOWN).map((m) => <Text key={m.name} style={s.missing}>{`${m.file || "A file"} · ${m.what}${m.why ? `: ${m.why}` : ""}`}</Text>)}
      {open && a.missing.length > SHOWN && <Text style={s.dim}>{`and ${a.missing.length - SHOWN} more`}</Text>}
    </View>
  );
}
function Bar({ a }: { a: Availability }) {
  const s = useStyles();
  return <View style={s.bar} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: a.all, now: a.here }}><View style={[s.fill, { width: `${a.all ? Math.round((a.here / a.all) * 100) : 0}%` }]} /></View>;
}
/** The screen stays on while the page shows a run: Android stops it with the app in the background. */
function StayOn() { useKeepAwake(); return null; }

function ProjectsOffline() {
  const all = projects.use(), active = useProject();
  const list = [...all].sort((a, b) => Number(b.id === active?.id) - Number(a.id === active?.id));
  return (
    <Block>
      <SectionLabel>Projects on this device</SectionLabel>
      <Hint>Fetches the project’s files, the pictures of its photos, sketches, boards and progressions, and the forecasts of its coming shot lists. The photos’ originals stay on the server. Keep this page open until it is done.</Hint>
      {!list.length && <Hint>No project yet.</Hint>}
      {list.map((p) => <ProjectOffline key={p.id} p={p} active={p.id === active?.id} />)}
    </Block>
  );
}
addOfflineSection(ProjectsOffline);

const useStyles = makeStyles((c) => ({
  project: { gap: 6, padding: 14, borderRadius: RADIUS.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  name: { ...type("body", "semibold"), color: c.text },
  line: { ...type("small"), ...num, color: c.text },
  dim: { ...type("small"), ...num, color: c.textDim },
  missing: { ...type("small"), color: c.text },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  bar: { height: 8, borderRadius: RADIUS.pill, overflow: "hidden", backgroundColor: c.surfaceSunken },
  fill: { height: 8, backgroundColor: c.accent },
}));
