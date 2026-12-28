import { renderName, type Drawn } from "./renders.ts";

/**
 * What a project needs to be complete on the phone (docs/features/offline.md, "Make available offline"): the pictures of
 * its photos, sketches, boards, compositions, templates, progressions and timelines. Apart from the phone so it can be
 * tested; the files themselves, flows and compositions included, are the library's. Photos' originals are not part of it.
 */
export interface Need { /** The file it is kept in. */ name: string; id: string; kind: "photo" | "render"; size: "thumbnail" | "preview" | "render"; /** How large it must be, where the server says it. */ bytes: number | null }
interface Pictured extends Drawn { type: string; deleted_at: string | null; rendered?: boolean; photo?: { stored: Record<"thumbnail" | "preview" | "original", number | null> } }

export function needsOf(files: readonly Pictured[]): Need[] {
  const out: Need[] = [];
  for (const f of files) {
    if (f.deleted_at) continue;
    // One byte is what the phone notes for a photo it sent itself, until the server says the real size.
    if (f.type === "photo") for (const size of ["thumbnail", "preview"] as const) { const b = f.photo?.stored[size]; if (b) out.push({ name: `${f.id}-${size}.jpg`, id: f.id, kind: "photo", size, bytes: b > 1 ? b : null }); }
    if (f.rendered) for (const size of ["thumbnail", "render"] as const) out.push({ name: renderName(f, size), id: f.id, kind: "render", size, bytes: null });
  }
  return out;
}
/** Whether what is kept is all of it: a file that ended early has another size, and an empty one is none. */
export const isWhole = (n: Pick<Need, "bytes">, kept: number | undefined): boolean => !!kept && (n.bytes === null || kept === n.bytes);

/** What is here of what is needed, and how much of it is known to be still to come. */
export function countNeeds(needs: readonly Need[], kept: ReadonlyMap<string, number>): { all: number; here: number; bytes: number; toCome: number; missing: Need[] } {
  const missing: Need[] = [];
  let bytes = 0, toCome = 0;
  for (const n of needs) { const k = kept.get(n.name); if (isWhole(n, k)) bytes += k!; else { missing.push(n); toCome += n.bytes ?? 0; } }
  return { all: needs.length, here: needs.length - missing.length, bytes, toCome, missing };
}
