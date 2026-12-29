// The writing surface of the Script app (docs/features/script.md, "How the editor is built"): one contenteditable region
// for the whole script, one <p> per element, so a selection, the caret, an input method and the spell check are the
// browser's own. The text is not: every input is taken before the browser acts on it (`beforeinput`), worked out on the
// elements (packages/model, scriptEdit.ts), and only the paragraphs that changed are written back. The one exception is
// composition (dead keys, input methods), which a page cannot take over: there the browser writes, and what it wrote is read
// when it is done. Reaches for no global document: a window may stand in an OS window of its own.
import { viewOf } from "@openclapper/design";
import { before, caret, ELEMENT_TYPES, isAside, isCaret, isCaps, sceneNumbers, type ElementType, type Pos, type ScriptElement, type Span } from "@openclapper/model";

export interface SurfaceEvents {
  /** An input over a selection. The answer (through `show`) is the caller's. */
  onType: (text: string, sel: Span) => void;
  onDelete: (sel: Span, at: { edge: -1 | 1 } | null) => void;
  onEnter: (sel: Span, same: boolean) => void;
  /** What an input method or a dead key wrote into one element, once it is done: its whole text. */
  onComposed: (i: number, text: string, at: number) => void;
  /** Before an input method starts to write over a selection. */
  onCompose: (sel: Span) => void;
  onHistory: (dir: "undo" | "redo") => void;
  /** A key the surface leaves to the caller; true when it is handled. */
  onKey: (e: KeyboardEvent, sel: Span) => boolean;
  onSelect: (sel: Span | null) => void;
  onClipboard: (e: ClipboardEvent, what: "copy" | "cut" | "paste", sel: Span) => void;
}
type Els = readonly ScriptElement[];
const like = (a: ScriptElement, b: ScriptElement) => a === b || (a.id === b.id && a.type === b.type && a.text === b.text && a.number === b.number);

export class ScriptSurface {
  private els: Els = [];
  private nodes: HTMLParagraphElement[] = [];
  private composing: number | null = null;
  private box: HTMLElement;
  private on: SurfaceEvents;
  private last: Span | null = null;
  private off: () => void;
  private page!: Document;

  constructor(box: HTMLElement, on: SurfaceEvents) {
    this.box = box; this.on = on;
    const listen: [EventTarget, string, (e: never) => void][] = [
      [box, "beforeinput", this.input], [box, "keydown", this.key], [box, "compositionstart", this.compose], [box, "compositionend", this.composed],
      [box, "copy", (e: ClipboardEvent) => this.clip(e, "copy")], [box, "cut", (e: ClipboardEvent) => this.clip(e, "cut")], [box, "paste", (e: ClipboardEvent) => this.clip(e, "paste")],
      // Text is not dragged about: a slip of the hand would move a line unseen.
      [box, "dragstart", (e: Event) => e.preventDefault()], [box, "drop", (e: Event) => e.preventDefault()],
    ];
    for (const [t, n, f] of listen) t.addEventListener(n, f as EventListener);
    this.off = () => { for (const [t, n, f] of listen) t.removeEventListener(n, f as EventListener); };
    this.follow();
  }
  destroy() { this.off(); this.page.removeEventListener("selectionchange", this.selected); }
  /** Hears the selection of the page the text is on now: its window may have been moved to another OS window (#567). */
  follow() {
    this.page?.removeEventListener("selectionchange", this.selected);
    this.page = this.box.ownerDocument;
    this.page.addEventListener("selectionchange", this.selected);
  }
  set events(on: SurfaceEvents) { this.on = on; }
  get isComposing() { return this.composing !== null; }

  // ---------- The paragraphs ----------

  private write(p: HTMLParagraphElement, e: ScriptElement) {
    p.dataset.id = e.id;
    p.className = `sc-p sc-p--${e.type}${isCaps(e.type) ? " is-caps" : ""}${isAside(e.type) ? " is-aside" : ""}`;
    const t = p.firstChild;
    if (!e.text) { if (!t || t !== p.lastChild || t.nodeName !== "BR") p.replaceChildren(p.ownerDocument.createElement("br")); return; }
    if (!t || t !== p.lastChild || t.nodeType !== 3) { p.replaceChildren(p.ownerDocument.createTextNode(e.text)); return; }
    // Only what differs is touched, so the spell check's marks and the matches of a search stay on the rest.
    const text = t as Text, was = text.data, to = e.text;
    if (was === to) return;
    let a = 0, z = 0;
    while (a < was.length && a < to.length && was[a] === to[a]) a++;
    while (z < was.length - a && z < to.length - a && was[was.length - 1 - z] === to[to.length - 1 - z]) z++;
    text.replaceData(a, was.length - a - z, to.slice(a, to.length - z));
  }
  private make(e: ScriptElement) { const p = this.box.ownerDocument.createElement("p"); this.write(p, e); return p; }

