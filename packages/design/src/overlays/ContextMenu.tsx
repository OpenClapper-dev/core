import type { JSX } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { Menu, type MenuProps } from "./Menu";
import { useStepBack } from "./stepBack";

/** A menu at the pointer, opened by right-click; closes on outside press or Escape. The arrows, Home and End move in it once it has the focus. */
export interface ContextMenuProps extends Omit<MenuProps, "items" | "onSelect"> {
  items: MenuProps["items"];
  x: number;
  y: number;
  onSelect?: (id: string) => void;
  onClose?: () => void;
  /** Opened with a key: it takes the focus, and gives it back when it closes. */
  keyboard?: boolean;
}

export function ContextMenu({ items = [], x = 0, y = 0, onSelect, onClose, keyboard, ...rest }: ContextMenuProps) {
  const box = useRef<HTMLDivElement>(null);
  useStepBack(onClose);
  useEffect(() => {
    if (!onClose) return undefined;
    // Esc closes the menu and does nothing else: the app's own Esc would clear what the menu was opened for.
    const close = (e: Event) => { if (e.type === "keydown") { if ((e as KeyboardEvent).key !== "Escape") return; e.preventDefault(); } onClose(); };
    const doc = box.current!.ownerDocument;
    doc.addEventListener("pointerdown", close); doc.addEventListener("keydown", close);
    return () => { doc.removeEventListener("pointerdown", close); doc.removeEventListener("keydown", close); };
  }, [onClose]);
  const entries = () => [...box.current!.querySelectorAll<HTMLButtonElement>(".oc-menu__item:not(:disabled)")];
  useEffect(() => {
    if (!keyboard) return undefined;
    const el = box.current!, before = el.ownerDocument.activeElement as HTMLElement | null;
    entries()[0]?.focus();
    // Not when the chosen entry put the focus somewhere of its own (a name to edit).
    return () => { if (el.contains(el.ownerDocument.activeElement)) before?.focus(); };
  }, []);
  const keys = (e: JSX.TargetedKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Tab") { e.preventDefault(); onClose?.(); return; }
    const list = entries(), at = list.indexOf(box.current!.ownerDocument.activeElement as HTMLButtonElement);
    const to = e.key === "ArrowDown" ? (at + 1) % list.length : e.key === "ArrowUp" ? (at <= 0 ? list.length : at) - 1 : e.key === "Home" ? 0 : e.key === "End" ? list.length - 1 : -1;
    if (to >= 0) { e.preventDefault(); list[to]?.focus(); }
  };
  return <Menu menuRef={box} className="oc-menu--context" style={{ left: x, top: y }} items={items} onSelect={onSelect} onPointerDown={(e) => e.stopPropagation()} onKeyDown={keys} onContextMenu={(e) => e.preventDefault()} {...rest} />;
}
