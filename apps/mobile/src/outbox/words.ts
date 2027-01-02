import { entryOf, fileType, showDate, STATE_LABELS, valueText, type Named, type ShotState } from "@openclapper/model";

/**
 * What a changed field and its contents are called (docs/features/offline.md, "The outbox"), for the list of what waits and
 * the notice of what was replaced. Apart from the phone so it can be tested. `defs`: the project's properties; `nameOf`:
 * what a file is called.
 */
export interface Look { defs: readonly Named[]; nameOf: (id: string) => string | undefined }

const BODY: Record<string, string> = {
  asleep: "Sleep", keepOn: "Keep on", poweredBy: "Runs on", tabs: "Tabs", layout: "Camera layout", look: "Look", options: "Options", color: "Colour",
  theme: "Theme", collectionMark: "Collection mark", searchMark: "Matched text in a search", lensNames: "Lens names", askCollectionName: "A collection's name", lightParamsHidden: "Light parameters", keyframeFieldsHidden: "Hidden keyframe fields",
};
const rowName = (row: string, l: Look) => (row.startsWith("block:") ? "a block" : `“${l.nameOf(row) ?? "Missing file"}”`);

export function fieldName(field: string, l: Look): string {
  if (field.startsWith("value:")) return l.defs.find((d) => d.id === field.slice(6))?.name ?? "A property that is gone";
  if (field.startsWith("body:")) return BODY[field.slice(5).split(".")[0]] ?? field.slice(5);
  if (field.startsWith("block:")) return "Name of a block";
  const e = entryOf(field);
  if (e) return `${e.value === "state" ? "State" : "Duration"} of ${rowName(e.row, l)}`;
  return ({ name: "Name", container: "Folder", content: "Content", inside: "Lies in", doc: "Contents", date: "Date", notes: "Notes", call: "Crew call", location: "Location", rows: "Order of the shots" } as Record<string, string>)[field] ?? field;
}

/** A field's contents in a few words; null where words do not say it (a list, a whole document). */
export function fieldText(field: string, v: unknown, l: Look): string | null {
  if (field.startsWith("value:")) { const d = l.defs.find((x) => x.id === field.slice(6)); return d ? valueText(d.def, v, l.nameOf) || "No value" : null; }
  if (field === "container") return typeof v === "string" ? l.nameOf(v) ?? "Missing file" : "Top level";
  if (field === "inside") return typeof v === "string" ? l.nameOf(v) ?? "Missing file" : null;
  if (field === "location") return typeof v === "string" ? l.nameOf(v) ?? "Missing file" : "No location";
  if (field === "date") return typeof v === "string" ? showDate(v) : null;
  if (field === "call") return typeof v === "string" ? v : "No crew call";
  if (field === "body:asleep") return v ? "Asleep" : "Awake";
  if (field === "body:keepOn") return v ? "On" : "Off";
  if (field === "body:poweredBy") return typeof v === "string" ? l.nameOf(v) ?? "Missing file" : "A socket";
  if (field === "name" || field.startsWith("block:")) return typeof v === "string" ? v : null;
  const e = entryOf(field);
  if (e) return e.value === "state" ? STATE_LABELS[(v ?? "left") as ShotState] ?? null : typeof v === "number" ? `${v} min` : "No duration";
  return null;
}

/** What waits of a file, in one line: what is new, or which of its fields. */
export function opLine(o: { kind: string; type: string; fields?: Record<string, unknown> }, l: Look): string {
  const label = fileType(o.type)?.label ?? o.type;
  if (o.kind === "make") return `New ${label.toLowerCase()}`;
  if (o.kind === "remove") return `${label} · to the recycle bin`;
  const names = [...new Set(Object.keys(o.fields ?? {}).map((f) => fieldName(f, l)))];
  return `${label} · ${names.slice(0, 3).join(", ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""}`;
}
/** One field of a notice: what it is, what stood there, what stands there now. */
export function replacedLine(x: { field: string; theirs: unknown; mine: unknown }, l: Look): string {
  const theirs = fieldText(x.field, x.theirs, l), mine = fieldText(x.field, x.mine, l);
  return `${fieldName(x.field, l)}: ${theirs !== null && mine !== null ? `${theirs} → ${mine}` : "this device's version counts"}`;
}
