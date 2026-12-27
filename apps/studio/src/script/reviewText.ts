// What a breakdown's review says (docs/features/script.md, "The review"): each row in plain words, for what is chosen for it.
// Pure, so it is tested without the Studio.
import { ELEMENT_TYPES, elementKey, isEmptyValue, NAME_LABELS, SYSTEM_PROPERTIES, systemProperty, type FieldChange, type Review, type ReviewRow } from "@openclapper/model";
import { count } from "../count.ts";

/** What the texts need from the project. */
export interface Words {
  /** What a file is called; a new one by the name it gets. */
  file: (id: string) => string;
  /** The app's property of a key: its name in this project, and an option's label. */
  property?: (key: string) => string;
  option?: (key: string, id: string) => string;
  /** The number of a scene by its heading's id. */
  scene: (id: string) => string | null;
}
const own = (key: string) => (key === "name" ? "Name" : SYSTEM_PROPERTIES.find((p) => p.key === key)?.name ?? key);
const typeOf = (r: Pick<ReviewRow, "group">) => (r.group === "scene" ? "scene" : NAME_LABELS[r.group][0].toLowerCase());
const LISTS = new Set<string>(ELEMENT_TYPES.map(elementKey));

/** A value of an app's property as text. */
export function valueWords(key: string, v: unknown, w: Words): string {
  if (isEmptyValue(v)) return "nothing";
  if (Array.isArray(v)) return v.map((x) => w.file(String(x))).join(", ");
  if (typeof v === "boolean") return v ? "yes" : "no";
  return w.option?.(key, String(v)) ?? systemProperty(key)?.def.options?.find((o) => o.id === v)?.label ?? String(v);
}
/** One change of a file: "Time of day: Day → Night", "Characters: + ANNA, − BEN". */
export function changeWords(c: FieldChange, w: Words): string {
  const name = c.key === "name" ? "Name" : w.property?.(c.key) ?? own(c.key);
  if (c.key === "scene.omitted") return "Not omitted any more";
  if (LISTS.has(c.key)) return `${name}: ${[...(c.added ?? []).map((x) => `+ ${w.file(x)}`), ...(c.removed ?? []).map((x) => `− ${w.file(x)}`)].join(", ")}`;
  return isEmptyValue(c.from) ? `${name}: ${valueWords(c.key, c.to, w)}` : `${name}: ${valueWords(c.key, c.from, w)} → ${valueWords(c.key, c.to, w)}`;
}
/** What a new scene is made of, shorter: no signs, and nothing that goes without saying. */
const factWords = (r: ReviewRow, w: Words): string[] => r.changes.filter((c) => !["scene.number", "scene.script", "scene.side", "scene.time"].includes(c.key)).map((c) => (LISTS.has(c.key) ? `${w.property?.(c.key) ?? own(c.key)}: ${(c.added ?? []).map(w.file).join(", ")}` : changeWords(c, w)));

const LATER = "Nothing now, asked again next time";
/** What happens with a row, as it is chosen now. The parts are shown one after the other. */
export function rowWords(r: ReviewRow, w: Words): string[] {
  const type = typeOf(r), c = r.choice, named = r.file ? w.file(r.file) : "", sceneNo = r.scene ? w.scene(r.scene) : null;
  const first: string[] = [];
  switch (r.kind) {
    case "conflict": { const [x] = r.changes; const name = w.property?.(x.key) ?? own(x.key); return [`${name}: “${valueWords(x.key, x.from, w)}” in the project, “${valueWords(x.key, x.to, w)}” in the script`, r.both ? "both changed" : "changed in the project only"]; }
    case "renumber": return [r.numbers!.slice(0, 6).map((n) => `${n.from} → ${n.to}`).join(", ") + (r.numbers!.length > 6 ? " and so on" : "")];
    case "cut": {
      if (sceneNo) first.push(`Its text is in scene ${sceneNo} now`);
      if (r.shots) first.push(`${count(r.shots, "shot names", "shots name")} it`);
      return [...first, c === "bin" ? "Its file goes to the recycle bin" : c === "omit" ? "Its file stays, marked as omitted" : LATER];
    }
    case "gone": return ["The script names it no more", c === "bin" ? "Its file goes to the recycle bin" : c === "keep" ? "Its file stays" : LATER];
    case "missing": first.push(`Its file was deleted${r.binned ? "" : " for good"}`); break;
    case "back": first.push("Back in the script"); break;
    case "rename": first.push(`Was “${r.was}”`); break;
  }
  if (r.scene && sceneNo) first.push(`Split from scene ${sceneNo}`);
  if (c === "skip") return [...first, LATER];
  if (c === "restore") return [...first, "Its file comes back from the recycle bin", ...r.changes.map((x) => changeWords(x, w))];
  if (c === "rename") return [...first, `Its file is renamed to “${r.title}”`];
  if (r.makes && c === "make") return [...first, `A new ${type}`, ...(r.group === "scene" ? factWords(r, w) : [])];
  if (c.startsWith("with:")) return [...first, `The same as “${named}”`];
  if (r.group === "scene") return r.kind === "same" ? ["As it was"] : r.kind === "link" || c.startsWith("file:") ? [...first, `Linked to “${named}”`, ...r.changes.map((x) => changeWords(x, w))] : [...first, ...r.changes.map((x) => changeWords(x, w))];
  if (r.kind === "same") return [`“${named}”`];
  return [...first, r.kind === "rename" ? `The same file, still called “${named}”` : `Linked to “${named}”`];
}

const OPTIONS: Record<string, string> = { make: "New file", rename: "Rename the file", restore: "Restore the file", omit: "Keep, as omitted", skip: "Not now" };
/** What a choice is called in a row's list. */
export function optionWords(r: ReviewRow, o: string): string {
  if (o === "take") return r.kind === "conflict" ? "Take the script’s" : r.kind === "back" ? "Bring it back" : r.kind === "renumber" ? "Renumber" : "Change it";
  if (o === "keep") return r.kind === "conflict" ? "Keep the project’s" : "Keep the file";
  if (o === "bin") return "To the recycle bin";
  return OPTIONS[o] ?? o;
}

/** What applying it does, in one line. */
export function planWords({ made, changed, binned, restored, skipped }: Review["counts"]): string {
  const parts = [made && `makes ${count(made, "file")}`, changed && `changes ${changed}`, restored && `restores ${restored}`, binned && `moves ${binned} to the recycle bin`].filter(Boolean) as string[];
  const all = parts.length ? parts.join(", ") : "changes nothing";
  return `${all.charAt(0).toUpperCase()}${all.slice(1)}${skipped ? `, leaves ${skipped} for later` : ""}`;
}
/** The same once it is done. */
export function doneWords({ made, changed, binned, restored }: Review["counts"]): string {
  const parts = [made && `${count(made, "file")} made`, changed && `${changed} changed`, restored && `${restored} restored`, binned && `${binned} in the recycle bin`].filter(Boolean) as string[];
  return parts.length ? parts.join(", ") : "nothing had to change";
}
