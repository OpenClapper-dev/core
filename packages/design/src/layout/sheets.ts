// When a window's panels leave its sides (docs/design.md, "On a small screen"): there the middle has the screen, and a
// panel is a sheet, one at a time. Pure.

/** Where the sheet opens: below the middle on an upright screen, beside it on one held sideways. */
export type DockSheets = "below" | "side";

/** Narrower than this, in px, two side panels leave the middle less than half. */
export const SHEETS_BELOW = 900;

/**
 * Whether a page this wide shows its panels as sheets, and where. It goes by the screen's own shape, not the page's:
 * the keyboard on the screen makes a page low, and the sheet one types in must not move then.
 */
export const sheetsFor = (width: number, screen: { width: number; height: number }): DockSheets | undefined =>
  width >= SHEETS_BELOW ? undefined : screen.width > screen.height ? "side" : "below";

/** How much of the length a sheet takes, kept so that the middle and the sheet can both be used; pulled below `SHUT` it closes. */
const LEAST = 0.25, MOST = 0.85;
export const SHUT = 0.15;
export const sheetShare = (px: number, whole: number): number => (whole > 0 ? Math.min(MOST, Math.max(LEAST, px / whole)) : LEAST);
