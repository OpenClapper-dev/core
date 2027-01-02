// The one rich-text field of #744, and how its text reads: the formats, a tick-box list, a mention of a person, an
// inline reference to a file with its hover card, the pickers behind @ and #. The field works (typing, the formats, the
// pickers, pasting a file's link, ticking); it stands on the browser's own editing, which the build replaces with a
// model of its own. Nothing is saved.
import { render, type ComponentChildren, type JSX } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { Button, Chip, Highlight, Kbd, List, ListRow, Tooltip, cx, keepCaret, type IconName } from "@openclapper/design";
import { matchesSearch } from "@openclapper/model";
import { keyLabel } from "@studio/shortcuts";
import { ACCOUNTS, ME, RECENT, THINGS, TYPE_FILTERS, TYPE_NAMES, account, picture, thing, type Thing } from "./data";
import { AT, BOLD, CLIP, CODE, Face, FileArt, HASH, ITALIC, NUMBERS, QUOTE, STRIKE, TICKS } from "./kit";

/**
 * The formats, each with the key proposed for it. The shortcut table has no scope for text yet: these become its scope
 * "text" in the build, so the spelling here is the table's (`keyLabel`). Ctrl + K stays the Studio's search, so a link
 * has Ctrl + Shift + K.
 */
export const FORMATS: { id: string; label: string; icon: IconName; key: string; typed?: string; cmd: string; arg?: string }[] = [
  { id: "bold", label: "Bold", icon: BOLD, key: "Mod+b", cmd: "bold" },
  { id: "italic", label: "Italic", icon: ITALIC, key: "Mod+i", cmd: "italic" },
  { id: "strike", label: "Strikethrough", icon: STRIKE, key: "Mod+X", cmd: "strikeThrough" },
  { id: "code", label: "Code", icon: CODE, key: "Mod+e", typed: "`code`", cmd: "code" },
  { id: "link", label: "Link", icon: "link", key: "Mod+K", cmd: "createLink" },
  { id: "quote", label: "Quote", icon: QUOTE, key: "Mod+Shift+.", typed: "> and a space", cmd: "formatBlock", arg: "blockquote" },
  { id: "bullets", label: "Bulleted list", icon: "list", key: "Mod+Shift+8", typed: "- and a space", cmd: "insertUnorderedList" },
  { id: "numbers", label: "Numbered list", icon: NUMBERS, key: "Mod+Shift+7", typed: "1. and a space", cmd: "insertOrderedList" },
  { id: "ticks", label: "Tick boxes", icon: TICKS, key: "Mod+Shift+9", typed: "[] and a space", cmd: "ticks" },
];
const format = (id: string) => FORMATS.find((f) => f.id === id)!;
const tipOf = (id: string) => `${format(id).label} (${keyLabel(format(id).key)})`;
/** The key that sends, by the setting. */
export const sendKey = (send: "enter" | "ctrl") => keyLabel(send === "enter" ? "Enter" : "Mod+Enter");

/** The text of a message, a comment or a description as it reads. */
export const Rich = ({ children, className }: { children: ComponentChildren; className?: string }) => <div className={cx("tk-rich", className)}>{children}</div>;

