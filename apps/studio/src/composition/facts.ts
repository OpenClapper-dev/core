// What a composition and a template say of themselves wherever files are listed: columns, a line on their cards, properties.
import { isInstance, templateOf } from "@openclapper/model";
import type { ReadyFilter } from "../browser";
import type { FileRec } from "../api";
import { count } from "../count";
import { registerTypeFacts, type TypeFact } from "../fileKinds";
import { labelOf } from "../props";
import { instancesOf, readerIn, sizeText, templateBody, type Files } from "./read";

/** The template a composition is an instance of, by name; empty for one that is drawn. */
export const templateText = (f: FileRec, files: Files): string => { const t = templateOf(f), of = t ? files.get(t) : undefined; return of ? labelOf(of) : f.type === "composition" && isInstance(f.body) ? "Missing file" : ""; };
const TEMPLATE: TypeFact = { key: "template", label: "Template", width: 160, found: true, text: templateText, sort: (f) => templateOf(f) };
const SIZE: TypeFact = { key: "size", label: "Size", width: 130, text: (f, files) => sizeText(readerIn(files).of(f.id)), sort: (f) => f.name };
const INSTANCES: TypeFact = { key: "instances", label: "Instances", width: 96, numeric: true, text: (f, files) => (f.type === "template" ? String(instancesOf(f.id, files.values()).length) : ""), sort: (f) => f.name };
const EXPOSED: TypeFact = { key: "exposed", label: "Exposed", width: 200, found: true, text: (f) => (f.type === "template" ? templateBody(f).exposed.map((e) => e.name).join(", ") || "Nothing" : ""), sort: (f) => templateBody(f).exposed?.length ?? 0 };
registerTypeFacts("composition", [{ ...TEMPLATE, text: (f, files) => templateText(f, files) || "Drawn here" }, SIZE]);
registerTypeFacts("template", [INSTANCES, EXPOSED, SIZE]);

/** The columns of the start screen, which lists both. */
export const BOTH: readonly TypeFact[] = [TEMPLATE, INSTANCES, EXPOSED];
/** The line on a card. */
export function cardLine(f: FileRec, files: Files): string {
  if (f.type === "template") return count(instancesOf(f.id, files.values()).length, "instance");
  const t = templateText(f, files);
  return t ? `Instance of “${t}”` : "Drawn here";
}
/** The filters ready to pick over compositions: the instances of each template. */
export const templateFilters = (files: Files): ReadyFilter[] => [...files.values()].filter((f) => f.type === "template" && !f.deleted_at)
  .map((t) => ({ id: `template-${t.id}`, label: `Instances of “${labelOf(t)}”`, icon: "template" as const, group: { match: "all" as const, rules: [{ field: "template", op: "in" as const, value: [t.id] }] } }));
