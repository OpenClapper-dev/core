import type { FlowBody, FlowGroup, FlowTrack } from "@openclapper/ext-flows";

/**
 * The lanes' rows on the device, from the top (docs/features/flows.md): the labels at the left and the lanes beside them are
 * two columns, so both go by this list. A light group's head and a composition's head stand over their tracks; what is kept
 * of a composition's lights that are gone is one line, which opens. Pure.
 */
export type Row =
  | { kind: "group"; key: string; h: number; g: FlowGroup }
  | { kind: "composition"; key: string; h: number; id: string; tracks: FlowTrack[]; shut: boolean }
  | { kind: "track"; key: string; h: number; t: FlowTrack; /** Beside a bracket: the last one ends it. */ bracket: { last: boolean } | null; g: FlowGroup | null }
  | { kind: "lost"; key: string; h: number; id: string; tracks: FlowTrack[]; open: boolean }
  | { kind: "gone"; key: string; h: number; t: FlowTrack; last: boolean };
export const GROUP_H = 22, HEAD_H = 56, LOST_H = 48, GONE_H = 56;

export function laneRows(b: Pick<FlowBody, "tracks" | "groups">, { folded, opened, h }: { folded: readonly string[]; opened: readonly string[]; h: number }): Row[] {
  const out: Row[] = [], done = new Set<string>();
  b.tracks.forEach((t, i) => {
    const id = t.from?.composition;
    if (id) {
      if (done.has(id)) return;
      done.add(id);
      const all = b.tracks.filter((x) => x.from?.composition === id), mine = all.filter((x) => !x.gone), lost = all.filter((x) => x.gone), shut = folded.includes(id), open = opened.includes(id);
      out.push({ kind: "composition", key: `c:${id}`, h: HEAD_H, id, tracks: mine, shut });
      if (shut) return;
      mine.forEach((x, k) => out.push({ kind: "track", key: x.id, h, t: x, bracket: { last: k === mine.length - 1 && !lost.length }, g: null }));
      if (lost.length) out.push({ kind: "lost", key: `l:${id}`, h: LOST_H, id, tracks: lost, open });
      if (open) lost.forEach((x, k) => out.push({ kind: "gone", key: x.id, h: GONE_H, t: x, last: k === lost.length - 1 }));
      return;
    }
    const g = b.groups?.find((x) => x.tracks.includes(t.id)) ?? null, inG = (o?: FlowTrack) => !!o && !!g && g.tracks.includes(o.id);
    if (g && !inG(b.tracks[i - 1])) out.push({ kind: "group", key: `g:${g.id}`, h: GROUP_H, g });
    out.push({ kind: "track", key: t.id, h, t, bracket: g ? { last: !inG(b.tracks[i + 1]) } : null, g });
  });
  return out;
}