/** The hover card of a reference: the file's picture and its main properties. */
export function RefCard({ t, up, shift = 0 }: { t: Thing; up?: boolean; shift?: number }) {
  return (
    <span className={cx("tk-card", up && "tk-card--up")} style={{ marginLeft: shift }} role="tooltip">
      {t.hue !== undefined && !t.gone && t.type !== "person" && <img className="tk-card__pic" src={picture(t.hue)} alt="" />}
      <span className="tk-card__head">
        <FileArt t={t} size={32} />
        <span><strong>{t.state && !t.gone && <span className="tk-ref__state">{t.state}</span>}{t.label}</strong>{!t.hidden && t.gone !== "forever" && <span className="tk-quiet">{TYPE_NAMES[t.type]} · {t.where}</span>}</span>
      </span>
      {t.was && <span className="tk-card__note">Called “{t.was}” when this was written.</span>}
      {t.hidden && <span className="tk-card__note">You have no access to this file.</span>}
      {t.gone === "forever" && <span className="tk-card__note">This file was deleted for good.</span>}
      {t.gone === "bin" && <span className="tk-card__note">In the recycle bin.</span>}
      {t.facts && <span className="tk-card__facts">{t.facts.map(([k, v]) => <span key={k}><span className="tk-quiet">{k}</span><span>{v}</span></span>)}</span>}
      {t.gone === "bin" && <span><Button size="sm" icon="undo">Restore</Button></span>}
    </span>
  );
}

/**
 * A file referred to in a text: the type's icon, its state where the type has one, and its label as it is now. Resting on
 * it shows the card; a click opens the file. `card`: the card is open from the start.
 */
export function FileRef({ id, card }: { id: string; card?: boolean }) {
  const t = thing(id), ref = useRef<HTMLSpanElement>(null), timer = useRef(0);
  const [open, setOpen] = useState(!!card), [at, setAt] = useState({ up: false, shift: 0 });
  const place = () => {
    const el = ref.current!, view = el.ownerDocument.defaultView!, r = el.getBoundingClientRect();
    setAt({ up: view.innerHeight - r.bottom < 330 && r.top > view.innerHeight - r.bottom, shift: Math.min(0, view.innerWidth - 12 - (r.left + 300)) });
  };
  useLayoutEffect(() => { if (card) place(); }, []);
  const show = (on: boolean) => { const view = ref.current!.ownerDocument.defaultView!; view.clearTimeout(timer.current); timer.current = view.setTimeout(() => { if (on) place(); setOpen(on || !!card); }, on ? 350 : 180); };
  return (
    <span ref={ref} className={cx("tk-ref", t.gone && "is-gone", t.gone === "bin" && "is-bin", t.hidden && "is-hidden")} tabIndex={0} role="link" onMouseEnter={() => show(true)} onMouseLeave={() => show(false)}>
      <FileArt t={t} />
      {t.state && !t.gone && <span className="tk-ref__state">{t.state}</span>}
      <span className="tk-ref__name">{t.label}</span>
      {open && <RefCard t={t} up={at.up} shift={at.shift} />}
    </span>
  );
}

/** A person mentioned in a text. Oneself stands out; somebody who left the project stays named. */
export function Mention({ id }: { id: string }) {
  if (id === "everyone") return <span className="tk-at">@everyone</span>;
  const a = account(id);
  return <span className={cx("tk-at", id === ME && "is-me", (a.left || a.role === "none") && "is-out")} title={a.left ? `${a.job} · No longer in this project` : a.job}>@{a.name}</span>;
}

export interface Tick { text: ComponentChildren; by?: string; at?: string }
/**
 * A tick-box list as it reads. Everybody who can write where it stands can tick; who ticked and when shows where the
 * pointer rests on a ticked box. `why`: nobody ticks here, and that is the reason. `tip`: the box whose tooltip is open.
 */
export function Ticks({ items, why, tip }: { items: Tick[]; why?: string; tip?: number }) {
  const [list, setList] = useState(items);
  const toggle = (i: number) => setList((l) => l.map((x, j) => (j !== i ? x : x.by ? { text: x.text } : { ...x, by: ME, at: "just now" })));
  return (
    <ul className="tk-ticks">{list.map((x, i) => {
      const box = <button type="button" role="checkbox" aria-checked={!!x.by} aria-label="Done" className="tk-tick" disabled={!!why} onClick={() => toggle(i)} />;
      const says = why ?? (x.by ? `Ticked by ${x.by === ME ? "you" : account(x.by).name}, ${x.at}` : null);
      return <li key={i} className={x.by ? "is-on" : undefined}>{says ? <Tooltip label={says} open={tip === i}>{box}</Tooltip> : box}<span>{x.text}</span></li>;
    })}</ul>
  );
}

