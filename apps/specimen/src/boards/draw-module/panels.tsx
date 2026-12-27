// The two panels of the draw-module board's editor: Properties (X, Y, W, H with the chain, #575; a text's own
// fields, #571, #591, #588) and Layers (a text by its first line, the right-click menu, #583). Laid out as the canvas
// editor's inspector is today.
import { Button, Checkbox, ColorChooser, colorCss, cx, Icon, NumberInput, Popover, PropertyLine, PropertyList, PropertySection, TextArea, TextInput, type IconName } from "@openclapper/design";
import type { Colour } from "@openclapper/model";
import type { Box } from "./geom";
import { isLine, KIND_LABEL, StencilArt, type DObj, type Kind } from "./objects";
import { kidsOf, topsOf } from "./stack";
import { firstLine } from "./text";

export const KIND_ICON: Record<Kind, IconName> = { rect: "square", ellipse: "circle", picture: "image", stencil: "stencil", line: "line-tool", arrow: "arrow-up-right", pen: "pencil", text: "text", group: "group" };

/** What an object is called in Layers and in a guide: a text by its first line, anything else by its name. */
export const labelOf = (o: DObj) => (o.kind === "text" ? firstLine(o.text ?? "") || "Text" : o.name);

/** What the panels read and do; the editor owns the state. */
export interface PanelApi {
  objs: DObj[];
  ids: string[];
  /** The one selected object (a group counts), the same when it is not a group, and the box of what is selected. */
  one: DObj | null; single: DObj | null; box: Box | null;
  /** The chain, and whether it can be changed (not for a stencil). */
  lock: boolean; lockFixed: boolean; setLock: (on: boolean) => void;
  patch: (ids: string[], change: Partial<DObj>) => void;
  setBox: (change: Partial<Record<"x" | "y" | "w" | "h", number>>) => void;
  setRot: (deg: number) => void;
  setTextSize: (px: number) => void;
  pick: (id: string, add: boolean) => void;
  menu: (e: MouseEvent, id: string) => void;
  open: string[]; setOpen: (ids: string[]) => void;
  frozen: (o: DObj) => boolean; shown: (o: DObj) => boolean;
}

const r1 = (v: number) => Math.round(v * 10) / 10;
/** The fill a text starts with: black behind light letters, white behind anything else, so the text stays readable. */
const fillFor = (ink: Colour): string => {
  const m = typeof ink === "string" ? /^#(..)(..)(..)$/.exec(ink) : null;
  return m && 0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16) > 150 ? "#000000" : "#ffffff";
};

function ColourButton({ value, onChange, label }: { value: Colour; onChange: (c: Colour) => void; label: string }) {
  return (
    <Popover trigger={<button type="button" className="dm-swatch" style={{ background: colorCss(value) }} aria-label={`${label}: choose a colour`} />}>
      <ColorChooser value={value} onChange={onChange} onInput={onChange} label={label} />
    </Popover>
  );
}

