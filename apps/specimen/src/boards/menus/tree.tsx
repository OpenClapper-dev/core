// The menu this board proposes for the design system: `Menu`'s look (its classes and parts), with real submenus, check
// marks that keep it open and one set of keys. `MenuBar` is a window's row of menus, or all of them behind one button.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { cx, Icon, Kbd, type IconName } from "@openclapper/design";
import "./menus.css";

export interface Item {
  id: string; label: string; icon?: IconName; kbd?: string; danger?: boolean; disabled?: boolean;
  /** A check mark; choosing it keeps the menu open, so several can be set in one go. */
  checked?: boolean;
  /** One of several: it closes the menu like an action. */
  radio?: boolean;
  sub?: Entry[];
  run?: () => void;
}
export type Entry = Item | { sep: true } | { heading: string };
export interface TopMenu { id: string; label: string; entries: Entry[] }

const isItem = (e: Entry): e is Item => "id" in e;
const usable = (list: Entry[]): Item[] => list.filter(isItem).filter((i) => !i.disabled);

/** The lists that are open, outermost first: `path` names the item whose submenu is the next one. */
function levels(root: Entry[], path: string[]): Entry[][] {
  const out = [root];
  for (const id of path) { const sub = out[out.length - 1].filter(isItem).find((i) => i.id === id)?.sub; if (!sub) break; out.push(sub); }
  return out;
}

interface TreeProps { /** Laid out in the page, not floating: nothing to keep on screen. */ still?: boolean; entries: Entry[]; path: string[]; cursor: string | null; onPath: (p: string[]) => void; onCursor: (id: string | null) => void; onRun: (i: Item) => void; keys?: boolean }

