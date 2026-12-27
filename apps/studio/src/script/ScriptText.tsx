// A script on its page: the title page, the text (surface.ts) and what is offered at the caret. Editable, or to read.
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { cx } from "@openclapper/design";
import {
  copy, cutOut, enter, enterSame, isBlank, isCaret, joinAt, landing, offerAt, plainText, readFountain, replace, scriptError, scriptRefs, spliceText, tab, take, type as typeText,
  type Edited, type Offer, type ScriptBody, type ScriptElement, type Span, type TitlePage,
} from "@openclapper/model";
import type { ScriptDoc } from "./doc";
import { ScriptSurface, type SurfaceEvents } from "./surface";
import "./script.css";

/** Copied elements on the clipboard, beside their plain text. */
const CLIP = "application/x-openclapper-script";
interface Clip { script: string; elements: ScriptElement[]; /** A part of one paragraph. */ inline: boolean }
function readClip(data: DataTransfer): Clip | null {
  try {
    const c = JSON.parse(data.getData(CLIP)) as Clip;
    return scriptError({ elements: c.elements }, scriptRefs(c)) === null ? c : null;
  } catch { return null; }
}

function Title({ title, onEdit }: { title: TitlePage; onEdit?: () => void }) {
  return (
    <header className="sc-title" onDblClick={onEdit}>
      {title.title && <h1>{title.title}</h1>}
      {title.credit && <p>{title.credit}</p>}
      {title.author && <p>{title.author}</p>}
      {title.source && <p>{title.source}</p>}
      {(title.draft || title.contact) && <div>{title.draft && <p>{title.draft}</p>}{title.contact && <p>{title.contact}</p>}</div>}
    </header>
  );
}

/** A script to read: what a checkpoint holds. */
export function ReadText({ body, surface }: { body: ScriptBody; surface: { current: ScriptSurface | null } }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const nothing = () => {}, s = new ScriptSurface(box.current!, { onType: nothing, onDelete: nothing, onEnter: nothing, onComposed: nothing, onCompose: nothing, onHistory: nothing, onKey: () => false, onSelect: nothing,
      onClipboard: (e, what, sel) => { if (what === "copy") e.clipboardData?.setData("text/plain", plainText(copy(body.elements, sel))); } });
    s.show(body.elements); surface.current = s;
    return () => { s.destroy(); if (surface.current === s) surface.current = null; };
  }, [body]);
  return <Page title={body.title}><div ref={box} className="sc-text" tabIndex={0} role="document" aria-label="The checkpoint’s text" /></Page>;
}
const Page = ({ title, onTitle, children }: { title?: TitlePage; onTitle?: () => void; children: preact.ComponentChildren }) => (
  <div className="sc-pane"><div className="sc-page">{title && Object.keys(title).length > 0 && <Title title={title} onEdit={onTitle} />}{children}</div></div>
);

