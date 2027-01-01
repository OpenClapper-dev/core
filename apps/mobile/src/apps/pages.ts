import { BREAKDOWN_TYPES } from "@openclapper/model";

/** The types with a page on the phone (FilePage.tsx). */
export const PAGES: readonly string[] = ["photo", "sketch", "composition", "template", "board", "shot", "set", "location", "person", ...BREAKDOWN_TYPES];
export const hasPage = (type: string) => PAGES.includes(type);
