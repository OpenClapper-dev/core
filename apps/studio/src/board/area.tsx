// An area of a board (#590, docs/features/board.md, "Areas"): what it is called, in which colour, and how it looks. Read
// from the files whenever it is drawn, like a placed file; the board's picture (render.ts) draws the same thing.
import { colorCss, cx, Icon, type IconName } from "@openclapper/design";
import type { Obj } from "@openclapper/draw";
import type { ComponentChildren } from "preact";
import { AREA, areaOwner, areaProblem, isContentFolder, placesIn, type AreaLink, type AreaObject, type AreaState, type Colour } from "@openclapper/model";
import type { FileRec } from "../api";
import { fileSlate } from "../fileKinds";
import { contentName } from "../fileOps";
import { labelOf } from "../props";
import type { Placing } from "./placed";

export interface AreaLook {
  /** The file it stands for, while it is there. */
  file?: FileRec;
  label: string; glyph: IconName;
  /** What a file dropped into it gets: "Content", a property. */
  does?: string;
  /** Its colour: a file's own (by the number of the icon colours), a value's or one's own. */
  color: { app: number } | { cat: Colour };
  /** What is wrong with it, in a few words: it is only a section then. */
  problem?: string;
}

const places = new WeakMap<readonly AreaObject[], ReturnType<typeof placesIn>>();
/** Whether the area of a content folder lies in one of the same content, whose title says whose it is. */
function amongItsOwn(o: AreaObject, objects: readonly AreaObject[], files: ReadonlyMap<string, FileRec>): boolean {
  let p = places.get(objects);
  if (!p) places.set(objects, p = placesIn(objects));
  const owner = o.link && areaOwner(o.link, files)?.id;
  return p.areasOf(o).some((a) => !!a.link && areaOwner(a.link, files)?.id === owner);
}
/** `objects`: everything on the board, since a content folder's title names its file only where no area around it does. */
export function areaLook(o: Obj | (AreaObject & Pick<Obj, "name" | "stroke">), { map, bin, defs }: Placing, objects: readonly AreaObject[]): AreaLook {
  const l = o.link, own: AreaLook = { label: o.name || "Area", glyph: "window", color: { cat: o.stroke } };
  if (!l) return own;
  const wrong = areaProblem(l, { files: map, defs }), was = "file" in l && l.file ? map.get(l.file) ?? bin.get(l.file) : undefined, d = "property" in l ? defs.find((x) => x.id === l.property) : undefined;
  const folder = isContentFolder(was), what = folder || (!was && l.kind === "content") ? "folder" : "file";
  if (wrong === "file") return { ...own, label: was ? labelOf(was) : own.label, problem: folder && map.has(was!.id) ? "Its file is gone" : was ? `Its ${what} is in the recycle bin` : `Its ${folder ? "folder" : "file"} is gone` };
  if (wrong) return { ...own, label: was ? labelOf(was) : d?.name ?? own.label, problem: wrong === "value" ? "Its value is gone" : d ? `“${d.name}” cannot be set here any more` : "Its property is gone" };
  if (l.kind === "value") {
    const option = d!.def.options?.find((x) => x.id === l.value);
    // Yes and no say nothing without what they answer; the answer first, where there is no room for both.
    if (!option) return { label: `${l.value ? "Yes" : "No"} · ${d!.name}`, glyph: "tag", color: { cat: 0 } };
    return { label: option.label, glyph: "tag", does: d!.name, color: { cat: option.color ?? 0 } };
  }
  const { glyph, color } = fileSlate(was!);
  if (folder) return { file: was, label: amongItsOwn(o, objects, map) ? was!.name : contentName(was!, map), glyph, does: "Folder", color: { app: color } };
  return { file: was, label: labelOf(was!), glyph, does: l.kind === "content" ? "Content" : d!.name, color: { app: color } };
}

/** The letters of a title are no smaller than this on the screen, until they are three times as large on the board as they are at rest. */
const LEAST_LETTERS = 11, MOST_GROWN = 3;
/** How an area's bar is drawn at a zoom, and what fits into it beside the title, which goes first. `w`: the area's width in px of the board. */
export function barOf(w: number, zoom: number): { grown: number; does: boolean; words: boolean } {
  const grown = Math.min(MOST_GROWN, Math.max(1, LEAST_LETTERS / (AREA.letters * zoom))), letters = w / (AREA.letters * grown);
  return { grown, does: letters >= 20, words: letters >= 26 };
}

/** An area in its box: a bar with its title, a frame and a ground in its colour. The bar is what it is taken by (`dr-grab`). */
export function AreaView({ look, state, bar, unlinked, onPlace, lit, naming, hint }: {
  look: AreaLook; state?: AreaState; bar: ReturnType<typeof barOf>;
  /** What is dragged would go into it. */
  lit?: boolean;
  /** The field its folder is named in, in place of the title. */
  naming?: ComponentChildren;
  /** What an empty one is for. */
  hint?: string;
  /** It stands for a file, lies in an area itself, and the file is not linked to that one. */
  unlinked?: string;
  /** Lists the files that are linked but not on the board; absent: they are only counted. */
  onPlace?: (e: MouseEvent) => void;
}) {
  const more = state?.notPlaced.length ?? 0;
  return (<>
    <span className="bd-area__hold dr-grab" style={{ "--bar": `${AREA.bar}px` }} />
    <span className={cx("bd-area", unlinked && "is-unlinked", lit && "is-lit")} style={{ "--c": "app" in look.color ? `var(--app-${look.color.app})` : colorCss(look.color.cat), "--bar": `${AREA.bar}px`, "--letters": `${AREA.letters}px`, "--edge": `${AREA.edge}px`, "--grown": bar.grown }}>
      <span className="bd-area__bar dr-grab" title={unlinked}>
        <Icon name={look.glyph} size={AREA.letters * 1.2} />{naming ?? <strong>{look.label}</strong>}{look.does && bar.does && !naming && <small>{look.does}</small>}
        {look.problem && <span className="bd-area__wrong"><Icon name="warning" size={AREA.letters} />{look.problem}</span>}
        {more > 0 && (onPlace ? <button type="button" className="bd-area__more" onPointerDown={(e) => e.stopPropagation()} onDblClick={(e) => e.stopPropagation()} onClick={onPlace} aria-label={`+${more} not placed`}>+{more}{bar.words && " not placed"}</button> : <span className="bd-area__more">+{more}{bar.words && " not placed"}</span>)}
      </span>
      {hint && <span className="bd-area__hint">{hint}</span>}
    </span>
  </>);
}

/** How a file stands to an area's link, in words: "Not in the content of “Shot 012”", "Set is “The quay”". */
export function linkText(l: AreaLink, { map, defs }: Placing, is: boolean): string {
  const f = "file" in l && l.file ? map.get(l.file) : undefined, d = "property" in l ? defs.find((x) => x.id === l.property) : undefined;
  if (l.kind === "content") return `${is ? "In" : "Not in"} ${isContentFolder(f) ? `“${contentName(f!, map)}”` : `the content of “${f ? labelOf(f) : "a missing file"}”`}`;
  const value = l.kind === "file" ? (f ? labelOf(f) : "a missing file") : typeof l.value === "boolean" ? (l.value ? "Yes" : "No") : d?.def.options?.find((o) => o.id === l.value)?.label ?? "a missing value";
  return `${d?.name ?? "A property"} is ${is ? "" : "not "}“${value}”`;
}
