// The stage while it is edited (docs/features/timeline.md, "The stage"): the clips at the playhead under the drawing
// module's handles, its tools, and the player over them while it runs.
import { useEffect } from "preact/hooks";
import { Button, colorCss, cx, EmptyState, ToolRail, useDropTargets } from "@openclapper/design";
import { DrawObjects, DrawOptions, DrawOverlay, StencilPicker, ZoomButtons } from "@openclapper/draw";
import { hasClips, stageTheme } from "@openclapper/model";
import { keyFor, tip } from "../shortcuts";
import { usePlaying } from "./clock";
import { PlayedStage } from "./StageView";
import type { Editor } from "./useEditor";

export function EditStage({ ed }: { ed: Editor }) {
  const { draw, view, body, clock, world } = ed, playing = usePlaying(clock), { aspect, color } = body.stage, drops = useDropTargets(), empty = !hasClips(body);
  // Its picture is drawn in the document the stage stands in.
  useEffect(() => { ed.doc.page.current = view.fit.current?.ownerDocument ?? null; });
  const onto = drops.target("stage", { accepts: (d) => ed.pictures(d).length > 0, onDrop: (d) => ed.dropOnStage(ed.pictures(d)) });
  return (
    <div className="tk-work" onPointerDownCapture={() => { ed.area.current = "stage"; }}>
      <div ref={view.fit} className={cx("tk-fit dr-view", drops.over === "stage" && "is-drop")} style={{ "--aspect": aspect }} {...view.props} {...onto}>
        <div className={cx("tk-paper", playing && "is-playing")} data-theme={stageTheme(color)} style={{ transform: `translate(${view.view.x}px, ${view.view.y}px) scale(${view.view.z})`, "--inv": 1 / view.view.z }}>
          <DrawObjects draw={draw} className="tk-surface" style={{ background: colorCss(color) }} />
          <DrawOverlay draw={draw} zoom={view.view.z} className="tk-surface" />
          {playing && <span className="sh-box tk-running" onPointerDown={(e) => { if (e.button === 0) { e.stopPropagation(); clock.pause(); } }}><PlayedStage body={body} world={world} clock={clock} /></span>}
        </div>
        {empty && !draw.draft && !draw.typing && draw.pointing && <div className="tk-empty" data-theme={stageTheme(color)}><EmptyState icon={ed.kind === "timeline" ? "timeline" : "slideshow"} title={ed.kind === "timeline" ? "An empty timeline" : "An empty progression"}>{ed.readonly ? "" : ed.kind === "timeline" ? "Drag photos, sketches, compositions and shots here from the Files panel, or draw." : "Drag photos, sketches and compositions here, or draw."}</EmptyState></div>}
      </div>
      <StencilPicker draw={draw} />
    </div>
  );
}

/** The drawing tools, for a slim panel. */
export function StageTools({ ed }: { ed: Editor }) {
  const { draw } = ed, [move, scale, ...rest] = draw.tools.map((t) => ({ ...t, kbd: keyFor("tracks", t.id as "select") }));
  return <div {...(draw.readonly ? { inert: true, className: "dr-readonly" } : {})}><ToolRail value={draw.tool} onChange={(x) => { ed.clock.pause(); draw.setTool(x); }} tools={[move, scale, { separator: true }, ...rest]} /></div>;
}
/** For the window's toolbar: undo and redo, how the stage is seen, and what the tool in hand draws with. */
export function StageBar({ ed }: { ed: Editor }) {
  const { doc, readonly, view } = ed;
  return <>
    <Button size="sm" variant="quiet" icon="undo" label={tip("Undo", "tracks", "undo")} disabled={readonly || !doc.undo.can} onClick={doc.undo.run} />
    <Button size="sm" variant="quiet" icon="redo" label={tip("Redo", "tracks", "redo")} disabled={readonly || !doc.redo.can} onClick={doc.redo.run} />
    <ZoomButtons view={view} labels={{ out: "Zoom the stage out", fit: "Fit the stage", in: "Zoom the stage in" }} />
    <DrawOptions draw={ed.draw} />
  </>;
}
