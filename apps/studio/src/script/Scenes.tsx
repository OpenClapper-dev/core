// The scene navigator: every scene from its heading. A click goes there, dragging one moves the scene with everything in it.
import { useEffect, useRef } from "preact/hooks";
import { cx, Icon, useSort, type IconName } from "@openclapper/design";
import { BREAKDOWN_LABELS, systemProperty, type Scene, type SceneMark } from "@openclapper/model";

const LABELS = new Map(["scene.side", "scene.time"].flatMap((k) => systemProperty(k)!.def.options!.map((o) => [o.id, o.label] as const)));
const MARKS: Record<SceneMark, [IconName, string]> = { same: ["check", "Broken down"], changed: ["edit", "Changed since it was broken down"], new: ["star", "No scene file: new since the last breakdown, or its file was deleted"] };
export function Scenes({ scenes, current, marks, onGo, onMove, onMenu }: { scenes: readonly Scene[]; current: string | null; /** Where each stands since the last breakdown; none before the first. */ marks?: ReadonlyMap<string, SceneMark>; onMenu?: (s: Scene, e: MouseEvent) => void; onGo: (s: Scene) => void; /** None: the script is read only. */ onMove?: (from: number, to: number) => void }) {
  const list = useRef<HTMLOListElement>(null), sort = useSort("y", (a, b) => onMove?.(a, b));
  // The current scene stays in sight while one writes.
  useEffect(() => { list.current?.querySelector(".is-current")?.scrollIntoView({ block: "nearest" }); }, [current]);
  const row = (s: Scene) => {
    const h = s.heading, mark = marks?.get(s.id), time = h.timeId ? LABELS.get(h.timeId) : h.time;
    return <><span className="sc-scene__no oc-num">{s.number}</span><span className="sc-scene__place">{h.place.toUpperCase() || (s.text ? s.text.toUpperCase() : "Empty heading")}</span><span className="sc-scene__when">{[h.side && LABELS.get(h.side), time].filter(Boolean).join(" · ")}</span>{mark && <span className="sc-scene__mark" title={MARKS[mark][1]}><Icon name={MARKS[mark][0]} size={12} label={MARKS[mark][1]} /></span>}</>;
  };
  if (!scenes.length) return <p className="st-note sc-none">A line that begins with INT. or EXT. starts a scene.</p>;
  return (
    <>
      <ol ref={list} className="sc-scenes" aria-label={BREAKDOWN_LABELS.scene[1]}>
        {scenes.map((s, i) => (
          <li key={s.id} data-sort tabIndex={0} role="button" aria-current={s.id === current ? "true" : undefined} className={cx("sc-scene", s.id === current && "is-current")} style={sort.style(i)} onContextMenu={onMenu && ((e) => onMenu(s, e))}
            onPointerDown={onMove && sort.start(i)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onGo(s); } else if (onMove) sort.keys(i)(e); }} onClick={() => onGo(s)}>{row(s)}</li>
        ))}
      </ol>
      {sort.ghost((i) => <div className="sc-scene is-current">{row(scenes[i])}</div>)}
    </>
  );
}
