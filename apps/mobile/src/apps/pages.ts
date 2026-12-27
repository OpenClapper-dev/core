import { BREAKDOWN_TYPES } from "@openclapper/model";

/** The types with a page on the phone (FilePage.tsx). Apart from it, so that a page can ask without importing them all. */
export const PAGES: readonly string[] = ["photo", "sketch", "board", "shot", "set", "location", ...BREAKDOWN_TYPES];
export const hasPage = (type: string) => PAGES.includes(type);
