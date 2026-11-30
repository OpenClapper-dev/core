// A remote as it is used (#426, packages/ext-hardware/src/remote.ts): its panes, each one device with the controls
// picked for it, live. The Studio draws it in the Remotes app beside the editor; the device has its own (ui/Remote.tsx).
import { ConnectionMark, EmptyState, Switch, cx } from "@openclapper/design";
import { modelOf, remoteControl, remoteControls, toolCommands, toolLabel, toolValue, type RemoteBody, type RemoteItem, type RemotePane } from "@openclapper/ext-hardware";
import type { FileRec } from "../../api";
import { ControlView, useHeld } from "./Controls";
import { command, isBusy, type HardwareCtx } from "./link";
import { bodyOf, linkOf, liveOf } from "./view";

function Pane({ pane, devices, ctx }: { pane: RemotePane; devices: FileRec[]; ctx: HardwareCtx }) {
  const d = devices.find((x) => x.id === pane.device), m = d ? modelOf(bodyOf(d).model) : undefined;
  const held = useHeld();
  if (!d || !m) return <section className="hw-rpane"><header><strong>{pane.title ?? "No device"}</strong></header><p className="hw-note">{pane.device ? "Its device is gone: pick another in the Remotes app." : "No device picked yet."}</p></section>;
  const live = liveOf(ctx, d.id), link = linkOf(d, ctx), ready = live?.link === "ready" && !isBusy(d.id);
  const row = (it: RemoteItem) => {
    if ("tool" in it) {
      // The camera does not report its tools: unknown until switched from here.
      const v = held.get(`tool:${it.tool}`, toolValue(live, it));
      return <div key={`t:${it.tool}`} className={cx("hw-rcell", it.half && "is-half")}><div className={cx("hw-ctl hw-ctl--switch", v === undefined && "is-unknown")} title={v === undefined ? "Unknown until switched from here: the camera does not report it" : undefined}>
        <Switch checked={!!v} disabled={!ready} onChange={(on: boolean) => { held.set(`tool:${it.tool}`, on); for (const c of toolCommands(live, it, on)) command(d.id, c); }}>{toolLabel(it)}</Switch></div></div>;
    }
    const c = remoteControls(m).find((x) => x.id === it.control);
    return c ? <div key={c.id} className={cx("hw-rcell", it.half && "is-half")}><ControlView m={m} c={remoteControl(c, it)} live={live} held={held} disabled={!ready} send={(cmd) => command(d.id, cmd)} /></div> : null;
  };
  return (
    <section className="hw-rpane">
      <header><strong>{pane.title ?? d.name}</strong><ConnectionMark tone={link.tone} label={link.label} /></header>
      <div className="hw-rgrid">{pane.items.map(row)}</div>
      {!pane.items.length && <p className="hw-note">No controls picked yet.</p>}
    </section>
  );
}

export function RemoteView({ body, devices, ctx }: { body: RemoteBody; devices: FileRec[]; ctx: HardwareCtx }) {
  if (!body.panes.length) return <EmptyState icon="sliders" title="Nothing on it yet">Add a pane, pick its device and its controls.</EmptyState>;
  return <div className="hw-remote">{body.panes.map((p) => <Pane key={p.id} pane={p} devices={devices} ctx={ctx} />)}</div>;
}
