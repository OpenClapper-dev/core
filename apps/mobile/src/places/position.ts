import type { Named } from "@openclapper/model";

export interface Position { lat: number; lng: number }
const isPos = (v: unknown): v is Position => !!v && typeof v === "object" && typeof (v as Partial<Position>).lat === "number" && typeof (v as Partial<Position>).lng === "number";

/** A location's position: the value of its first position property that has one. */
export function positionOf(f: { values?: Record<string, unknown> }, defs: readonly Named[]): Position | null {
  for (const d of defs) { const v = f.values?.[d.id]; if (d.def.field === "position" && isPos(v)) return v; }
  return null;
}
