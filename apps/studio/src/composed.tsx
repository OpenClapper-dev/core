// Composed properties in the Studio (docs/features/properties.md, "Composed"): the read-only value in the properties
// panel and the mark on a value that should be unique and is not. Their editor: apps/project/PatternEditor.tsx.
import { Icon } from "@openclapper/design";
import { partName, patternParts } from "@openclapper/model";
import type { FileRec } from "./api";
import { readerOf, type Definition } from "./props";

/** Says that another file has the same value of a property that should be unique. */
export const Repeated = () => <span className="st-repeated" title="Another file has the same value"><Icon name="warning" size={12} label="Another file has the same value" /></span>;

/** A composed value: read, not typed, with what it is made from. `files`: the project's, whose siblings and names it reads. */
export function ComposedValue({ d, targets, files }: { d: Definition; targets: readonly FileRec[]; files: readonly FileRec[] }) {
  const read = readerOf(files), texts = new Set(targets.map((f) => read.text(f, d)));
  const text = texts.size === 1 ? [...texts][0] : null;
  const from = [...new Set(patternParts(d.def.pattern).map((p) => partName(p, read.defs)))];
  return (
    <span className="st-composed">
      <span className="st-composed__value">{text === null ? <span className="st-note">Mixed</span> : text ? <strong>{text}</strong> : <span className="st-note">No value</span>}{targets.some((f) => read.repeated(f, d)) && <Repeated />}</span>
      <span className="st-composed__from"><Icon name="stencil" size={12} />{from.length ? `Composed from ${from.join(", ")}` : "Composed, without parts yet"}</span>
    </span>
  );
}