/** The list behind @: the people who reach the place the text stands in, then those who do not. */
export function PeoplePicker({ q = "", cursor = 0, onPick, all = true }: { q?: string; cursor?: number; onPick?: (id: string) => void; all?: boolean }) {
  const hit = (a: { name: string; job: string }) => matchesSearch(q, [a.name, a.job]);
  const inside = ACCOUNTS.filter((a) => a.role !== "none" && !a.left && a.id !== ME && hit(a)), outside = ACCOUNTS.filter((a) => (a.role === "none" || a.left) && hit(a));
  const everyone = all && matchesSearch(q, ["everyone"]);
  let n = 0;
  return (
    <div className="tk-pick" onMouseDown={keepCaret}>
      {!inside.length && !outside.length && !everyone && <p className="tk-pick__none">Nobody found</p>}
      {(inside.length > 0 || everyone) && <List aria-label="People of this project">
        <li className="tk-pick__label">In this project</li>
        {inside.map((a) => { const i = n++; return <ListRow key={a.id} size="lg" cursor={i === cursor} selected={i === cursor} leading={<Face id={a.id} size="sm" />} meta={<Highlight text={a.job} query={q} />} onClick={() => onPick?.(a.id)}><Highlight text={a.name} query={q} /></ListRow>; })}
        {everyone && <ListRow size="lg" cursor={n === cursor} selected={n++ === cursor} icon="users" meta="Everybody in this conversation" onClick={() => onPick?.("everyone")}><Highlight text="everyone" query={q} /></ListRow>}
      </List>}
      {outside.length > 0 && <List aria-label="People without access">
        <li className="tk-pick__label">Cannot be mentioned here</li>
        {outside.map((a) => <ListRow key={a.id} size="lg" disabled leading={<Face id={a.id} size="sm" />} meta={a.left ? "Left the project" : "No access to this project"}><Highlight text={a.name} query={q} /></ListRow>)}
      </List>}
    </div>
  );
}

/** What the file picker lists: the files used last, or what the words find; narrowed to a type. */
const found = (q: string, type: string) => (q ? THINGS.filter((t) => !t.gone && !t.hidden && matchesSearch(q, [t.label, t.state ?? "", TYPE_NAMES[t.type] ?? ""])) : RECENT.map(thing)).filter((t) => type === "all" || t.type === type);
/** The list behind #: recent files first, then what the typed words find, by type. */
export function FilePicker({ q = "", cursor = 0, type = "all", onType, onPick }: { q?: string; cursor?: number; type?: string; onType?: (t: string) => void; onPick?: (id: string) => void }) {
  const list = found(q, type);
  return (
    <div className="tk-pick tk-pick--files" onMouseDown={keepCaret}>
      <div className="tk-pick__types">{TYPE_FILTERS.map(([id, label]) => <Chip key={id} selected={type === id} onToggle={() => onType?.(id)}>{label}</Chip>)}</div>
      {!list.length && <p className="tk-pick__none">No file found</p>}
      {list.length > 0 && <List aria-label="Files">
        <li className="tk-pick__label">{q ? `${list.length} found` : "Used last"}</li>
        {list.map((t, i) => <ListRow key={t.id} size="lg" cursor={i === cursor} selected={i === cursor} leading={<FileArt t={t} size={24} />} meta={t.where} onClick={() => onPick?.(t.id)}>
          <span className="tk-pick__name">{t.state && <span className="tk-ref__state"><Highlight text={t.state} query={q} /></span>}<Highlight text={t.label} query={q} /></span>
        </ListRow>)}
      </List>}
    </div>
  );
}

