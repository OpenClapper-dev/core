// The glyphs the icons board proposes (#709, part B), not yet in the shared set: drawn to Tabler's rules (24 grid,
// 2 px stroke, round caps and joins, no fill, 2 px clear margin) as plain paths, so both clients can draw them as they
// draw every other glyph. Three are Tabler's own (v3.51.0), copied from its repository. The board's frames register
// them in their own page (`useGlyphs`), so the real components (`AppIcon`, `Taskbar`, `BottomTabs`) draw them; the
// set in `packages/design` is untouched.
import { GLYPHS, type IconName } from "@openclapper/design";

const now = (name: IconName): string => GLYPHS[name][1];
/** A path of a glyph dashed: its contour, where the others stay solid. */
const dashed = (markup: string, which: number[]): string => { let n = -1; return markup.replace(/<path /g, (m) => (which.includes(++n) ? '<path stroke-dasharray="2 3.4" ' : m)); };
/** The mark of a derived type: a small diamond, in the upper right corner. */
const mark = (cx = 19.5, cy = 4.5) => `<path d="M${cx} ${cy - 2}l2 2l-2 2l-2 -2z"/>`;
const dot = (x: number, y: number) => `<path d="M${x - 1} ${y}a1 1 0 1 0 2 0a1 1 0 1 0 -2 0"/>`;

// A timeline as clips on two tracks: one clip above, two below that start later, with the cut between them.
const TRACKS = '<path d="M4 5h9a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-9a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1z"/><path d="M9 13h11a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-11a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1z"/><path d="M15 13v6"/>';
// A flow as what it is made of: two keyframes and the curve between them.
const FLOW = '<path d="M5 15l2 2l-2 2l-2 -2z"/><path d="M19 5l2 2l-2 2l-2 -2z"/><path d="M7 17c5.5 0 4.5 -10 10 -10"/>';
// A photo whose frame leaves the upper right corner to the mark.
const PHOTO_OPEN = '<path d="M15 8h.01"/><path d="M14 3h-8a3 3 0 0 0 -3 3v12a3 3 0 0 0 3 3h12a3 3 0 0 0 3 -3v-8"/><path d="M3 16l5 -5c.928 -.893 2.072 -.893 3 0l5 5"/><path d="M14 14l1 -1c.928 -.893 2.072 -.893 3 0l3 3"/>';
// Photos one behind the other: a smaller photo, and the edge of the next one above and to the right.
const PHOTO_STACK = '<path d="M11 12h.01"/><path d="M3 10a3 3 0 0 1 3 -3h8a3 3 0 0 1 3 3v8a3 3 0 0 1 -3 3h-8a3 3 0 0 1 -3 -3z"/><path d="M3 18l3.5 -3.5c.9 -.9 2.1 -.9 3 0l5.3 5.3"/><path d="M7 3h11a3 3 0 0 1 3 3v11"/>';
// Tabler's zigzag, drawn smaller and lower, so the mark has the corner.
const ZIGZAG_LOW = `<path d="M4 18l5 -6l4 4l4 -5"/>${dot(4, 18)}${dot(9, 12)}${dot(13, 16)}${dot(17, 11)}`;

export const NEW = {
  "x-tracks": ["custom", TRACKS],
  "x-flow": ["custom", FLOW],
  // Derived types, three ways (the board's row 3): the same mark for all, a symbol of their own, a dashed contour.
  "x-template-mark": ["custom", now("composition") + mark()],
  "x-template-dash": ["custom", dashed(now("composition"), [0, 1])],
  "x-collection-mark": ["custom", PHOTO_OPEN + mark()],
  "x-collection-own": ["custom", PHOTO_STACK],
  "x-collection-dash": ["custom", dashed(now("image"), [1])],
  "x-progression-mark": ["custom", TRACKS + mark()],
  "x-progression-own": ["custom", `${TRACKS}<path d="M18 2.5l3.5 2.5l-3.5 2.5z"/>`],
  "x-progression-dash": ["custom", dashed(TRACKS, [0, 1, 2])],
  "x-progression-zigzag": ["custom", ZIGZAG_LOW + mark()],
  "x-progression-zigzag-dash": ["custom", dashed(now("timeline"), [0])],
  "x-extra-mark": ["custom", now("character") + mark(20, 4)],
  "x-extra-own": ["custom", `${now("character")}<path d="M19.5 2v5"/><path d="M17 4.5h5"/>`],
  "x-extra-dash": ["custom", dashed(now("character"), [0, 4])],
  // Tabler's own, new to the set.
  "x-list-check": ["list-check", '<path d="M3.5 5.5l1.5 1.5l2.5 -2.5"/><path d="M3.5 11.5l1.5 1.5l2.5 -2.5"/><path d="M3.5 17.5l1.5 1.5l2.5 -2.5"/><path d="M11 6l9 0"/><path d="M11 12l9 0"/><path d="M11 18l9 0"/>'],
  "x-device-remote": ["device-remote", '<path d="M10 10a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"/><path d="M7 5a2 2 0 0 1 2 -2h6a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-6a2 2 0 0 1 -2 -2l0 -14"/><path d="M12 3v2"/><path d="M10 15v.01"/><path d="M10 18v.01"/><path d="M14 18v.01"/><path d="M14 15v.01"/>'],
  "x-sparkles": ["sparkles", '<path d="M16 18a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2m0 -12a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2m-7 12a6 6 0 0 1 6 -6a6 6 0 0 1 -6 -6a6 6 0 0 1 -6 6a6 6 0 0 1 6 6"/>'],
} as const satisfies Record<string, readonly [string, string]>;

export type NewName = keyof typeof NEW;
/** A proposed glyph's name where a component asks for one of the set's. */
export const x = (name: NewName): IconName => name as unknown as IconName;
export const isNew = (name: IconName): boolean => name.startsWith("x-");
/** Called by every frame of the board before it draws: the proposed glyphs join the set of this page only. */
export function useGlyphs() { Object.assign(GLYPHS as Record<string, readonly [string, string]>, NEW); }
