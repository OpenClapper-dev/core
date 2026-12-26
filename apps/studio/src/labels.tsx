// What a file is called in a row (docs/features/properties.md, "Shown as").
import { Highlight } from "@openclapper/design";
import type { FileRec } from "./api";
import { labelOf, labelTip, ownNameOf } from "./props";

/** The file's name where its label is something else, quieter, what a search found in it marked; `sep` stands between it and what follows. */
export function OwnName({ f, query = "", sep }: { f: FileRec; query?: string; sep?: string }) {
  const own = ownNameOf(f);
  return own ? <><Highlight text={own} query={query} />{sep}</> : null;
}

/** A file's label with its name after it, on one line; where there is no room the label gives way, so the name can still be read. */
export function FileLabel({ f, query = "" }: { f: FileRec; query?: string }) {
  const label = <Highlight text={labelOf(f)} query={query} />;
  return ownNameOf(f) ? <span className="st-named" title={labelTip(f)}><span className="st-named__label">{label}</span><small><OwnName f={f} query={query} /></small></span> : label;
}
