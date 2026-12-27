// The module's two panels: the layer list and the inspector of what is selected.
import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { Button, Checkbox, cx, Icon, NumberInput, NumberSlider, PropertyLine, PropertySection, Select, TextArea, TextInput, useSort } from "@openclapper/design";
import { PENS, type PenType } from "@openclapper/model";
import { norm } from "./geom.ts";
import { hasFill, hasStroke, isOwn } from "./make.ts";
import { orderLabel } from "./menu.ts";
import { isLine } from "./size.ts";
import { kidsOf, topsOf } from "./stack.ts";
import { ObjectIcon } from "./ObjectView";
import { ColourButton } from "./Tools";
import { ICONS, labelOf } from "./tools.ts";
import type { Obj } from "./units.ts";
import type { Draw } from "./useDraw";

/** The stack, the top of it first: selecting, the order by dragging, groups that open, hiding and locking. `foot`: the surface's own row under it. */
export function DrawLayers({ draw, foot }: { draw: Draw; foot?: ComponentChildren }) {
  const { objs, ids, open } = draw;
  const order = topsOf(objs).reverse();
  const sort = useSort("y", (from, to) => draw.place(order[from].id, order.length - 1 - to));
  const row = (o: Obj, depth = 0) => (
    <div key={o.id} data-layer={o.id} className={cx("dr-row", ids.includes(o.id) && "is-current", !draw.shown(o) && "is-hidden")} style={{ paddingLeft: 6 + depth * 18 }}
      onClick={(e) => draw.select(e.shiftKey || e.metaKey || e.ctrlKey ? (ids.includes(o.id) ? ids.filter((x) => x !== o.id) : [...ids, o.id]) : [o.id], "layers")}
      onContextMenu={(e) => draw.menuOn(e, o)}>
      {o.kind === "group" ? <button type="button" data-nodrag className="dr-row__twist" aria-label={open.includes(o.id) ? "Collapse" : "Expand"} onClick={(e) => { e.stopPropagation(); draw.setOpen(open.includes(o.id) ? open.filter((x) => x !== o.id) : [...open, o.id]); }}><Icon name={open.includes(o.id) ? "chevron-down" : "chevron-right"} size={12} /></button> : <span className="dr-row__twist" />}
      {(isOwn(o.kind) && draw.own?.icon(o)) || <ObjectIcon o={o} />}
      <span className="dr-row__name">{draw.nameOf(o)}{o.kind === "group" && <small> · {kidsOf(objs, o.id).length}</small>}</span>
      <Button data-nodrag size="sm" variant="quiet" icon={o.locked ? "lock" : "unlock"} selected={o.locked} label={o.locked ? "Unlock" : "Lock"} onClick={(e) => { e.stopPropagation(); draw.patch([o.id], { locked: !o.locked }); }} />
      <Button data-nodrag size="sm" variant="quiet" icon={o.visible ? "eye" : "eye-off"} label={o.visible ? "Hide" : "Show"} onClick={(e) => { e.stopPropagation(); draw.patch([o.id], { visible: !o.visible }); }} />
    </div>
  );
  const block = (t: Obj) => <>{row(t)}{t.kind === "group" && open.includes(t.id) && kidsOf(objs, t.id).reverse().map((k) => row(k, 1))}</>;
  return (
    <PropertySection title={`Layers · ${objs.length}`} icon="layers">
      <div className="dr-bar">
        <Button size="sm" variant="quiet" icon="group" disabled={!draw.can("group")} onClick={() => draw.group()}>Group</Button>
        <Button size="sm" variant="quiet" disabled={!draw.can("ungroup")} onClick={() => draw.ungroup()}>Ungroup</Button>
        <span className="dr-grow" />
        {([["forward", "arrow-up"], ["backward", "arrow-down"]] as const).map(([how, icon]) => <Button key={how} size="sm" variant="quiet" icon={icon} label={`${orderLabel(how)} (${draw.hint(how)})`} disabled={!draw.can(how)} onClick={() => draw.order(how)} />)}
      </div>
      <div className="dr-stack">
        {order.map((t, i) => <div key={t.id} data-sort className="dr-block" style={sort.style(i)} onPointerDown={sort.start(i)}>{block(t)}</div>)}
        {sort.ghost((i) => <div className="dr-ghost">{block(order[i])}</div>)}
        {foot}
      </div>
      <p className="dr-note">Top of the list is in front.</p>
    </PropertySection>
  );
}

const SIDES = { x: "X", y: "Y", w: "Width", h: "Height" } as const;
/** The place and the size of what is selected, typed (#575), with the chain between the two sides. */
function PlaceAndSize({ draw }: { draw: Draw }) {
  const { frame, single, chain, unit, paper } = draw;
  if (!frame) return null;
  const field = (k: keyof typeof SIDES, off = false) => {
    const side = (k === "x" || k === "w" ? paper.w : paper.h) / unit.px, size = k === "w" || k === "h";
    return <label className="dr-field"><span>{SIDES[k][0]}</span><NumberInput size="sm" aria-label={`${SIDES[k]} (${unit.name})`} commitOnBlur disabled={off} value={draw.inUnit(frame[k])} min={size ? 1 / unit.px : -draw.reach * side} max={(size ? 2 : 1) * draw.reach * side} step={unit.px > 1 ? 0.5 : 1} onChange={(v) => draw.setBox(k, v)} /></label>;
  };
  // The letters of a text and the points of a line have no ratio to keep.
  const chained = !single || !(isLine(single) || single.kind === "text");
  const why = !chain.fixed ? "Keep the aspect ratio" : single ? `A ${single.kind === "file" ? "placed file" : "stencil"} keeps its aspect ratio` : "Something in it keeps its aspect ratio, so all of it does";
  return (
    <div className="dr-place">
      {field("x")}<span className="dr-place__unit">{unit.name}</span>{field("y")}
      {field("w", draw.flat[0])}
      {chained ? <Button size="sm" variant="quiet" icon="link" selected={chain.on} aria-pressed={chain.on} disabled={chain.fixed} label={why} onClick={() => draw.setChain(!chain.on)} /> : <span />}
      {field("h", draw.flat[1] || single?.kind === "text")}
    </div>
  );
}