/** A reference or a mention as the field holds it: a slot the caret steps over as one letter. */
export const slot = (kind: "file" | "person", id: string) => `<span class="tk-slot" data-${kind}="${id}"></span>`;
/** A tick-box list as the field holds it. */
export const tickList = (items: [string, boolean?][]) => `<ul class="tk-ticks">${items.map(([t, on]) => `<li${on ? ' class="is-on"' : ""}><span class="tk-tick" contenteditable="false"></span><span>${t}</span></li>`).join("")}</ul>`;

export interface FieldProps {
  placeholder?: string;
  /** What it holds at first, as the browser's editing keeps it; `slot` and `tickList` make its parts. */
  initial?: string;
  /** The buttons under the text: all of them, the few of a phone, or none. */
  bar?: "full" | "touch" | "none";
  /** A picker that is open from the start, with what was typed after its sign. */
  picker?: { kind: "@" | "#"; q?: string; type?: string; cursor?: number };
  /** Which key sends: Enter (Shift + Enter makes a line), or Ctrl + Enter (Enter makes a line). */
  send?: "enter" | "ctrl";
  sendLabel?: string;
  /** Told what was sent; without it the field lists what it sent above itself. */
  onSend?: (html: string) => void;
  /** The most letters it takes. */
  max?: number;
  /** Pictures and files that wait to go with the text. */
  staged?: ComponentChildren;
  /** The button that attaches. */
  attach?: boolean;
  /** Says which key sends, under the field. */
  hint?: boolean;
  /** A drag is over it. */
  dropping?: boolean;
  focus?: boolean;
  className?: string;
  rest?: JSX.HTMLAttributes<HTMLDivElement>;
}

/**
 * The rich-text field: one for chat, threads, comments and descriptions. Bold, italic, strikethrough, code, links, a
 * quote, bulleted and numbered lists, tick boxes, people behind @ and files behind #, by a pasted link or by a drop.
 */