  /** Shows these elements: what is the same as before is left alone. */
  show(els: Els) {
    const was = this.els;
    if (els === was) return;
    let a = 0, z = 0;
    while (a < was.length && a < els.length && like(was[a], els[a])) a++;
    while (z < was.length - a && z < els.length - a && like(was[was.length - 1 - z], els[els.length - 1 - z])) z++;
    const old = this.nodes.slice(a, was.length - z), kept = new Map(old.map((p) => [p.dataset.id!, p])), next: HTMLParagraphElement[] = [];
    for (const e of els.slice(a, els.length - z)) { const p = kept.get(e.id); if (p) { kept.delete(e.id); this.write(p, e); next.push(p); } else next.push(this.make(e)); }
    for (const p of kept.values()) p.remove();
    // Put in order from the end; one that stands right already is not moved.
    let after: Node | null = this.nodes[was.length - z] ?? null;
    for (let i = next.length - 1; i >= 0; i--) { if (next[i].nextSibling !== after || next[i].parentNode !== this.box) this.box.insertBefore(next[i], after); after = next[i]; }
    this.nodes.splice(a, old.length, ...next);
    this.els = els;
    this.number();
  }
  /** The scenes' numbers stand in the margin and are no part of the text. */
  private number() {
    const at: number[] = [];
    this.els.forEach((e, i) => { if (e.type === "scene") at.push(i); });
    const n = sceneNumbers(at.map((i) => this.els[i]));
    at.forEach((i, k) => { if (this.nodes[i].dataset.n !== n[k]) this.nodes[i].dataset.n = n[k]; });
  }
  node(i: number): HTMLParagraphElement | undefined { return this.nodes[i]; }

  // ---------- The selection ----------

