// The candidate glyphs of the board (#735), kept here until one is chosen: then it moves to `glyphs.ts` of the design
// system. Each is [where it comes from, inner SVG markup] like the entries there: a Tabler 3.51 name, or "custom" for
// one drawn in-house to Tabler's rules (24 grid, stroke 2, round caps and joins).
import type { JSX } from "preact";
import { AppIcon, cx, GLYPHS, Icon, type IconName } from "@openclapper/design";

export const CANDIDATES = {
  // The project, while shots keep the clapperboard.
  "p-reel": ["custom", '<path d="M3 11a8 8 0 1 0 16 0a8 8 0 1 0 -16 0"/><path d="M11 19h10"/><path d="M11 6.5h.01"/><path d="M15.5 11h.01"/><path d="M11 15.5h.01"/><path d="M6.5 11h.01"/>'],
  "p-chair": ["chair-director", '<path d="M6 21l12 -9"/><path d="M6 12l12 9"/><path d="M5 12h14"/><path d="M6 3v9"/><path d="M18 3v9"/><path d="M6 8h12"/><path d="M6 5h12"/>'],
  "p-folder": ["folder-star", '<path d="M10 19h-5a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2h4l3 3h7a2 2 0 0 1 2 2v2.5"/><path d="M17.8 20.817l-2.172 1.138a.392 .392 0 0 1 -.568 -.41l.415 -2.411l-1.757 -1.707a.389 .389 0 0 1 .217 -.665l2.428 -.352l1.086 -2.193a.392 .392 0 0 1 .702 0l1.086 2.193l2.428 .352a.39 .39 0 0 1 .217 .665l-1.757 1.707l.414 2.41a.39 .39 0 0 1 -.567 .411l-2.172 -1.138"/>'],
  "p-star": ["custom", '<path d="M4 11h16v7a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2z"/><path d="M4 11l15.6 -3.1l-.5 -2.9a1 1 0 0 0 -1.2 -.8l-13.7 2.7a1 1 0 0 0 -.8 1.2z"/><path d="M12 13.2l.8 1.6l1.8 .3l-1.3 1.2l.3 1.8l-1.6 -.9l-1.6 .9l.3 -1.8l-1.3 -1.2l1.8 -.3z"/>'],
  // A shot, while the project keeps the clapperboard.
  "s-capture": ["capture", '<path d="M4 8v-2a2 2 0 0 1 2 -2h2"/><path d="M4 16v2a2 2 0 0 0 2 2h2"/><path d="M16 4h2a2 2 0 0 1 2 2v2"/><path d="M16 20h2a2 2 0 0 0 2 -2v-2"/><path d="M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0"/>'],
  "s-take": ["custom", '<path d="M16 4h2a2 2 0 0 1 2 2v2"/><path d="M20 16v2a2 2 0 0 1 -2 2h-2"/><path d="M8 20h-2a2 2 0 0 1 -2 -2v-2"/><path d="M4 8v-2a2 2 0 0 1 2 -2h2"/><path d="M10 8.5l5.5 3.5l-5.5 3.5z"/>'],
  "s-frame": ["custom", '<path d="M3 7a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2z"/><path d="M7 8.5h.01"/><path d="M12 8.5h.01"/><path d="M17 8.5h.01"/><path d="M7 15.5h.01"/><path d="M12 15.5h.01"/><path d="M17 15.5h.01"/>'],
  "s-camera": ["custom", '<path d="M4 11h10a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-10a1 1 0 0 1 -1 -1v-6a1 1 0 0 1 1 -1z"/><path d="M15 14l6 -2.5v7l-6 -2.5"/><path d="M3.5 6a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0"/><path d="M9.5 6a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0"/>'],
  // "More windows" of the taskbar, along the bar: Tabler's double chevrons.
  "more-x": ["chevrons-right", '<path d="M7 7l5 5l-5 5"/><path d="M13 7l5 5l-5 5"/>'],
  "more-y": ["chevrons-down", '<path d="M7 7l5 5l5 -5"/><path d="M7 13l5 5l5 -5"/>'],
} as const satisfies Record<string, readonly [string, string]>;

export type Candidate = keyof typeof CANDIDATES;
export type GlyphName = IconName | Candidate;
const isCandidate = (name: GlyphName): name is Candidate => name in CANDIDATES;

/** What the sheet says of a candidate: its name on the board and why it could stand for the thing. */
export const ABOUT: Record<Exclude<Candidate, "more-x" | "more-y">, { name: string; why: string }> = {
  "p-reel": { name: "Reel", why: "The whole film on one reel; round among the rectangles" },
  "p-chair": { name: "Director's chair", why: "The production; no other glyph has its outline" },
  "p-folder": { name: "Production folder", why: "A folder that is more than a folder; the star is small" },
  "p-star": { name: "Slate with a star", why: "Still a clapperboard: at 16 px the star is a dot" },
  "s-capture": { name: "Frame and subject", why: "What the camera frames; close to the focus glyphs" },
  "s-take": { name: "Take", why: "A frame that runs: corners and a play triangle" },
  "s-frame": { name: "Film frame", why: "One frame of the strip, with its perforation" },
  "s-camera": { name: "Cine camera", why: "The camera that takes it; close to the video glyph" },
};
/** Where a glyph comes from, in words. */
export const sourceOf = (name: GlyphName): string => { const from = isCandidate(name) ? CANDIDATES[name][0] : GLYPHS[name][0]; return from === "custom" ? "In-house" : `Tabler · ${from}`; };

/** A glyph of the design system or a candidate of this board, drawn as `Icon` draws it (the stroke follows the size). */
export function G({ name, size = 16, className, style }: { name: GlyphName; size?: number; className?: string; style?: JSX.CSSProperties }) {
  if (!isCandidate(name)) return <Icon name={name} size={size} className={className} style={style} />;
  const sw = size <= 12 ? 2.5 : size <= 16 ? 2 : size <= 24 ? 1.75 : 1.5;
  return <svg className={cx("oc-icon", className)} style={style} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={sw} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: CANDIDATES[name][1] }} />;
}

/** The slate of an app (striped) or a file (plain) with any glyph: `AppIcon`, and for a candidate its tile with the glyph laid on it where `AppIcon` puts its own. */
export function Slate({ kind, glyph, color, size = 20 }: { kind: "app" | "file"; glyph: GlyphName; color: number; size?: number }) {
  if (!isCandidate(glyph)) return <AppIcon kind={kind} glyph={glyph} color={color} size={size} />;
  const g = size <= 16 ? 10 : size <= 20 ? 12 : (() => { const e = 2 * Math.round((size * 0.53) / 2); return (size - e) % 2 === 0 ? e : e - 1; })();
  const bar = (size * 9) / 32, top = Math.round(bar + (size - bar - g) / 2);
  return (
    <span className="tb-slate" style={{ width: size, height: size }}>
      <AppIcon kind={kind} glyph="minus" color={color} size={size} />
      <G name={glyph} size={g} className="tb-slate__glyph" style={{ left: (size - g) / 2, top }} />
    </span>
  );
}
