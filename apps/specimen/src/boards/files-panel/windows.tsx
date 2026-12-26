// The windows of the board that dock the Files panel (#574, #568): a Shot window and a Timeline window, drawn on the
// real `AppFrame` and `Dock` with a stage, a content strip and a lane that take what is dragged out of the panel.
// Their own insides (the stage, the progression, the properties) are stand-ins: the board is about the panel.
import { useState } from "preact/hooks";
import {
  AppFrame, AppIcon, Badge, Button, PropertyList, PropertyRow, PropertySection, Segmented,
  cx, dockCollapse, dockShow, dockShown, insertAt, useDropTargets, type DockLayout, type DockPanel, type Dragged,
} from "@openclapper/design";
import { FILES, FOLDERS, LOOK, PLACE, SET, SHOTS, count, labelOf, pic, slateOf } from "./data";
import { PANEL_FILES, useFilesPanel, type PanelOpts } from "./panel";

export interface WinOpts extends PanelOpts {
  target?: "shot" | "timeline";
  /** What the shot's content holds at the start. */
  content?: string[];
  /** A panel folded to its rail at the start. */
  folded?: ("files" | "props")[];
  /** A narrow window: only one of the two side panels is open at a time. */
  oneSide?: boolean;
  /** The Files panel's width. */
  filesW?: number;
}

type Line = { left: number; top: number; width: number; height: number };
const CONTENT = ["p-wide", "p-lamp", "v-board"];
const tilesOf = (el: Element) => [...el.querySelectorAll("[data-fp-item]")];

