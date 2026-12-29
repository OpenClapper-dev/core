import { useEffect, useRef } from "preact/hooks";
import { Menu, type MenuProps } from "./Menu";
import { isInSubmenu, useMenuKeys } from "./menuKeys";
import { useStepBack } from "./stepBack";

/** A menu at the pointer, opened by right-click; closes on outside press or Escape. Its keys: `useMenuKeys`. */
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
  useMenuKeys(box, onClose, keyboard);
  useEffect(() => {
    if (!onClose) return undefined;
    const close = (e: Event) => { if (!isInSubmenu(e.target)) onClose(); };
    const doc = box.current!.ownerDocument;
    doc.addEventListener("pointerdown", close);
    return () => doc.removeEventListener("pointerdown", close);
  }, [onClose]);
  return <Menu menuRef={box} className="oc-menu--context" style={{ left: x, top: y }} items={items} onSelect={onSelect} onPointerDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()} {...rest} />;
}