export function Properties({ api }: { api: PanelApi }) {
  const { one, single, box, ids } = api;
  if (!box || !ids.length) return <PropertyList className="dm-props"><p className="dm-empty">Nothing is selected.</p></PropertyList>;
  const text = single?.kind === "text" ? single : null, line = !!single && isLine(single);
  const num = (k: "x" | "y" | "w" | "h", label: string, off = false) => (
    <label className="dm-field"><span>{label}</span><NumberInput className="dm-num" size="sm" unit="px" commitOnBlur disabled={off} min={k === "w" || k === "h" ? 1 : undefined} value={r1(box[k])} aria-label={{ x: "X", y: "Y", w: "Width", h: "Height" }[k]} onChange={(v) => api.setBox({ [k]: v })} /></label>
  );
  return (
    <PropertyList className="dm-props">
      <PropertySection title={single ? KIND_LABEL[single.kind] : one ? "Group" : `${ids.length} objects`}>
        {one && one.kind !== "text" && <PropertyLine label="Name"><TextInput size="sm" value={one.name} required onCommit={(name) => api.patch([one.id], { name })} aria-label="Name" /></PropertyLine>}
        {text && <PropertyLine><TextArea rows={3} value={text.text ?? ""} aria-label="Text" onCommit={(t) => api.patch([text.id], { text: t })} /></PropertyLine>}
      </PropertySection>
      <PropertySection title="Position and size">
        <div className="dm-xywh">
          {num("x", "X")}<span />{num("y", "Y")}
          {num("w", "W")}
          {line || text
            ? <span />
            : <Button size="sm" variant="quiet" icon="link" selected={api.lock} disabled={api.lockFixed} aria-pressed={api.lock} label={api.lockFixed ? "A stencil keeps its aspect ratio" : "Keep the aspect ratio"} onClick={() => api.setLock(!api.lock)} />}
          {num("h", "H", !!text)}
        </div>
        {single && <PropertyLine label="Rotation"><NumberInput className="dm-num" size="sm" unit="°" commitOnBlur value={Math.round(single.rot ?? 0)} aria-label="Rotation" onChange={(v) => api.setRot(v)} /></PropertyLine>}
      </PropertySection>
      {single && single.kind !== "picture" && (
        <PropertySection title="Look">
          {text && <PropertyLine label="Size"><NumberInput className="dm-num" size="sm" unit="px" commitOnBlur min={4} max={800} value={r1(text.size ?? 32)} aria-label="Text size" onChange={(v) => api.setTextSize(v)} /></PropertyLine>}
          <PropertyLine label="Colour"><ColourButton value={single.stroke} label={text ? "Text colour" : "Colour"} onChange={(c) => api.patch([single.id], { stroke: c })} /></PropertyLine>
          {(single.kind === "rect" || single.kind === "ellipse" || text) && (
            <PropertyLine label="Fill">
              <Checkbox checked={single.fill != null} aria-label="Filled" onChange={(c) => api.patch([single.id], { fill: c ? (text ? fillFor(text.stroke) : single.stroke) : null })} />
              {single.fill != null && <ColourButton value={single.fill} label="Fill colour" onChange={(c) => api.patch([single.id], { fill: c })} />}
            </PropertyLine>
          )}
          {(single.kind === "rect" || single.kind === "ellipse" || single.kind === "pen" || line) && <PropertyLine label="Line"><NumberInput className="dm-num" size="sm" unit="px" commitOnBlur min={0} max={200} value={r1(single.width)} aria-label="Line width" onChange={(v) => api.patch([single.id], { width: v })} /></PropertyLine>}
        </PropertySection>
      )}
    </PropertyList>
  );
}

export function Layers({ api }: { api: PanelApi }) {
  const { objs, ids, open } = api;
  const row = (o: DObj, depth = 0) => {
    const text = o.kind === "text", label = labelOf(o);
    return (
      <div key={o.id} data-layer={o.id} className={cx("dm-row", ids.includes(o.id) && "is-current", !api.shown(o) && "is-hidden")} style={{ paddingLeft: 6 + depth * 18 }}
        onClick={(e) => api.pick(o.id, e.shiftKey || e.metaKey || e.ctrlKey)} onContextMenu={(e) => api.menu(e, o.id)}>
        {o.kind === "group"
          ? <button type="button" className="dm-row__twist" aria-label={open.includes(o.id) ? "Collapse" : "Expand"} onClick={(e) => { e.stopPropagation(); api.setOpen(open.includes(o.id) ? open.filter((x) => x !== o.id) : [...open, o.id]); }}><Icon name={open.includes(o.id) ? "chevron-down" : "chevron-right"} size={12} /></button>
          : <span className="dm-row__twist" />}
        {o.kind === "stencil" && o.art ? <span className="dm-row__art"><StencilArt art={o.art} stroke={2} /></span> : <Icon name={KIND_ICON[o.kind]} />}
        <span className={cx("dm-row__name", text && !firstLine(o.text ?? "") && "is-blank")}>{label}{o.kind === "group" && <small> · {kidsOf(objs, o.id).length}</small>}</span>
        <Button size="sm" variant="quiet" icon={o.locked ? "lock" : "unlock"} selected={o.locked} label={o.locked ? "Unlock" : "Lock"} onClick={(e) => { e.stopPropagation(); api.patch([o.id], { locked: !o.locked }); }} />
        <Button size="sm" variant="quiet" icon={o.visible ? "eye" : "eye-off"} label={o.visible ? "Hide" : "Show"} onClick={(e) => { e.stopPropagation(); api.patch([o.id], { visible: !o.visible }); }} />
      </div>
    );
  };
  return (
    <div className="dm-layers">
      <div className="dm-layers__title">Layers</div>
      <div className="dm-stack">
        {[...topsOf(objs)].reverse().map((t) => <>{row(t)}{t.kind === "group" && open.includes(t.id) && [...kidsOf(objs, t.id)].reverse().map((k) => row(k, 1))}</>)}
      </div>
    </div>
  );
}
