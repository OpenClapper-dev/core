// A script on its page: the title page, the text (surface.ts) and what is offered at the caret. Editable, or to read.
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { AppIcon, Button, cx, Icon, useView } from "@openclapper/design";
import {
  canTag, caret, setTag, tagAt, tagPlaces, tagSpan, tagText, untagged,
  copy, cutOut, enter, enterSame, isBlank, isCaret, joinAt, landing, offerAt, plainText, readFountain, replace, scriptError, scriptRefs, spliceText, tab, take, type as typeText,
  type Edited, type ElementType, type Offer, type ScriptBody, type ScriptElement, type Span, type TitlePage,
} from "@openclapper/model";
import { fileSlate, kindOf } from "../fileKinds";
import { openFile, showInFiles } from "../fileOps";
import { toast } from "../hosts";
import { labelOf } from "../props";
import type { ScriptDoc } from "./doc";
import { useAppView } from "../prefs";
import type { Links } from "./links";
import { mark, markTags, ScriptSurface, type SurfaceEvents } from "./surface";
import { MentionCard, TagBar, TagCard, type OpenTag } from "./Tags";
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

/** A script to read: what a checkpoint holds. `place`: a piece of it that is pointed out, and brought into sight. */
export function ReadText({ body, surface, place }: { body: ScriptBody; surface: { current: ScriptSurface | null }; place?: { i: number; from: number; to: number } | null }) {
  const box = useRef<HTMLDivElement>(null), view = useView();
  useLayoutEffect(() => {
    const nothing = () => {}, s = new ScriptSurface(box.current!, { onType: nothing, onDelete: nothing, onEnter: nothing, onComposed: nothing, onCompose: nothing, onHistory: nothing, onKey: () => false, onSelect: nothing,
      onClipboard: (e, what, sel) => { if (what === "copy") e.clipboardData?.setData("text/plain", plainText(copy(body.elements, sel))); } });
    s.show(body.elements); surface.current = s;
    const owner = {};
    markTags(view, owner, s, body.elements);
    return () => { markTags(view, owner, null, []); s.destroy(); if (surface.current === s) surface.current = null; };
  }, [body]);
  useLayoutEffect(() => { surface.current?.follow(); }, [view]);
  const owner = useRef({});
  useEffect(() => {
    const r = place && surface.current?.rangeOf(place.i, place.from, place.to);
    if (place) surface.current?.reveal({ i: place.i, at: place.from }, true);
    mark(view, owner.current, "sc-place", r ? [r] : []);
    return () => mark(view, owner.current, "sc-place", []);
  }, [place, body, view]);
  return <Page title={body.title}><div ref={box} className="sc-text" tabIndex={0} role="document" aria-label="The checkpoint’s text" /></Page>;
}
/** What the page looks like (#709), View › Paper: white always, or as the theme has it. For the text, a checkpoint and a review alike. */
export const usePaper = () => useAppView<string>("script", "paper", "white");
function Page({ title, onTitle, children }: { title?: TitlePage; onTitle?: () => void; children: preact.ComponentChildren }) {
  const [paper] = usePaper();
  // White is the light theme's page: tags, matches and cards on it take that theme's colours too.
  return <div className="sc-pane"><div className="sc-page" data-theme={paper === "white" ? "light" : undefined}>{title && Object.keys(title).length > 0 && <Title title={title} onEdit={onTitle} />}{children}</div></div>;
}

/** What the window's keys ask of the text. */
export interface TagKeys { tag: (as: ElementType) => void; open: () => void }

