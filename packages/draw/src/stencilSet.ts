// The set of stencils (#553), a file of its own that is fetched when a picker first opens and then kept, so it is in no
// client's bundle. Written by scripts/stencil-set.mjs (docs/development.md, "The stencils").
import setUrl from "./stencil-set.json?url";
import { stencilOf, type Stencil, type StencilRow } from "./stencils.ts";

let loading: Promise<Stencil[]> | null = null;
/** The set, fetched once; after a failure the next call tries again. */
export const loadStencils = (): Promise<Stencil[]> => (loading ??= (async () => {
  const answer = await fetch(setUrl);
  if (!answer.ok) throw new Error(`the stencils could not be loaded (${answer.status})`);
  return ((await answer.json()) as { stencils: StencilRow[] }).stencils.map(stencilOf);
})().catch((e: unknown) => { loading = null; throw e; }));
