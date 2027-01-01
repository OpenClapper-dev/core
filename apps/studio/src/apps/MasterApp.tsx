// The master timeline (docs/features/timeline.md): one per project, an order of its timelines played end to end. Each shows
// as a film strip (its stage at as many moments as its width holds) and as a chapter. Only membership and order are set
// here; clips are edited in the timeline.
import "../shots/shots.css";
import "../timeline/timeline.css";
import { useEffect, useMemo, useState } from "preact/hooks";
import {
  AppIcon, Button, EmptyState, Icon, moved, Playhead, PropertyList, PropertyRow, PropertySection, Slider, Spinner, TimeRuler, cx, useSort, useTimeScrub, type CommandMenu, type DockPanel,
} from "@openclapper/design";
import { allClips, hasClips, lengthOf, tracksOf, type TracksBody } from "@openclapper/model";
import * as api from "../api";
import type { FileRec } from "../api";
import { count } from "../count";
import { fileSlate } from "../fileKinds";
import { landed, openFile } from "../fileOps";
import * as store from "../files";
import { Frame, useRowMenu } from "../Frame";
import { contextMenu, toastError } from "../hosts";
import { bind, useKeys } from "../keys";
import { OwnName } from "../labels";
import { usePanels } from "../panels";
import { setMaster, useProjects } from "../projects";
import { labelOf, labelTip } from "../props";
import { keyFor, tip } from "../shortcuts";
import { useClock, useNow, usePlaying, useRest, type Clock } from "../tracks/clock";
import { worldOf, type World } from "../tracks/shown";
import { PlayedTime, StageView, useImages } from "../tracks/StageView";
import { clock as time } from "../tracks/time";
import { appSlate, type AppProps } from "./registry";
import { placeRoot } from "../place";

/** A timeline in the master: what is on it, where it starts and how long it lasts. */
interface Reel { file: FileRec; body: TracksBody; start: number; len: number }
const COLOURS = [6, 2, 4, 3, 7, 1, 5, 8];
const PAD = 16;

export function MasterApp({ projectId, setTitle, setRoute, focused }: AppProps) {
  const { files, bin } = store.useRoot(placeRoot(projectId));
  const project = useProjects().list?.find((p) => p.id === projectId);
  useEffect(() => { setTitle("Master timeline"); setRoute("master"); }, []);
  if (!files || !project) return <div className="oc-app st-center"><Spinner /></div>;
  return <Master files={files} bin={bin ?? []} project={project} active={focused} />;
}
const reelAt = (reels: readonly Reel[], t: number) => reels.find((r) => t >= r.start && t < r.start + r.len) ?? reels[reels.length - 1];

/** The stage of the timeline under the playhead, as it runs. */
function Running({ reels, clock, world }: { reels: readonly Reel[]; clock: Clock; world: World }) {
  const t = useNow(clock), r = reelAt(reels, t), next = reels[reels.indexOf(r) + 1];
  useImages(r.body, world); useImages((next ?? r).body, world);
  return (
    <>
      <span className="sh-box">{hasClips(r.body) ? <StageView body={r.body} t={t - r.start} world={world} /> : <span className="sh-pic sh-pic--none">An empty timeline</span>}</span>
      <span className="sh-caption"><b className="tl-chap" style={{ background: `var(--cat-${COLOURS[reels.indexOf(r) % 8]})` }}>{labelOf(r.file)}</b></span>
    </>
  );
}
function Head({ clock, scale, scrub }: { clock: Clock; scale: number; scrub: ReturnType<typeof useTimeScrub> }) { return <Playhead left={PAD + (useNow(clock) / 1000) * scale} scrub={scrub} />; }

