/**
 * Features an account has to be given (#748; docs/features/accounts.md, "Features"): the operator sets them in the admin
 * plane, and only who has one sees the extensions behind it (`ExtensionDef.feature`). For everybody else these are not
 * there at all: no file, device, app or page of them, whatever a project has switched on. The Worker holds to it on every
 * route and room (apps/worker/src/gate.ts), a client asks the same rule for what it offers.
 */
import { isCompositionType, isInstance, leaveParts, splitParts, type CompositionParts } from "./composition.ts";
import { deviceKinds, extensionDef, extensionDefs } from "./extensions.ts";
import { fileTypes, type Body } from "./files.ts";

/** Each feature with what it is called where it is given. One today: Flows needs Hardware, and remotes are part of that. */
export const FEATURES = { "flows-hardware": "Flows and hardware" } as const;
export type Feature = keyof typeof FEATURES;
export const isFeature = (v: unknown): v is Feature => typeof v === "string" && Object.hasOwn(FEATURES, v);
/** A stored list of features; what this build does not know is left out. */
export const readFeatures = (json: string | null | undefined): Feature[] => { try { const v: unknown = JSON.parse(json ?? "[]"); return Array.isArray(v) ? [...new Set(v.filter(isFeature))] : []; } catch { return []; } };

/** What is not there for an account: extensions, and with them file types, kinds of device, apps (a shortcut names one) and settings pages. */
export interface Shut { extensions: string[]; types: string[]; kinds: string[]; apps: string[]; pages: string[] }
/** What is shut for an account with these features; null: nothing. */
export function shutFor(features: readonly string[]): Shut | null {
  const shut = extensionDefs().filter((e) => e.feature && !features.includes(e.feature)), extensions = shut.map((e) => e.id);
  if (!shut.length) return null;
  const of = (e: string | undefined) => !!e && extensions.includes(e);
  return {
    extensions, types: fileTypes().filter((t) => of(t.extension)).map((t) => t.type), kinds: deviceKinds().filter((k) => of(k.extension)).map((k) => k.kind),
    apps: shut.flatMap((e) => e.apps ?? []),
    // Where extensions are switched: nothing is left to switch.
    pages: shut.length === extensionDefs().length ? ["extensions"] : [],
  };
}
/** Whether an extension is there for an account with these features. One nobody registered is not. */
export const extensionOpen = (id: string, features: readonly string[]): boolean => { const e = extensionDef(id); return !!e && (!e.feature || features.includes(e.feature)); };

const only = (ext: CompositionParts | undefined, keep: (id: string) => boolean): CompositionParts | undefined => {
  const kept = Object.entries(ext ?? {}).filter(([id]) => keep(id));
  return kept.length ? Object.fromEntries(kept) : undefined;
};
const withExt = ({ ext: _was, ...body }: Body, ext: CompositionParts | undefined): Body => (ext ? { ...body, ext } : body);

/** A body without what shut extensions keep in it: a composition or a template without its lights. */
export function withoutShut(type: string, body: Body, shut: Shut | null): Body {
  return shut && isCompositionType(type) && body.ext ? withExt(body, only(body.ext as CompositionParts, (id) => !shut.extensions.includes(id))) : body;
}
/**
 * A body saved by somebody for whom extensions are shut: what these keep in the stored one stays, since the saver does
 * not see it and cannot have meant it, and nothing of them comes in. Where the composition became an instance or left its
 * template, its lights are converted as the extension does it; `template`: what goes to the new template it was made into,
 * `base`: the body of the template it was made from.
 */
export function keepShut(type: string, was: Body | null, next: Body, shut: Shut | null, base?: Body | null): { body: Body; template?: CompositionParts } {
  if (!shut || !isCompositionType(type)) return { body: next };
  const theirs = (b: Body | null | undefined) => only(b?.ext as CompositionParts | undefined, (id) => shut.extensions.includes(id));
  let own = theirs(was), template: CompositionParts | undefined;
  if (was && isInstance(was) && !isInstance(next)) own = leaveParts(own, theirs(base));
  else if (was && !isInstance(was) && isInstance(next)) ({ template, instance: own } = splitParts(own));
  const open = only(next.ext as CompositionParts | undefined, (id) => !shut.extensions.includes(id));
  return { body: withExt(next, own || open ? { ...open, ...own } : undefined), ...(template ? { template } : {}) };
}
