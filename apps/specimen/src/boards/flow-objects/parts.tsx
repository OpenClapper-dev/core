// What the frames of the flow-objects board share (#616): a flow object as a picture, a flow's stage as a picture,
// and where an object's lights stand once it is placed, turned and scaled on a flow's stage.
import "@studio/ext/hardware/hardware.css";
import "@studio/ext/flows/flows.css";
import "@studio/ext/flows/stage.css";
import "./studio.css";
import { useState } from "preact/hooks";
import { AppIcon } from "@openclapper/design";
import { ObjectView, toEdit, useDraw, useDrawView } from "@openclapper/draw";
import { STAGE_ASPECT, STAGE_COLS, STAGE_INK, STAGE_TRACK_COLOURS, type Flow, type FlowStage, type StageLight } from "@openclapper/ext-flows";
import type { DrawObject } from "@openclapper/model";
import { StagePane, stagePaper, STAGE_UNIT, type StageSel } from "@studio/ext/flows/stage";
import { deviceName, type Doc, type FlowDef, type FlowObject, type PTrack } from "./data";

/** The object's drawing in a box of its paper's shape. `lights`: a dot per light, for a picture; on a stage the widgets stand there instead. */
export function ObjectArt({ o, lights = false }: { o: FlowObject; lights?: boolean }) {
  const scale = o.cols / STAGE_COLS;
  return (
    <div className="fob-art" style={{ aspectRatio: String(o.aspect) }}>
      {o.objects.filter((x) => x.kind !== "group" && x.visible).map((x) => <ObjectView key={x.id} o={toEdit(x)} vh={1000 / o.aspect} scale={scale} />)}
      {lights && o.lights.map((l) => <i key={l.id} className="fob-art__light" style={{ left: `${l.x * 100}%`, top: `${l.y * 100}%`, background: STAGE_TRACK_COLOURS[l.color] }} />)}
    </div>
  );
}

/** A flow object as a card's or a row's picture: on the stage's dark paper, in both themes. */
export function ObjectPicture({ o }: { o: FlowObject }) {
  return <div className="fob-pic" data-theme="dark" style={{ background: STAGE_INK.paper }}><ObjectArt o={o} lights /></div>;
}

/** A flow's stage as a picture: its drawing with the placed objects, and a dot per light of its own. */
export function StagePicture({ doc, objects }: { doc: Doc; objects: readonly FlowObject[] }) {
  return (
    <div className="fob-pic" data-theme="dark" style={{ background: STAGE_INK.paper }}>
      <div className="fob-art" style={{ aspectRatio: String(STAGE_ASPECT) }}>
        {doc.drawn.map((x) => {
          const o = x.kind === "file" ? objects.find((y) => y.id === x.file) : undefined;
          return o ? <div key={x.id} className="fob-art__at" style={{ left: `${x.x * 100}%`, top: `${x.y * 100}%`, width: `${x.w * 100}%`, height: `${x.h * 100}%`, transform: x.rot ? `rotate(${x.rot}deg)` : undefined }}><ObjectArt o={o} lights /></div>
            : x.kind === "file" || x.kind === "group" ? null : <ObjectView key={x.id} o={toEdit(x)} vh={1000 / STAGE_ASPECT} />;
        })}
        {doc.lights.map((l) => <i key={l.track} className="fob-art__light" style={{ left: `${l.x * 100}%`, top: `${l.y * 100}%`, background: STAGE_TRACK_COLOURS[doc.tracks.find((t) => t.id === l.track)?.color ?? 0] }} />)}
      </div>
    </div>
  );
}

/**
 * Where the lights of the placed objects stand on the stage: each light's place on its object's paper, carried along
 * by the object's box (moved, scaled and turned as one piece). The widgets keep their size, as on a larger paper.
 */
export function placedLights(drawn: readonly DrawObject[], tracks: readonly PTrack[], objects: readonly FlowObject[], aspect = STAGE_ASPECT): StageLight[] {
  return tracks.flatMap((t): StageLight[] => {
    if (!t.obj) return [];
    const at = drawn.find((x) => x.kind === "file" && x.file === t.obj), l = objects.find((o) => o.id === t.obj)?.lights.find((x) => x.id === t.light);
    if (!at || !l) return [];
    // In px of a paper 1 wide and 1 / aspect high, so a turn keeps its shape.
    const a = ((at.rot ?? 0) * Math.PI) / 180, dx = (l.x - 0.5) * at.w, dy = ((l.y - 0.5) * at.h) / aspect;
    const x = at.x + at.w / 2 + dx * Math.cos(a) - dy * Math.sin(a), y = at.y + at.h / 2 + (dx * Math.sin(a) + dy * Math.cos(a)) * aspect;
    return [{ track: t.id, x: Number(x.toFixed(4)), y: Number(y.toFixed(4)), rot: Math.round((l.rot + (at.rot ?? 0) + 360) % 360), ...(l.mount ? { mount: l.mount } : {}), ...(l.angle ? { angle: l.angle } : {}) }];
  });
}

/** Which tracks a flow drives: not the muted ones, and while any track is soloed only the soloed ones. */
export const drivenIn = (doc: Doc) => (t: PTrack) => !t.muted && (!doc.solo.length || doc.solo.includes(t.id));

/** A flow's stage as the tablet shows it: read only, the Studio's own pane without its bar. */
export function ReadStage({ def, doc, objects, t, tags }: { def: FlowDef; doc: Doc; objects: readonly FlowObject[]; t: number; tags: boolean }) {
  const [sel, setSel] = useState<StageSel>(null);
  const stage: FlowStage = { id: "s1", name: "Stage 1", aspect: STAGE_ASPECT, objects: doc.drawn, lights: [...doc.lights, ...placedLights(doc.drawn, doc.tracks, objects)] };
  const driven = drivenIn(doc), flow: Flow = { id: def.id, name: def.name, durationMs: def.durationMs, loop: false, updatedAt: "", tracks: doc.tracks.map((x) => ({ ...x, muted: !driven(x) })) };
  const objectOf = (id: string | null | undefined) => objects.find((x) => x.id === id);
  const draw = useDraw({
    objects: doc.drawn, onObjects: () => {}, steps: { begin: () => {}, end: () => {}, cancel: () => {} }, paper: stagePaper(stage), unit: STAGE_UNIT, readonly: true, selection: [], onSelect: () => {}, theme: "dark", hint: () => "",
    own: { view: (x) => { const ob = objectOf(x.file); return ob ? <><ObjectArt o={ob} /><span className="fob-at__name"><AppIcon kind="file" glyph="light-fixture" color={11} size={14} />{ob.name}</span></> : null; }, name: (x) => objectOf(x.file)?.name ?? "Missing file", icon: () => null, open: () => {} },
  });
  const view = useDrawView({ abort: () => draw.abort() });
  return <div className="fob-read"><StagePane tags={tags} deviceName={(id) => deviceName(id)} flow={flow} stage={stage} picker={null} t={t} editing={false} draw={draw} view={view} sel={sel} onSel={setSel} marked={null} flash={null} height={400} photos={[]} onChange={() => {}} /></div>;
}