function Master({ files, bin, project, active }: { files: FileRec[]; bin: FileRec[]; project: api.Project; active: boolean }) {
  const map = useMemo(() => new Map([...bin, ...files].map((x) => [x.id, x])), [files, bin]), world = useMemo(() => worldOf(files, map), [files, map]);
  const timelines = files.filter((x) => x.type === "timeline" && !x.internal_of);
  // Timelines that are gone are skipped; the order is the project's.
  const order = project.master.filter((id) => timelines.some((x) => x.id === id));
  const outside = timelines.filter((x) => !order.includes(x.id)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const reels = useMemo(() => { let at = 0; return order.map((id): Reel => { const file = map.get(id)!, body = tracksOf(file.body), len = lengthOf(body), start = at; at += len; return { file, body, start, len }; }); }, [map, order.join()]);
  const total = reels.reduce((a, r) => a + r.len, 0);
  const clock = useClock(total), t = useRest(clock), playing = usePlaying(clock);
  const [sel, setSel] = useState<string | null>(order[0] ?? null);
  const [scale, setScale] = useState(24);
  const [panels, setPanels, resetPanels] = usePanels("timeline", { left: { tabs: ["timelines"] }, right: { tabs: ["info"] }, bottom: { tabs: ["strip"] } }, "master");
  const save = (ids: string[]) => void setMaster(project, ids).catch(toastError);
  const seek = (ms: number) => { clock.pause(); clock.seek(ms); const r = reels.length ? reelAt(reels, clock.now) : null; if (r) setSel(r.file.id); };
  const pick = (r: Reel) => { clock.pause(); setSel(r.file.id); clock.seek(r.start); };
  const open = (x: FileRec) => openFile(x, map), rows = useRowMenu();
  const menuOf = (r: Reel) => (e: MouseEvent) => rows.open(e, () => pick(r));
  const sort = useSort("x", (a, b) => save(moved(order, a, b))), sortL = useSort("y", (a, b) => save(moved(order, a, b)));
  const px = (ms: number) => (ms / 1000) * scale, chosen = reels.find((r) => r.file.id === sel) ?? null, ci = reels.length ? reels.indexOf(reelAt(reels, t)) : -1;
  useKeys(bind("tracks", { play: () => clock.toggle(), start: () => seek(0), end: () => seek(total) }), active);

  const scrub = useTimeScrub(scale, seek);
  /** A film strip: the stage at as many moments as the width holds. */
  const cells = (r: Reel) => { const n = Math.max(1, Math.min(24, Math.floor(px(r.len) / 96))); return Array.from({ length: n }, (_, k) => (r.len * (k + 0.5)) / n); };
  const strip = !reels.length ? null : (
    <div className="tl-scroll" onWheel={(e) => { if (e.ctrlKey) { e.preventDefault(); setScale((s) => Math.min(160, Math.max(1, s * (e.deltaY < 0 ? 1.15 : 1 / 1.15)))); } }}>
      <div className="tl-lanes" style={{ width: px(total) }}>
        <TimeRuler scale={scale} seconds={total / 1000} scrub={scrub} />
        <div className="tl-chapters">{reels.map((r, i) => <button type="button" key={r.file.id} style={{ left: px(r.start), width: px(r.len), "--c": `var(--cat-${COLOURS[i % 8]})` }} onClick={() => pick(r)} onContextMenu={menuOf(r)}><Icon name="tracks" size={10} />{labelOf(r.file)}</button>)}</div>
        <div className="tl-track">
          {reels.map((r, i) => (
            <div key={r.file.id} data-sort role="button" tabIndex={0} className={cx("tl-clip", sel === r.file.id && "is-current")} style={{ width: Math.max(24, px(r.len)), ...sort.style(i) }} title={labelTip(r.file)} onPointerDown={sort.start(i)} onKeyDown={sort.keys(i)} onContextMenu={menuOf(r)} onClick={() => pick(r)} onDblClick={() => open(r.file)}>
              <span className="tl-clip__cells">{hasClips(r.body) && cells(r).map((at, k) => <span key={k} className="tl-cell"><span className="sh-box"><StageView body={r.body} t={at} world={world} small /></span></span>)}</span>
              <span className="tl-clip__label"><AppIcon {...fileSlate(r.file)} size={20} /><b>{labelOf(r.file)}</b><i className="oc-num">{time(r.len)}</i></span>
            </div>
          ))}
          {sort.ghost((i) => <div className="tl-clip is-current" style={{ width: "100%" }}><span className="tl-clip__label"><b>{labelOf(reels[i].file)}</b></span></div>)}
        </div>
        <Head clock={clock} scale={scale} scrub={scrub} />
      </div>
    </div>
  );
  const bar = (
    <div className="tk-bar">
      <Button size="sm" variant="quiet" icon="skip-back" label={tip("To the start", "tracks", "start")} disabled={!total} onClick={() => seek(0)} />
      <Button size="sm" variant="quiet" icon="chevron-left" label="Previous timeline" disabled={ci <= 0} onClick={() => pick(reels[ci - 1])} />
      <Button size="sm" variant="primary" icon={playing ? "pause" : "play"} label={tip(playing ? "Pause" : "Play", "tracks", "play")} disabled={!total} onClick={() => clock.toggle()} />
      <Button size="sm" variant="quiet" icon="chevron-right" label="Next timeline" disabled={ci < 0 || ci >= reels.length - 1} onClick={() => pick(reels[ci + 1])} />
      <PlayedTime clock={clock} />
      <span className="tk-bar__grow" />
      <span className="tk-bar__zoom" title={tip("Zoom", "tracks", "zoom")}><Icon name="zoom-out" size={12} /><Slider aria-label="Zoom" min={1} max={160} step={1} value={Math.round(scale)} onChange={setScale} /><Icon name="zoom-in" size={12} /></span>
    </div>
  );
  const newTimeline = async () => { try { const id = crypto.randomUUID(); const f = await store.create(placeRoot(project.id), "timeline", { id }); save([...order, id]); landed(f); } catch (e) { toastError(e); } };
  const timelinesBody = (
    <>
      <ul className="tl-files">
        {reels.map((r, i) => (
          <li key={r.file.id} data-sort data-menurow aria-current={sel === r.file.id ? "true" : undefined} onContextMenu={menuOf(r)} className={cx("tl-file", sel === r.file.id && "is-on")} style={sortL.style(i)} onPointerDown={sortL.start(i)} onClick={() => pick(r)} onDblClick={() => open(r.file)}>
            <Icon name="grip" size={12} /><b className="oc-num">{i + 1}</b>
            <span className="sh-pickrow__name">{labelOf(r.file)}<small className="oc-num">{count(allClips(r.body).length, "clip")} · {time(r.len)}</small></span>
            <Button size="sm" variant="quiet" icon="close" label="Remove from the master" data-nodrag onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); save(order.filter((x) => x !== r.file.id)); }} />
          </li>
        ))}
        {sortL.ghost((i) => <div className="tl-file is-on"><Icon name="grip" size={12} /><span className="sh-pickrow__name">{labelOf(reels[i].file)}</span></div>)}
      </ul>
      <p className="sh-note">Not in the master</p>
      <ul className="tl-files">
        {outside.map((x) => <li key={x.id} className="tl-file" onDblClick={() => open(x)} onContextMenu={(e) => contextMenu(e, [{ id: "open", label: "Open the timeline", icon: "external", run: () => open(x) }, { id: "add", label: "Add to the master", icon: "plus", run: () => save([...order, x.id]) }])}><AppIcon {...fileSlate(x)} size={20} /><span className="sh-pickrow__name">{labelOf(x)}<small className="oc-num"><OwnName f={x} sep=" · " />{count(allClips(tracksOf(x.body)).length, "clip")}</small></span><Button size="sm" variant="quiet" icon="plus" onClick={() => save([...order, x.id])}>Add</Button></li>)}
        {!outside.length && <li className="sh-note">Every timeline of the project is in the master.</li>}
      </ul>
      <div className="sh-row" style={{ borderBottom: 0 }}><Button size="sm" icon="plus" onClick={() => void newTimeline()}>New timeline</Button></div>
    </>
  );
  const info = !chosen ? <EmptyState icon="info" title="Nothing selected">Click a timeline in the strip.</EmptyState> : (
    <PropertyList>
      <PropertySection title="Timeline" icon="tracks">
        <PropertyRow label="Name" value={chosen.file.name} />
        <PropertyRow label="Clips" value={String(allClips(chosen.body).length)} numeric />
        <PropertyRow label="Lasts" value={time(chosen.len)} numeric />
        <PropertyRow label="Starts at" value={time(chosen.start)} numeric />
        <div className="sh-row" style={{ borderBottom: 0 }}><Button size="sm" icon="external" onClick={() => open(chosen.file)}>Open the timeline</Button><Button size="sm" variant="quiet" icon="close" onClick={() => save(order.filter((x) => x !== chosen.file.id))}>Remove from the master</Button></div>
      </PropertySection>
    </PropertyList>
  );
  const dockPanels: DockPanel[] = [
    { id: "timelines", title: "Timelines", icon: "tracks", body: timelinesBody },
    { id: "info", title: "Properties", icon: "info", body: info },
    { id: "strip", title: "Master", icon: "tracks", actions: bar, body: strip },
  ];
  const none = !total, fixed = !chosen;
  const menus: CommandMenu[] = [
    { id: "file", label: "File", entries: [
      { id: "new", label: "New timeline", icon: "plus", run: () => void newTimeline() },
      { id: "open", label: "Open the timeline", icon: "external", disabled: fixed, row: true, run: () => { if (chosen) open(chosen.file); } },
      { id: "remove", label: "Remove from the master", icon: "close", disabled: fixed, row: true, run: () => save(order.filter((x) => x !== chosen?.file.id)) },
    ] },
    { id: "view", label: "View", entries: [
      { id: "wider", label: "Wider tracks", icon: "zoom-in", disabled: none, run: () => setScale((s) => Math.min(160, s * 1.25)) }, { id: "narrower", label: "Narrower tracks", icon: "zoom-out", disabled: none, run: () => setScale((s) => Math.max(1, s / 1.25)) },
    ] },
    { id: "playback", label: "Playback", entries: [
      { id: "play", label: playing ? "Pause" : "Play", icon: playing ? "pause" : "play", kbd: keyFor("tracks", "play"), disabled: none, run: () => clock.toggle() },
      { id: "to-start", label: "To the start", icon: "skip-back", kbd: keyFor("tracks", "start"), disabled: none, run: () => seek(0) }, { id: "to-end", label: "To the end", icon: "skip-forward", kbd: keyFor("tracks", "end"), disabled: none, run: () => seek(total) }, "-",
      { id: "prev", label: "Previous timeline", icon: "chevron-left", disabled: ci <= 0, run: () => pick(reels[ci - 1]) }, { id: "next", label: "Next timeline", icon: "chevron-right", disabled: ci < 0 || ci >= reels.length - 1, run: () => pick(reels[ci + 1]) },
    ] },
  ];
  return (
    <Frame app="timeline-master" menus={menus} rows={rows} slate={appSlate("timeline")} name="Master timeline" dock={{ panels: dockPanels, layout: panels, onLayoutChange: setPanels, onReset: resetPanels, zoneSizes: { left: 300, right: 300, bottom: 260 } }}
      status={<>{count(reels.length, "timeline")} · {time(total)}{playing && <> · playing</>}</>}>
      <div className={cx("sh-stage", !reels.length && "is-empty")}>
        {!reels.length ? <EmptyState icon="tracks" title="The master timeline is empty">Add timelines from the Timelines panel: they play one after the other.</EmptyState> : <Running reels={reels} clock={clock} world={world} />}
      </div>
    </Frame>
  );
}