/** A window that gathers files: its Files panel at the left, what it gathers below the stage. */
export function Win(o: WinOpts) {
  const timeline = o.target === "timeline";
  const all = timeline ? [...FOLDERS, ...SHOTS, ...FILES] : [...FOLDERS, ...FILES];
  const byId = new Map(all.map((f) => [f.id, f]));
  const [content, setContent] = useState(o.content ?? CONTENT);
  // A lane takes a file as often as it is put there: its entries are counted, not looked up.
  const [clips, setClips] = useState<string[]>(timeline ? ["s-01", "p-wide", "s-03", "s-03"] : ["p-wide", "p-lamp"]);
  const [shown, setShown] = useState<string | null>(timeline ? "s-01" : (o.content ?? CONTENT)[0] ?? null);
  const [said, setSaid] = useState("");
  const [view, setView] = useState("mask");
  const fold = (id: "files" | "props") => !!o.folded?.includes(id);
  const start: DockLayout = {
    left: { tabs: ["files"], collapsed: fold("files") }, right: { tabs: ["props"], collapsed: fold("props") },
    bottom: timeline ? { tabs: ["lane"] } : { dir: "col", kids: [{ tabs: ["lane"] }, { tabs: ["content"] }], sizes: [0.42, 0.58] },
  };
  const [layout, put] = useState(start);
  // In a narrow window the side panel that was open folds when the other one opens.
  const setLayout = (l: DockLayout) => put(o.oneSide && dockShown(l, "files") && dockShown(l, "props") ? dockCollapse(l, dockShown(layout, "files") ? "files" : "props", true) : l);
  const [gap, setGap] = useState<Line | null>(null);
  const drops = useDropTargets();

  const addAt = (ids: string[], at: number) => {
    const fresh = ids.filter((id) => !content.includes(id));
    if (!fresh.length) return;
    setContent([...content.slice(0, at), ...fresh, ...content.slice(at)]);
    setShown(fresh[0]);
    setSaid(`${count(fresh.length, "item")} added to the content`);
  };
  const addClips = (ids: string[], at = clips.length) => { setClips([...clips.slice(0, at), ...ids, ...clips.slice(at)]); setShown(ids[0]); setSaid(`${count(ids.length, "clip")} added`); };
  const mine = (d: Dragged) => !!PANEL_FILES.in(d);
  const panel = useFilesPanel(o, timeline
    ? {
      files: all, offer: ["photo", "canvas", "collection", "shot"], offerText: "photos, canvases and shots only", chain: false, again: true, where: "the timeline",
      here: { label: "In this timeline", ids: clips, emptyTitle: "Nothing in this timeline yet", emptyText: "What you add to it is listed here." },
      used: (id) => clips.filter((c) => c === id).length, add: (ids) => addClips(ids), open: (f) => setSaid(`“${labelOf(f)}” opens in its own window`),
    }
    : {
      offer: ["photo", "canvas", "collection"], offerText: "photos and canvases only", chain: true, again: false, where: "the content",
      here: { label: "In this shot", ids: content, emptyTitle: "Nothing in this shot yet", emptyText: "What you add to its content is listed here." },
      used: (id) => (content.includes(id) ? 1 : 0), add: (ids) => addAt(ids, content.length), open: (f) => setSaid(`“${labelOf(f)}” opens in its own window`),
    });

  const item = (id: string, i: number, onRemove: () => void, what: string) => {
    const f = byId.get(id);
    if (!f) return null;
    return (
      <div key={`${id}:${i}`} data-fp-item role="button" tabIndex={0} className={cx("fp-item", shown === id && "is-current")} onClick={() => setShown(id)}>
        <span className="fp-item__art"><img src={pic(f.scene)} alt="" draggable={false} />{f.type !== "photo" && <span className="fp-item__type"><AppIcon {...slateOf(f)} size={20} /></span>}{!timeline && what === "content" && i === 0 && <span className="fp-item__thumb">Thumbnail</span>}</span>
        <span className="fp-item__name" title={labelOf(f)}>{labelOf(f)}</span>
        <span className="fp-item__meta">{what === "content" ? LOOK[f.type].label : "0:03"}</span>
        <Button size="sm" variant="quiet" icon="close" className="fp-item__x" label={`Remove ${labelOf(f)} from ${what === "content" ? "the content" : timeline ? "the timeline" : "the progression"}`} onClick={(e) => { e.stopPropagation(); onRemove(); }} />
      </div>
    );
  };
  const strip = (key: "content" | "lane", ids: string[], put: (ids: string[], at: number) => void, remove: (i: number) => void, empty: string) => (
    <div className={cx("fp-strip", key === "lane" && "fp-strip--lane", drops.over === key && "is-drop")}
      {...drops.target(key, {
        accepts: mine,
        onOver: (_d, e, el) => setGap(e ? insertAt(el, tilesOf(el), e, "x").line : null),
        onDrop: (d, e, el) => { put(PANEL_FILES.in(d)!, insertAt(el, tilesOf(el), e, "x").index); setGap(null); },
      })}>
      {ids.length ? ids.map((id, i) => item(id, i, () => remove(i), key)) : <p className="fp-note">{empty}</p>}
    </div>
  );
  const openFiles = <Button size="sm" icon="plus" onClick={() => setLayout(dockShow(layout, "files"))}>Add files</Button>;
  const now = shown ? byId.get(shown) : null;
  const shot = SHOTS[0];

  const panels: DockPanel[] = [
    { id: "files", title: "Files", icon: "folder", actions: panel.actions, body: panel.body },
    {
      id: "props", title: "Properties", icon: "info", body: (
        <PropertyList>
          <PropertySection title={timeline ? "Timeline" : "Shot"}>
            <PropertyRow label="Name" value={timeline ? "Rough cut" : shot.name} />
            {!timeline && <PropertyRow label="Shown as" value={shot.label} />}
            {!timeline && <PropertyRow label="Set" value={SET} />}
            {!timeline && <PropertyRow label="Location" value={PLACE} />}
            {!timeline && <PropertyRow label="INT / EXT" value="EXT" />}
            <PropertyRow label={timeline ? "Length" : "Light"} value={timeline ? `0:${String(clips.length * 3).padStart(2, "0")}` : "Night"} />
          </PropertySection>
          {now && <PropertySection title={timeline ? "Clip" : "Item"}>
            <PropertyRow label="Name" value={labelOf(now)} overflow="truncate" />
            <PropertyRow label="Type" value={LOOK[now.type].label} />
            {now.taken && <PropertyRow label="Taken" value={now.taken} />}
          </PropertySection>}
        </PropertyList>
      ),
    },
    {
      id: "lane", title: timeline ? "Timeline" : "Progression", icon: timeline ? "timeline" : "slideshow",
      actions: <><span className="fp-count oc-num">{count(clips.length, timeline ? "clip" : "item")} · 0:{String(clips.length * 3).padStart(2, "0")}</span><span className="fp-grow" />{timeline && openFiles}</>,
      body: strip("lane", clips, addClips, (i) => setClips(clips.filter((_, j) => j !== i)), timeline ? "Nothing yet. Add photos, canvases or shots." : "Nothing yet. Add photos or canvases."),
    },
    ...(timeline ? [] : [{
      id: "content", title: "Content", icon: "files" as const,
      actions: <><span className="fp-count oc-num">{count(content.length, "item")}</span><span className="fp-grow" /><Button size="sm" variant="quiet" icon="brush">New canvas</Button>{openFiles}</>,
      body: strip("content", content, addAt, (i) => setContent(content.filter((_, j) => j !== i)), "Nothing yet. Add photos or canvases."),
    }]),
  ];

  return (
    <div className="fp-win">
      <AppFrame slate={{ kind: "file", glyph: timeline ? "timeline" : "slate", color: timeline ? 6 : 1 }} name={timeline ? "Rough cut" : shot.name} onRename={() => {}}
        lock={<Badge icon="edit">You are editing</Badge>}
        views={<Segmented label="Frame" value={view} onChange={setView} options={[{ value: "outline", label: "Outline" }, { value: "mask", label: "Mask" }, { value: "crop", label: "Crop" }]} />}
        menu={[{ id: "dup", label: "Duplicate", icon: "copy", run: () => {} }, { id: "bin", label: "Move to the recycle bin", icon: "trash", danger: true, run: () => {} }]}
        dock={{ panels, layout, onLayoutChange: setLayout, zoneSizes: { left: o.filesW ?? 540, right: 260, bottom: timeline ? 190 : 372 }, onReset: () => setLayout(start) }}
        status={<>{timeline ? `${count(clips.length, "clip")}` : `${content.length} in the content · Progression: ${count(clips.length, "item")}`}{said && <> · {said}</>}</>}>
        <div className={cx("fp-stage", drops.over === "stage" && "is-drop")}
          {...drops.target("stage", { accepts: mine, onDrop: (d) => (timeline ? addClips(PANEL_FILES.in(d)!) : addAt(PANEL_FILES.in(d)!, content.length)) })}>
          {now ? <div className={cx("fp-stage__pic", `fp-stage__pic--${view}`)}><img src={pic(now.scene)} alt={labelOf(now)} draggable={false} /><i /></div> : <p className="fp-note">Nothing to show yet.</p>}
        </div>
      </AppFrame>
      {gap && <div className="oc-drop-line" style={gap} />}
    </div>
  );
}

/** A frame's component for a window with these options. */
export const win = (o: WinOpts = {}) => () => <Win {...o} />;
