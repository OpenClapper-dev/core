// Small parts every frame of the Team board uses: the proposed glyphs (not in the design system yet, so the board
// draws them itself), the icons of a person and of the files around one, a page of text, the marks of a default.
import type { ComponentChildren, ComponentType } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";
import { AppIcon, AppWindow, Avatar, Badge, Icon, TYPE_COLORS, TYPE_GLYPHS, cx, type IconName } from "@openclapper/design";
import { useParam } from "../../board";
import { portrait, type Person } from "./data";
import "./team.css";

/**
 * The candidates for the glyph of Person and Team, on the 24 grid with a 2 px stroke like the set. `pass`: a crew
 * pass on its clip. `chair`: a director's chair. `portrait`: a head in a frame.
 */
export const CANDIDATES = {
  pass: { name: "Crew pass", path: '<path d="M7 6h10a2 2 0 0 1 2 2v11a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2"/><path d="M10 6v-2a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v2"/><path d="M10 11.5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"/><path d="M9 18a3 2.5 0 0 1 6 0"/>' },
  chair: { name: "Director's chair", path: '<path d="M7 4v8"/><path d="M17 4v8"/><path d="M7 5h10v3h-10z"/><path d="M4 12h16"/><path d="M7 12l10 8"/><path d="M17 12l-10 8"/>' },
  portrait: { name: "Portrait", path: '<path d="M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2z"/><path d="M9.5 10a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0"/><path d="M7.5 20v-1a3 3 0 0 1 3 -3h3a3 3 0 0 1 3 3v1"/>' },
} as const;
export type Candidate = keyof typeof CANDIDATES;
/** Tabler's `phone` and `mail`, which the set does not have yet: the field types "phone" and "e-mail" need them. */
const PHONE = '<path d="M5 4h4l2 5l-2.5 1.5a11 11 0 0 0 5 5l1.5 -2.5l5 2v4a2 2 0 0 1 -2 2a16 16 0 0 1 -15 -15a2 2 0 0 1 2 -2"/>';
const MAIL = '<path d="M3 7a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-10"/><path d="M3 7l9 6l9 -6"/>';

/**
 * Stand-ins among the set's names for the three glyphs it lacks: design-system parts take a glyph by its name only, so
 * the board asks for these and `withGlyphs` redraws them. None of the three is used for itself on this board.
 */
export const TEAM: IconName = "flag", CALL: IconName = "bookmark", MAILTO: IconName = "heart";
const BY_TABLER: Record<string, (c: Candidate) => string> = { flag: (c) => CANDIDATES[c].path, bookmark: () => PHONE, heart: () => MAIL };

/** The glyph of Person and Team, kept in the link (`?glyph=chair`): the board's one switch. */
export function useGlyph(): { value: Candidate; pick: (v: string) => void } {
  const [v, pick] = useParam("glyph", "pass");
  return { value: v in CANDIDATES ? (v as Candidate) : "pass", pick };
}
/** A frame with the proposed glyphs drawn wherever a stand-in was asked for, also in what is rendered later. */
export const withGlyphs = (Inner: ComponentType, fixed?: Candidate) => function WithGlyphs() {
  const ref = useRef<HTMLDivElement>(null), chosen = useGlyph().value, glyph = fixed ?? chosen;
  useLayoutEffect(() => {
    const el = ref.current!;
    const redraw = () => {
      for (const svg of el.querySelectorAll<SVGElement>("svg.oc-icon")) {
        const name = svg.dataset.tabler ?? "", draw = BY_TABLER[name], mark = `${name}:${glyph}`;
        if (draw && svg.dataset.tm !== mark) { svg.innerHTML = draw(glyph); svg.dataset.tm = mark; }
      }
    };
    redraw();
    const seen = new MutationObserver(redraw);
    seen.observe(el, { childList: true, subtree: true });
    return () => seen.disconnect();
  }, [glyph]);
  return <div ref={ref} className="tm-scope"><Inner /></div>;
};

/** The colour of Team and Person: every one of the fifteen is taken, so it shares Camera layouts' cyan (a default to veto). */
export const TEAM_COLOR = 10;
/** The Team app's icon (striped), a person's (plain) or the default folder's. */
export const TeamIcon = ({ kind, size = 20 }: { kind: "app" | "file" | "folder"; size?: number }) => <AppIcon kind={kind} glyph={TEAM} color={TEAM_COLOR} size={size} />;
/** A person in a row: the slate with their portrait, or with the glyph while they have no photo. */
export function PersonIcon({ p, size = 24 }: { p: Person; size?: number }) {
  return <AppIcon kind="file" glyph={TEAM} color={TEAM_COLOR} size={size} picture={p.hue === undefined ? undefined : <img src={portrait(p.hue)} alt="" />} />;
}
/** A person where a face says more than a slate: the phone's list, a chip, a document. */
export const Face = ({ p, size = "md" }: { p: Person; size?: "sm" | "md" | "lg" }) => <Avatar name={p.name} size={size} src={p.hue === undefined ? undefined : portrait(p.hue)} />;
/** A file of another type, by its type's glyph and colour. */
export const FileArt = ({ type, size = 20 }: { type: keyof typeof TYPE_GLYPHS; size?: number }) => <AppIcon kind="file" glyph={TYPE_GLYPHS[type]} color={TYPE_COLORS[type] ?? 0} size={size} />;
/** A reference as the chip a property shows it with. */
export function Ref({ icon, children, says, onRemove }: { icon: ComponentChildren; children: ComponentChildren; says?: ComponentChildren; onRemove?: boolean }) {
  return <span className="tm-ref">{icon}<span className="tm-ref__name">{children}</span>{says && <span className="tm-quiet">{says}</span>}{onRemove && <Icon name="close" size={12} />}</span>;
}

export const Rec = () => <Badge tone="accent" icon="star">Recommended</Badge>;
/** Marks something nobody was asked about: it stands unless the owner says no. */
export const Veto = () => <Badge icon="undo">Default · veto</Badge>;
/** A window of the Studio filling its frame: the title bar carries the icon, the name and the menus of the `AppFrame` inside. */
export const Win = ({ title, children }: { title: string; children: ComponentChildren }) => <div className="tm-fill"><AppWindow title={title} resizable={false} onClose={() => {}} onMinimize={() => {}} onMaximize={() => {}} style={{ left: 0, top: 0, right: 0, bottom: 0, minWidth: 0 }}>{children}</AppWindow></div>;
/** A page of text and tables. */
export const Page = ({ children, className }: { children: ComponentChildren; className?: string }) => <div className={cx("tm-page", className)}>{children}</div>;
/** What would change a default: the setting's name and where it is. */
export const Setting = ({ children }: { children: ComponentChildren }) => <p className="tm-setting"><Icon name="sliders" /><span><strong>Setting:</strong> {children}</span></p>;
/** The same frame in the other theme, whatever the board's switch says. */
export const themed = (Inner: ComponentType, theme: "light" | "dark") => function Themed() { return <div className="tm-themed" data-theme={theme}><Inner /></div>; };
/** Sun and Set side by side. */
export const both = (Inner: ComponentType) => function Both() { return <div className="tm-halves"><div data-theme="light"><Inner /></div><div data-theme="dark"><Inner /></div></div>; };
