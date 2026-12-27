// The drawing module (docs/design.md, "Drawing surfaces"): a surface with nothing of its own, so this is what every one has.
import { useRef, useState } from "preact/hooks";
import { Button, ContextMenu, GLYPHS, glyphPaths, PropertyList, ToolRail } from "@openclapper/design";
import { DrawInspector, DrawLayers, DrawObjects, DrawOptions, DrawOverlay, emptyGroup, History, SnapButton, StencilPicker, toStore, useDraw, useDrawView, ZoomButtons, type DrawHint, type DrawMenuEntry, type Obj } from "@openclapper/draw";
import type { CanvasObject } from "@openclapper/model";
import { L, Pair } from "../../kit";

const PAPER = { w: 1600, h: 900 };
const obj = (o: Pick<Obj, "id" | "kind" | "name" | "x" | "y" | "w" | "h"> & Partial<Obj>): CanvasObject => toStore({ stroke: 1, width: 3, opacity: 1, visible: true, locked: false, ...o });
const START: CanvasObject[] = [
  obj({ id: "wall", kind: "line", name: "Wall", x: 0.08, y: 0.14, w: 0.84, h: 0.001, pts: [[0, 0], [1, 0]], stroke: 0, width: 6 }),
  obj({ id: "table", kind: "rect", name: "Table", x: 0.4, y: 0.42, w: 0.2, h: 0.2, fill: "#f2dcb3", stroke: 2, group: "set" }),
  obj({ id: "seat", kind: "ellipse", name: "Seat", x: 0.46, y: 0.68, w: 0.08, h: 0.14, stroke: 2, group: "set" }),
  { ...toStore(emptyGroup("set")), name: "Set" },
  obj({ id: "camera", kind: "stencil", name: "Stencil: video", icon: "video", ...glyphPaths(GLYPHS.video[1]), x: 0.12, y: 0.5, w: 0.09, h: 0.16, rot: 20, stroke: 5 }),
  obj({ id: "move", kind: "arrow", name: "Move", x: 0.22, y: 0.72, w: 0.16, h: 0.14, pts: [[0, 1], [1, 0]], stroke: 5 }),
  obj({ id: "text", kind: "text", name: "", text: "Window, blinds half down", x: 0.38, y: 0.02, w: 0.25, h: 0.12, size: 24, lines: ["Window, blinds half", "down"], fill: "#ffffff", stroke: 0, width: 0 }),
];
/** An app takes these from its shortcut table; the card has no keys. */
const HINTS: Record<DrawHint, string> = { noSnap: "Ctrl", turnSteps: "Shift", forward: "Ctrl + ↑", backward: "Ctrl + ↓", front: "Ctrl + Shift + ↑", back: "Ctrl + Shift + ↓", duplicate: "Ctrl + D", group: "Ctrl + G", ungroup: "Ctrl + Shift + G", remove: "Del" };

function Demo() {
  const [menu, setMenu] = useState<{ x: number; y: number; items: DrawMenuEntry[] } | null>(null);
  const [objects, setObjects] = useState(START), [sel, setSel] = useState<string[]>(["camera"]), [readonly, setReadonly] = useState(false);
  const now = useRef(objects), hist = useRef<History<CanvasObject[]> | null>(null);
  const history = (hist.current ??= new History<CanvasObject[]>());
  const show = (os: CanvasObject[] | undefined) => { if (os) { now.current = os; setObjects(os); } };
  const draw = useDraw({
    objects, onObjects: (os) => { history.record(now.current); show(os); }, steps: { begin: () => history.begin(), end: () => history.end(), cancel: () => show(history.cancel()) },
    paper: PAPER, readonly, selection: sel, onSelect: setSel, grid: 100, theme: "light", start: { stroke: 1 }, hint: (h) => HINTS[h], menu: (e, items) => setMenu({ x: e.clientX, y: e.clientY, items }),
  });
  const view = useDrawView({ abort: () => draw.abort() });
  const { tools } = draw;
  return (
    <div>
      <L>{readonly ? "someone else edits: shown, not changed" : "every tool, the selection, the layers, the inspector · Stencil: the picker, then a click places it · Scale: every handle in proportion, lines too · Alt + drag copies · a right click opens the menu · Esc takes a drag back"}</L>
      <div className="sw-bar">
        <Button size="sm" variant="quiet" icon="undo" label="Undo" disabled={readonly || !history.canUndo} onClick={() => show(history.undo(now.current))} /><Button size="sm" variant="quiet" icon="redo" label="Redo" disabled={readonly || !history.canRedo} onClick={() => show(history.redo(now.current))} />
        <SnapButton draw={draw} /><ZoomButtons view={view} labels={{ out: "Zoom out", fit: "Fit", in: "Zoom in" }} />
        <Button size="sm" variant="quiet" icon="eye" selected={readonly} onClick={() => setReadonly(!readonly)}>Watch</Button>
      </div>
      <div className="sw-bar"><DrawOptions draw={draw} /></div>
      <div className="sw-edit">
        <ToolRail tools={[...tools]} value={draw.tool} onChange={draw.setTool} inert={readonly} className={readonly ? "dr-readonly" : undefined} />
        <div className="sw-fit dr-view" ref={view.fit} {...view.props}>
          {/* The paper is white in both themes: what is drawn on it takes Sun's colours. */}
          <div className="sw-paper" data-theme="light" style={{ transform: `translate(${view.view.x}px, ${view.view.y}px) scale(${view.view.z})`, "--inv": 1 / view.view.z }}>
            <DrawObjects draw={draw} className="sw-surface" />
            <DrawOverlay draw={draw} zoom={view.view.z} />
          </div>
          <StencilPicker draw={draw} />
        </div>
      </div>
      <PropertyList inert={readonly} className={readonly ? "dr-readonly" : undefined}><DrawInspector draw={draw} /><DrawLayers draw={draw} /></PropertyList>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} onSelect={(id) => { setMenu(null); menu.items.forEach((i) => { if ("id" in i && i.id === id) i.run(); }); }} style={{ position: "fixed", left: menu.x, top: menu.y }} />}
    </div>
  );
}

export default function Drawing() { return <Pair Demo={Demo} />; }