/** A text's words. Emptied, the text goes when the field is left, also by selecting something else. */
function Words({ draw, o }: { draw: Draw; o: Obj }) {
  const now = useRef(draw);
  now.current = draw;
  useEffect(() => () => now.current.dropEmpty(o.id), []);
  return <PropertyLine><TextArea rows={2} className="dr-grow" aria-label="Text" maxLength={5000} value={o.text} onInput={(e) => draw.patch([o.id], { text: e.currentTarget.value })} onBlur={() => draw.dropEmpty(o.id)} /></PropertyLine>;
}

/**
 * What is selected, to change it: nothing when nothing is. `own`: lines for a kind only the surface has (a placed file, an area), which says itself what it is called.
 * `look`: only what the objects look like; their place, opacity and commands are the surface's (a clip has them over time).
 */
export function DrawInspector({ draw, own, look }: { draw: Draw; own?: (o: Obj) => ComponentChildren; look?: boolean }) {
  const { marks, one, ids, patch } = draw, first = marks[0];
  if (!first) return null;
  const lined = marks.some((m) => hasStroke(m.kind)), texts = marks.filter((m) => m.kind === "text"), filled = marks.find((m) => hasFill(m.kind));
  return (
    <PropertySection title={one ? labelOf(one) : `${marks.length} selected`} icon={one ? ICONS[one.kind] : "layers"}>
      {one && one.kind !== "text" && !isOwn(one.kind) && <PropertyLine><TextInput size="sm" className="dr-grow" aria-label="Name" value={one.name} maxLength={120} onInput={(e) => patch([one.id], { name: e.currentTarget.value })} /></PropertyLine>}
      {one?.kind === "text" && <Words key={one.id} draw={draw} o={one} />}
      {!look && <PlaceAndSize draw={draw} />}
      {texts.length > 0 && <PropertyLine label="Size"><NumberInput size="sm" className="dr-size" aria-label="Text size" commitOnBlur unit={draw.unit.name} value={draw.textSize(texts[0])} min={draw.unit.px > 1 ? 0.05 : 1} max={Math.round(draw.paper.w / draw.unit.px)} step={draw.unit.px > 1 ? 0.05 : 1} onChange={draw.setTextSize} /></PropertyLine>}
      {one?.kind === "stencil" && <PropertyLine label="Stencil"><ObjectIcon o={one} /><Button size="sm" selected={draw.picking === "change"} onClick={() => (draw.picking === "change" ? draw.closeStencils() : draw.openStencils("change"))}>Change</Button></PropertyLine>}
      {one && own?.(one)}
      {one?.kind === "pen" && <PropertyLine label="Pen"><Select size="sm" value={one.pen ?? "pen"} onChange={(v) => patch([one.id], { pen: v as PenType })} options={Object.entries(PENS).map(([k, v]) => ({ value: k, label: v.label }))} /></PropertyLine>}
      {marks.some((m) => m.kind !== "group" && !isOwn(m.kind)) && <PropertyLine label={lined ? "Stroke" : "Colour"}>
        <ColourButton value={first.stroke} label="Stroke colour" draw={draw} onChange={(c) => patch(ids, { stroke: c })} />
        {lined && <NumberSlider label="Stroke width" min={1} max={40} digits={1} value={first.width} onChange={(v) => patch(ids, { width: v })} />}
      </PropertyLine>}
      {filled && <PropertyLine label="Fill"><Checkbox checked={filled.fill != null} aria-label="Filled" onChange={draw.setFilled} />{filled.fill != null && <ColourButton value={filled.fill} label="Fill colour" draw={draw} onChange={(c) => patch(marks.filter((m) => hasFill(m.kind)).map((m) => m.id), { fill: c })} />}</PropertyLine>}
      {!look && marks.some((m) => m.kind !== "group") && <PropertyLine label="Opacity"><NumberSlider label="Opacity" min={0.1} max={1} step={0.01} factor={100} unit="%" value={first.opacity} onChange={(v) => patch(ids, { opacity: v })} /></PropertyLine>}
      {!look && one && one.kind !== "group" && one.kind !== "line" && one.kind !== "arrow" && <PropertyLine label="Rotation"><NumberInput size="sm" className="dr-px" aria-label="Rotation" value={Math.round(one.rot ?? 0)} unit="°" step={15} min={0} max={359} onChange={(v) => patch([one.id], { rot: norm(v) })} /></PropertyLine>}
      {!look && <div className="dr-bar"><Button size="sm" variant="quiet" icon="copy" disabled={!draw.can("duplicate")} onClick={() => draw.duplicate()}>Duplicate</Button><Button size="sm" variant="quiet" icon="trash" disabled={!draw.can("remove")} onClick={() => draw.remove()}>Delete</Button></div>}
    </PropertySection>
  );
}
