import type { RefObject } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { Icon } from "../core/Icon";
import type { IconName } from "../core/glyphs";
import { useView } from "../core/view";
import { cx } from "../util";
import { Floating } from "./Floating";
import { entryOf, Menu, runEntry, staysOpen, type MenuEntry } from "./Menu";
import { useMenuKeys } from "./menuKeys";
import { stepBack, useStepBack } from "./stepBack";

/** One menu of a bar. */
export interface BarMenu { id: string; label: string; items: MenuEntry[] }

/**
 * A window's row of menus. Alt (pressed and let go alone) and F10 put the keyboard on the first one, and again back to
 * where it was; ← and → go along the row, ↓ and Enter open one, a letter goes to the menu that starts with it.
 */
export interface MenuBarProps {
  menus: BarMenu[];
  /** All of them behind one button, each a submenu: for a title bar without room for the row. */
  folded?: boolean;
  /** Alt and F10 are for this one: its window has the focus. */
  active?: boolean;
  /** Told the row as it is laid out unfolded, folded or not, to see whether there is room for it. */
  ruler?: RefObject<HTMLSpanElement>;
}

/** The open menu: its keys live as long as it does. */
function OpenMenu({ items, keys, label, onPick, onClose, beside }: { items: MenuEntry[]; keys: boolean; label: string; onPick: (id: string) => void; onClose: () => void; beside?: (d: 1 | -1) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useMenuKeys(box, onClose, keys, beside);
  return <Menu menuRef={box} aria-label={label} items={items} onSelect={onPick} />;
}

const FOLDED = "folded";
export function MenuBar({ menus, folded, active = true, ruler }: MenuBarProps) {
  const tops: BarMenu[] = folded ? [{ id: FOLDED, label: "Menu", items: menus.map((m) => ({ id: `menu.${m.id}`, label: m.label, items: m.items })) }] : menus;
  const [open, setOpen] = useState<{ id: string; keys: boolean } | null>(null), [at, setAt] = useState<string | null>(null);
  const host = useRef<HTMLDivElement>(null), anchor = useRef<HTMLButtonElement | null>(null), view = useView();
  /** Where the keyboard was before Alt or F10 took it here. */
  const back = useRef<HTMLElement | null>(null);
  const top = open && tops.find((m) => m.id === open.id), first = tops[0]?.id;
  const button = (id: string) => host.current?.querySelector<HTMLButtonElement>(`[data-top="${id}"]`) ?? null;
  const show = (id: string, keys: boolean) => { anchor.current = button(id); setAt(id); setOpen({ id, keys }); };
  const focusTop = (id: string) => { setAt(id); button(id)?.focus({ preventScroll: true }); };
  const inside = () => !!host.current?.contains(host.current.ownerDocument.activeElement);
  const enter = () => { const f = host.current?.ownerDocument.activeElement as HTMLElement | null; if (!inside()) back.current = f; if (first) focusTop(first); };
  const leave = () => { setOpen(null); const f = host.current?.ownerDocument.activeElement as HTMLElement | null, to = back.current; back.current = null; if (to?.isConnected && to !== to.ownerDocument.body) to.focus({ preventScroll: true }); else if (inside()) f?.blur(); };
  const step = (from: string, d: 1 | -1) => tops[(tops.findIndex((m) => m.id === from) + d + tops.length) % tops.length].id;
  const beside = (d: 1 | -1) => { if (tops.length > 1 && open) show(step(open.id, d), true); };
  const pick = (id: string) => {
    const all = top!.items;
    if (staysOpen(entryOf(all, id))) { runEntry(all, id); return; }
    // The keyboard is where it was before the command runs: what it opens or edits may take it from there.
    if (back.current) leave(); else setOpen(null);
    runEntry(all, id);
  };

  const now = useRef({ enter, leave, inside });
  now.current = { enter, leave, inside };
  // Closed again when the window is left, or the menus fold under it.
  useEffect(() => { if (!active) setOpen(null); }, [active]);
  useEffect(() => { setOpen(null); }, [folded]);
  useEffect(() => {
    if (!active) return undefined;
    let alone = false, held = false;
    const go = () => { if (now.current.inside() || back.current) now.current.leave(); else now.current.enter(); };
    // A dialog has the keys to itself.
    const free = () => !view.document.querySelector("[aria-modal=true]");
    const down = (e: KeyboardEvent) => {
      // Alt counts alone: with another key, the mouse or the wheel it is theirs. Taken from the browser, which would go to a menu of its own.
      alone = e.key === "Alt" && !e.ctrlKey && !e.shiftKey && !e.metaKey && !held && (alone || !e.repeat) && free();
      if (alone) e.preventDefault();
      if (e.key === "F10" && !e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey && free()) { e.preventDefault(); go(); }
    };
    const up = (e: KeyboardEvent) => { if (e.key !== "Alt" || !alone) return; alone = false; e.preventDefault(); go(); };
    const not = () => { alone = false; }, press = () => { alone = false; held = true; }, release = () => { alone = false; held = false; };
    // Seen before what keeps the key for itself (Alt with an arrow moves an item of a list).
    const other = (e: KeyboardEvent) => { if (e.key !== "Alt") alone = false; };
    view.addEventListener("keydown", other, true); view.addEventListener("keydown", down); view.addEventListener("keyup", up); view.addEventListener("blur", not); view.addEventListener("wheel", not, { passive: true });
    view.addEventListener("pointerdown", press, true); view.addEventListener("pointerup", release, true); view.addEventListener("pointercancel", release, true);
    return () => {
      view.removeEventListener("keydown", other, true); view.removeEventListener("keydown", down); view.removeEventListener("keyup", up); view.removeEventListener("blur", not); view.removeEventListener("wheel", not);
      view.removeEventListener("pointerdown", press, true); view.removeEventListener("pointerup", release, true); view.removeEventListener("pointercancel", release, true);
    };
  }, [active, view]);

  const onKey = (e: KeyboardEvent) => {
    const id = (e.target as HTMLElement).dataset.top;
    if (!id || open || e.altKey || e.ctrlKey || e.metaKey) return;
    const letter = e.key.length === 1 && e.key !== " " ? tops.find((m) => m.label.toLowerCase().startsWith(e.key.toLowerCase())) : undefined;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") focusTop(step(id, e.key === "ArrowRight" ? 1 : -1));
    else if (e.key === "Home" || e.key === "End") focusTop(tops[e.key === "Home" ? 0 : tops.length - 1].id);
    else if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") show(id, true);
    else if (e.key === "Escape") leave();
    else if (letter) show(letter.id, true);
    else if (e.key.length > 1) return;
    e.preventDefault(); e.stopPropagation();
  };
  return (
    // The mouse leaves the keyboard where it is: closed again, the next key is the window's, not the row's.
    <div ref={host} role="menubar" className="oc-menubar" onKeyDown={onKey} onMouseDown={(e) => e.preventDefault()}>
      {tops.map((m) => (
        <button key={m.id} type="button" data-top={m.id} role="menuitem" aria-haspopup="menu" aria-expanded={open?.id === m.id} aria-label={folded ? m.label : undefined} title={folded ? m.label : undefined}
          className={cx("oc-menubar__top", folded && "oc-menubar__top--icon")} tabIndex={(at && tops.some((x) => x.id === at) ? at : first) === m.id ? 0 : -1}
          onClick={() => (open?.id === m.id ? setOpen(null) : show(m.id, false))} onPointerEnter={(e) => { if (e.pointerType !== "touch" && open && open.id !== m.id) show(m.id, false); }}>
          {folded ? <Icon name="menu" /> : m.label}
        </button>
      ))}
      {ruler && <span ref={ruler} className="oc-menubar__ruler" aria-hidden="true">{menus.map((m) => <span key={m.id} className="oc-menubar__top">{m.label}</span>)}</span>}
      {top && <Floating key={top.id} anchor={anchor} onDismiss={() => { back.current = null; setOpen(null); }}><OpenMenu key={top.id} label={top.label} items={top.items} keys={open!.keys} onPick={pick} onClose={() => setOpen(null)} beside={beside} /></Floating>}
    </div>
  );
}

/** Menus for a touch screen, behind one button: one list at a time. A group is entered, its first row goes back, as "back" does. */
export interface DrillMenuProps { menus: BarMenu[]; label?: string; icon?: IconName }
const BACK = "drill-back";
export function DrillMenu({ menus, label = "Menu", icon = "menu" }: DrillMenuProps) {
  const [path, setPath] = useState<string[] | null>(null), anchor = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={anchor} type="button" className="oc-btn oc-btn--quiet oc-btn--sm oc-btn--icon" aria-label={label} title={label} aria-haspopup="menu" aria-expanded={!!path} onClick={() => setPath(path ? null : [])}><Icon name={icon} /></button>
      {path && <Floating anchor={anchor} onDismiss={() => setPath(null)}><Drill menus={menus} path={path} onPath={setPath} /></Floating>}
    </>
  );
}
function Drill({ menus, path, onPath }: { menus: BarMenu[]; path: string[]; onPath: (p: string[] | null) => void }) {
  const box = useRef<HTMLDivElement>(null), up = () => onPath(path.slice(0, -1));
  let list: MenuEntry[] = menus.map((m) => ({ id: `menu.${m.id}`, label: m.label, items: m.items })), name = "";
  // A group that went meanwhile: as far in as there is one.
  for (const id of path) { const e = list.find((x) => !x.separator && x.heading == null && x.id === id); if (!e || !("items" in e) || !e.items) break; list = e.items; name = e.label ?? ""; }
  useStepBack(path.length ? up : null);
  useMenuKeys(box, () => onPath(null));
  useLayoutEffect(() => { if (box.current) box.current.scrollTop = 0; }, [path.length]);
  // Without the keys: there are none to press.
  const items = list.map((e) => (e.separator || e.heading != null ? e : { ...e, kbd: undefined }));
  return <Menu menuRef={box} className="oc-menu--drill" aria-label={name || "Menu"} items={name ? [{ id: BACK, label: name, icon: "chevron-left" }, { separator: true }, ...items] : items} onInto={(id) => onPath([...path, id])}
    onSelect={(id) => { if (id === BACK) stepBack(); else { if (!staysOpen(entryOf(list, id))) onPath(null); runEntry(list, id); } }} />;
}
