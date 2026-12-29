// What an extension adds to the window of a composition, a template and an instance (docs/features/compositions.md, "What
// extensions add"): the core knows only that there is a part, its data under its id, and where it may show itself.
import type { ComponentChildren } from "preact";
import type { Command, DockPanel } from "@openclapper/design";
import type { Draw } from "@openclapper/draw";
import type { CompositionHost, CompositionParts, Mark } from "@openclapper/model";
import type { FileRec } from "../api";
import type { Files } from "./read";

export interface PartContext {
  f: FileRec; files: Files; projectId: string;
  at: CompositionHost;
  /** What this file keeps, and for an instance what its template does. */
  data: unknown; base: unknown;
  /** A change of what this file keeps, as one step or as part of the step under way; undefined: nothing is kept. */
  change: (fn: (data: unknown) => unknown, step?: boolean) => void;
  /** Its own marks (those of nested compositions are drawn with them), and how the drawing lies. */
  marks: readonly Mark[]; draw: Draw; zoom: number; middle: () => [number, number];
  /** Nobody edits here now. */
  locked: boolean;
  /** Brings a panel to the front. */
  show: (panel: string) => void;
}
export interface PartView {
  /** Over the drawn objects, in the surface. */
  over: ComponentChildren;
  /** What it puts on the drawing: in the menu Draw, and a button of the bar. */
  adds?: Command;
  panel?: DockPanel;
  /** The properties of what is selected of it; null: nothing is. */
  properties: ComponentChildren;
  /** Its rows in an instance's form. */
  form?: ComponentChildren;
  /** The delete key and Escape: false when nothing of it is selected. */
  remove: () => boolean; clear: () => boolean;
  /** For the status bar. */
  status?: string;
}
/** A hook: called for each part on every draw of the window. */
export interface PartUi { extension: string; use: (ctx: PartContext) => PartView }

const uis: PartUi[] = [];
export function registerPartUi(ui: PartUi) { uis.push(ui); }
export const partUis = (extensions: readonly string[]): readonly PartUi[] => uis.filter((u) => extensions.includes(u.extension));
/** What extensions keep, with one part's data changed. */
export function withPart(ext: CompositionParts | undefined, id: string, data: unknown): CompositionParts | undefined {
  const { [id]: _was, ...rest } = ext ?? {}, out = data === undefined ? rest : { ...rest, [id]: data };
  return Object.keys(out).length ? out : undefined;
}
