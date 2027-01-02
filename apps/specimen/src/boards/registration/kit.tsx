// Small parts every frame of the board uses (#749): the boot screen's panel as the sign-in page draws it, with room
// for what the design system's `SignIn` has no place for yet, a page of text, and the marks of a default.
import type { ComponentChildren, ComponentType } from "preact";
import { Badge, Icon, Link, cx, type IconName } from "@openclapper/design";
import "./registration.css";

/** The people and the installation of the board's story. */
export const MIRA = { name: "Mira Okafor", email: "mira@example.com" } as const;
export const HOST = "studio.example.org", ADMIN_HOST = "admin.example.org", OPERATOR = "operator@example.org", FROM = "OpenClapper <no-reply@example.org>";

export const Rec = () => <Badge tone="accent" icon="star">Recommended</Badge>;
/** Marks something nobody was asked about: it stands unless the owner says no. */
export const Veto = () => <Badge icon="undo">Default · veto</Badge>;
/** A page of text and tables. */
export const Page = ({ children, className }: { children: ComponentChildren; className?: string }) => <div className={cx("rg-page", className)}>{children}</div>;
/** The same frame in the other theme, whatever the board's switch says. */
export const themed = (Inner: ComponentType, theme: "light" | "dark") => function Themed() { return <div className="rg-themed" data-theme={theme}><Inner /></div>; };

/**
 * The boot screen with its panel, as `SignIn` of the design system draws it (`oc-boot`): the brand, what the page is
 * for, and the page's own parts. `wide`: room for the 300 px of a Turnstile widget.
 */
export function Boot({ sub, wide, children }: { sub?: ComponentChildren; wide?: boolean; children: ComponentChildren }) {
  return (
    <div className="oc-boot">
      <form className={cx("oc-boot__panel", wide && "rg-wide")} onSubmit={(e) => e.preventDefault()}>
        <div className="oc-boot__head"><span className="oc-boot__brand">OpenClapper</span></div>
        {sub && <p className="oc-boot__sub">{sub}</p>}
        {children}
      </form>
    </div>
  );
}
/** What a page without a form says first. */
export const Title = ({ icon, children }: { icon: IconName; children: ComponentChildren }) => <h2 className="rg-title"><Icon name={icon} size={20} />{children}</h2>;
export const Text = ({ children }: { children: ComponentChildren }) => <p className="rg-text">{children}</p>;
/** The small print under a form. */
export const Fine = ({ children }: { children: ComponentChildren }) => <p className="rg-fine">{children}</p>;
/** A link that goes to another page of the sign-in: drawn only, it leads nowhere on the board. */
export const Go = ({ children, onClick }: { children: ComponentChildren; onClick?: () => void }) => <Link role="button" tabIndex={0} onClick={onClick}>{children}</Link>;
/** The row of links at the foot of a panel. */
export const Foot = ({ children }: { children: ComponentChildren }) => <div className="oc-boot__foot rg-foot">{children}</div>;
/** Where the Turnstile widget stands when the installation has its keys: 300 × 65, drawn by Cloudflare, not by us. */
export const Turnstile = () => <div className="rg-turnstile" aria-label="Cloudflare Turnstile"><Icon name="lock" size={20} /><span>Cloudflare Turnstile<br /><small>300 × 65 · if set up</small></span></div>;
