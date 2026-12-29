import type { ComponentChildren } from "preact";
import { useRef, useState } from "preact/hooks";
import { Floating } from "./Floating";
import { Button } from "../actions/Button";
import type { IconName } from "../core/glyphs";
import { cx } from "../util";
import { Menu, type MenuItemData } from "./Menu";
import { useMenuKeys } from "./menuKeys";

/** A button that opens a menu below it. */
export interface DropdownMenuProps {
  label?: ComponentChildren;
  icon?: IconName;
  variant?: "secondary" | "primary" | "quiet";
  size?: "sm" | "md" | "lg";
  items: MenuItemData[];
  onSelect?: (id: string) => void;
  align?: "start" | "end";
  disabled?: boolean;
  /** What it is for, where its label says what is chosen. */
  title?: string;
  defaultOpen?: boolean;
  className?: string;
}

/** The open menu: its keys (`useMenuKeys`) live as long as it does. */
function OpenMenu({ items, keys, onSelect, onClose }: { items: MenuItemData[]; keys: boolean; onSelect: (id: string) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useMenuKeys(box, onClose, keys);
  return <Menu menuRef={box} items={items} onSelect={onSelect} />;
}

export function DropdownMenu({ label, icon, variant = "secondary", size = "md", items = [], onSelect, align = "start", defaultOpen, disabled, title, className }: DropdownMenuProps) {
  const [open, setOpen] = useState(!!defaultOpen), keys = useRef(false);
  const host = useRef<HTMLSpanElement>(null);
  const show = (withKeys: boolean) => { keys.current = withKeys; setOpen(true); };
  return (
    <span ref={host} className={cx("oc-menu-host", align === "end" && "oc-menu-host--end", className)} onKeyDown={(e) => { if (e.key === "ArrowDown" && !open && !e.altKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); e.stopPropagation(); show(true); } }}>
      <Button variant={variant} size={size} icon={icon} iconAfter={label ? "chevron-down" : undefined} label={label ? undefined : title ?? "Menu"} title={title} disabled={disabled} aria-haspopup="menu" aria-expanded={open} onClick={(e) => (open ? setOpen(false) : show(e.detail === 0))}>{label}</Button>
      {open && <Floating anchor={host} align={align} onDismiss={() => setOpen(false)}><OpenMenu items={items} keys={keys.current} onClose={() => setOpen(false)} onSelect={(id) => { setOpen(false); if (onSelect) onSelect(id); }} /></Floating>}
    </span>
  );
}