export function ScriptText({ id, doc, editing, links, current, keys, onTitle, onCaret }: {
  /** The script's file. */
  id: string; doc: ScriptDoc; editing: boolean; links: Links; keys: { current: TagKeys | null }; onTitle: () => void;
  /** The element with the caret. */
  current: string | null;
  /** The caret or the selection moved, or what is under it changed. */
  onCaret: (sel: Span | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null), can = useRef(editing), view = useView();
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
  const did = (d: Edited, how = "") => { doc.apply(d, how); offers(d.sel); onCaret(d.sel); setBar(null); setMention(null); if (how) setCard(null); };

  // ---------- Tags ----------
  const [bar, setBar] = useState<{ x: number; y: number } | null>(null), [card, setCard] = useState<OpenTag | null>(null), pressed = useRef(false), [mention, setMention] = useState<{ id: string; from: number; who: string; words: string; x: number; y: number } | null>(null);
  const page = () => box.current!.getBoundingClientRect();
  /** The buttons stand over words that can be tagged, once they are selected. */
  const bars = (sel: Span | null) => {
    const s = doc.surface.current, e = sel && els()[sel.from.i];
    if (!s || !sel || !e || !can.current || pressed.current || isCaret(sel) || sel.from.i !== sel.to.i || !canTag(e.type) || !tagSpan(e.text, sel.from.at, sel.to.at)) { setBar(null); return; }
    const r = s.rectOf(sel.from), p = page();
    setBar({ x: Math.max(0, Math.min(r.left - p.left, p.width - 300)), y: r.top - p.top - 38 });
  };
  const openTag = (i: number, from: number, to: number, fresh = false) => {
    const r = doc.surface.current?.rangeOf(i, from, to)?.getClientRects(), last = r?.[r.length - 1], p = page();
    if (last) setCard({ id: els()[i].id, from, x: Math.max(0, Math.min(last.left - p.left, p.width - 320)), y: last.bottom - p.top + 6, fresh });
  };
  /** The untagged character at a place of the text, as it is now. */
  const mentionAt = (i: number, at: number) => { const e = els()[i], m = e && links.mentions.find((x) => x.i === i && x.from <= at && at <= x.to); return m && doc.body.elements[i] === e ? m : null; };
  const openMention = (i: number, at: number): boolean => {
    const m = can.current ? mentionAt(i, at) : null, r = m && doc.surface.current?.rangeOf(i, m.from, m.to)?.getClientRects(), last = r?.[r.length - 1], p = page();
    if (!m || !last) return false;
    setMention({ id: els()[i].id, from: m.from, who: m.key, words: els()[i].text.slice(m.from, m.to), x: Math.max(0, Math.min(last.left - p.left, p.width - 320)), y: last.bottom - p.top + 6 });
    return true;
  };
  const tagMention = (all: boolean) => {
    const now = els(), at = links.mentions.filter((m) => m.key === mention!.who && doc.body.elements[m.i] === now[m.i] && (all || (now[m.i].id === mention!.id && m.from === mention!.from)));
    setMention(null);
    if (at.length) { doc.apply({ elements: tagPlaces(now, at, "character"), sel: doc.now.current.sel }, "", false); doc.settle(); }
  };
  keys.current = {
    tag: (as) => {
      const sel = doc.surface.current?.selection ?? doc.now.current.sel, e = els()[sel.from.i], span = e && canTag(e.type) && sel.from.i === sel.to.i ? tagSpan(e.text, sel.from.at, sel.to.at) : null;
      if (!span) { toast(e && canTag(e.type) ? "Select words within one paragraph to tag them" : "Words of action and dialogue can be tagged", { tone: "info" }); return; }
      const to = setTag(els(), sel.from.i, span, as);
      did({ elements: to, sel: caret(sel.from.i, span.to) });
      doc.settle();
      if (untagged(to, tagText(to[sel.from.i], span)).length) openTag(sel.from.i, span.from, span.to, true); else setCard(null);
    },
    open: () => {
      const sel = doc.surface.current?.selection ?? doc.now.current.sel;
      if (!isCaret(sel)) { box.current?.parentElement?.querySelector<HTMLElement>(".sc-tagbar button")?.focus(); return; }
      const t = tagAt(els(), sel.from);
      if (t) openTag(sel.from.i, t.from, t.to); else openMention(sel.from.i, sel.from.at);
    },
  };
  const owner = useRef({});
  useEffect(() => {
    markTags(view, owner.current, doc.surface.current, els());
    // Offered to who can tag; a character nobody can tag here is only read.
    mark(view, owner.current, "sc-mention", editing && doc.body.elements === els() ? links.mentions.flatMap((m) => doc.surface.current?.rangeOf(m.i, m.from, m.to) ?? []) : []);
  }, [doc.body.elements, links.mentions, editing, view]);
  useEffect(() => () => { markTags(view, owner.current, null, []); mark(view, owner.current, "sc-mention", []); }, [view]);
  const press = () => {
    pressed.current = true;
    setBar(null);
    box.current!.ownerDocument.addEventListener("pointerup", () => { pressed.current = false; const s = doc.surface.current; if (s) bars(s.selection); }, { once: true });
  };
  const click = (e: MouseEvent) => { const at = doc.surface.current?.tagUnder(e.clientX, e.clientY, e.target), sel = doc.surface.current?.selection, t = at && els()[at.i].tags?.[at.n]; if (t && (!sel || isCaret(sel))) openTag(at.i, t.from, t.to); else if (sel && isCaret(sel)) openMention(sel.from.i, sel.from.at); };
  const over = (e: PointerEvent) => { box.current!.classList.toggle("is-tag", !!els().length && !e.buttons && !!doc.surface.current?.tagUnder(e.clientX, e.clientY, e.target)); };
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
    onSelect: (sel) => { if (sel) doc.now.current.sel = sel; offers(sel); if (sel || !box.current?.parentElement?.contains(box.current.ownerDocument.activeElement)) bars(sel); onCaret(sel); },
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
  useLayoutEffect(() => { doc.surface.current?.follow(); }, [view]);
  if (doc.surface.current) doc.surface.current.events = events;
  // A new script is written in at once.
  useEffect(() => { if (editing && els().length === 1 && !els()[0].text) doc.surface.current?.select(doc.now.current.sel); if (!editing) setOffer(null); }, [editing]);

  return (
    <Page title={doc.body.title} onTitle={editing ? onTitle : undefined}>
      <div className="sc-write">
        <div ref={box} className={cx("sc-text", !editing && "is-read")} contentEditable={editing} spellcheck={true} tabIndex={0} role="textbox" aria-multiline="true" aria-label="Script" aria-readonly={!editing} onPointerDown={press} onPointerMove={over} onClick={click} aria-controls={offer ? `offers-${id}` : undefined}
          aria-activedescendant={offer && offer.pick >= 0 ? `offers-${id}-${offer.pick}` : undefined} onBlur={() => setOffer(null)} />
        {mention && !card && <MentionCard key={`${mention.id}-${mention.from}`} {...mention} all={links.mentions.filter((m) => m.key === mention.who).length} onTag={tagMention} onClose={() => setMention(null)} />}
        {bar && !card && <TagBar {...bar} onTag={(as) => keys.current!.tag(as)} />}
        {card && <TagCard key={`${card.id}-${card.from}`} at={card} els={els()} links={links} editing={editing} onClose={() => setCard(null)}
          onChange={(to, left) => { doc.apply({ elements: to, sel: doc.now.current.sel }, "", false); doc.settle(); if (!left) setCard(null); }} />}
        {!bar && !card && <SceneChip id={current} doc={doc} links={links} box={box} />}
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

/** Above the heading with the caret: the scene's file and its set, and whether the text has moved on since. */
function SceneChip({ id, doc, links, box }: { id: string | null; doc: ScriptDoc; links: Links; box: { current: HTMLDivElement | null } }) {
  const els = doc.now.current.body.elements, i = els.findIndex((e) => e.id === id), e = els[i], node = doc.surface.current?.node(i);
  if (!links.broken || e?.type !== "scene" || !node || !box.current) return null;
  const file = links.sceneFile(e.id), place = links.names.find((n) => n.type === "set" && n.at.some((p) => p.i === i)), set = place ? links.fileOf("set", place.name) : null, mark = links.marks.get(e.id);
  const top = doc.surface.current!.rectOf({ i, at: 0 }).top - box.current.getBoundingClientRect().top;
  return (
    <div className="sc-chip" style={{ top: top - 28 }} onMouseDown={(ev) => ev.preventDefault()}>
      {file ? <Button size="sm" variant="quiet" title="Show the scene in Files" onClick={() => showInFiles(file, links.map)}><AppIcon {...fileSlate(file)} size={20} />{labelOf(file)}</Button> : <span className="sc-chip__none"><Icon name={kindOf("scene").glyph} size={12} /> Not broken down yet</span>}
      {set && <Button size="sm" variant="quiet" title="Open the set" onClick={() => openFile(set, links.map)}><AppIcon {...fileSlate(set)} size={20} />{labelOf(set)}</Button>}
      {mark === "changed" && <span className="sc-chip__none"><Icon name="edit" size={12} /> Changed since</span>}
    </div>
  );
}