  private posOf(node: Node, offset: number): Pos | null {
    if (node === this.box) { const p = this.nodes[Math.min(offset, this.nodes.length - 1)]; return p ? { i: Math.min(offset, this.nodes.length - 1), at: offset >= this.nodes.length ? this.els[this.nodes.length - 1].text.length : 0 } : null; }
    let p: Node | null = node;
    while (p && p.parentNode !== this.box) p = p.parentNode;
    const i = p ? this.nodes.indexOf(p as HTMLParagraphElement) : -1;
    if (i < 0) return null;
    return { i, at: node.nodeType === 3 ? Math.min(offset, this.els[i].text.length) : offset === 0 ? 0 : this.els[i].text.length };
  }
  /** What is selected, null when the selection is somewhere else. */
  get selection(): Span | null {
    const s = this.box.ownerDocument.getSelection();
    if (!s?.anchorNode || !s.focusNode || !this.box.contains(s.anchorNode) || !this.box.contains(s.focusNode)) return null;
    const a = this.posOf(s.anchorNode, s.anchorOffset), b = this.posOf(s.focusNode, s.focusOffset);
    return a && b ? (before(b, a) ? { from: b, to: a } : { from: a, to: b }) : null;
  }
  private place({ i, at }: Pos): [Node, number] { const p = this.nodes[Math.min(i, this.nodes.length - 1)], t = p.firstChild; return t?.nodeType === 3 ? [t, Math.min(at, (t as Text).data.length)] : [p, 0]; }
  select(sel: Span, { focus = true, scroll = true } = {}) {
    if (!this.nodes.length) return;
    if (focus && this.box.ownerDocument.activeElement !== this.box) this.box.focus({ preventScroll: true });
    this.box.ownerDocument.getSelection()?.setBaseAndExtent(...this.place(sel.from), ...this.place(sel.to));
    if (scroll) this.reveal(sel.to);
  }
  /** Where a place in the text is on the screen. */
  rectOf(pos: Pos): DOMRect {
    const [n, at] = this.place(pos), r = this.box.ownerDocument.createRange();
    r.setStart(n, at); r.collapse(true);
    const rect = r.getClientRects()[0];
    if (rect) return rect;
    const p = this.nodes[Math.min(pos.i, this.nodes.length - 1)], b = p.getBoundingClientRect(), pad = parseFloat(viewOf(p).getComputedStyle(p).paddingLeft) || 0;
    return new (viewOf(this.box).DOMRect)(b.left + pad, b.top, 0, b.height);
  }
  rangeOf(i: number, from: number, to: number): Range | null {
    const t = this.nodes[i]?.firstChild;
    if (t?.nodeType !== 3 || (t as Text).data.length < to) return null;
    const r = this.box.ownerDocument.createRange();
    r.setStart(t, from); r.setEnd(t, to);
    return r;
  }
  /** The tag under a point of the screen: its element and its place among that one's tags. */
  tagUnder(x: number, y: number, target: EventTarget | null): { i: number; n: number } | null {
    const p = (target as Element | null)?.closest?.<HTMLParagraphElement>(".sc-p"), i = p ? this.nodes.indexOf(p) : -1;
    const n = i < 0 ? -1 : (this.els[i].tags ?? []).findIndex((t) => [...(this.rangeOf(i, t.from, t.to)?.getClientRects() ?? [])].some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom));
    return n < 0 ? null : { i, n };
  }
  /** Scrolls the place into sight, with some lines around it; `top`: to the upper part of the window. */
  reveal(pos: Pos, top = false) {
    const pane = this.box.closest<HTMLElement>(".sc-pane");
    if (!pane) return;
    const r = this.rectOf(pos), v = pane.getBoundingClientRect(), room = Math.min(72, v.height / 4);
    if (top) pane.scrollTop += r.top - v.top - room;
    else if (r.top < v.top + room) pane.scrollTop += r.top - v.top - room;
    else if (r.bottom > v.bottom - room) pane.scrollTop += r.bottom - v.bottom + room;
  }
  /** The first element in sight. */
  firstInSight(): number {
    const pane = this.box.closest<HTMLElement>(".sc-pane");
    if (!pane) return 0;
    const top = pane.getBoundingClientRect().top + 80;
    let a = 0, z = this.nodes.length - 1;
    while (a < z) { const m = (a + z) >> 1; if (this.nodes[m].getBoundingClientRect().bottom < top) a = m + 1; else z = m; }
    return a;
  }

  // ---------- Input ----------

  private selected = () => {
    if (this.composing !== null) return;
    const s = this.selection;
    if (JSON.stringify(s) === JSON.stringify(this.last)) return;
    this.last = s;
    this.on.onSelect(s);
  };
  private get editable() { return this.box.isContentEditable; }
  private key = (e: KeyboardEvent) => {
    if (e.isComposing || e.keyCode === 229 || !this.editable) return;
    const s = this.selection;
    if (s && this.on.onKey(e, s)) e.preventDefault();
  };
  private clip = (e: ClipboardEvent, what: "copy" | "cut" | "paste") => {
    const s = this.selection;
    if (!s || (what !== "copy" && !this.editable)) return;
    e.preventDefault();
    if (what === "paste" || !isCaret(s)) this.on.onClipboard(e, what, s);
  };
  private input = (e: InputEvent) => {
    if (e.inputType === "insertCompositionText" || this.composing !== null) return;
    e.preventDefault();
    const s = this.selection;
    if (!s) return;
    const r = e.getTargetRanges()[0], a = r && this.posOf(r.startContainer, r.startOffset), z = r && this.posOf(r.endContainer, r.endOffset), aim: Span = a && z ? { from: a, to: z } : s;
    switch (e.inputType) {
      case "insertText": if (e.data) this.on.onType(e.data, s); return;
      // The spell check's correction names what it replaces.
      case "insertReplacementText": { const t = e.data ?? e.dataTransfer?.getData("text/plain"); if (t) this.on.onType(t.replace(/\s*[\r\n]+\s*/g, " "), aim); return; }
      case "insertParagraph": this.on.onEnter(s, false); return;
      case "insertLineBreak": this.on.onEnter(s, true); return;
      case "historyUndo": this.on.onHistory("undo"); return;
      case "historyRedo": this.on.onHistory("redo"); return;
    }
    if (!e.inputType.startsWith("delete") || e.inputType === "deleteByDrag" || e.inputType === "deleteByCut") return;
    if (!isCaret(s)) { this.on.onDelete(s, null); return; }
    const back = !e.inputType.endsWith("Forward"), { i, at } = s.from;
    // At the edge of a paragraph it is the paragraphs that are joined, whatever the browser would take.
    if (back ? at === 0 : at >= this.els[i].text.length) { this.on.onDelete(s, { edge: back ? -1 : 1 }); return; }
    const within: Span = { from: aim.from.i === i ? aim.from : { i, at: 0 }, to: aim.to.i === i ? aim.to : { i, at: this.els[i].text.length } };
    this.on.onDelete(isCaret(within) ? (back ? { from: { i, at: at - 1 }, to: { i, at } } : { from: { i, at }, to: { i, at: at + 1 } }) : within, back && at === 1 ? { edge: -1 } : null);
  };
  private compose = () => {
    const s = this.selection;
    if (!s || !this.editable) return;
    // Over several paragraphs the browser would join them its own way: they are taken out first.
    if (s.from.i !== s.to.i) this.on.onCompose(s);
    this.composing = (this.selection ?? caret(s.from.i, 0)).from.i;
  };
  private composed = () => {
    const i = this.composing;
    this.composing = null;
    if (i === null) return;
    const p = this.nodes[i], text = (p.textContent ?? "").replace(/[\r\n\u200b]+/g, ""), s = this.box.ownerDocument.getSelection();
    let at = text.length;
    if (s?.focusNode && p.contains(s.focusNode)) { const r = p.ownerDocument.createRange(); r.setStart(p, 0); r.setEnd(s.focusNode, s.focusOffset); at = r.toString().length; }
    // What the browser left in the paragraph becomes one text again before the elements are shown.
    p.replaceChildren(p.ownerDocument.createTextNode(text));
    this.els = this.els.map((e, k) => (k === i ? { ...e, text } : e));
    this.on.onComposed(i, text, at);
  };
}

