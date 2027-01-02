import type { ComponentChildren, JSX } from "preact";
import { Icon } from "../core/Icon";
import type { IconName } from "../core/glyphs";
import { cx } from "../util";
import { EnvMarker } from "./EnvMarker";

/**
 * The boot screen with its one panel: the brand, what the page is for, and the page's own parts. What one sees before one
 * is signed in stands in it: signing in (`SignIn`), registering, a new password, what the link of a mail opened.
 */
export interface BootPanelProps extends Omit<JSX.HTMLAttributes<HTMLDivElement>, "onSubmit"> {
  env?: "production" | "staging" | "development";
  /** What the page is for, under the brand. */
  sub?: ComponentChildren;
  /** What the page has to say before anything else: a Banner. */
  notice?: ComponentChildren;
  /** Where else to go, at the foot: Links. One alone stands at the right. */
  links?: ComponentChildren;
  /** Room for a widget 300 px wide, or two recovery codes beside each other. */
  wide?: boolean;
  onSubmit?: () => void;
  children?: ComponentChildren;
}

export function BootPanel({ env, sub, notice, links, wide, onSubmit, children, className, ...rest }: BootPanelProps) {
  return (
    <div className={cx("oc-boot", className)} {...rest}>
      <form className={cx("oc-boot__panel", wide && "oc-boot__panel--wide")} onSubmit={(e) => { e.preventDefault(); onSubmit?.(); }}>
        <div className="oc-boot__head"><span className="oc-boot__brand">OpenClapper</span>{env && env !== "production" && <EnvMarker env={env} />}</div>
        {sub && <p className="oc-boot__sub">{sub}</p>}
        {notice}
        {children}
        {links && <div className="oc-boot__foot oc-boot__links">{links}</div>}
      </form>
    </div>
  );
}

/** What a page without a form says first. */
export const BootTitle = ({ icon, children }: { icon: IconName; children: ComponentChildren }) => <h2 className="oc-boot__title"><Icon name={icon} size={20} />{children}</h2>;
/** A paragraph on the panel; `fine`: the small print under a form. */
export const BootText = ({ fine, children }: { fine?: boolean; children: ComponentChildren }) => <p className={fine ? "oc-boot__fine" : "oc-boot__text"}>{children}</p>;
/** Between two ways to do the same thing. */
export const BootOr = () => <div className="oc-boot__or">or</div>;
