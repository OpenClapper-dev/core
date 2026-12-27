// A shot's progressions as the Studio reads them (docs/features/shots.md, #426 feedback 4): each is a file made
// inside the shot and listed in its content; its items are "item" references with their time. Pure: the shot
// window, the cover, the timeline and the tests read them the same way.
import { DEFAULT_ITEM_MS, itemTimes, newProgression, shotCover, type Cover, type ItemData, type Progression } from "@openclapper/model";
import type { FileRec } from "../api";

/** An item of a progression: the picture it shows and its data; `key` only tells items apart while editing. */
export interface Item { key: string; to: string; data: ItemData }

let keys = 0;
export const itemKey = () => `i${++keys}`;

/** What the readers need of a file (the Studio's records and the cut's both fit). */
export interface ProgFile { id: string; type: string; deleted_at: string | null; body?: Record<string, unknown>; refs?: { kind: string; to: string; data: Record<string, unknown> | null }[] }
type Files = ReadonlyMap<string, ProgFile>;

/** A progression file's settings, whatever its stored body lacks. */
export const progressionBody = (f: Pick<ProgFile, "body"> | undefined): Progression => ({ ...newProgression(), ...(f?.body as Partial<Progression> | undefined) });

/** Its items, in order. */
export const itemsOf = (f: Pick<ProgFile, "refs"> | undefined): Item[] =>
  (f?.refs ?? []).filter((r) => r.kind === "item").map((r) => ({ key: itemKey(), to: r.to, data: (r.data ?? { ms: DEFAULT_ITEM_MS }) as unknown as ItemData }));

/** Its overlay sketch, if any. */
export const overlayOf = (f: Pick<ProgFile, "refs"> | undefined): string | null => f?.refs?.find((r) => r.kind === "overlay")?.to ?? null;

/** How long each item holds, the timing applied. */
export const timesOf = (p: Progression, items: readonly Pick<Item, "data">[]): number[] => itemTimes(p.timing, items.map((i) => i.data));

/** The progressions of a shot: the live progression files its content lists, in that order. */
export function progressionsOf(shot: Pick<FileRec, "refs">, files: ReadonlyMap<string, FileRec>): FileRec[] {
  return (shot.refs ?? []).filter((r) => r.kind === "content").map((r) => files.get(r.to)).filter((x): x is FileRec => !!x && x.type === "progression" && !x.deleted_at);
}

/** What a shot, set or location is shown by: the first photo, sketch or progression of its content (a progression through its first item). Null when it has none. */
export function coverOf(f: Pick<ProgFile, "type" | "refs">, files: Files): Cover | null {
  if (f.type !== "shot" && f.type !== "set" && f.type !== "location") return null;
  type Refs = Parameters<typeof shotCover>[0];
  const live = (id: string) => { const x = files.get(id); return x && !x.deleted_at ? x : undefined; };
  return shotCover((f.refs ?? []) as Refs, (id) => live(id)?.type ?? null, (id) => (live(id)?.refs ?? []) as Refs);
}
