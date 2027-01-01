import { byTime, filesBelow, fixedRank, holdersOf, sortFiles, stackCollections } from "@openclapper/model";

/** Where a folder's icon sits on a card of this height, and how large it is. */
export const folderArt = (h: number) => ({ top: Math.round(h * 0.1), size: Math.min(64, Math.round(h * 0.4)) });
/**
 * How many lines of a folder's card its name and its count get, so that the text never runs over the icon (#748): one each
 * where there is room, then a second one for the count, which is the longer text, then for the name. `name`, `count`: the
 * heights of a line as the device's font size makes them; without room for both the count goes.
 */
export function cardLines(h: number, name: number, count: number): { name: number; count: number } {
  const { top, size } = folderArt(h), room = h - top - size - CARD_PAD, fits = (n: number, m: number) => n * name + m * count <= room;
  return !fits(1, 1) ? { name: 1, count: 0 } : !fits(1, 2) ? { name: 1, count: 1 } : { name: fits(2, 2) ? 2 : 1, count: 2 };
}
/** What the text's bar has above and below its lines, and the gap to the icon. */
const CARD_PAD = 10;

/**
 * What the phone's Files lists (docs/features/phone-app.md, "Files"), put together from the shared browser's rules
 * (`browse.ts` of the model). Pure, so `listing.test.ts` covers it.
 */
export interface Listed { id: string; type: string; name: string; container: string | null; internal_of?: string | null; fixed?: string | null; created_at: string; photo?: { taken_at: string | null } | null }

/** Records that belong to the project's settings: never among the files. */
const HIDDEN = ["property", "naming", "settings"];
/** The files one browses: nothing that lives inside another file, none of the project's settings. */
export const browsable = <F extends Listed>(files: readonly F[]): F[] => files.filter((f) => !f.internal_of && !HIDDEN.includes(f.type));

/** What a type's list takes: photos come with their collections. Null: every type. */
export const offeredBy = (type: string | null) => (f: { type: string }) => !type || f.type === type || (type === "photo" && f.type === "collection");

export const takenOf = (f: Listed) => f.photo?.taken_at ?? f.created_at;
/** A collection's photos, the older first. */
export const photosIn = <F extends Listed>(files: readonly F[], collection: string): F[] => files.filter((f) => f.type === "photo" && f.container === collection).sort((a, b) => byTime(takenOf(a), takenOf(b)));

/**
 * The files at one place. `type`: narrowed to it, with only the folders that hold something of it. `flat`: all of the
 * type without folders. `matches`: a search is on, which looks through everything below the place. Folders stand first,
 * the default ones before one's own and in their own order, as in the Studio;
 * by name (`order`: what a name counts as there, a scene's number), photos by when they were taken, the newest first.
 */
export function listed<F extends Listed>(files: readonly F[], { folder, type = null, flat = false, matches, order = (f) => f.name }: { folder: string | null; type?: string | null; flat?: boolean; matches?: ((f: F) => boolean) | null; order?: (f: F) => string }): F[] {
  const offered = offeredBy(type), inCollection = files.some((f) => f.id === folder && f.type === "collection");
  const holding = type && !matches && !flat ? holdersOf(files, offered) : null;
  const there = matches ? filesBelow(files, folder).filter(offered)
    : flat && !inCollection ? files.filter(offered)
    : files.filter((f) => f.container === folder && (offered(f) || !!holding?.has(f.id)));
  const out = stackCollections(there, { photosOf: (c) => photosIn(files, c.id), matches: matches ?? (() => true) });
  const byTime = type === "photo" || inCollection, place = (f: F) => f.type === "folder" || (!type && f.type === "collection");
  // A collection is as old as its newest photo, so it sits among them by time.
  const taken = (f: F) => (f.type === "collection" ? photosIn(files, f.id).map(takenOf).pop() ?? f.created_at : takenOf(f));
  const fixed = out.filter((f) => f.fixed).sort((a, b) => fixedRank(a.fixed!) - fixedRank(b.fixed!));
  return [...fixed, ...sortFiles(out.filter((f) => place(f) && !f.fixed), (f) => f.name), ...(byTime ? sortFiles(out.filter((f) => !place(f)), taken, -1) : sortFiles(out.filter((f) => !place(f)), order))];
}
