// Tagging in the text (docs/features/script.md, "Tagging"): the buttons over selected words, and the card of one tag, which
// says what it stands for and changes it. Both lie over the page and leave the text's selection alone.
import { useEffect, useRef, useState } from "preact/hooks";
import { Button, Checkbox, Combobox, cx, Icon, Select, useView } from "@openclapper/design";
import { BREAKDOWN_LABELS, changeTags, ELEMENT_TYPES, nameKey, sameTags, tagAll, tagText, untagged, type ElementType, type ScriptElement } from "@openclapper/model";
import { count } from "../count";
import { kindOf } from "../fileKinds";
import { showInFiles } from "../fileOps";
import { labelOf, ownNameOf } from "../props";
import { tip } from "../shortcuts";
import type { Links } from "./links";
import "./tags.css";

const KEYS: Record<ElementType, Parameters<typeof tip<"script">>[2]> = { character: "tagCharacter", extra: "tagExtra", prop: "tagProp", vehicle: "tagVehicle", costume: "tagCostume", makeup: "tagMakeup", animal: "tagAnimal", sound: "tagSound", effect: "tagEffect", dressing: "tagDressing" };
/** The key that tags as a category. */
export const tagTip = (t: ElementType) => tip(BREAKDOWN_LABELS[t][0], "script", KEYS[t]);

/** The categories, over the selected words. */
export function TagBar({ x, y, onTag }: { x: number; y: number; onTag: (as: ElementType) => void }) {
  const keys = (e: KeyboardEvent) => {
    const all = [...(e.currentTarget as HTMLElement).querySelectorAll("button")], i = all.indexOf(e.target as HTMLButtonElement), d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (d && i >= 0) { e.preventDefault(); all[(i + d + all.length) % all.length].focus(); }
  };
  return (
    <div className="sc-tagbar" role="toolbar" aria-label="Tag as" style={{ left: x, top: y }} onMouseDown={(e) => e.preventDefault()} onKeyDown={keys}>
      {ELEMENT_TYPES.map((t) => <button key={t} type="button" className={cx("sc-tagbar__b", `sc-cat--${t}`)} title={tagTip(t)} aria-label={`Tag as ${BREAKDOWN_LABELS[t][0].toLowerCase()}`} onClick={() => onTag(t)}><Icon name={kindOf(t).glyph} /></button>)}
    </div>
  );
}

/** What is offered for a character the action names without a tag: to tag this place, or every one of the name. */
export function MentionCard({ x, y, words, all, onTag, onClose }: { x: number; y: number; words: string; /** How many places name the same one. */ all: number; onTag: (all: boolean) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  usePressOutside(box, onClose);
  return (
    <div ref={box} className="sc-tagcard sc-cat--character" role="dialog" aria-label={`“${words}” is a character`} style={{ left: x, top: y }} onKeyDown={(ev) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); onClose(); } }}>
      <header><Icon name={kindOf("character").glyph} /><strong>{words}</strong><Button size="sm" variant="quiet" icon="close" label="Close" onClick={onClose} /></header>
      <p>A character, not tagged here</p>
      <footer><Button size="sm" variant="primary" icon="tag" onClick={() => onTag(false)}>Tag it</Button>{all > 1 && <Button size="sm" icon="tag" onClick={() => onTag(true)}>Tag all {all} places</Button>}</footer>
    </div>
  );
}
/** Calls back on a press anywhere but in the box or in what floats from it. */
function usePressOutside(box: { current: HTMLDivElement | null }, onClose: () => void) {
  const view = useView();
  useEffect(() => {
    const doc = view.document, press = (ev: PointerEvent) => { const el = ev.target as Element; if (!box.current?.contains(el) && !el.closest(".oc-floating")) onClose(); };
    doc.addEventListener("pointerdown", press, true);
    return () => doc.removeEventListener("pointerdown", press, true);
  }, [view]);
}

/** Which tag a card is about, and where it stands on the page. */
export interface OpenTag { id: string; from: number; x: number; y: number; /** Opened by tagging: only what is left to do. */ fresh?: boolean }
export function TagCard({ at, els, links, editing, onChange, onClose }: { at: OpenTag; els: readonly ScriptElement[]; links: Links; editing: boolean; onChange: (els: ScriptElement[], left: { from: number } | null) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null), [all, setAll] = useState(true);
  const i = els.findIndex((e) => e.id === at.id), e = els[i], t = e?.tags?.find((x) => x.from === at.from);
  useEffect(() => { if (!t) onClose(); }, [!t]);
  usePressOutside(box, onClose);
  if (!t) return <div ref={box} />;
  const words = tagText(e, t), same = sameTags(els, t.as, words), others = untagged(els, words).length, scope = all ? same : [{ i, from: t.from }];
  const type = BREAKDOWN_LABELS[t.as][0].toLowerCase(), file = links.fileOf(t.as, words, t.file), ofType = links.files.filter((f) => f.type === t.as);
  const byName = file ? null : ofType.find((f) => [f.name, labelOf(f)].some((n) => nameKey(t.as, n) === nameKey(t.as, words)));
  const change = (c: Parameters<typeof changeTags>[2]) => onChange(changeTags(els, scope, c), c ? { from: t.from } : null);
  return (
    <div ref={box} className={cx("sc-tagcard", `sc-cat--${t.as}`)} role="dialog" aria-label={`Tag “${words}”`} style={{ left: at.x, top: at.y }}
      onKeyDown={(ev) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); onClose(); } }}>
      <header><Icon name={kindOf(t.as).glyph} /><strong>{words}</strong>{!editing && <small>{BREAKDOWN_LABELS[t.as][0]}</small>}<Button size="sm" variant="quiet" icon="close" label="Close" onClick={onClose} /></header>
      {editing && others > 0 && <Button size="sm" variant="primary" icon="tag" onClick={() => onChange(tagAll(els, words, t.as, t.file), at.fresh ? null : { from: t.from })}>Tag {count(others, "more place")}</Button>}
      {editing && <label className="sc-tagcard__row"><span>Category</span><Select size="sm" aria-label="Category" value={t.as} onChange={(as) => change({ as: as as ElementType })} options={ELEMENT_TYPES.map((x) => ({ value: x, label: BREAKDOWN_LABELS[x][0] }))} /></label>}
      {editing && ofType.length > 0 && <label className="sc-tagcard__row"><span>File</span><Combobox size="sm" placeholder="By its words" value={t.file && links.map.has(t.file) ? t.file : undefined} onChange={(v) => change({ file: v || null })} options={[...(t.file ? [{ value: "", label: "By its words" }] : []), ...ofType.map((f) => ({ value: f.id, label: labelOf(f), also: ownNameOf(f) ?? undefined }))]} /></label>}
      <p>{file ? <>{t.file ? "Linked to" : "Stands for"} “{labelOf(file)}”</> : byName ? <>The next breakdown links it to “{labelOf(byName)}”</> : <>The next breakdown makes a new {type} of it</>}</p>
      {editing && same.length > 1 && <Checkbox checked={all} onChange={setAll}>Change all {same.length} places tagged with these words</Checkbox>}
      <footer>
        {file && <Button size="sm" icon="folder-open" onClick={() => showInFiles(file, links.map)}>Show in Files</Button>}
        {editing && <Button size="sm" icon="trash" onClick={() => change(null)}>Remove the tag</Button>}
      </footer>
    </div>
  );
}
