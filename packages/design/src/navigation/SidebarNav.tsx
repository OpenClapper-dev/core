import { Fragment, type ComponentChildren, type JSX, type VNode } from "preact";
import { Icon } from "../core/Icon";
import type { IconName } from "../core/glyphs";
import { cx } from "../util";

/** The left navigation of a browser-style app: grouped rows with an icon and an optional count. */
export interface SidebarNavProps extends Omit<JSX.HTMLAttributes<HTMLElement>, "onChange" | "value"> {
  sections: { label?: string; items: { id: string; label: string; /** A glyph, or an icon of any kind at 16 px (a folder's). */ icon?: IconName | VNode; count?: number; /** In place of the label while the name is edited (`NameEdit`). */ nameEdit?: ComponentChildren }[] }[];
  value?: string;
  onChange?: (id: string) => void;
  /** More for one item's button: its context menu, what a middle click does. */
  itemProps?: (id: string) => JSX.HTMLAttributes<HTMLButtonElement> | undefined;
}

export function SidebarNav({ sections = [], value, onChange, itemProps, className, ...rest }: SidebarNavProps) {
  return (
    <nav className={cx("oc-nav", className)} {...rest}>
      {sections.map((s, i) => (
        <Fragment key={i}>
          {s.label && <div className="oc-nav__label">{s.label}</div>}
          {s.items.map(it => { const more = itemProps?.(it.id); return it.nameEdit ? (
            // Not a button meanwhile: a button takes the space bar from a field inside it.
            <div key={it.id} className="oc-nav__item" aria-current={it.id === value ? "true" : undefined}>{typeof it.icon === "string" ? <Icon name={it.icon} /> : it.icon}<span className="oc-nav__text is-edited">{it.nameEdit}</span></div>
          ) : (
            <button key={it.id} {...more} data-menurow={more?.onContextMenu ? "" : undefined} type="button" className="oc-nav__item" aria-current={it.id === value ? "true" : undefined} onClick={() => onChange && onChange(it.id)}>
              {typeof it.icon === "string" ? <Icon name={it.icon} /> : it.icon}<span className="oc-nav__text">{it.label}</span>{it.count != null && <span className="oc-nav__count">{it.count}</span>}
            </button>
          ); })}
        </Fragment>
      ))}
    </nav>
  );
}
