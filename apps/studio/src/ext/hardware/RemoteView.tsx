// A remote as it is used (#426, packages/ext-hardware/src/remote.ts): its panes, each one device with the controls
// picked for it, live. The Studio draws it in the Remotes app beside the editor; the device has its own (ui/Remote.tsx).
import { ConnectionMark, EmptyState, Segmented, ToggleButton, cx } from "@openclapper/design";
import { modelOf, offCommands, offSwitches, onCommands, switchesOn, pickCommands, pickValue, splitTools, remoteControl, remoteControls, switchKey, switchLabel, toolCommands, toolLabel, toolValue, type RemoteBody, type RemoteItem, type RemotePane, type RemoteSwitch } from "@openclapper/ext-hardware";
import { useState } from "preact/hooks";
import type { FileRec } from "../../api";
import { ControlView, useHeld } from "./Controls";
import { command, isBusy, type HardwareCtx } from "./link";
import { bodyOf, linkOf, liveOf } from "./view";

/** What each off button switched off that was on (by pane and label), while it is pressed: for this tab. */
const offKept = new Map<string, RemoteSwitch[]>();

function Pane({ pane, panes, devices, ctx }: { pane: RemotePane; panes: readonly RemotePane[]; devices: FileRec[]; ctx: HardwareCtx }) {
  const d = devices.find((x) => x.id === pane.device), m = d ? modelOf(bodyOf(d).model) : undefined;
  const held = useHeld();
  const [, bump] = useState(0);
  if (!d || !m) return <section className="hw-rpane"><header><strong>{pane.title ?? "No device"}</strong></header><p className="hw-note">{pane.device ? "Its device is gone: pick another in the Remotes app." : "No device picked yet."}</p></section>;
  const split = splitTools(panes, pane.device);
  const live = liveOf(ctx, d.id), link = linkOf(d, ctx), ready = live?.link === "ready" && !isBusy(d.id);
  const row = (it: RemoteItem) => {
    if ("off" in it) {
      // Several things off at once (a clean feed). What was on is kept, and a second press brings it back; best
      // effort: what is switched meanwhile is not followed.
      const key = `${pane.id}/${it.label}`, kept = offKept.get(key), members = offSwitches(pane, it.off);
      const press = () => {
        if (kept) { for (const c of onCommands(m, live, kept)) command(d.id, c); offKept.delete(key); }
        else { offKept.set(key, switchesOn(m, live, members)); for (const c of offCommands(m, live, members)) command(d.id, c); }
        bump((n) => n + 1);
      };
      return <div key={`off:${it.label}`} className={cx("hw-rcell", it.half && "is-half")}><ToggleButton size="sm" on={!!kept} icon={kept ? "eye-off" : "eye"} disabled={!ready}
        title={kept ? `On. Press again to bring back what was on (${kept.length ? kept.map((sw) => switchLabel(m, sw, split)).join(", ") : "nothing was"})` : `Switches off: ${members.map((sw) => switchLabel(m, sw, split)).join(", ")}. Press again to bring them back`}
        onChange={press}>{it.label}</ToggleButton></div>;
    }
    if ("pick" in it) {
      // Switches that exclude each other: one button each and Off.
      const key = `pick:${it.pick.map(switchKey).join(",")}`, v = Number(held.get(key, pickValue(m, live, it.pick)));
      return <div key={key} className={cx("hw-rcell", it.half && "is-half")}><div className="hw-ctl">{it.label && <small>{it.label}</small>}
        <Segmented label={it.label ?? "One of"} value={String(v)} disabled={!ready} onChange={(x: string) => { const i = Number(x); held.set(key, i); for (const c of pickCommands(m, live, it.pick, i)) command(d.id, c); }}
          options={[{ value: "-1", label: "Off" }, ...it.pick.map((sw, i) => ({ value: String(i), label: switchLabel(m, sw, split) }))]} /></div></div>;
    }
    if ("tool" in it) {
      // The camera does not report its tools: unknown until switched from here.
      const v = held.get(`tool:${it.tool}`, toolValue(live, it));
      return <div key={`t:${it.tool}`} className={cx("hw-rcell", it.half && "is-half")}><div className={cx("hw-ctl hw-ctl--switch", v === undefined && "is-unknown")} title={`${toolLabel(it)}${v === undefined ? ". Unknown until switched from here: the camera does not report it" : ""}`}>
        <ToggleButton size="sm" on={!!v} disabled={!ready} onChange={(on: boolean) => { held.set(`tool:${it.tool}`, on); for (const c of toolCommands(live, it, on)) command(d.id, c); }}>{toolLabel(it, split)}</ToggleButton></div></div>;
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
  if (!body.panes.length) return <EmptyState icon="device-remote" title="Nothing on it yet">Add a pane, pick its device and its controls.</EmptyState>;
  return <div className="hw-remote">{body.panes.map((p) => <Pane key={p.id} pane={p} panes={body.panes} devices={devices} ctx={ctx} />)}</div>;
}