export function RichField({ placeholder = "Write a message", initial = "", bar = "full", picker, send = "enter", sendLabel = "Send", onSend, max = 10000, staged, attach, hint, dropping, focus, className, rest }: FieldProps) {
  const box = useRef<HTMLDivElement>(null);
  const [pick, setPick] = useState<{ kind: "@" | "#"; q: string; node?: Node; from?: number } | null>(picker ? { kind: picker.kind, q: picker.q ?? "" } : null);
  const [cursor, setCursor] = useState(picker?.cursor ?? 0), [type, setType] = useState(picker?.type ?? "all");
  const [count, setCount] = useState(0), [sent, setSent] = useState<string[]>([]), [pasted, setPasted] = useState(false);
  const doc = () => box.current!.ownerDocument;

  const mount = (s: HTMLElement) => {
    s.contentEditable = "false";
    render(s.dataset.file ? <FileRef id={s.dataset.file} /> : <Mention id={s.dataset.person!} />, s);
  };
  const read = () => { const el = box.current!; if (!el.textContent && !el.querySelector(".tk-slot, li, blockquote")) el.innerHTML = ""; setCount(el.innerText.trim().length); };
  useLayoutEffect(() => {
    const el = box.current!;
    el.innerHTML = initial;
    el.querySelectorAll<HTMLElement>(".tk-slot").forEach(mount);
    read();
    if (focus) el.focus();
  }, []);
  useEffect(() => { setCursor(picker?.cursor ?? 0); }, [pick?.q, pick?.kind, type]);

  /** Puts a node where the caret is (at the end when it is elsewhere), and the caret behind it. */
  const put = (node: Node, range?: Range) => {
    const el = box.current!, sel = doc().getSelection()!;
    const r = range ?? (sel.rangeCount && el.contains(sel.anchorNode) ? sel.getRangeAt(0) : null);
    const gap = doc().createTextNode("\u00a0");
    if (r) { r.deleteContents(); r.insertNode(gap); r.insertNode(node); }
    else el.append(node, gap);
    const after = doc().createRange();
    after.setStartAfter(gap); after.collapse(true);
    sel.removeAllRanges(); sel.addRange(after);
    el.focus(); read();
  };
  const chip = (kind: "file" | "person", id: string) => { const s = doc().createElement("span"); s.className = "tk-slot"; s.dataset[kind] = id; mount(s); return s; };
  const choose = (id: string) => {
    if (!pick) return;
    let range: Range | undefined;
    if (pick.node && pick.from !== undefined) { range = doc().createRange(); range.setStart(pick.node, pick.from); range.setEnd(pick.node, Math.min(pick.node.textContent!.length, pick.from + 1 + pick.q.length)); }
    put(chip(pick.kind === "@" ? "person" : "file", id), range);
    setPick(null);
  };
  /** What the picker lists, to pick with the keys. */
  const options = () => (!pick ? [] : pick.kind === "#" ? found(pick.q, type).map((t) => t.id)
    : [...ACCOUNTS.filter((a) => a.role !== "none" && !a.left && a.id !== ME && matchesSearch(pick.q, [a.name, a.job])).map((a) => a.id), ...(matchesSearch(pick.q, ["everyone"]) ? ["everyone"] : [])]);

  const exec = (id: string) => {
    const f = format(id), d = doc(), sel = d.getSelection();
    box.current!.focus();
    if (f.cmd === "ticks") d.execCommand("insertHTML", false, tickList([[sel && !sel.isCollapsed ? sel.toString() : "\u200b"]]));
    else if (f.cmd === "code") d.execCommand("insertHTML", false, `<code>${sel && !sel.isCollapsed ? sel.toString() : "code"}</code>&nbsp;`);
    else if (f.cmd === "createLink") d.execCommand("createLink", false, "https://example.org");
    else d.execCommand(f.cmd, false, f.arg);
    read();
  };
  const sign = (s: "@" | "#") => { box.current!.focus(); doc().execCommand("insertText", false, s); onInput(); };

  const onInput = () => {
    read();
    const sel = doc().getSelection(), n = sel?.anchorNode;
    if (sel?.isCollapsed && n?.nodeType === 3 && box.current!.contains(n)) {
      const m = /(^|[\s\u00a0])([@#])([^\s\u00a0@#]*)$/.exec(n.textContent!.slice(0, sel.anchorOffset));
      if (m) { setPick({ kind: m[2] as "@" | "#", q: m[3], node: n, from: sel.anchorOffset - m[3].length - 1 }); return; }
    }
    setPick(null);
  };
  const go = () => {
    const el = box.current!;
    if (!el.innerText.trim() && !el.querySelector(".tk-slot")) return;
    if (count > max) return;
    const html = el.innerHTML;
    if (onSend) onSend(html); else setSent((s) => [...s, html]);
    el.innerHTML = ""; read(); setPick(null);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const mod = e.ctrlKey || e.metaKey;
    if (pick) {
      const ids = options();
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setCursor((c) => (ids.length ? (c + (e.key === "ArrowDown" ? 1 : ids.length - 1)) % ids.length : 0)); return; }
      if ((e.key === "Enter" || e.key === "Tab") && ids[cursor]) { e.preventDefault(); choose(ids[cursor]); return; }
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setPick(null); return; }
    }
    if (e.key === "Enter") {
      const inList = !!(doc().getSelection()?.anchorNode as Node | null)?.parentElement?.closest("li, blockquote");
      if (mod || (send === "enter" && !e.shiftKey && !inList)) { e.preventDefault(); go(); }
      return;
    }
    if (!mod) return;
    const by: Record<string, string> = e.shiftKey ? { x: "strike", k: "link", ".": "quote", ">": "quote", "8": "bullets", "*": "bullets", "(": "bullets", "7": "numbers", "/": "numbers", "9": "ticks", ")": "ticks" } : { e: "code" };
    const id = by[e.key.toLowerCase()] ?? (e.shiftKey ? { Digit7: "numbers", Digit8: "bullets", Digit9: "ticks", Period: "quote" }[e.code] : undefined);
    if (id) { e.preventDefault(); exec(id); }
  };
  const onPaste = (e: ClipboardEvent) => {
    const text = e.clipboardData?.getData("text/plain") ?? "", m = /\/file\/([a-z0-9]+)/.exec(text);
    e.preventDefault();
    if (m && THINGS.some((t) => t.id === m[1])) { put(chip("file", m[1])); setPasted(true); }
    else { doc().execCommand("insertText", false, text); onInput(); }
  };
  const onClick = (e: MouseEvent) => { const t = e.target as HTMLElement; if (t.classList?.contains("tk-tick") && t.tagName === "SPAN") t.parentElement!.classList.toggle("is-on"); };

  const over = count > max, near = count > max * 0.9;
  const b = (id: string) => <Button key={id} variant="quiet" size="sm" icon={format(id).icon} label={tipOf(id)} title={tipOf(id)} onMouseDown={keepCaret} onClick={() => exec(id)} />;
  return (
    <div className={cx("tk-field-wrap", className)}>
      {sent.length > 0 && <div className="tk-sent">{sent.map((h, i) => <div key={i} className="tk-rich" dangerouslySetInnerHTML={{ __html: h }} />)}</div>}
      <div className={cx("tk-field", bar === "touch" && "tk-field--touch", over && "is-over", dropping && "is-drop")} {...rest}>
        {pick && (pick.kind === "@" ? <PeoplePicker q={pick.q} cursor={cursor} onPick={choose} /> : <FilePicker q={pick.q} cursor={cursor} type={type} onType={setType} onPick={choose} />)}
        {staged && <div className="tk-staged">{staged}</div>}
        <div ref={box} className="tk-field__text tk-rich" contentEditable role="textbox" aria-multiline="true" aria-label={placeholder} data-placeholder={placeholder} spellcheck={false}
          onInput={onInput} onKeyDown={onKeyDown} onPaste={onPaste} onClick={onClick} />
        {bar !== "none" && <div className="tk-field__bar">
          {bar === "full" ? <>
            {["bold", "italic", "strike", "code", "link"].map(b)}<span className="tk-field__gap" />{["quote", "bullets", "numbers", "ticks"].map(b)}<span className="tk-field__gap" />
          </> : ["bold", "italic", "bullets", "ticks"].map(b)}
          <Button variant="quiet" size="sm" icon={AT} label="Mention somebody (@)" title="Mention somebody (@)" onMouseDown={keepCaret} onClick={() => sign("@")} />
          <Button variant="quiet" size="sm" icon={HASH} label="Refer to a file (#)" title="Refer to a file (#)" onMouseDown={keepCaret} onClick={() => sign("#")} />
          {attach && <Button variant="quiet" size="sm" icon={CLIP} label="Attach pictures" title="Attach pictures" />}
          <span className="tk-field__room" />
          {near && <span className={cx("tk-count", over && "is-over")}>{count.toLocaleString("en")} of {max.toLocaleString("en")}</span>}
          <Button variant="primary" size="sm" icon="send" disabled={over} title={over ? undefined : `${sendLabel} (${sendKey(send)})`} onMouseDown={keepCaret} onClick={go}>{bar === "touch" ? undefined : sendLabel}</Button>
        </div>}
      </div>
      {over && <p className="tk-field__error">{(count - max).toLocaleString("en")} letters too many. Shorten the text, or send it in two parts.</p>}
      {pasted && <p className="tk-field__note">The link is shown as the file. <button type="button" className="tk-linkbtn" onClick={() => setPasted(false)}>Keep it as a link</button></p>}
      {hint && !over && <p className="tk-field__note"><Kbd keys={sendKey(send)} /> sends · <Kbd keys={keyLabel(send === "enter" ? "Shift+Enter" : "Enter")} /> makes a new line</p>}
    </div>
  );
}