/** One list and, beside the item it belongs to, the submenu that is open. A submenu that would leave the page opens to the other side, or higher. */
function List({ entries, depth, ...p }: TreeProps & { depth: number }) {
  const ref = useRef<HTMLDivElement>(null), timer = useRef(0);
  useLayoutEffect(() => {
    const el = ref.current, view = el?.ownerDocument.defaultView;
    if (!el || !view || p.still) return;
    const r = el.getBoundingClientRect();
    if (r.right > view.innerWidth - 4) el.classList.add(depth ? "mn-menu--left" : "mn-menu--end");
    const over = el.getBoundingClientRect().bottom - (view.innerHeight - 4);
    if (over > 0) el.style.translate = `0 ${-over}px`;
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const slot = entries.some((e) => isItem(e) && (e.icon || e.checked != null));
  const here = p.path.slice(0, depth), open = p.path[depth];
  /** The pointer on an item: its submenu opens after a moment, and one of another item closes. */
  const point = (i: Item) => {
    p.onCursor(i.id);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { if (i.sub) p.onPath([...here, i.id]); else if (open) p.onPath(here); }, 140);
  };
  return (
    <div ref={ref} role="menu" className={cx("oc-menu", "mn-menu", depth > 0 && "mn-menu--sub")}>
      {entries.map((e, n) => {
        if ("sep" in e) return <div key={n} role="separator" className="oc-menu__sep" />;
        if ("heading" in e) return <div key={n} className="oc-menu__heading">{e.heading}</div>;
        const isOpen = open === e.id && !!e.sub;
        return (
          <div key={e.id} className="mn-at">
            <button type="button" tabIndex={-1} role={e.radio ? "menuitemradio" : e.checked != null ? "menuitemcheckbox" : "menuitem"} aria-checked={e.checked != null ? e.checked : undefined} aria-haspopup={e.sub ? "menu" : undefined} aria-expanded={e.sub ? isOpen : undefined}
              disabled={e.disabled} className={cx("oc-menu__item", e.danger && "oc-menu__item--danger", (p.cursor === e.id && depth === p.path.length || isOpen) && "is-cursor")}
              onPointerMove={() => { if (p.cursor !== e.id || depth !== p.path.length) point(e); }} onClick={() => { clearTimeout(timer.current); if (e.sub) { p.onPath([...here, e.id]); p.onCursor(null); } else p.onRun(e); }}>
              {slot && (e.checked ? <Icon name="check" /> : e.icon ? <Icon name={e.icon} /> : <span className="oc-menu__slot" />)}
              <span className="oc-menu__label">{e.label}</span>
              {p.keys !== false && e.kbd && <Kbd keys={e.kbd} />}
              {e.sub && <Icon name="chevron-right" size={12} />}
            </button>
            {isOpen && <List {...p} entries={e.sub!} depth={depth + 1} />}
          </div>
        );
      })}
    </div>
  );
}

/** The keys of an open menu, the same for a window's menus, a button's menu and a context menu. Returns whether the key was its own. */
function menuKey(e: KeyboardEvent, root: Entry[], path: string[], cursor: string | null, set: { path: (p: string[]) => void; cursor: (id: string | null) => void; run: (i: Item) => void }): boolean {
  const all = levels(root, path), list = usable(all[all.length - 1]), at = list.findIndex((i) => i.id === cursor), now = list[at];
  const go = (i: number) => set.cursor(list[(i + list.length) % list.length]?.id ?? null);
  const into = (i: Item) => { set.path([...path, i.id]); set.cursor(usable(i.sub!)[0]?.id ?? null); };
  if (e.key === "ArrowDown") go(at + 1);
  else if (e.key === "ArrowUp") go(at < 0 ? list.length - 1 : at - 1);
  else if (e.key === "Home") go(0);
  else if (e.key === "End") go(list.length - 1);
  else if (e.key === "ArrowRight" && now?.sub) into(now);
  else if (e.key === "ArrowLeft" && path.length) { set.cursor(path[path.length - 1]); set.path(path.slice(0, -1)); }
  else if ((e.key === "Enter" || e.key === " ") && now) { if (now.sub) into(now); else set.run(now); }
  else if (e.key.length === 1 && /\S/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
    // A letter goes to the next entry that starts with it.
    const from = [...list.slice(at + 1), ...list.slice(0, at + 1)].find((i) => i.label.toLowerCase().startsWith(e.key.toLowerCase()));
    if (from) set.cursor(from.id); else return false;
  } else return false;
  return true;
}

export interface MenuBarProps {
  menus: TopMenu[];
  /** All menus behind one button, each a submenu: a window too narrow for the row. */
  folded?: boolean;
  /** Open from the start: the menu's id, then the items whose submenus are open. */
  open?: string[];
  /** The keyboard is on this menu from the start, closed (what Alt or F10 does). */
  focus?: string;
  /** No keys beside the entries (a touch screen). */
  keys?: boolean;
  /** The folded button's content, and its look: a button of the bar in place of a title bar's entry. */
  button?: ComponentChildren;
  as?: "primary" | "quiet";
  /** A button with a menu of its own (New): these entries, and no part in Alt and F10. */
  flat?: Entry[];
}

/** A window's menus. Alt or F10 puts the keyboard on the first one; arrows, Enter and Esc from there. */
export function MenuBar({ menus, folded, open: first, focus, keys, button, as, flat }: MenuBarProps) {
  const tops: TopMenu[] = flat ? [{ id: "all", label: "Menu", entries: flat }] : folded ? [{ id: "all", label: "Menu", entries: menus.map((m) => ({ id: m.id, label: m.label, sub: m.entries })) }] : menus;
  const start = first && folded && !flat ? ["all", ...first] : first;
  const [open, setOpen] = useState<string[] | null>(start ?? null), [cursor, setCursor] = useState<string | null>(null), [ring, setRing] = useState<string | null>(focus ?? null);
  const host = useRef<HTMLDivElement>(null), alone = useRef(false), keys_ = useRef<(e: KeyboardEvent) => void>(() => {});
  const top = open ? tops.find((m) => m.id === open[0]) : undefined;
  const close = () => { setOpen(null); setCursor(null); };
  const show = (id: string, withKeys: boolean) => { const m = tops.find((x) => x.id === id)!; setOpen([id]); setRing(id); setCursor(withKeys ? usable(m.entries)[0]?.id ?? null : null); };
  const focusTop = (id: string) => { setRing(id); host.current?.querySelector<HTMLElement>(`[data-top="${id}"]`)?.focus(); };
  useLayoutEffect(() => { if (focus) focusTop(folded ? "all" : focus); }, []);
  useEffect(() => {
    const page = host.current?.ownerDocument, view = page?.defaultView;
    if (!page || !view) return undefined;
    const inside = (t: EventTarget | null) => !!host.current?.contains(t as Node);
    const down = (e: PointerEvent) => { if (!inside(e.target)) { close(); setRing(null); } };
    // Alt alone, pressed and let go, as in every desktop program: with another key it is that key's (Alt + 1 in the Script).
    const keydown = (e: KeyboardEvent) => {
      // An open menu has the keys wherever the focus is: the entry that was clicked may be gone by now.
      if (!inside(e.target)) keys_.current(e);
      if (flat) return;
      alone.current = e.key === "Alt" && !e.repeat;
      if (e.key === "F10" && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); if (inside(page.activeElement)) { close(); (page.activeElement as HTMLElement).blur(); setRing(null); } else focusTop(tops[0].id); }
    };
    const keyup = (e: KeyboardEvent) => {
      if (e.key !== "Alt" || !alone.current) return;
      e.preventDefault();
      if (inside(page.activeElement)) { close(); (page.activeElement as HTMLElement).blur(); setRing(null); } else focusTop(tops[0].id);
    };
    page.addEventListener("pointerdown", down, true); view.addEventListener("keydown", keydown); view.addEventListener("keyup", keyup);
    return () => { page.removeEventListener("pointerdown", down, true); view.removeEventListener("keydown", keydown); view.removeEventListener("keyup", keyup); };
  }, [tops.map((m) => m.id).join()]);
  // Done: the menu closes and the keyboard leaves the menus (in the Studio it goes back to where it was).
  const run = (i: Item) => { i.run?.(); if (i.checked == null || i.radio) { close(); setRing(null); host.current?.querySelector<HTMLElement>(":focus")?.blur(); } };
  const onKey = (e: KeyboardEvent) => {
    const at = tops.findIndex((m) => m.id === (open?.[0] ?? ring)), step = (d: number) => { const m = tops[(at + d + tops.length) % tops.length]; if (open) show(m.id, true); else focusTop(m.id); };
    let own = true;
    if (e.key === "Escape") {
      if (!open) { (e.target as HTMLElement).blur(); setRing(null); }
      else if (open.length > 1) { setCursor(open[open.length - 1]); setOpen(open.slice(0, -1)); }
      else close();
    } else if (open && top && menuKey(e, top.entries, open.slice(1), cursor, { path: (p) => setOpen([open[0], ...p]), cursor: setCursor, run })) own = true;
    else if (e.key === "ArrowRight" && tops.length > 1) step(1);
    else if (e.key === "ArrowLeft" && tops.length > 1) step(-1);
    else if (!open && at >= 0 && (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ")) show(tops[at].id, true);
    else own = false;
    if (own) { e.preventDefault(); e.stopPropagation(); }
  };
  keys_.current = (e) => { if (open) onKey(e); };
  return (
    <div ref={host} role={flat ? undefined : "menubar"} className={cx("mn-menubar", folded && "mn-menubar--folded")} onKeyDown={onKey} onPointerDown={(e) => e.stopPropagation()}>
      {/* The board takes Esc for itself unless something lies over the frame (FramePage looks for this class). */}
      {open && <i hidden className="oc-floating" />}
      {tops.map((m) => (
        <span key={m.id} className="mn-top-host">
          <button type="button" data-top={m.id} role="menuitem" aria-haspopup="menu" aria-expanded={open?.[0] === m.id} aria-label={folded && !flat ? "Menu" : undefined} title={folded && !flat ? "Menu" : undefined}
            className={as ? cx("oc-btn", `oc-btn--${as}`, "oc-btn--sm", open?.[0] === m.id && "is-selected") : cx("mn-top", folded && "mn-top--icon", open?.[0] === m.id && "is-open")} tabIndex={ring === m.id || (!ring && m === tops[0]) ? 0 : -1}
            onClick={() => (open?.[0] === m.id ? close() : show(m.id, false))} onPointerEnter={() => { if (open && open[0] !== m.id) show(m.id, false); }} onFocus={() => setRing(m.id)}>
            {folded ? button ?? <Icon name="menu" /> : m.label}
          </button>
          {open?.[0] === m.id && <List entries={m.entries} depth={0} path={open.slice(1)} cursor={cursor} keys={keys} onPath={(p) => setOpen([m.id, ...p])} onCursor={setCursor} onRun={run} />}
        </span>
      ))}
    </div>
  );
}

/** Menus laid open side by side, each with its name: what a window's menus hold, to read in one look. Nothing floats. */
export function MenuSheet({ menus }: { menus: TopMenu[] }) {
  const none = { still: true, path: [], cursor: null, onPath: () => {}, onCursor: () => {}, onRun: () => {} };
  return (
    <div className="mn-sheet">
      {menus.map((m) => (
        <div key={m.id} className="mn-sheet__col">
          <strong>{m.label}</strong>
          <List {...none} entries={m.entries} depth={0} />
          {m.entries.filter(isItem).filter((i) => i.sub).map((i) => (
            <div key={i.id} className="mn-sheet__sub"><span>{m.label} › {i.label}</span><List {...none} entries={i.sub!} depth={0} />
              {i.sub!.filter(isItem).filter((x) => x.sub).map((x) => <div key={x.id} className="mn-sheet__sub"><span>{i.label} › {x.label}</span><List {...none} entries={x.sub!} depth={0} /></div>)}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** A menu for a touch screen: one list at a time. A group is entered, and the first row goes back. */
export function DrillMenu({ menus, open: first }: { menus: TopMenu[]; open?: string[] }) {
  const [path, setPath] = useState<string[] | null>(first ?? null), host = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const page = host.current?.ownerDocument;
    const down = (e: PointerEvent) => { if (!host.current?.contains(e.target as Node)) setPath(null); };
    page?.addEventListener("pointerdown", down, true);
    return () => page?.removeEventListener("pointerdown", down, true);
  }, []);
  const root: Entry[] = menus.map((m) => ({ id: m.id, label: m.label, sub: m.entries }));
  const all = levels(root, path ?? []), list = all[all.length - 1], here = path?.length ? all[all.length - 2].filter(isItem).find((i) => i.id === path[path.length - 1]) : undefined;
  const slot = list.some((e) => isItem(e) && (e.icon || e.checked != null));
  return (
    <span ref={host} className="mn-top-host">
      <button type="button" className={cx("oc-btn", "oc-btn--quiet", "oc-btn--sm", "oc-btn--icon", path && "is-selected")} aria-label="Menu" aria-haspopup="menu" aria-expanded={!!path} onClick={() => setPath(path ? null : [])}><Icon name="menu" /></button>
      {path && <div role="menu" className="oc-menu mn-menu mn-drill">
        {/* Android's back and the board's Esc belong to the menu while it is open (FramePage looks for this class). */}
        <i hidden className="oc-floating" />
        {here && <><button type="button" className="oc-menu__item mn-drill__back" onClick={() => setPath(path.slice(0, -1))}><Icon name="chevron-left" /><span className="oc-menu__label">{here.label}</span></button><div role="separator" className="oc-menu__sep" /></>}
        {list.map((e, n) => {
          if ("sep" in e) return <div key={n} role="separator" className="oc-menu__sep" />;
          if ("heading" in e) return <div key={n} className="oc-menu__heading">{e.heading}</div>;
          return (
            <button key={e.id} type="button" role={e.radio ? "menuitemradio" : e.checked != null ? "menuitemcheckbox" : "menuitem"} aria-checked={e.checked != null ? e.checked : undefined} disabled={e.disabled} className={cx("oc-menu__item", e.danger && "oc-menu__item--danger")}
              onClick={() => { if (e.sub) setPath([...path, e.id]); else { e.run?.(); if (e.checked == null || e.radio) setPath(null); } }}>
              {slot && (e.checked ? <Icon name="check" /> : e.icon ? <Icon name={e.icon} /> : <span className="oc-menu__slot" />)}
              <span className="oc-menu__label">{e.label}</span>
              {e.sub && <Icon name="chevron-right" size={12} />}
            </button>
          );
        })}
      </div>}
    </span>
  );
}