// ---------- Matches of a search, drawn without touching the text ----------

/** Per page: an OS window has its own set of highlights. */
const pages = new WeakMap<Window, Map<string, Map<object, Range[]>>>();
/** Tags lie under what a search found, and both under the place that is looked at. */
const OVER: Record<string, number> = { "sc-match": 1, "sc-place": 1 };
/** Marks ranges under a name (`::highlight(name)`) for one window (`owner`); the browser keeps one set per name for the page. */
export function mark(view: Window & typeof globalThis, owner: object, name: string, ranges: Range[]) {
  let marked = pages.get(view);
  if (!marked) pages.set(view, marked = new Map());
  let of = marked.get(name);
  if (!ranges.length && !of?.has(owner)) return;
  if (!of) marked.set(name, of = new Map());
  if (ranges.length) of.set(owner, ranges); else of.delete(owner);
  const css = view.CSS as typeof CSS & { highlights?: Map<string, unknown> }, H = (view as unknown as { Highlight?: new (...r: Range[]) => { priority: number } }).Highlight;
  if (!css.highlights || !H) return;
  // Added one by one: a spread over thousands of ranges is one call with thousands of arguments.
  const h = new H() as { priority: number; add: (r: Range) => void };
  h.priority = OVER[name] ?? 0;
  for (const list of of.values()) for (const r of list) h.add(r);
  css.highlights.set(name, h);
}
/** Marks what a search found, and puts a box around the current one. Answers with what takes both away. */
export function markRanges(view: Window & typeof globalThis, owner: object, all: Range[], at: Range | null): () => void {
  mark(view, owner, "sc-match", all);
  const off = at && outlineRange(at);
  return () => { off?.(); mark(view, owner, "sc-match", []); };
}
/** A box around a range, one per line it runs over: a highlight can have a ground and a line under it, but no edge. It lies beside the text, on the page and not on the pane, so it takes the paper's colours (white paper in a dark theme), and follows the text when the page gets another width. */
function outlineRange(at: Range): (() => void) | null {
  const page = at.startContainer.parentElement?.closest<HTMLElement>(".sc-page");
  if (!page) return null;
  let boxes: HTMLElement[] = [];
  const clear = () => { for (const b of boxes) b.remove(); boxes = []; };
  const draw = () => {
    clear();
    const p = page.getBoundingClientRect();
    boxes = [...at.getClientRects()].filter((r) => r.width > 0).map((r) => {
      const b = page.ownerDocument.createElement("i");
      b.className = "sc-at"; b.setAttribute("aria-hidden", "true");
      Object.assign(b.style, { left: `${r.left - p.left - 3}px`, top: `${r.top - p.top - 2}px`, width: `${r.width + 6}px`, height: `${r.height + 4}px` });
      return b;
    });
    page.append(...boxes);
  };
  draw();
  const sized = new (viewOf(page).ResizeObserver)(draw);
  sized.observe(page);
  return () => { sized.disconnect(); clear(); };
}
/** Marks every tag of the elements a surface shows, by category; without elements it takes the window's marks away. */
export function markTags(view: Window & typeof globalThis, owner: object, s: ScriptSurface | null, els: Els) {
  const by = new Map<ElementType, Range[]>(ELEMENT_TYPES.map((t) => [t, []]));
  if (s) els.forEach((e, i) => { for (const t of e.tags ?? []) { const r = s.rangeOf(i, t.from, t.to); if (r) by.get(t.as)!.push(r); } });
  for (const [t, ranges] of by) mark(view, owner, `sc-tag-${t}`, ranges);
}