export function ScriptText({ id, doc, editing, onTitle, onCaret }: {
  /** The script's file. */
  id: string; doc: ScriptDoc; editing: boolean; onTitle: () => void;
  /** The caret or the selection moved, or what is under it changed. */
  onCaret: (sel: Span | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null), can = useRef(editing);
  can.current = editing;
  const [offer, setOfferState] = useState<{ at: Offer; i: number; pick: number; x: number; y: number } | null>(null), open = useRef(offer);
  const setOffer = (o: typeof offer) => { open.current = o; setOfferState(o); };
  /** The element whose offers were closed with Esc. */
  const shut = useRef<string | null>(null);
  const els = () => doc.now.current.body.elements;

  const offers = (sel: Span | null) => {
    const s = doc.surface.current, e = sel && els()[sel.from.i];
    if (!sel || !e || !s || !can.current || !isCaret(sel) || s.isComposing) { if (open.current) setOffer(null); return; }
    if (shut.current !== e.id) shut.current = null;
    const at = shut.current ? null : offerAt(els(), sel.from);
    if (!at) { if (open.current) setOffer(null); return; }
    const r = s.rectOf({ i: sel.from.i, at: at.from }), page = box.current!.getBoundingClientRect();
    setOffer({ at, i: sel.from.i, pick: at.typed ? 0 : -1, x: r.left - page.left, y: r.bottom - page.top + 4 });
  };
  const did = (d: Edited, how = "") => { doc.apply(d, how); offers(d.sel); onCaret(d.sel); };
  const choose = (item: string, goOn: boolean) => {
    const o = open.current!, d = take(els(), o.i, o.at, item);
    did(goOn && o.at.goesOn ? enter(d.elements, d.sel) : d);
  };

  const events: SurfaceEvents = {
    onType: (text, sel) => did(typeText(els(), sel, text), text === " " ? "" : "type"),
    onDelete: (sel, at) => {
      const e = els()[sel.from.i];
      if (at && (isCaret(sel) || (e.type === "parenthetical" && isBlank(e)))) { const d = joinAt(els(), isCaret(sel) ? sel.from : { i: sel.from.i, at: 0 }, at.edge); if (d) did(d); return; }
      did(replace(els(), sel), isCaret(sel) || sel.from.i !== sel.to.i || sel.to.at - sel.from.at > 1 ? "" : "delete");
    },
    onEnter: (sel, same) => did(same ? enterSame(els(), sel) : enter(els(), sel)),
    onCompose: (sel) => did(replace(els(), sel)),
    onComposed: (i, text, at) => {
      const e = els()[i];
      let a = 0, z = 0;
      while (a < e.text.length && a < text.length && e.text[a] === text[a]) a++;
      while (z < e.text.length - a && z < text.length - a && e.text[e.text.length - 1 - z] === text[text.length - 1 - z]) z++;
      const to = [...els()];
      to[i] = spliceText(e, a, e.text.length - z, text.slice(a, text.length - z));
      did({ elements: to, sel: { from: { i, at }, to: { i, at } } }, "type");
    },
    onHistory: (dir) => { doc[dir].run(); after(); },
    onKey: (e, sel) => {
      const o = open.current, mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey && /^[zy]$/i.test(e.key)) { doc[e.shiftKey || e.key.toLowerCase() === "y" ? "redo" : "undo"].run(); after(); return true; }
      if (mod || e.altKey) return false;
      if (o && (e.key === "ArrowDown" || e.key === "ArrowUp")) { const n = o.at.items.length; setOffer({ ...o, pick: e.key === "ArrowDown" ? (o.pick + 1) % n : (Math.max(o.pick, 0) - 1 + n) % n }); return true; }
      if (o && e.key === "Escape") { shut.current = els()[o.i].id; setOffer(null); e.stopPropagation(); return true; }
      if (o && o.pick >= 0 && !e.shiftKey && (e.key === "Enter" || e.key === "Tab")) { choose(o.at.items[o.pick], e.key === "Enter"); return true; }
      if (e.key === "Tab") { did(tab(els(), sel, e.shiftKey)); return true; }
      return false;
    },
    onSelect: (sel) => { if (sel) doc.now.current.sel = sel; offers(sel); onCaret(sel); },
    onClipboard: (e, what, sel) => {
      const data = e.clipboardData!;
      if (what === "paste") {
        const c = readClip(data);
        if (c) {
          const base = isCaret(sel) ? { elements: els() as ScriptElement[], sel } : replace(els(), sel);
          did(replace(base.elements, base.sel, landing(c.elements, base.elements, c.script === id), c.inline));
          return;
        }
        const text = data.getData("text/plain");
        if (!text) return;
        if (!/[\r\n]/.test(text.trim())) { did(typeText(els(), sel, text.replace(/[\r\n]+/g, "").replace(/\t/g, " "))); return; }
        const { elements } = readFountain(text, { pasted: true });
        if (elements.length) did(replace(els(), sel, elements));
        return;
      }
      const elements = copy(els(), sel), inline = sel.from.i === sel.to.i && !(sel.from.at === 0 && sel.to.at === els()[sel.from.i].text.length);
      data.setData("text/plain", plainText(elements));
      data.setData(CLIP, JSON.stringify({ script: id, elements, inline } satisfies Clip));
      if (what === "cut") did(cutOut(els(), sel));
    },
  };
  /** After a step back or forth: the caret is where it was then. */
  const after = () => { const s = doc.now.current.sel; offers(s); onCaret(s); };

  useLayoutEffect(() => {
    const s = new ScriptSurface(box.current!, events);
    s.show(els()); doc.surface.current = s;
    return () => { s.destroy(); if (doc.surface.current === s) doc.surface.current = null; };
  }, []);
  if (doc.surface.current) doc.surface.current.events = events;
  // A new script is written in at once.
  useEffect(() => { if (editing && els().length === 1 && !els()[0].text) doc.surface.current?.select(doc.now.current.sel); if (!editing) setOffer(null); }, [editing]);

  return (
    <Page title={doc.body.title} onTitle={editing ? onTitle : undefined}>
      <div className="sc-write">
        <div ref={box} className={cx("sc-text", !editing && "is-read")} contentEditable={editing} spellcheck={true} tabIndex={0} role="textbox" aria-multiline="true" aria-label="Script" aria-readonly={!editing} aria-controls={offer ? `offers-${id}` : undefined}
          aria-activedescendant={offer && offer.pick >= 0 ? `offers-${id}-${offer.pick}` : undefined} onBlur={() => setOffer(null)} />
        {offer && (
          <ul id={`offers-${id}`} className="sc-offers" role="listbox" style={{ left: offer.x, top: offer.y }}>
            {offer.at.items.map((x, i) => (
              <li key={x} id={`offers-${id}-${i}`} role="option" aria-selected={i === offer.pick} className={cx(i === offer.pick && "is-hi")} onMouseDown={(e) => { e.preventDefault(); choose(x, false); }}>{x.trim().replace(/\s+[-–]$/, "")}</li>
            ))}
          </ul>
        )}
      </div>
    </Page>
  );
}
