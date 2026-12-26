// What a change of properties on several files says and sends (#580): pure, so it is tested without the Studio.
import type { EditTargets } from "@openclapper/model";
import { count } from "./count.ts";

/** "21 photos", or "21 files" where they are not all photos. */
export const counted = (files: readonly { type: string }[]): string => count(files.length, files.every((f) => f.type === "photo") ? "photo" : "file");

/** Which files get the changes, where collections are selected: "21 photos get the changes (11 through 3 collections)". */
export function targetsLine({ files, collections, through }: EditTargets<{ type: string }>): string {
  const n = files.length, among = count(collections.length, "collection");
  if (!n) return `No photos in ${collections.length === 1 ? "the collection" : "the collections"}`;
  const what = counted(files), get = n === 1 ? "gets" : "get";
  if (through === n) return `${what} in ${among} ${get} the changes`;
  return `${what} ${get} the changes${through ? ` (${through} through ${among})` : ""}`;
}

/** A list in parts of at most `most`: a request takes only so many files. */
export function inParts<T>(list: readonly T[], most: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += most) out.push(list.slice(i, i + most));
  return out;
}
