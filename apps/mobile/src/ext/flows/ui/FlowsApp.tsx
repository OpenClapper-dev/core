import { useEffect, useState } from "react";
import type { RunState } from "@openclapper/ext-flows";
import { useCanCall } from "../../../api";
import { loadLibrary, refreshLibrary } from "../../../media/library";
import { onCopied } from "../../../outbox/outbox";
import { usePlace } from "../../../projects";
import { usePlaceHead } from "../../../shell/places";
import { onOpen } from "../../../shell/nav";
import { Banner, Block, Button, Empty, Header, ListRow, Screen, toast } from "../../../ui";
import { useHardware } from "../../hardware/proxy";
import { request, runHere, useRun } from "../run";
import { newFlow, useFlows, useUnsent, type LocalFlow } from "../store";
import { FlowEditor } from "./Editor";

const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/**
 * Flows on the device (docs/features/flows.md, "On the device"; #426): the project's flows, kept on the device, edited
 * here in the native editor and played on this device's own connections, also without a connection to the server.
 * Where another device is the proxy, a saved flow can run there, as the Studio's Run on device does: that needs one.
 */
export function FlowsApp({ active }: { active: boolean }) {
  const project = usePlace(), head = usePlaceHead();
  const flows = useFlows(project?.id);
  const [open, setOpen] = useState<string | null>(null);
  const run = useRun();
  const { state, running } = useHardware();
  useEffect(() => { if (active) void loadLibrary(); }, [active, project?.id]);
  // Another tab asks for a flow (the Shot list's shot sheet): it opens once the device has it.
  useEffect(() => onOpen("flows", setOpen), []);
  // Changed on both sides: what is edited here goes on in the copy, or its next change would replace the other side's.
  useEffect(() => onCopied((id, copy) => setOpen((o) => (o === id ? copy : o))), []);

  const current = flows.find((f) => f.id === open) ?? null;
  if (current) return <FlowEditor key={current.id} flow={current} back={() => setOpen(null)} />;
  const make = () => { if (project) setOpen(newFlow(project.id, flows.length)); };
  return (
    <Screen header={<Header title="Flows" place={head} actions={[{ icon: "plus", label: "New flow", onPress: make }]} />} onRefresh={refreshLibrary}>
      <RunBanner run={run} />
      {!flows.length ? <Block><Empty icon="keyframes" title="No flows yet" body="Tracks of lights and cameras, keyframes on them, played from this device or the Studio." /><Button icon="plus" label="New flow" onPress={make} /></Block>
        : flows.map((f) => <FlowRow key={f.id} f={f} proxy={running ? "here" : state?.proxy ? "there" : null} run={run} onOpen={() => setOpen(f.id)} />)}
    </Screen>
  );
}

function FlowRow({ f, proxy, run, onOpen }: { f: LocalFlow; /** Which device holds the connections. */ proxy: "here" | "there" | null; run: RunState | null; onOpen: () => void }) {
  const busy = run?.phase === "playing" || run?.phase === "loading", online = useCanCall(), unsent = !!useUnsent(f.id);
  const meta = `${secs(f.body.durationMs)} · ${f.body.tracks.length} track${f.body.tracks.length === 1 ? "" : "s"}${f.body.loop ? " · loops" : ""}${unsent ? " · not saved yet" : ""}`;
  // This device runs it as it is here. Another one fetches exactly the saved version, so the server must have it as it is here.
  const go = () => {
    if (proxy === "here") runHere(f.id); else request({ type: "run", flow: f.id, revision: f.updatedAt!, fromMs: 0 });
    toast(`Running ${f.name}${proxy === "here" ? "" : " on the proxy"}`, "neutral");
  };
  return <ListRow icon="keyframes" title={f.name} meta={meta} onPress={onOpen}
    trailing={!proxy || busy ? undefined : proxy === "there" && !online ? <Button kind="ghost" icon="cloud-off" label="Run needs a connection" disabled onPress={go} />
      : proxy === "here" || (f.updatedAt !== null && !unsent) ? <Button kind="ghost" icon="play" label="Run" onPress={go} /> : undefined} />;
}

/** A flow running on the device that holds the connections (this one or another), with Stop. */
function RunBanner({ run }: { run: RunState | null }) {
  if (!run || (run.phase !== "playing" && run.phase !== "loading" && run.phase !== "error")) return null;
  return (
    <Block>
      {run.phase === "error" ? <Banner kind="danger" title="Flow not started" meta={run.error} />
        : <Banner kind="ok" icon="play" title={run.phase === "loading" ? "Loading the flow…" : `Running ${run.name ?? "a flow"}`}
          meta={run.phase === "playing" ? `${secs(run.atMs)} / ${secs(run.durationMs ?? 0)}${run.loop ? " · loop" : ""}` : undefined} />}
      {run.phase !== "error" && <Button kind="secondary" icon="stop" label="Stop" onPress={() => request({ type: "stop" })} />}
    </Block>
  );
}
