// What a shot list says of itself wherever files are listed: its day, where, and how far it is. Columns in Files and on the
// start screen, the first section of its properties.
import { FILTER_LABELS, fmtAhead, fmtDate, lastLocation, localDate, readShotList, showDate, stateCounts } from "@openclapper/model";
import type { FileRec } from "../api";
import { registerFileLook, registerStart, registerTypeFacts } from "../fileKinds";
import { labelOf } from "../props";

const docs = new WeakMap<FileRec, ReturnType<typeof read>>();
function read(f: FileRec) { const doc = readShotList(f.body, f.refs); return { doc, n: stateCounts(doc.rows) }; }
/** A list read once per state of its record. */
export const listOf = (f: FileRec) => { let r = docs.get(f); if (!r) docs.set(f, r = read(f)); return r; };

/** The line under a list's card: "Mon 28 Dec, today". */
export const listLine = (f: FileRec): string => {
  const { date } = listOf(f).doc, today = localDate(), ahead = fmtAhead(date, today);
  return fmtDate(date, today) + (["today", "tomorrow", "yesterday"].includes(ahead) ? `, ${ahead}` : "");
};

registerFileLook("shotlist", { glyph: "list", color: 11 });
registerStart("shotlist", (files) => { const at = lastLocation(files); return at ? { refs: [{ kind: "target", to: at }] } : {}; });
registerTypeFacts("shotlist", [
  { key: "date", label: "Date", width: 150, found: true, text: (f) => showDate(listOf(f).doc.date), more: (f) => ` (${fmtAhead(listOf(f).doc.date, localDate())})`, sort: (f) => listOf(f).doc.date },
  { key: "place", label: "Location", width: 170, found: true, text: (f, files) => { const id = listOf(f).doc.location, at = id ? files.get(id) : undefined; return at ? labelOf(at) : id ? "Missing file" : "–"; }, sort: (f) => listOf(f).doc.location },
  { key: "shots", label: "Shots", width: 72, numeric: true, text: (f) => String(listOf(f).n.all), sort: (f) => listOf(f).n.all },
  { key: "done", label: FILTER_LABELS.done, width: 72, numeric: true, text: (f) => String(listOf(f).n.done), sort: (f) => listOf(f).n.done },
  { key: "skipped", label: FILTER_LABELS.skipped, width: 80, numeric: true, text: (f) => String(listOf(f).n.skipped), sort: (f) => listOf(f).n.skipped },
]);
