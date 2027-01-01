import type { Root } from "./api.ts";

/**
 * The places of the Studio (#748, docs/features/home.md): a project by its id, or the account's own Home. Each is a desktop
 * of its own in the same shell; an app is told its place as `projectId` and reads its files through `placeRoot`.
 */
export const HOME = "home";
export const isHome = (place: string | null): boolean => place === HOME;
/** The root of files a place shows. */
export const placeRoot = (place: string): Root => (place === HOME ? "home" : { project: place });
/** The place a file is at work in. */
export const placeOf = (f: { project_id: string | null }): string => f.project_id ?? HOME;
